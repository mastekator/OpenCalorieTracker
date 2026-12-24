import type { Database } from 'better-sqlite3';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  COOK_UNDO_MS,
  cookInputSchema,
  type Cook,
  type CookRow,
} from '@oct/shared';
import type { AppDeps } from '../app.js';
import { requireUser, type AuthEnv } from '../auth/session.js';
import { readOp, saveOp } from '../db/clientOps.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { fridgeOwner, personQuery, whoFor } from '../people/links.js';
import { visibleRecipeId } from '../recipes/read.js';
import { findRecipe } from '../recipes/shared.js';
import { bumpFridge, bumpRev } from '../sync/rev.js';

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

/** Cooks as `viewerId` sees them: another person's recipe they cannot open is not named (AC-C.20). */
function cookFor(db: Database, viewerId: number) {
  const who = whoFor(db, viewerId);
  const products = db.prepare(
    `SELECT f.name, w.qty, COALESCE(w.unit, f.unit) AS unit
     FROM cook_writeoffs w JOIN fridge_items f ON f.id = w.fridge_item_id
     WHERE w.cook_id = ? ORDER BY w.rowid`,
  );
  return (r: Row): Cook => {
    const recipeId = visibleRecipeId(db, viewerId, r.recipe_id);
    return {
      id: r.id,
      recipeId,
      name: r.user_id === viewerId || recipeId !== null ? r.name : null,
      times: r.times,
      cookedAt: new Date(r.cooked_at).toISOString(),
      undoneAt:
        r.undone_at === null ? null : new Date(r.undone_at).toISOString(),
      writeoffs: r.writeoffs,
      by: who(r.user_id),
      products: products.all(r.id) as Cook['products'],
    };
  };
}

const SELECT = `SELECT c.*, (SELECT COUNT(*) FROM cook_writeoffs w WHERE w.cook_id = c.id) AS writeoffs
  FROM cooks c`;

const historySchema = personQuery.extend({
  days: z.coerce.number().int().min(1).max(30).default(7),
});

/**
 * Cooking writes off fridge items, undo within 7 days, history (ADR-0055 §3); online only. With
 * `?person=` — from another person's fridge: its items and counters are the owner's, the recipe and
 * the cook are the user's (ADR-0075 §4).
 */
