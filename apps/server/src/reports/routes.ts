import { createHash } from 'node:crypto';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  ACTIVITY_BASELINE_DAYS,
  activityForAi,
  addDays,
  ageYears,
  buildReport,
  daysBetween,
  effectiveNorm,
  isLowIntake,
  reportPlan,
  wholeMeals,
  withoutFalsePace,
  REPORT_DAILY_LIMIT,
  REPORT_MAX_DAYS,
  REPORT_MIN_DAYS,
  reportRegenerateSchema,
  reportRequestSchema,
  type ErrorCode,
  type Locale,
  type ReportCreated,
  type ReportData,
  type ReportInput,
  type ReportListItem,
  type ReportResponse,
  type ReportStatus,
  type Weighing,
} from '@oct/shared';
import type { Database } from 'better-sqlite3';
import type { RouteDeps } from '../app.js';
import { userAi } from '../ai/consents.js';
import {
  periodReview,
  type ReviewMeal,
  type ReviewOptions,
} from '../ai/report.js';
import { requireUser, type AuthEnv } from '../auth/session.js';
import { readDrinkEntries } from '../drinks/routes.js';
import { readEnergyDays } from '../energy/read.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { readMeals } from '../meals/read.js';
import { readProfile } from '../profile/norm.js';
import { serverToday, userTimeZone } from '../profile/routes.js';

interface ReportRow {
  id: number;
  from_date: string;
  to_date: string;
  use_profile: number;
  status: ReportStatus;
  error: ErrorCode | null;
  data: string;
  text: string | null;
  provider: string | null;
  model: string | null;
  locale: Locale;
  input_hash: string;
  fingerprint: string | null;
  stale: number;
  created_at: number;
  updated_at: number;
}

const idParam = z.object({ id: z.coerce.number().int().positive() });

/** What buildReport reads from the database, and the hash of the part that decides "the diary changed". */
export function reportInput(
  db: Database,
  userId: number,
  from: string,
  to: string,
  today: string,
) {
  const read = wholeMeals(readMeals(db, userId, from, to));
  // Only the fields buildReport reads, in a fixed key order, so the hash is canonical.
  const meals = read.map((m) => ({
    localDate: m.localDate,
    eatenAt: m.eatenAt,
    tzOffsetMin: m.tzOffsetMin,
    mealType: m.mealType,
    kcal: m.kcal,
    proteinG: m.proteinG,
    fatG: m.fatG,
    carbsG: m.carbsG,
    items: m.items.map((i) => ({ name: i.name, grams: i.grams, kcal: i.kcal })),
  }));
  // Water has nothing to add; sorted because the query has no order, so the hash stays canonical.
  const drinks = readDrinkEntries(db, userId, from, to)
    .filter((d) => d.kcal || d.proteinG || d.fatG || d.carbsG)
    .map((d) => ({
      date: d.date,
      kcal: d.kcal,
      proteinG: d.proteinG,
      fatG: d.fatG,
      carbsG: d.carbsG,
    }))
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.kcal - b.kcal ||
        a.proteinG - b.proteinG ||
        a.fatG - b.fatG ||
        a.carbsG - b.carbsG,
    );
  // "Data in the report" (ADR-0059 §2) as it is now: a flag change alone never turns a report stale.
  const flags = db
    .prepare(
      'SELECT report_weight AS useWeight, report_profile AS useProfile, report_body AS useBody, report_activity AS useActivity FROM users WHERE id = ?',
    )
    .get(userId) as {
    useWeight: 0 | 1;
    useProfile: 0 | 1;
    useBody: 0 | 1;
    useActivity: 0 | 1;
  };
  // "Body composition" works only with "Weight" (ADR-0065 §5, E-3.1).
  const useBody = flags.useWeight === 1 && flags.useBody === 1;
  const history = db
    .prepare(
      'SELECT date, weight_kg AS weightKg, body_fat_pct AS bodyFatPct FROM weighings WHERE user_id = ? AND weight_kg IS NOT NULL ORDER BY date',
    )
    .all(userId) as Weighing[];
  // Without "Weight" the weighings are neither in the snapshot nor in the hash. The hash keeps the fat
  // whatever "Body composition" is, so the switch alone never changes it; no key without fat, as before.
  const stored = flags.useWeight
    ? history.map(({ bodyFatPct, ...w }) =>
        bodyFatPct == null ? w : { ...w, bodyFatPct },
      )
    : [];
  const weighings = useBody
    ? stored
    : stored.map(({ date, weightKg }) => ({ date, weightKg }));
  const { profile, manual } = readProfile(db, userId);
  const n = effectiveNorm(profile, manual, today);
  const norm = n && {
    kcal: n.kcal,
    proteinG: n.proteinG,
    fatG: n.fatG,
    carbsG: n.carbsG,
  };
  const updatedAt = db
    .prepare('SELECT updated_at FROM profiles WHERE user_id = ?')
    .pluck()
    .get(userId) as number | undefined;
  // Not in the hash: days that arrive later never turn a report stale (ADR-0079 §3).
  const energy = flags.useActivity
    ? readEnergyDays(db, userId, addDays(from, -ACTIVITY_BASELINE_DAYS), to)
    : null;
  const input: ReportInput = {
    from,
    to,
    today,
    meals,
    drinks,
    weighings,
    norm,
    plan: reportPlan(profile, today),
    profileUpdatedOn:
      updatedAt === undefined
        ? null
        : new Date(updatedAt).toLocaleDateString('sv', {
            timeZone: userTimeZone(db, userId),
          }),
    weight: flags.useWeight === 1,
    body: useBody,
    profile: flags.useProfile === 1,
    // The age, never the birth date (ADR-0059 §3).
    person: {
      sex: profile.sex,
      age: profile.birthDate ? ageYears(profile.birthDate, today) : null,
      heightCm: profile.heightCm,
      weightKg: profile.weightKg,
      activity: profile.activity,
    },
    activity: energy && { energy, profile, norm: n, weighings: history },
  };
  // Only the diary of the period: the norm and plan move with `today` (age, days to the deadline),
  // so hashing them would turn every report stale the next day; "Diary changed" is about the diary (AC-4.3).
  const hash = createHash('sha256')
    .update(
      JSON.stringify({
        meals,
        weighings: stored.filter((w) => w.date <= to),
        // No key without them, so reports made before ADR-0086 stay fresh.
        ...(drinks.length > 0 && { drinks }),
      }),
    )
    .digest('hex');
  return {
    input,
    hash,
    profile,
    // The review also reads the dishes' macros (ADR-0059 §3); kept out of the hash, so old reports stay fresh.
    meals: read.map((m, i) => ({
      ...meals[i]!,
      items: m.items.map((it) => ({
        name: it.name,
        grams: it.grams,
        kcal: it.kcal,
        proteinG: it.proteinG,
        fatG: it.fatG,
        carbsG: it.carbsG,
      })),
    })) satisfies ReviewMeal[],
    weighings,
    useWeight: flags.useWeight === 1,
    useBody,
    useProfile: flags.useProfile === 1,
  };
}

