import type { Database } from 'better-sqlite3';
import { Hono } from 'hono';
import {
  ACTIVITY_BASELINE_DAYS,
  addDays,
  checkinActivity,
  checkinExplainRequestSchema,
  checkinFingerprint,
  checkinInput,
  effectiveNorm,
  periodDays,
  weekCheckin,
  weekOf,
  CHECKIN_EXPLAIN_WEEK_LIMIT,
  EXPENDITURE_RULES,
  wholeMeals,
  type CheckinExplanation,
  type Weighing,
} from '@oct/shared';
import type { RouteDeps } from '../app.js';
import { checkinExplain } from '../ai/checkin.js';
import { userAi } from '../ai/consents.js';
import { requireUser, type AuthEnv } from '../auth/session.js';
import { readEnergyDays } from '../energy/read.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { readMeals } from '../meals/read.js';
import { readProfile } from '../profile/norm.js';
import { userTimeZone } from '../profile/routes.js';
import { bumpRev } from '../sync/rev.js';

/** The user's check-in explanation row (ADR-0058 §1), or null before the first request. */
export function readExplanation(
  db: Database,
  userId: number,
): CheckinExplanation | null {
  const row = db
    .prepare(
      `SELECT week, status, error, text, fingerprint, locale, use_profile AS useProfile, use_activity AS useActivity,
       provider, model, calls, created_at AS createdAt, updated_at AS updatedAt
       FROM checkin_explanations WHERE user_id = ?`,
    )
    .get(userId) as
    | (Omit<CheckinExplanation, 'text' | 'useProfile' | 'useActivity'> & {
        text: string | null;
        useProfile: 0 | 1;
        useActivity: 0 | 1;
      })
    | undefined;
  return row
    ? {
        ...row,
        text: row.text === null ? null : JSON.parse(row.text),
        useProfile: row.useProfile === 1,
        useActivity: row.useActivity === 1,
      }
    : null;
}

/**
 * The past week's check-in as the client builds it (ADR-0058 §3), from the database:
 * `loadDays` of meals and drinks, the weighings, the week's activity
 * with the 28 days before it, the profile and the check-in settings. Null under 18 (E-7).
 */
export function serverCheckin(db: Database, userId: number, today: string) {
  const from = addDays(today, -EXPENDITURE_RULES.loadDays);
  const meals = readMeals(db, userId, from, today);
  const drinks = db
    .prepare(
      'SELECT date, kcal, protein_g AS proteinG, fat_g AS fatG, carbs_g AS carbsG FROM drink_entries WHERE user_id = ? AND date BETWEEN ? AND ? AND deleted = 0',
    )
    .all(userId, from, today) as {
    date: string;
    kcal: number;
    proteinG: number;
    fatG: number;
    carbsG: number;
  }[];
  const weighings = db
    .prepare(
      'SELECT date, weight_kg AS weightKg FROM weighings WHERE user_id = ? AND weight_kg IS NOT NULL ORDER BY date',
    )
    .all(userId) as Weighing[];
  const { profile, manual } = readProfile(db, userId);
  const norm = effectiveNorm(profile, manual, today);
  const week = weekOf(addDays(today, -7));
  const energy = readEnergyDays(
    db,
    userId,
    addDays(week.from, -ACTIVITY_BASELINE_DAYS),
    week.to,
  );
  const { reportActivity, ...s } = db
    .prepare(
      `SELECT norm_suggest_enabled AS normSuggestEnabled, norm_snoozed_until AS normSnoozedUntil,
       checkin_seen_week AS checkinSeenWeek, goal_kept_at_kg AS goalKeptAtKg,
       report_activity AS reportActivity FROM users WHERE id = ?`,
    )
    .get(userId) as {
    normSuggestEnabled: 0 | 1 | null;
    normSnoozedUntil: string | null;
    checkinSeenWeek: string | null;
    goalKeptAtKg: number | null;
    reportActivity: 0 | 1;
  };
  const checkin = weekCheckin({
    days: periodDays(meals, from, today, drinks),
    weighings,
    energy,
    profile,
    norm,
    settings: {
      ...s,
      normSuggestEnabled:
        s.normSuggestEnabled === null ? null : s.normSuggestEnabled === 1,
      adaptiveAt: manual?.adaptiveAt,
    },
    today,
  });
  return {
    checkin,
    meals,
    profile,
    norm,
    energy,
    reportActivity: reportActivity === 1,
  };
}

/** Explanations still pending at startup lost their call with the old process (ADR-0030 §3). */
export const failPendingCheckins = (db: Database) =>
  db.transaction(() => {
    db.prepare(
      "UPDATE users SET sync_rev = sync_rev + 1 WHERE id IN (SELECT user_id FROM checkin_explanations WHERE status = 'pending')",
    ).run();
    db.prepare(
      "UPDATE checkin_explanations SET status = 'failed', error = 'ai_unavailable', updated_at = ?, rev = (SELECT sync_rev FROM users WHERE id = user_id) WHERE status = 'pending'",
    ).run(Date.now());
  })();

