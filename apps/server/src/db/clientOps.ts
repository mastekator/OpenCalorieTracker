import type { Database } from 'better-sqlite3';
import type { CookRow } from '@oct/shared';

/** A repeat may come this late: as long as the offline queue is expected to hold a request. */
export const CLIENT_OP_TTL_MS = 30 * 86_400_000;

/** What the request `clientId` answered the first time, or undefined (ADR-0075 §4). */
export function readOp<T>(db: Database, userId: number, clientId: string) {
  const result = db
    .prepare(
      'SELECT result FROM client_ops WHERE user_id = ? AND client_id = ?',
    )
    .pluck()
    .get(userId, clientId) as string | undefined;
  return result === undefined ? undefined : (JSON.parse(result) as T);
}

/** Call in the transaction of the action, after `readOp` found nothing in it; ids and amounts, no names. */
export const saveOp = (
  db: Database,
  userId: number,
  clientId: string,
  result: Record<string, number | number[] | CookRow[]>,
) =>
  db
    .prepare(
      'INSERT INTO client_ops (user_id, client_id, result, created_at) VALUES (?, ?, ?, ?)',
    )
    .run(userId, clientId, JSON.stringify(result), Date.now());

/** Run by the hourly sweep. */
export const sweepClientOps = (db: Database, now: number) =>
  db
    .prepare('DELETE FROM client_ops WHERE created_at < ?')
    .run(now - CLIENT_OP_TTL_MS);
