import type { Database } from 'better-sqlite3';
import type { Diet, RecipeCheck, RecipeCheckItem } from '@oct/shared';
import { bumpRev } from '../sync/rev.js';

export interface RecipeCheckRow {
  recipe_id: number;
  person_id: number | null;
  diet: string;
  items: string;
  created_at: number;
}

/** Rows of `recipe_checks c` with the user's link to the recipe's owner; null for their own recipe. */
export const SELECT_CHECKS = `SELECT c.*, (
    SELECT p.id FROM people p JOIN recipes r ON r.user_id = p.person_id
    WHERE r.id = c.recipe_id AND p.user_id = c.user_id
  ) AS person_id FROM recipe_checks c`;

export const toRecipeCheck = (r: RecipeCheckRow): RecipeCheck => ({
  recipeId: r.recipe_id,
  ...(r.person_id !== null && { personId: r.person_id }),
  diet: JSON.parse(r.diet) as Diet,
  items: JSON.parse(r.items) as RecipeCheckItem[],
  checkedAt: new Date(r.created_at).toISOString(),
});

export function readRecipeCheck(
  db: Database,
  userId: number,
  recipeId: number,
) {
  const r = db
    .prepare(`${SELECT_CHECKS} WHERE c.user_id = ? AND c.recipe_id = ?`)
    .get(userId, recipeId) as RecipeCheckRow | undefined;
  return r && toRecipeCheck(r);
}

/** Replaces the user's check of the recipe; call inside a transaction. The recipe's own `rev` stays (ADR-0078 §1). */
export function saveRecipeCheck(
  db: Database,
  userId: number,
  recipeId: number,
  diet: Diet,
  items: RecipeCheckItem[],
) {
  db.prepare(
    `INSERT OR REPLACE INTO recipe_checks (user_id, recipe_id, diet, items, rev, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    userId,
    recipeId,
    JSON.stringify(diet),
    JSON.stringify(items),
    bumpRev(db, userId),
    Date.now(),
  );
  return readRecipeCheck(db, userId, recipeId)!;
}

/**
 * The viewer's checks of the owner's recipes go with the access, and the owner is asked anew next
 * time; call it in the transaction that ends the access (ADR-0078 §6).
 */
export function endRecipeAccess(
  db: Database,
  ownerId: number,
  viewerId: number,
) {
  db.prepare(
    'UPDATE people SET recipe_checks = NULL WHERE user_id = ? AND person_id = ?',
  ).run(ownerId, viewerId);
  db.prepare(
    'DELETE FROM recipe_checks WHERE user_id = ? AND recipe_id IN (SELECT id FROM recipes WHERE user_id = ?)',
  ).run(viewerId, ownerId);
}
