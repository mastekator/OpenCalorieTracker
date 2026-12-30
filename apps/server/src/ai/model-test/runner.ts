import { readFile } from 'node:fs/promises';
import type { Database } from 'better-sqlite3';
import {
  toIngredient,
  type AiQuestion,
  type AiTestKind,
  type AiTestPhoto,
  type AiTestStopReason,
  type RecognizedDish,
  type WholeQuestion,
} from '@oct/shared';
import { readBarcodes } from '../../barcodes/read.js';
import { ApiError } from '../../http/errors.js';
import { appVersion } from '../../version.js';
import type { AiModel } from '../model.js';
import { listModels } from '../models.js';
import { foodIndex } from '../../foods/search.js';
import { withBase } from '../base.js';
import { applyEdible } from '../edible.js';
import { applyIngredientEdible, recognizeIngredients } from '../ingredients.js';
import { recognizeMeal, RECOGNIZE_PROMPT_VERSION } from '../recognize.js';
import { newQuestionStats, type QuestionStats } from '../questions.js';
import { REPORT_PROMPT_VERSION } from '../report.js';
import type { AiSettings } from '../settings.js';
import { aiResultOf, redactSecrets } from '../status.js';
import {
  checkBase,
  checkIngredients,
  checkPhoto,
  expectedText,
  type ExpectedIngredients,
  readExpected,
  TEST_PHOTOS_DIR,
} from './compare.js';
import {
  readReportCases,
  REPORT_CASES_SET,
  testReportCase,
} from './report-cases.js';
import {
  CHECKIN_ROW,
  readCheckinCases,
  testCheckinCase,
} from './checkin-cases.js';

const KEEP_RUNS = 20;
const HOUR_MS = 60 * 60 * 1000;
const RUNS_PER_HOUR = 10;
// Every next photo fails the same way: stop early (ADR-0019 §3, AC-2.8).
const FATAL = ['auth_error', 'model_not_found', 'quota_exceeded'] as const;

/** Why a test run must stop after this provider error; undefined: go on with the next case. */
export function fatalReason(err: unknown) {
  const { state } = aiResultOf(err);
  return FATAL.find((s) => s === state);
}

const MAX_RETRIES = 2;
// Free keys allow about 15 requests a minute.
const RETRY_PAUSE_MS = 6000;

/** Waits `ms`; an abort ends the wait at once. */
const pause = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done);
  });

/**
 * A raw-products photo like `?mode=ingredients` (ADR-0040 §7): barcodes read, the weight picked
 * and the edible part applied as in the app, but no product lookup: it tests the model, not the network.
 */
async function testIngredients(
  model: AiModel,
  exp: ExpectedIngredients,
  jpeg: Uint8Array,
  opts: Parameters<typeof recognizeIngredients>[4],
) {
  const codes = await readBarcodes(jpeg).catch(() => []);
  const rows = (
    await recognizeIngredients({ model }, jpeg, 'en', codes, opts)
  ).flatMap((row) => {
    const item = toIngredient(row, null);
    return item ? [{ row, item }] : [];
  });
  const items = applyIngredientEdible(rows, () => new Map());
  return checkIngredients(
    exp,
    items.map((item, i) => {
      const { barcode, printedBarcode } = rows[i]!.row;
      return {
        ...item,
        codes: [barcode, printedBarcode].filter((c) => c !== null),
      };
    }),
  );
}

/** The test set version and its photos, none run yet. */
export async function pendingPhotos() {
  const { set, photos } = await readExpected();
  return {
    set,
    photos: photos.map((e): AiTestPhoto => ({
      file: e.file,
      expected: expectedText(e),
      result: 'pending',
    })),
  };
}

/**
 * Runs `photos` one by one in English (ADR-0019), filling each in place; shared by check-model
 * and the admin test. Ends early on abort or a fatal provider error, returned as the reason;
 * the photos not reached stay 'pending'. A provider outage says nothing about the model: such a
 * photo gets up to two more tries, `ms` is the last one's (ADR-0089 §3).
 */
