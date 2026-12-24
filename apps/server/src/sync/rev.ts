import type { Database } from 'better-sqlite3';

/** Next value of the user's sync counter (ADR-0011 §3); call inside the change's transaction. */
export const bumpRev = (db: Database, userId: number) =>
  (
    db
      .prepare(
        'UPDATE users SET sync_rev = sync_rev + 1 WHERE id = ? RETURNING sync_rev',
      )
      .get(userId) as { sync_rev: number }
  ).sync_rev;

/** The user's list of people changed: the next sync sends it whole (ADR-0072 §4). */
export const bumpPeople = (db: Database, userId: number) =>
  db
    .prepare('UPDATE users SET people_rev = ? WHERE id = ?')
    .run(bumpRev(db, userId), userId);

/** `rev` and `fridge_rev` of a fridge item being written, in this order; call inside the change's transaction. */
export const bumpFridge = (db: Database, userId: number) =>
  [
    bumpRev(db, userId),
    db
      .prepare(
        'UPDATE users SET fridge_rev = fridge_rev + 1 WHERE id = ? RETURNING fridge_rev',
      )
      .pluck()
      .get(userId) as number,
  ] as const;