/**
 * The period's fingerprint as SQL: max rev and count of its meals, of its drinks and of the weighings
 * up to `to` (deleted ones included). Any write bumps the user's rev, a meal deletion drops the count, so an
 * unchanged fingerprint means an unchanged hash.
 */
const fingerprintSql = (user: string, from: string, to: string) =>
  `(SELECT COALESCE(MAX(rev), 0) || ':' || COUNT(*) FROM meals WHERE user_id = ${user} AND local_date BETWEEN ${from} AND ${to})
   || '/' || (SELECT COALESCE(MAX(rev), 0) || ':' || COUNT(*) FROM weighings WHERE user_id = ${user} AND date <= ${to})
   || '/' || (SELECT COALESCE(MAX(rev), 0) || ':' || COUNT(*) FROM drink_entries WHERE user_id = ${user} AND date BETWEEN ${from} AND ${to})`;
const ROW_SQL = `SELECT *, ${fingerprintSql('reports.user_id', 'reports.from_date', 'reports.to_date')} AS current_fingerprint FROM reports`;
type CheckedRow = ReportRow & { current_fingerprint: string };

/** "Diary changed": the stored answer while the fingerprint holds, else the hash once (OCT-774). */
const isStale = (db: Database, userId: number, row: CheckedRow) => {
  if (row.fingerprint === row.current_fingerprint) return row.stale === 1;
  const stale =
    reportInput(db, userId, row.from_date, row.to_date, serverToday()).hash !==
    row.input_hash;
  // A write racing this one only leaves an old fingerprint, checked again next time.
  db.prepare('UPDATE reports SET fingerprint = ?, stale = ? WHERE id = ?').run(
    row.current_fingerprint,
    Number(stale),
    row.id,
  );
  return stale;
};

const ownReport = (db: Database, id: number, userId: number) => {
  const row = db
    .prepare(`${ROW_SQL} WHERE id = ? AND user_id = ?`)
    .get(id, userId) as CheckedRow | undefined;
  if (!row) throw new ApiError(404, 'not_found');
  return row;
};

/** The user's reports, newest first, without failed ones (GET /reports and MCP). */
export const listReports = (db: Database, userId: number) =>
  (
    db
      .prepare(
        `${ROW_SQL} WHERE user_id = ? AND status != 'failed' ORDER BY created_at DESC, id DESC`,
      )
      .all(userId) as CheckedRow[]
  ).map((r): ReportListItem => ({
    id: r.id,
    from: r.from_date,
    to: r.to_date,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    averageKcal:
      (JSON.parse(r.data) as ReportData).summary.average?.kcal ?? null,
    status: r.status,
    stale: isStale(db, userId, r),
  }));