export async function testPhotos(
  model: AiModel,
  photos: AiTestPhoto[],
  opts: {
    apiKey?: string;
    signal?: AbortSignal;
    onUsage?: (u: { inputTokens: number; outputTokens: number }) => void;
    onPhoto?: () => void;
    /** A recognized photo's questions before and after `sanitizeQuestions` (OCT-1198). */
    onQuestions?: (
      file: string,
      stats: QuestionStats,
      kept: AiQuestion[],
      whole: WholeQuestion[],
    ) => void;
    /** The dishes of a recognized photo, on edible grams like the app shows them. */
    onDishes?: (file: string, dishes: RecognizedDish[]) => void;
  } = {},
): Promise<AiTestStopReason | undefined> {
  const expected = (await readExpected()).photos;
  for (const [i, photo] of photos.entries()) {
    const exp = expected.find((e) => e.file === photo.file)!;
    const jpeg = await readFile(new URL(exp.file, TEST_PHOTOS_DIR));
    let fatal: AiTestStopReason | undefined;
    for (let retries = 0; ; retries++) {
      if (opts.signal?.aborted) return 'user';
      const started = Date.now();
      try {
        if ('mode' in exp) {
          photos[i] = {
            ...photo,
            ...(await testIngredients(model, exp, jpeg, {
              signal: opts.signal,
              onUsage: opts.onUsage,
            })),
          };
        } else {
          const stats = newQuestionStats();
          const answer = await recognizeMeal(
            { model },
            jpeg,
            'en',
            opts.signal,
            opts.onUsage,
            [],
            [],
            'diet' in exp ? exp.diet : undefined,
            [],
            stats,
          );
          opts.onQuestions?.(
            exp.file,
            stats,
            answer.questions,
            answer.wholeQuestions ?? [],
          );
          // Scored on edible grams like the app shows them; never the user's own shares (ADR-0039 §6).
          const got = applyEdible(answer, () => new Map(), 'en');
          opts.onDishes?.(exp.file, got.dishes);
          const checked = checkPhoto(exp, got);
          const based = {
            ...got,
            dishes: withBase(got.dishes, answer.dishes, foodIndex(), 'en'),
          };
          photos[i] = {
            ...photo,
            ...checked,
            ...checkBase(exp, based, checked.result),
            questions: got.questions.length + (got.wholeQuestions?.length ?? 0),
          };
        }
      } catch (err) {
        if (opts.signal?.aborted) return 'user';
        let result: string;
        if (err instanceof ApiError) {
          result = err.code;
          fatal = fatalReason(err.cause);
        } else
          result = redactSecrets(String((err as Error)?.message), opts.apiKey);
        photos[i] = { ...photo, result: `error ${result}` };
      }
      photos[i]!.ms = Date.now() - started;
      if (
        fatal ||
        photos[i]!.result !== 'error ai_unavailable' ||
        retries === MAX_RETRIES
      )
        break;
      // Pending again: a stop during the pause leaves the photo not run.
      photos[i] = photo;
      await pause(RETRY_PAUSE_MS, opts.signal);
    }
    opts.onPhoto?.();
    if (fatal) return fatal;
  }
  return undefined;
}

type TestOptions = NonNullable<Parameters<typeof testPhotos>[2]>;

/** The report cases, then the check-in ones (ADR-0058 §6), none run yet; a case's id goes in `file` (ADR-0059 §5). */
async function pendingReports() {
  const files = [
    ...(await readReportCases()).map((c) => c.name),
    ...(await readCheckinCases()).map((c) => CHECKIN_ROW + c.name),
  ];
  return {
    set: REPORT_CASES_SET,
    photos: files.map((file): AiTestPhoto => ({
      file,
      expected: '',
      result: 'pending',
    })),
  };
}

/** Runs the report cases like check-report, filling `rows` in place; stops as testPhotos does. */
export async function testReports(
  model: AiModel,
  rows: AiTestPhoto[],
  opts: TestOptions = {},
): Promise<AiTestStopReason | undefined> {
  const cases = await readReportCases();
  const checkins = await readCheckinCases();
  for (const [i, row] of rows.entries()) {
    if (opts.signal?.aborted) return 'user';
    const started = Date.now();
    let fatal: AiTestStopReason | undefined;
    try {
      const { problems, answer } = row.file.startsWith(CHECKIN_ROW)
        ? await testCheckinCase(
            model,
            checkins.find((c) => CHECKIN_ROW + c.name === row.file)!,
            opts,
          )
        : await testReportCase(
            model,
            cases.find((c) => c.name === row.file)!,
            opts,
          );
      rows[i] = {
        ...row,
        result: problems.join('; ') || 'ok',
        problems,
        ...(answer && { answer }),
      };
    } catch (err) {
      if (opts.signal?.aborted) return 'user';
      fatal = fatalReason(err);
      const result =
        fatal ?? redactSecrets(String((err as Error)?.message), opts.apiKey);
      rows[i] = { ...row, result: `error ${result}` };
    }
    rows[i]!.ms = Date.now() - started;
    opts.onPhoto?.();
    if (fatal) return fatal;
  }
  return undefined;
}

