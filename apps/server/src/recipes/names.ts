import type { Database } from 'better-sqlite3';
import { nameKey, READY_SHARED_MS, readyLeftG } from '@oct/shared';
import type { RecipeName } from '../ai/questions.js';
import { linkedIds, sharesWith } from '../people/links.js';
import { readyRows, toDish } from './ready.js';

/** Names in one request to the model (ADR-0035 §4). */
const LIMIT = 100;

/**
 * Names sent to the model for the options of its questions (ADR-0096 §3): the user's recipes, last
 * logged first, then cooked dishes of their fridge and the ones open to them, then recipes open to
 * them. Rights are read on every call. A name of more than one thing is one item (§6): `id` is the
 * user's recipe, `pots` the dishes cooked by another one.
 */
export function questionNames(db: Database, userId: number): RecipeName[] {
  const list: RecipeName[] = db
    .prepare<[number, number], { id: number; name: string }>(
      `SELECT id, name FROM recipes WHERE user_id = ?
       ORDER BY last_logged_at IS NULL, last_logged_at DESC, updated_at DESC LIMIT ?`,
    )
    .all(userId, LIMIT);
  const byKey = new Map<string, RecipeName>();
  // Repeats among the user's own stay in the list; the first one gets the answer.
  for (const r of list)
    if (!byKey.has(nameKey(r.name))) byKey.set(nameKey(r.name), r);
  const add = (item: RecipeName) => {
    byKey.set(nameKey(item.name), item);
    list.push(item);
  };
  const linked = linkedIds(db, userId);

  const readRecipe = db.prepare<[number], { authorId: number; hidden: 0 | 1 }>(
    'SELECT user_id AS authorId, hidden FROM recipes WHERE id = ?',
  );
  /** Whether a dish by this recipe may be named to the user's AI: never by a hidden or a stranger's one. */
  const mayName = (recipeId: number | null, fridgeOf: number) => {
    const r = recipeId === null ? undefined : readRecipe.get(recipeId);
    if (!r || r.authorId === userId) return true;
    return (
      !r.hidden &&
      (r.authorId === fridgeOf ||
        sharesWith(db, r.authorId, userId, 'recipes') ||
        (fridgeOf === userId && sharesWith(db, userId, r.authorId, 'fridge')))
    );
  };
  for (const owner of [
    userId,
    ...linked.filter((id) => sharesWith(db, id, userId, 'fridge')),
  ])
    // Viewer 0 is nobody, so `pool_g` is without everyone's portions: what is left.
    for (const row of readyRows(
      db,
      0,
      'd.user_id = ? AND d.discarded_at IS NULL AND d.cooked_at >= ? ORDER BY d.cooked_at DESC',
      owner,
      Date.now() - READY_SHARED_MS,
    )) {
      const dish = toDish(row);
      const leftG = readyLeftG(dish, []);
      if (!leftG || !mayName(row.recipe_id, owner)) continue;
      const same = byKey.get(nameKey(dish.name));
      // The app takes a portion of the recipe from this dish by itself (ADR-0095).
      if (same?.id !== undefined && same.id === row.recipe_id) continue;
      const pot = {
        dish,
        leftG,
        ...(owner !== userId && { person: owner }),
      };
      if (same) (same.pots ??= []).push(pot);
      else add({ name: dish.name, pots: [pot] });
    }

  const open = db.prepare<[number], { id: number; name: string }>(
    'SELECT id, name FROM recipes WHERE user_id = ? AND hidden = 0 ORDER BY updated_at DESC, id',
  );
  for (const owner of linked)
    if (sharesWith(db, owner, userId, 'recipes'))
      for (const r of open.all(owner))
        if (!byKey.has(nameKey(r.name))) add({ ...r, shared: true });
  return list.slice(0, LIMIT);
}
