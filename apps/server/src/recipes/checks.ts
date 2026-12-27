import type { Database } from 'better-sqlite3';
import type { Diet, RecipeCheck, RecipeCheckItem } from '@oct/shared';
import { bumpRev } from '../sync/rev.js';

export interface RecipeCheckRow {
  recipe_id: number;
  diet: string;
  items: string;
  created_at: number;
}

export const toRecipeCheck = (r: RecipeCheckRow): RecipeCheck => ({
  recipeId: r.recipe_id,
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
    .prepare('SELECT * FROM recipe_checks WHERE user_id = ? AND recipe_id = ?')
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