/** USD per 1M tokens of an OpenRouter model, or null when the list does not say. */
async function priceOf(settings: AiSettings) {
  if (settings.provider !== 'openrouter') return null;
  try {
    const models = await listModels(settings);
    return models.find((m) => m.id === settings.model)?.price ?? null;
  } catch {
    return null;
  }
}

/**
 * The background model test (ADR-0019 §3): one run at a time, 10 starts an hour, rows in
 * ai_test_runs. A run left `running` by a restart becomes `interrupted` here (E-9).
 */
export function createModelTestRunner(db: Database) {
  db.prepare(
    "UPDATE ai_test_runs SET status = 'interrupted' WHERE status = 'running'",
  ).run();
  let current: { id: number; abort: AbortController } | null = null;
  // shortcut: in memory, a restart resets the hourly limit; ADR-0019 accepts it.
  let starts: number[] = [];

  return {
    runningId: () => current?.id ?? null,

    stop(id: number) {
      if (current?.id === id) current.abort.abort();
    },

    /**
     * Throws 409 ai_test_running or 429 too_many_attempts; returns the new run id at once. A report
     * run checks `settings.model`, the caller's `reportModel ?? model` (ADR-0059 §5).
     */
    async start(
      settings: AiSettings,
      model: AiModel,
      kind: AiTestKind = 'photos',
    ) {
      const report = kind === 'report';
      // The only await, before the checks: from them to `current = ...` nothing yields, so two starts can't race.
      const { set, photos } = await (report
        ? pendingReports()
        : pendingPhotos());
      // Before the limit: a refused start spends no attempt.
      if (current)
        throw new ApiError(409, 'ai_test_running', { id: current.id });
      const now = Date.now();
      starts = starts.filter((t) => t > now - HOUR_MS);
      if (starts.length >= RUNS_PER_HOUR)
        throw new ApiError(429, 'too_many_attempts', {
          retryAfterSec: Math.ceil((starts[0]! + HOUR_MS - now) / 1000),
        });
      starts.push(now);

      const id = Number(
        db
          .prepare(
            `INSERT INTO ai_test_runs (kind, provider, model, status, app_version, prompt_version, test_set, started_at, photos)
             VALUES (?, ?, ?, 'running', ?, ?, ?, ?, ?)`,
          )
          .run(
            kind,
            settings.provider,
            settings.model,
            appVersion,
            report ? REPORT_PROMPT_VERSION : RECOGNIZE_PROMPT_VERSION,
            set,
            now,
            JSON.stringify(photos),
          ).lastInsertRowid,
      );
      db.prepare(
        'DELETE FROM ai_test_runs WHERE id NOT IN (SELECT id FROM ai_test_runs ORDER BY id DESC LIMIT ?)',
      ).run(KEEP_RUNS);
      const abort = new AbortController();
      current = { id, abort };

      const tokens = { inputTokens: 0, outputTokens: 0 };
      let price: Awaited<ReturnType<typeof priceOf>> = null;
      const save = (extra = '', params: Record<string, unknown> = {}) =>
        db
          .prepare(
            `UPDATE ai_test_runs SET photos = @photos, input_tokens = @in, output_tokens = @out,
             cost_usd = @cost${extra} WHERE id = @id`,
          )
          .run({
            id,
            photos: JSON.stringify(photos),
            in: tokens.inputTokens,
            out: tokens.outputTokens,
            cost:
              price &&
              (tokens.inputTokens * price.inputPerMTok +
                tokens.outputTokens * price.outputPerMTok) /
                1e6,
            ...params,
          });

      void (async () => {
        let reason: AiTestStopReason | undefined | null = null;
        try {
          price = await priceOf(settings);
          reason = await (report ? testReports : testPhotos)(model, photos, {
            apiKey: settings.apiKey,
            signal: abort.signal,
            onUsage: (u) => {
              tokens.inputTokens += u.inputTokens;
              tokens.outputTokens += u.outputTokens;
            },
            onPhoto: () => save(),
          });
        } catch (err) {
          console.error(`[error] model test ${id}:`, err);
        } finally {
          for (const p of photos)
            if (p.result === 'pending') p.result = 'not_run';
          save(
            ', status = @status, stop_reason = @reason, finished_at = @now',
            {
              status: reason === undefined ? 'done' : 'stopped',
              reason: reason ?? null,
              now: Date.now(),
            },
          );
          current = null;
        }
      })();
      return id;
    },
  };
}