export function cookRoutes({ db }: AppDeps) {
  /** A 404 when the cook was from another fridge: a repeated `clientId` with another `person`. */
  const read = (userId: number, ownerId: number, id: number) => {
    const row = db
      .prepare(`${SELECT} WHERE c.id = ? AND c.fridge_user_id = ?`)
      .get(id, ownerId) as Row | undefined;
    if (!row) throw new ApiError(404, 'not_found');
    return cookFor(db, userId)(row);
  };

  return new Hono<AuthEnv>()
    .post(
      '/cooks',
      requireUser,
      validate('query', personQuery),
      validate('json', cookInputSchema),
      (c) => {
        const userId = c.var.user.id;
        const { person } = c.req.valid('query');
        const { recipeId, recipePersonId, times, writeoffs, clientId } =
          c.req.valid('json');
        type Done = { cookId: number; items: CookRow[] };
        const { cook, created } = db.transaction(() => {
          const ownerId = fridgeOwner(db, userId, person);
          const answer = ({ cookId, items }: Done): Cook => ({
            ...read(userId, ownerId, cookId),
            items,
          });
          // Before the recipe: a repeat still answers what it did after the recipe is gone.
          const done = clientId && readOp<Done>(db, userId, clientId);
          if (done) return { cook: answer(done), created: false };
          const recipe = findRecipe(db, userId, recipeId, recipePersonId);
          const now = Date.now();
          const cookId = db
            .prepare(
              'INSERT INTO cooks (user_id, fridge_user_id, recipe_id, name, times, cooked_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
            )
            .pluck()
            .get(userId, ownerId, recipeId, recipe.name, times, now) as number;
          const ingredients = db
            .prepare(
              'SELECT id FROM recipe_ingredients WHERE recipe_id = ? ORDER BY position',
            )
            .pluck()
            .all(recipeId) as number[];
          let linked = false;
          const items: CookRow[] = [];
          for (const w of writeoffs) {
            // Read per row: the same item twice writes off from what the first row left.
            const item = db
              .prepare(
                'SELECT qty, unit FROM fridge_items WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
              )
              .get(w.fridgeItemId, ownerId) as
              { qty: number; unit: string } | undefined;
            // An app that sends no unit reports every row as written off: refuse, rolling the cook back.
            if (item === undefined && w.unit === undefined)
              throw new ApiError(404, 'not_found');
            if (
              item === undefined ||
              (w.unit !== undefined && w.unit !== item.unit)
            ) {
              items.push({
                fridgeItemId: w.fridgeItemId,
                status: item ? 'unit_changed' : 'gone',
                qty: 0,
              });
              continue;
            }
            const left = item.qty;
            const off = Math.min(w.qty, left);
            db.prepare(
              'UPDATE fridge_items SET qty = ?, rev = ?, fridge_rev = ? WHERE id = ?',
            ).run(left - off, ...bumpFridge(db, ownerId), w.fridgeItemId);
            items.push({
              fridgeItemId: w.fridgeItemId,
              status: 'done',
              qty: off,
            });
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
          if (clientId) saveOp(db, userId, clientId, { cookId, items });
          return { cook: answer({ cookId, items }), created: true };
        })();
        return c.json(cook, created ? 201 : 200);
      },
    )
    .post(
      '/cooks/:id/undo',
      requireUser,
      validate('query', personQuery),
      (c) => {
        const userId = c.var.user.id;
        const { person } = c.req.valid('query');
        const param = c.req.param('id');
        const done = db.transaction(() => {
          const ownerId = fridgeOwner(db, userId, person);
          // Only by who cooked, and only through the fridge it was from (AC-C.21).
          const cook = (
            /^\d+$/.test(param)
              ? db
                  .prepare(
                    'SELECT id, cooked_at, undone_at FROM cooks WHERE id = ? AND user_id = ? AND fridge_user_id = ?',
                  )
                  .get(Number(param), userId, ownerId)
              : undefined
          ) as
            | { id: number; cooked_at: number; undone_at: number | null }
            | undefined;
          if (!cook) throw new ApiError(404, 'not_found');
          if (cook.undone_at === null) {
            if (Date.now() - cook.cooked_at > COOK_UNDO_MS)
              throw new ApiError(409, 'cook_undo_expired');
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
                'UPDATE fridge_items SET qty = MIN(qty + ?, 100000), rev = ?, fridge_rev = ? WHERE id = ?',
              ).run(b.qty, ...bumpFridge(db, ownerId), b.id);
            db.prepare('UPDATE cooks SET undone_at = ? WHERE id = ?').run(
              Date.now(),
              cook.id,
            );
          }
          return read(userId, ownerId, cook.id);
        })();
        return c.json(done);
      },
    )
    .get('/cooks', requireUser, validate('query', historySchema), (c) => {
      const userId = c.var.user.id;
      const { days, person } = c.req.valid('query');
      const since = Date.now() - days * 24 * 60 * 60 * 1000;
      const cooks = db.transaction(() => {
        const ownerId = fridgeOwner(db, userId, person);
        return (
          db
            .prepare(
              // A cook that wrote nothing off is kept for its repeat only: there is nothing to undo.
              `${SELECT} WHERE c.fridge_user_id = ? AND c.cooked_at >= ? AND writeoffs > 0 ORDER BY c.cooked_at DESC, c.id DESC`,
            )
            .all(ownerId, since) as Row[]
        ).map(cookFor(db, userId));
      })();
      return c.json(cooks);
    });
}
