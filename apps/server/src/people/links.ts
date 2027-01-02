import type { Database } from 'better-sqlite3';
import { z } from 'zod';
import type { Person, Who } from '@oct/shared';
import {
  closeSplits,
  forgetRecipient,
  type SplitPhoto,
} from '../splits/close.js';
import { endFridgeAccess } from '../fridge/end.js';
import { endRecipeAccess } from '../recipes/checks.js';
import { ApiError } from '../http/errors.js';
import { bumpPeople, bumpRev } from '../sync/rev.js';

const SHARE_COLUMNS = {
  dishes: 'share_dishes',
  recipes: 'share_recipes',
  fridge: 'share_fridge',
  recipeChecks: 'recipe_checks',
} as const;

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

/** The other side of the user's own link `id`; undefined when it is not theirs. */
export const personOf = (db: Database, userId: number, id: number) =>
  db
    .prepare('SELECT person_id FROM people WHERE id = ? AND user_id = ?')
    .pluck()
    .get(id, userId) as number | undefined;

/**
 * Whose `kind` the user may read through their link `id`. No link and no access answer the same 404;
 * call it in the action's transaction (ADR-0075 §1).
 */
export function ownerOf(
  db: Database,
  userId: number,
  id: number,
  kind: keyof typeof SHARE_COLUMNS,
): number {
  const ownerId = personOf(db, userId, id);
  if (ownerId === undefined || !sharesWith(db, ownerId, userId, kind))
    throw new ApiError(404, 'not_found');
  return ownerId;
}

/** `?person=<link id>` of the fridge routes: another person's fridge; without it — one's own. */
export const personQuery = z.object({
  person: z
    .string()
    .regex(/^\d{1,15}$/)
    .transform(Number)
    .optional(),
});

/**
 * Whose fridge a request is about, first thing in the action's transaction: before a repeated
 * `clientId` too, which would otherwise answer after the access ended (ADR-0075 §4).
 */
export const fridgeOwner = (db: Database, userId: number, person?: number) =>
  person === undefined ? userId : ownerOf(db, userId, person, 'fridge');

/** Whether the user may refer to what is in that person's fridge: it is theirs or open to them. */
export const usesFridge = (db: Database, ownerId: number, userId: number) =>
  ownerId === userId || sharesWith(db, ownerId, userId, 'fridge');

/** Names a user to `viewerId`: a person they are not linked with stays unknown (AC-C.6). */
export function whoFor(db: Database, viewerId: number) {
  const link = db
    .prepare('SELECT id FROM people WHERE user_id = ? AND person_id = ?')
    .pluck();
  return (userId: number | null): Who =>
    userId === viewerId
      ? 'me'
      : ((link.get(viewerId, userId) as number | undefined) ?? null);
}

/** Who was linked first goes first. */
export const linkedIds = (db: Database, userId: number) =>
  db
    .prepare('SELECT person_id FROM people WHERE user_id = ? ORDER BY id')
    .pluck()
    .all(userId) as number[];

export function readPeople(db: Database, userId: number): Person[] {
  const rows = db
    .prepare(
      `SELECT mine.id, u.name, mine.share_dishes AS dishes, theirs.share_dishes AS theirDishes,
         mine.share_recipes AS recipes, theirs.share_recipes AS theirRecipes,
         mine.share_fridge AS fridge, theirs.share_fridge AS theirFridge,
         mine.recipe_checks AS checks, theirs.recipe_checks AS theirChecks,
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
    recipes: 0 | 1;
    theirRecipes: 0 | 1;
    fridge: 0 | 1;
    theirFridge: 0 | 1;
    checks: 0 | 1 | null;
    theirChecks: 0 | 1 | null;
    lastSharedAt: number | null;
  }[];
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    shares: {
      dishes: r.dishes === 1,
      recipes: r.recipes === 1,
      fridge: r.fridge === 1,
      recipeChecks: r.checks === null ? null : r.checks === 1,
    },
    sharesWithMe: {
      dishes: r.theirDishes === 1,
      recipes: r.theirRecipes === 1,
      fridge: r.theirFridge === 1,
      // "Not now" and "not asked" look the same to them.
      recipeChecks: r.theirChecks === 1,
    },
    lastSharedAt:
      r.lastSharedAt === null ? null : new Date(r.lastSharedAt).toISOString(),
  }));
}

/**
 * Removes both sides of a link, ends the fridge and recipe accesses and closes the offers between
 * them; call inside a transaction, then `removeSplitPhotos` with what it returns.
 */
export function removeLink(
  db: Database,
  userId: number,
  personId: number,
): SplitPhoto[] {
  // First: they need the link, and who added what while both accounts are there.
  endFridgeAccess(db, userId, personId);
  endFridgeAccess(db, personId, userId);
  endRecipeAccess(db, userId, personId);
  endRecipeAccess(db, personId, userId);
  db.prepare(
    `DELETE FROM people
     WHERE (user_id = @userId AND person_id = @personId)
        OR (user_id = @personId AND person_id = @userId)`,
  ).run({ userId, personId });
  bumpPeople(db, userId);
  bumpPeople(db, personId);
  return closeSplits(
    db,
    'canceled',
    '(from_user = @userId AND to_user = @personId) OR (from_user = @personId AND to_user = @userId)',
    { userId, personId },
  );
}

/**
 * Accepted meals matching `where` go to their owners' devices again. Only `rev`: an edit waiting
 * to be sent must not become a conflict (ADR-0094 §5).
 */
function resendReceived(
  db: Database,
  where: string,
  params: Record<string, number>,
) {
  const rows = db
    .prepare(`SELECT id, user_id AS userId FROM meals WHERE ${where}`)
    .all(params) as { id: number; userId: number }[];
  const touch = db.prepare('UPDATE meals SET rev = ? WHERE id = ?');
  for (const r of rows) touch.run(bumpRev(db, r.userId), r.id);
}

/** Two people are linked, maybe again: meals accepted from each other name the new link (ADR-0094 §4). */
export const relinkReceived = (
  db: Database,
  userId: number,
  personId: number,
) =>
  resendReceived(
    db,
    '(user_id = @userId AND from_user = @personId) OR (user_id = @personId AND from_user = @userId)',
    { userId, personId },
  );

/**
 * Before a user is deleted, in the same transaction: the cascade alone tells the others nothing.
 * Returns the photos to remove, read before their rows cascade away.
 */
export function leavePeople(db: Database, userId: number): SplitPhoto[] {
  const photos = linkedIds(db, userId).flatMap((personId) =>
    removeLink(db, userId, personId),
  );
  forgetRecipient(db, userId);
  // By the sender, not by the links: the link may be long gone.
  db.prepare('UPDATE meals SET from_name = NULL WHERE from_user = ?').run(
    userId,
  );
  resendReceived(db, 'from_user = @userId', { userId });
  return photos;
}
