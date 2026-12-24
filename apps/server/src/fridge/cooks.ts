import type { Database } from 'better-sqlite3';
import { Hono } from 'hono';
import { z } from 'zod';
import { COOK_UNDO_MS, cookInputSchema, type Cook } from '@oct/shared';
import type { AppDeps } from '../app.js';
import { requireUser, type AuthEnv } from '../auth/session.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { visibleRecipeId } from '../recipes/read.js';
import { findRecipe } from '../recipes/shared.js';
import { bumpRev } from '../sync/rev.js';

interface Row {
  id: number;
  user_id: number;
  recipe_id: number | null;
  name: string;
  times: number;
  cooked_at: number;
  undone_at: number | null;
  writeoffs: number;
}

const toCook = (db: Database, r: Row): Cook => ({
  id: r.id,
  recipeId: visibleRecipeId(db, r.user_id, r.recipe_id),
  name: r.name,
  times: r.times,
  cookedAt: new Date(r.cooked_at).toISOString(),
  undoneAt: r.undone_at === null ? null : new Date(r.undone_at).toISOString(),
  writeoffs: r.writeoffs,
});

const SELECT = `SELECT c.*, (SELECT COUNT(*) FROM cook_writeoffs w WHERE w.cook_id = c.id) AS writeoffs
  FROM cooks c`;

const historySchema = z.object({
  days: z.coerce.number().int().min(1).max(30).default(7),
});

/** Cooking writes off fridge items, undo within 7 days, history (ADR-0055 §3); online only. */
export function cookRoutes({ db }: AppDeps) {
  const read = (id: number) =>
    toCook(db, db.prepare(`${SELECT} WHERE c.id = ?`).get(id) as Row);

  return new Hono<AuthEnv>()
    .post('/cooks', requireUser, validate('json', cookInputSchema), (c) => {
      const userId = c.var.user.id;
      const { recipeId, recipePersonId, times, writeoffs } =
        c.req.valid('json');
      const id = db.transaction(() => {
        const recipe = findRecipe(db, userId, recipeId, recipePersonId);
        const now = Date.now();
        const cookId = db
          .prepare(
            'INSERT INTO cooks (user_id, recipe_id, name, times, cooked_at) VALUES (?, ?, ?, ?, ?) RETURNING id',
          )
          .pluck()
          .get(userId, recipeId, recipe.name, times, now) as number;
        const ingredients = db
          .prepare(
            'SELECT id FROM recipe_ingredients WHERE recipe_id = ? ORDER BY position',
          )
          .pluck()
          .all(recipeId) as number[];
        let linked = false;
        for (const w of writeoffs) {
          // Read per row: the same item twice writes off from what the first row left.
          const item = db
            .prepare(
              'SELECT qty, unit FROM fridge_items WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
            )
            .get(w.fridgeItemId, userId) as
            { qty: number; unit: string } | undefined;
          // Throwing rolls the whole cook back.
          if (item === undefined) throw new ApiError(404, 'not_found');
          const left = item.qty;
          const off = Math.min(w.qty, left);
          db.prepare(
            'UPDATE fridge_items SET qty = ?, rev = ? WHERE id = ?',
          ).run(left - off, bumpRev(db, userId), w.fridgeItemId);
          db.prepare(
            'INSERT INTO cook_writeoffs (cook_id, fridge_item_id, qty, unit) VALUES (?, ?, ?, ?)',
          ).run(cookId, w.fridgeItemId, off, item.unit);
          const ingredient =
            // Another person's recipe is not changed by cooking it.
            w.ingredientIndex === undefined || recipePersonId !== undefined
              ? undefined
              : ingredients[w.ingredientIndex];
          if (ingredient !== undefined) {
            db.prepare(
              'UPDATE recipe_ingredients SET fridge_item_id = ? WHERE id = ?',
            ).run(w.fridgeItemId, ingredient);
            linked = true;
          }
        }
        if (linked)
          db.prepare('UPDATE recipes SET rev = ? WHERE id = ?').run(
            bumpRev(db, userId),
            recipeId,
          );
        return cookId;
      })();
      return c.json(read(id), 201);
    })
    .post('/cooks/:id/undo', requireUser, (c) => {
      const userId = c.var.user.id;
      const param = c.req.param('id');
      const cook = (
        /^\d+$/.test(param)
          ? db
              .prepare(
                'SELECT id, cooked_at, undone_at FROM cooks WHERE id = ? AND user_id = ?',
              )
              .get(Number(param), userId)
          : undefined
      ) as
        { id: number; cooked_at: number; undone_at: number | null } | undefined;
      if (!cook) throw new ApiError(404, 'not_found');
      if (cook.undone_at === null) {
        if (Date.now() - cook.cooked_at > COOK_UNDO_MS)
          throw new ApiError(409, 'cook_undo_expired');
        db.transaction(() => {
          // Deleted items and ones whose unit changed since are skipped: the write-off isn't returned to them.
          const back = db
            .prepare(
              `SELECT w.fridge_item_id AS id, w.qty FROM cook_writeoffs w
                 JOIN fridge_items f ON f.id = w.fridge_item_id AND f.deleted_at IS NULL
                   AND (w.unit IS NULL OR w.unit = f.unit)
               WHERE w.cook_id = ?`,
            )
            .all(cook.id) as { id: number; qty: number }[];
          for (const b of back)
            db.prepare(
              'UPDATE fridge_items SET qty = MIN(qty + ?, 100000), rev = ? WHERE id = ?',
            ).run(b.qty, bumpRev(db, userId), b.id);
          db.prepare('UPDATE cooks SET undone_at = ? WHERE id = ?').run(
            Date.now(),
            cook.id,
          );
        })();
      }
      return c.json(read(cook.id));
    })
    .get('/cooks', requireUser, validate('query', historySchema), (c) => {
      const since =
        Date.now() - c.req.valid('query').days * 24 * 60 * 60 * 1000;
      const rows = db
        .prepare(
          `${SELECT} WHERE c.user_id = ? AND c.cooked_at >= ? ORDER BY c.cooked_at DESC, c.id DESC`,
        )
        .all(c.var.user.id, since) as Row[];
      return c.json(rows.map((r) => toCook(db, r)));
    });
}