/** One report of the user; another's or a missing one is 404 `not_found`. */
export const readReport = (
  db: Database,
  userId: number,
  id: number,
): ReportResponse => {
  const r = ownReport(db, id, userId);
  return {
    id: r.id,
    from: r.from_date,
    to: r.to_date,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    useProfile: r.use_profile === 1,
    status: r.status,
    error: r.error,
    data: withoutFalsePace(JSON.parse(r.data) as ReportData),
    text: r.text === null ? null : JSON.parse(r.text),
    provider: r.provider,
    model: r.model,
    stale: isStale(db, userId, r),
  };
};

/** A failed regeneration keeps the last text it replaced (OCT-769). */
const FAIL_SET =
  "status = CASE WHEN text IS NULL THEN 'failed' ELSE 'ready' END";

/** Reports still pending at startup lost their call with the old process (ADR-0030 §3). */
export const failPendingReports = (db: Database) =>
  db
    .prepare(
      `UPDATE reports SET ${FAIL_SET}, error = 'ai_unavailable', updated_at = ? WHERE status = 'pending'`,
    )
    .run(Date.now());

/** The user's period reports (ADR-0030 §2–3); never in sync, never shown to the admin. */
export function reportRoutes({ db, ai, running }: RouteDeps) {
  const usedToday = (userId: number) =>
    (db
      .prepare('SELECT count FROM report_usage WHERE user_id = ? AND date = ?')
      .pluck()
      .get(userId, serverToday()) as number | undefined) ?? 0;

  /** The checks of ADR-0030 §3 in their order; the snapshot to store on success. */
  const check = (userId: number, from: string, to: string, today: string) => {
    const length = daysBetween(from, to) + 1;
    const server = serverToday();
    if (
      length < REPORT_MIN_DAYS ||
      length > REPORT_MAX_DAYS ||
      to > today ||
      // The device day may differ from the server's by the time zone, not more.
      today < addDays(server, -1) ||
      today > addDays(server, 1)
    )
      throw new ApiError(422, 'invalid_period');
    const { input, hash, ...rest } = reportInput(db, userId, from, to, today);
    const fingerprint = db
      .prepare(`SELECT ${fingerprintSql('@userId', '@from', '@to')}`)
      .pluck()
      .get({ userId, from, to }) as string;
    const data = buildReport(input);
    if (data.summary.daysWithMeals < REPORT_MIN_DAYS)
      throw new ApiError(422, 'report_too_few_days');
    // A safety flag: by the server's profile even when it is not sent to the provider (AC-3.5).
    data.lowIntake = isLowIntake(data.summary.average, rest.profile.sex);
    // What the provider would get; `generate` decides whether it may.
    const activity = activityForAi(data.activity, {
      energy: input.activity?.energy ?? [],
      from,
      to,
      today,
      lowIntake: data.lowIntake,
      withWeight: rest.useWeight,
    });
    return { data, hash, fingerprint, ...rest, activity };
  };

  const ensureFree = (userId: number) => {
    if (running.has(userId))
      throw new ApiError(429, 'too_many_attempts', { retryAfterSec: 5 });
    if (usedToday(userId) >= REPORT_DAILY_LIMIT)
      throw new ApiError(429, 'report_limit_reached');
  };

  /** The call of a pending report, so deleting it stops the call and frees the user. */
  const controllers = new Map<number, AbortController>();

  /** Not bound to the request (ADR-0007): the client polls GET /:id. Takes `running`, which the caller checked. */
  const generate = (
    id: number,
    userId: number,
    resolved: Awaited<ReturnType<typeof userAi>>,
    {
      data,
      hash,
      fingerprint,
    }: Pick<ReturnType<typeof check>, 'data' | 'hash' | 'fingerprint'>,
    options: ReviewOptions,
  ) => {
    running.add(userId);
    const ctrl = new AbortController();
    controllers.set(id, ctrl);
    // One decision for the request, the check of the answer and the mark (ADR-0079 §5).
    const activity = resolved.activityAllowed ? options.activity : null;
    const day = serverToday();
    const run = async () => {
      // Counted when the provider is asked, so a refused request costs nothing (AC-4.4).
      db.prepare(
        'INSERT INTO report_usage (user_id, date, count) VALUES (?, ?, 1) ON CONFLICT (user_id, date) DO UPDATE SET count = count + 1',
      ).run(userId, day);
      return periodReview(resolved.call, data, {
        ...options,
        activity,
        signal: ctrl.signal,
      });
    };
    // A deleted or startup-failed report matches no row, so a late answer is dropped.
    // The snapshot lands with the text: until then the old text stays next to its own figures.
    void run()
      .then(
        (text) => {
          // The model that answered: the report model or the fallback (ADR-0059 §5).
          const by = resolved.answeredBy();
          return db
            .prepare(
              "UPDATE reports SET status = 'ready', text = ?, use_activity = ?, data = ?, input_hash = ?, fingerprint = ?, stale = 0, provider = ?, model = ?, error = NULL, updated_at = ? WHERE id = ? AND status = 'pending'",
            )
            .run(
              JSON.stringify(text),
              Number(!!activity),
              JSON.stringify(data),
              hash,
              fingerprint,
              by.provider,
              by.model,
              Date.now(),
              id,
            );
        },
        (err: unknown) => {
          const code = err instanceof ApiError ? err.code : 'ai_unavailable';
          db.transaction(() => {
            db.prepare(
              `UPDATE reports SET ${FAIL_SET}, error = ?, updated_at = ? WHERE id = ? AND status = 'pending'`,
            ).run(code, Date.now(), id);
            // The provider's limit gives the call back, to the day it was counted on (ADR-0077).
            if (code === 'ai_quota_exceeded')
              db.prepare(
                'UPDATE report_usage SET count = MAX(count - 1, 0) WHERE user_id = ? AND date = ?',
              ).run(userId, day);
          })();
        },
      )
      .catch((err: unknown) =>
        console.error(`[reports] ${(err as Error).message}`),
      )
      .finally(() => {
        if (controllers.get(id) === ctrl) controllers.delete(id);
        // DELETE already freed the user; a new run may hold the lock by now.
        if (!ctrl.signal.aborted) running.delete(userId);
      });
  };

  const ownRow = (id: number, userId: number) => ownReport(db, id, userId);

  return new Hono<AuthEnv>()
    .post(
      '/reports',
      requireUser,
      validate('json', reportRequestSchema),
      async (c) => {
        const userId = c.var.user.id;
        const { from, to, today, locale } = c.req.valid('json');
        const { data, hash, fingerprint, ...options } = check(
          userId,
          from,
          to,
          today,
        );
        const resolved = await userAi(c, db, ai, { report: true });
        ensureFree(userId);
        db.prepare(
          "DELETE FROM reports WHERE user_id = ? AND status = 'failed' AND text IS NULL",
        ).run(userId);
        const now = Date.now();
        const id = Number(
          db
            .prepare(
              "INSERT INTO reports (user_id, from_date, to_date, use_profile, status, data, locale, input_hash, fingerprint, created_at, updated_at) VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)",
            )
            .run(
              userId,
              from,
              to,
              Number(options.useProfile),
              JSON.stringify(data),
              locale,
              hash,
              fingerprint,
              now,
              now,
            ).lastInsertRowid,
        );
        generate(
          id,
          userId,
          resolved,
          { data, hash, fingerprint },
          { locale, ...options },
        );
        return c.json({ id } satisfies ReportCreated, 202);
      },
    )
    .get('/reports', requireUser, (c) =>
      c.json({ reports: listReports(db, c.var.user.id) }),
    )
    .get('/reports/:id', requireUser, validate('param', idParam), (c) =>
      c.json(readReport(db, c.var.user.id, c.req.valid('param').id)),
    )
    .post(
      '/reports/:id/regenerate',
      requireUser,
      validate('param', idParam),
      validate('json', reportRegenerateSchema),
      async (c) => {
        const userId = c.var.user.id;
        const r = ownRow(c.req.valid('param').id, userId);
        const { data, hash, fingerprint, ...options } = check(
          userId,
          r.from_date,
          r.to_date,
          c.req.valid('json').today,
        );
        const resolved = await userAi(c, db, ai, { report: true });
        ensureFree(userId);
        db.prepare(
          "UPDATE reports SET status = 'pending', use_profile = ?, error = NULL, updated_at = ? WHERE id = ?",
        ).run(Number(options.useProfile), Date.now(), r.id);
        generate(
          r.id,
          userId,
          resolved,
          { data, hash, fingerprint },
          { locale: r.locale, ...options },
        );
        return c.json({ id: r.id } satisfies ReportCreated, 202);
      },
    )
    .delete('/reports/:id', requireUser, validate('param', idParam), (c) => {
      const { id } = c.req.valid('param');
      const userId = c.var.user.id;
      const { changes } = db
        .prepare('DELETE FROM reports WHERE id = ? AND user_id = ?')
        .run(id, userId);
      const ctrl = changes ? controllers.get(id) : undefined;
      if (ctrl) {
        controllers.delete(id);
        ctrl.abort();
        running.delete(userId);
      }
      return c.body(null, 204);
    });
}
