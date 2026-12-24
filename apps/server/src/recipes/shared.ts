import type { Database } from 'better-sqlite3';
import {
  SHARED_PAGE_SIZE,
  type Recipe,
  type SharedRecipe,
  type SharedResponse,
} from '@oct/shared';
import { ApiError } from '../http/errors.js';
import { ownerOf } from '../people/links.js';
import { selectRecipes } from './read.js';

/** What another person sees; listed by name so a new recipe field is not shared by accident. */
export const toShared = (r: Recipe): SharedRecipe => ({
  id: r.id,
  name: r.name,
  cookedG: r.cookedG,
  servings: r.servings,
  servingG: r.servingG,
  note: r.note,
  photoId: r.photoId,
  isDrink: r.isDrink,
  per100: r.per100,
  steps: r.steps.map((s) => ({ text: s.text, photoId: s.photoId })),
  ingredients: r.ingredients.map((i) => ({
    name: i.name,
    grams: i.grams,
    unit: i.unit,
    kcal: i.kcal,
    proteinG: i.proteinG,
    fatG: i.fatG,
    carbsG: i.carbsG,
    ...(i.micros && { micros: i.micros }),
    source: i.source,
    foodId: i.foodId,
  })),
});

/**
 * The recipe changed for the people who see it; nothing for a hidden one. Call inside the change's
 * transaction, and only for what `toShared` shows: not for a logged serving or a fridge link.
 */
export function bumpShared(db: Database, userId: number, recipeId: number) {
  const rev = db
    .prepare(
      `UPDATE users SET recipes_rev = recipes_rev + 1
       WHERE id = ? AND EXISTS (SELECT 1 FROM recipes WHERE id = ? AND hidden = 0)
       RETURNING recipes_rev`,
    )
    .pluck()
    .get(userId, recipeId) as number | undefined;
  if (rev !== undefined)
    db.prepare('UPDATE recipes SET share_rev = ? WHERE id = ?').run(
      rev,
      recipeId,
    );
}

/** The owner's visible recipes changed after `cursor`; check `sharesWith` in the same transaction. */
export function readSharedRecipes(
  db: Database,
  ownerId: number,
  cursor: number,
): SharedResponse['recipes'] {
  const last = db
    .prepare('SELECT recipes_rev FROM users WHERE id = ?')
    .pluck()
    .get(ownerId) as number;
  // Ahead of the server: the database was restored from a backup.
  const since = cursor > last ? 0 : cursor;
  // Paged by share_rev: a page cut by id would lose recipes behind the cursor.
  const revs = db
    .prepare(
      `SELECT share_rev FROM recipes WHERE user_id = ? AND hidden = 0 AND share_rev > ?
       ORDER BY share_rev LIMIT ?`,
    )
    .pluck()
    .all(ownerId, since, SHARED_PAGE_SIZE + 1) as number[];
  const upTo = revs.slice(0, SHARED_PAGE_SIZE).at(-1) ?? since;
  return {
    cursor: upTo,
    more: revs.length > SHARED_PAGE_SIZE,
    ids: db
      .prepare(
        'SELECT id FROM recipes WHERE user_id = ? AND hidden = 0 ORDER BY id',
      )
      .pluck()
      .all(ownerId) as number[],
    // By id: selectRecipes sorts by rev, which tells what the owner logged last.
    changed: selectRecipes(
      db,
      'r.user_id = ? AND r.hidden = 0 AND r.share_rev > ? AND r.share_rev <= ?',
      ownerId,
      since,
      upTo,
    )
      .map(toShared)
      .sort((a, b) => a.id - b.id),
  };
}

/**
 * The user's own recipe or, with `personId`, one that person shows them; anything else is a 404.
 * Call it in the action's transaction.
 */
export function findRecipe(
  db: Database,
  userId: number,
  recipeId: number,
  personId?: number,
) {
  const ownerId =
    personId === undefined ? userId : ownerOf(db, userId, personId, 'recipes');
  const recipe = db
    .prepare(
      `SELECT user_id AS ownerId, name, share_rev AS shareRev FROM recipes
       WHERE id = ? AND user_id = ? AND (hidden = 0 OR user_id = ?)`,
    )
    .get(recipeId, ownerId, userId) as
    { ownerId: number; name: string; shareRev: number } | undefined;
  if (!recipe) throw new ApiError(404, 'not_found');
  return recipe;
}

/** Whether the photo belongs to a visible recipe of the owner or to its step. */
export const isSharedPhoto = (db: Database, ownerId: number, photoId: string) =>
  !!db
    .prepare(
      `SELECT 1 FROM recipes WHERE user_id = @ownerId AND hidden = 0 AND photo_id = @photoId
       UNION ALL
       SELECT 1 FROM recipe_steps s JOIN recipes r ON r.id = s.recipe_id
       WHERE r.user_id = @ownerId AND r.hidden = 0 AND s.photo_id = @photoId`,
    )
    .get({ ownerId, photoId });
