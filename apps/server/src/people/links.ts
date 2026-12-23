import type { Database } from 'better-sqlite3';
import type { Person } from '@oct/shared';
import { bumpRev } from '../sync/rev.js';

const SHARE_COLUMNS = { dishes: 'share_dishes' } as const;

/** The only check of a right to see or send (ADR-0072 §1); call it in the action's transaction. */
export const sharesWith = (
  db: Database,
  ownerId: number,
  viewerId: number,
  kind: keyof typeof SHARE_COLUMNS,
) =>
  db
    .prepare(
      `SELECT ${SHARE_COLUMNS[kind]} FROM people WHERE user_id = ? AND person_id = ?`,
    )
    .pluck()
    .get(ownerId, viewerId) === 1;

/** The user's list of people changed: the next sync sends it whole (ADR-0072 §4). */
export const bumpPeople = (db: Database, userId: number) =>
  db
    .prepare('UPDATE users SET people_rev = ? WHERE id = ?')
    .run(bumpRev(db, userId), userId);

export const linkedIds = (db: Database, userId: number) =>
  db
    .prepare('SELECT person_id FROM people WHERE user_id = ?')
    .pluck()
    .all(userId) as number[];

export function readPeople(db: Database, userId: number): Person[] {
  const rows = db
    .prepare(
      `SELECT mine.id, u.name, mine.share_dishes AS dishes, theirs.share_dishes AS theirDishes,
         mine.last_shared_at AS lastSharedAt
       FROM people mine
       JOIN people theirs ON theirs.user_id = mine.person_id AND theirs.person_id = mine.user_id
       JOIN users u ON u.id = mine.person_id
       WHERE mine.user_id = ? ORDER BY mine.id`,
    )
    .all(userId) as {
    id: number;
    name: string;
    dishes: 0 | 1;
    theirDishes: 0 | 1;
    lastSharedAt: number | null;
  }[];
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    shares: { dishes: r.dishes === 1 },
    sharesWithMe: { dishes: r.theirDishes === 1 },
    lastSharedAt:
      r.lastSharedAt === null ? null : new Date(r.lastSharedAt).toISOString(),
  }));
}

/** Removes both sides of a link; call inside a transaction. */
export function removeLink(db: Database, userId: number, personId: number) {
  db.prepare(
    `DELETE FROM people
     WHERE (user_id = @userId AND person_id = @personId)
        OR (user_id = @personId AND person_id = @userId)`,
  ).run({ userId, personId });
  bumpPeople(db, userId);
  bumpPeople(db, personId);
}

/** Before a user is deleted, in the same transaction: the cascade alone tells the others nothing. */
export function leavePeople(db: Database, userId: number) {
  for (const personId of linkedIds(db, userId))
    removeLink(db, userId, personId);
}
