import { createHash } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import { scaleMicros, type Food } from '@oct/shared';
import { bumpRev } from '../sync/rev.js';

/**
 * Micros for dishes logged from the food database before it had them (ADR-0053 §6). Runs at start,
 * after migrate, once per food database: `server_flags.food_micros` keeps a hash of the foods' micros,
 * so a start with the same database scans nothing and an updated one fills its new micros. Changed meals get a new `rev` (one per user) for /api/sync;
 * `edit_rev` stays, so a client's pending edit is no conflict.
 */
export function backfillFoodMicros(db: Database, foods: readonly Food[]) {
  const byId = new Map(foods.map((f) => [f.id, f.micros]));
  const hash = createHash('sha1')
    .update(JSON.stringify([...byId]))
    .digest('hex');
  return db.transaction(() => {
    const done = db
      .prepare("SELECT value FROM server_flags WHERE key = 'food_micros'")
      .pluck()
      .get();
    if (done === hash) return 0;
    const rows = db
      .prepare(
        `SELECT i.id, i.meal_id AS mealId, i.grams, i.food_id AS foodId, m.user_id AS userId
         FROM meal_items i JOIN meals m ON m.id = i.meal_id
         WHERE i.source = 'food' AND i.food_id IS NOT NULL AND i.micros IS NULL`,
      )
      .all() as {
      id: number;
      mealId: number;
      grams: number;
      foodId: string;
      userId: number;
    }[];
    const setItem = db.prepare('UPDATE meal_items SET micros = ? WHERE id = ?');
    const meals = new Map<number, number>();
    for (const r of rows) {
      const micros = scaleMicros(
        byId.get(r.foodId),
        (v) => (v * r.grams) / 100,
      );
      if (!micros) continue;
      setItem.run(JSON.stringify(micros), r.id);
      meals.set(r.mealId, r.userId);
    }
    const revs = new Map<number, number>();
    const setRev = db.prepare('UPDATE meals SET rev = ? WHERE id = ?');
    for (const [mealId, userId] of meals) {
      if (!revs.has(userId)) revs.set(userId, bumpRev(db, userId));
      setRev.run(revs.get(userId), mealId);
    }
    db.prepare(
      `INSERT INTO server_flags (key, value) VALUES ('food_micros', ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
    ).run(hash);
    return meals.size;
  })();
}