/** `GET` and `POST /api/checkin/explanation` (ADR-0058 §2): the client polls GET while the row is pending. */
export const checkinRoutes = ({ db, ai, running }: RouteDeps) => {
  /** Writes the row in a transaction with the user's sync counter. */
  const write = (userId: number, sql: string, ...args: unknown[]) =>
    db.transaction(() =>
      db.prepare(sql).run(bumpRev(db, userId), Date.now(), ...args, userId),
    )();

  return new Hono<AuthEnv>()
    .get('/checkin/explanation', requireUser, (c) =>
      c.json(readExplanation(db, c.var.user.id)),
    )
    .post(
      '/checkin/explanation',
      requireUser,
      validate('json', checkinExplainRequestSchema),
      async (c) => {
        const userId = c.var.user.id;
        const { week, today, useProfile, locale, refresh } =
          c.req.valid('json');
        const server = new Date().toLocaleDateString('sv', {
          timeZone: userTimeZone(db, userId),
        });
        if (
          today < addDays(server, -1) ||
          today > addDays(server, 1) ||
          week !== weekOf(addDays(today, -7)).from
        )
          throw new ApiError(422, 'invalid_period');
        // Idempotent per week: a second device or tab gets the same row, no new call (E-10).
        const existing = () => {
          const row = readExplanation(db, userId);
          return row?.week === week && (row.status === 'pending' || !refresh)
            ? row
            : null;
        };
        const known = existing();
        if (known) return c.json(known, 202);

        const { checkin, meals, profile, norm, energy, reportActivity } =
          serverCheckin(db, userId, today);
        if (!checkin || !norm || checkin.week.daysWithMeals < 3)
          throw new ApiError(422, 'checkin_too_few_days');
        const resolved = await userAi(c, db, ai, { report: true });
        // A request racing this one may have started the call while userAi awaited.
        const raced = existing();
        if (raced) return c.json(raced, 202);
        const row = readExplanation(db, userId);
        const same = row?.week === week;
        // Only forward: going back to an earlier week would reset `calls` (two weeks are valid near Monday).
        if (row && row.week > week) throw new ApiError(422, 'invalid_period');
        if (running.has(userId))
          throw new ApiError(429, 'too_many_attempts', { retryAfterSec: 5 });
        if (same && row.calls >= CHECKIN_EXPLAIN_WEEK_LIMIT)
          throw new ApiError(429, 'checkin_explain_limit');

        const activity =
          resolved.activityAllowed && reportActivity
            ? checkinActivity(checkin, { energy, profile, today, useProfile })
            : null;
        const input = checkinInput(checkin, {
          meals: wholeMeals(meals),
          profile,
          locale,
          useProfile,
          activity,
        });
        const now = Date.now();
        // What the text is written from; a kept text keeps its own until the new one comes.
        const source = {
          fingerprint: checkinFingerprint(checkin, !!activity),
          locale,
          useProfile: Number(useProfile),
          useActivity: Number(!!activity),
        };
        // A new week overwrites the row: no text, no answerer, `calls = 0` (ADR-0058 §1).
        db.transaction(() =>
          db
            .prepare(
              `INSERT INTO checkin_explanations (user_id, week, status, fingerprint, locale, use_profile, use_activity, calls, created_at, updated_at, rev)
               VALUES (@userId, @week, 'pending', @fingerprint, @locale, @useProfile, @useActivity, 0, @now, @now, @rev)
               ON CONFLICT (user_id) DO UPDATE SET
                 text = CASE WHEN week = excluded.week THEN text END,
                 provider = CASE WHEN week = excluded.week THEN provider END,
                 model = CASE WHEN week = excluded.week THEN model END,
                 calls = CASE WHEN week = excluded.week THEN calls ELSE 0 END,
                 created_at = CASE WHEN week = excluded.week THEN created_at ELSE excluded.created_at END,
                 week = excluded.week, status = 'pending', error = NULL,
                 fingerprint = CASE WHEN week = excluded.week AND text IS NOT NULL THEN fingerprint ELSE excluded.fingerprint END,
                 locale = CASE WHEN week = excluded.week AND text IS NOT NULL THEN locale ELSE excluded.locale END,
                 use_profile = CASE WHEN week = excluded.week AND text IS NOT NULL THEN use_profile ELSE excluded.use_profile END,
                 use_activity = CASE WHEN week = excluded.week AND text IS NOT NULL THEN use_activity ELSE excluded.use_activity END,
                 updated_at = excluded.updated_at, rev = excluded.rev`,
            )
            .run({
              userId,
              week,
              ...source,
              now,
              rev: bumpRev(db, userId),
            }),
        )();

        // Not bound to the request (ADR-0007): the client polls GET. A row of another week by now drops the answer.
        running.add(userId);
        const pending = `WHERE week = ? AND status = 'pending' AND user_id = ?`;
        void (async () => {
          // Counted when the provider is asked, so a refused request costs nothing (ADR-0058 §5).
          write(
            userId,
            `UPDATE checkin_explanations SET calls = calls + 1, rev = ?, updated_at = ? ${pending}`,
            week,
          );
          return checkinExplain(resolved.call, input);
        })()
          .then(
            (text) => {
              // The model that answered: the report model or the fallback (ADR-0052).
              const by = resolved.answeredBy();
              write(
                userId,
                `UPDATE checkin_explanations SET status = 'ready', error = NULL, rev = ?, updated_at = ?, text = ?, provider = ?, model = ?,
                 fingerprint = ?, locale = ?, use_profile = ?, use_activity = ? ${pending}`,
                JSON.stringify(text),
                by.provider,
                by.model,
                source.fingerprint,
                source.locale,
                source.useProfile,
                source.useActivity,
                week,
              );
            },
            (err: unknown) => {
              const code =
                err instanceof ApiError ? err.code : 'ai_unavailable';
              write(
                userId,
                // The provider's limit gives the call back (ADR-0077).
                `UPDATE checkin_explanations SET status = 'failed', rev = ?, updated_at = ?, error = ?, calls = MAX(calls - ?, 0) ${pending}`,
                code,
                Number(code === 'ai_quota_exceeded'),
                week,
              );
            },
          )
          .catch((err: unknown) =>
            console.error(`[checkin] ${(err as Error).message}`),
          )
          .finally(() => running.delete(userId));
        return c.json(readExplanation(db, userId), 202);
      },
    );
};
