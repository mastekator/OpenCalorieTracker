// Runs the test photos through recognizeMeal with the provider from env (ADR-0007, ADR-0019). Manual, not in CI.
import {
  reportMarkdown,
  type ModelTestRun,
} from '../src/ai/model-test/format.js';
import {
  baseSummary,
  fiberSummary,
  groupsText,
  questionSummary,
  readExpected,
  weightCheck,
} from '../src/ai/model-test/compare.js';
import { pendingPhotos, testPhotos } from '../src/ai/model-test/runner.js';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { MICRO_KEYS } from '@oct/shared';
import {
  checkPackageLabel,
  readPackageLabelCases,
  TEST_PACKAGE_LABELS_DIR,
} from '../src/ai/model-test/label-cases.js';
import { readLabel, RECOGNIZE_PROMPT_VERSION } from '../src/ai/recognize.js';
import { appVersion } from '../src/version.js';
import { fail, modelFromEnv } from './model-from-env.js';

const { model, settings } = await modelFromEnv('check-model');

// Free keys allow about 15 requests a minute: unpaced, a full run ends early with a 429.
const PAUSE_MS = 6000;

const { set, photos } = await pendingPhotos();
const expected = (await readExpected()).photos;
const run: ModelTestRun = {
  // The settings id, never the base URL.
  provider: settings.provider,
  model: model.modelId,
  appVersion,
  promptVersion: RECOGNIZE_PROMPT_VERSION,
  testSet: set,
  startedAt: Date.now(),
  photos,
};
const tokens = { inputTokens: 0, outputTokens: 0 };
const asked: {
  file: string;
  model: number;
  kept: number;
  drop: string;
  options: string;
}[] = [];
const weights: ({
  file: string;
  rows: number;
  groups: string;
} & ReturnType<typeof weightCheck>)[] = [];
const fiber: Parameters<typeof fiberSummary>[0] = [];
const opts: Parameters<typeof testPhotos>[2] = {
  apiKey: settings.apiKey,
  onQuestions: (file, stats, kept, whole) =>
    asked.push({
      file,
      model: stats.raw,
      kept: kept.length + whole.length,
      drop: Object.entries(stats.drop)
        .map(([code, n]) => `${code}:${n}`)
        .join(', '),
      // The dish index, then every option: shows double counting and extra questions (OCT-1236).
      options: [
        ...whole.map(
          (q) => `what plate: ${q.options.map((o) => o.name).join(' / ')}`,
        ),
        ...kept.map(
          (q) =>
            `${q.what ? 'what' : 'other'} #${q.dish}: ${q.options.map((o) => `${o.name} ${o.kcal}`).join(' / ')}`,
        ),
      ].join('; '),
    }),
  onDishes: (file, dishes) => {
    fiber.push({ file, fiber: dishes.map((d) => d.fiberG ?? undefined) });
    const exp = expected.find((e) => e.file === file);
    weights.push({
      file,
      rows: dishes.length,
      ...weightCheck(exp, dishes),
      groups: groupsText(exp, dishes),
    });
  },
  onUsage: (u) => {
    tokens.inputTokens += u.inputTokens;
    tokens.outputTokens += u.outputTokens;
  },
};
let stopped: Awaited<ReturnType<typeof testPhotos>>;
for (const [i, photo] of run.photos.entries()) {
  // A provider outage says nothing about the model: up to two more tries for that photo.
  for (let attempt = 0; attempt < 3; attempt++) {
    const one = [photo];
    stopped = await testPhotos(model, one, opts);
    run.photos[i] = one[0]!;
    await sleep(PAUSE_MS);
    if (one[0]!.result !== 'error ai_unavailable') break;
  }
  if (stopped) break;
}
for (const p of run.photos) if (p.result === 'pending') p.result = 'not_run';

// The same reasons as `result` on the admin screen; `misses` are its codes.
console.table(run.photos, [
  'file',
  'expected',
  'got',
  'kcal',
  'levels',
  'ms',
  'result',
  'devPct',
  'devBasePct',
  'baseResult',
]);
// Questions: x/y makes a lost «What is it?» visible as a drop (ADR-0062 §5).
console.log(
  `\n${reportMarkdown({ ...run, ...tokens }, questionSummary(run.photos, expected))}`,
);
// Not in the report or MODELS.md: those stay on the model's own numbers (ADR-0056 §4).
const b = baseSummary(run.photos, expected);
console.log(
  `\nBase (AC-9.3): ${b.simple} simple photos; median |kcal off ref| ${b.medianDevPct ?? '—'}% without base, ${b.medianDevBasePct ?? '—'}% with; ${b.autoBase - b.wrongBase} right and ${b.wrongBase} wrong auto hints; ${b.brokenByBase} photos failed by the base`,
);
// Not in the report or MODELS.md either; the pass count ignores it (OCT-1225).
console.log(`\n${fiberSummary(fiber)}`);
// Rows, total weight and dishes with parts per photo: a split or overweighed dish shows here; the pass count
// ignores it (OCT-1411, ADR-0084 §11). Weighed photos also get the real weight and the deviation (OCT-901).
console.table(
  weights.map((w) => ({
    ...w,
    base: run.photos.find((p) => p.file === w.file)?.base?.foodId,
  })),
);
// AI questions: from the model → after sanitizeQuestions, with drop codes (OCT-1198).
console.table(asked);
// Printed micronutrients on package labels (ADR-0064 §1); not in the report or MODELS.md.
const labels = [];
const labelTokens = { inputTokens: 0, outputTokens: 0 };
for (const c of await readPackageLabelCases()) {
  const jpeg = await readFile(new URL(c.photo, TEST_PACKAGE_LABELS_DIR));
  const started = Date.now();
  let row;
  try {
    const dish = (
      await readLabel({ model }, jpeg, 'en', null, undefined, (u) => {
        labelTokens.inputTokens += u.inputTokens;
        labelTokens.outputTokens += u.outputTokens;
      })
    ).dishes[0];
    const m = dish?.micros;
    row = {
      grams: dish?.grams,
      per100: MICRO_KEYS.flatMap((k) =>
        m?.[k] === undefined
          ? []
          : `${k} ${+((m[k] / dish!.grams) * 100).toFixed(2)}`,
      ).join(', '),
      result: checkPackageLabel(c, dish) ?? 'ok',
    };
  } catch (err) {
    row = { result: `error ${(err as { code?: string }).code ?? err}` };
  }
  labels.push({ case: c.name, ...row, ms: Date.now() - started });
  await sleep(PAUSE_MS);
}
console.table(labels);
console.log(
  `\nPackage labels: ${labels.filter((r) => r.result === 'ok').length}/${labels.length} ok; tokens (not in the report above): ${labelTokens.inputTokens} in, ${labelTokens.outputTokens} out`,
);
if (stopped || run.photos.every((p) => p.result.startsWith('error')))
  fail(
    'check-model',
    `${stopped ? `stopped early (${stopped})` : 'every photo failed'}; check the model name, key and base URL.`,
  );
