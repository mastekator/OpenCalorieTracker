import type { Database } from 'better-sqlite3';
import { Hono } from 'hono';
import type { CheckinExplanation } from '@oct/shared';
import type { AppDeps } from '../app.js';
import { requireUser, type AuthEnv } from '../auth/session.js';

/** The user's check-in explanation row (ADR-0058 §1), or null before the first request. */
export function readExplanation(
  db: Database,
  userId: number,
): CheckinExplanation | null {
  const row = db
    .prepare(
      `SELECT week, status, error, text, fingerprint, locale, use_profile AS useProfile,
       provider, model, calls, created_at AS createdAt, updated_at AS updatedAt
       FROM checkin_explanations WHERE user_id = ?`,
    )
    .get(userId) as
    | (Omit<CheckinExplanation, 'text' | 'useProfile'> & {
        text: string | null;
        useProfile: 0 | 1;
      })
    | undefined;
  return row
    ? {
        ...row,
        text: row.text === null ? null : JSON.parse(row.text),
        useProfile: row.useProfile === 1,
      }
    : null;
}

/** `GET /api/checkin/explanation` (ADR-0058 §2): polled while the row is pending. */
export const checkinRoutes = ({ db }: AppDeps) =>
  new Hono<AuthEnv>().get('/checkin/explanation', requireUser, (c) =>
    c.json(readExplanation(db, c.var.user.id)),
  );
