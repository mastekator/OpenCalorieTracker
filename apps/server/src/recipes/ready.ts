import type { Database } from 'better-sqlite3';
import { Hono } from 'hono';
import {
  per100,
  readyDishInputSchema,
  readyDishPatchSchema,
  type ReadyDish,
} from '@oct/shared';
import type { AppDeps } from '../app.js';
import { requireUser, type AuthEnv } from '../auth/session.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { parseMicros } from '../meals/read.js';
import { bumpRev } from '../sync/rev.js';
import { readRecipe } from './read.js';

export interface ReadyDishRow {
  id: number;
  recipe_id: number | null;
  name: string;
  kcal_100: number;
  protein_100: number;
  fat_100: number;
  carbs_100: number;
  micros_100: string | null;
  serving_g: number | null;
  initial_g: number;
  adjust_g: number;
  cooked_at: number;
  discarded_at: number | null;
}

export const toDish = (r: ReadyDishRow): ReadyDish => {
  const micros = parseMicros(r.micros_100);
  return {
    id: r.id,
    recipeId: r.recipe_id,
    name: r.name,
    per100: {
      kcal: r.kcal_100,
      proteinG: r.protein_100,
      fatG: r.fat_100,
      carbsG: r.carbs_100,
      ...(micros && { micros }),
    },
    servingG: r.serving_g,
    initialG: r.initial_g,
    adjustG: r.adjust_g,
    cookedAt: new Date(r.cooked_at).toISOString(),
    discardedAt:
      r.discarded_at === null ? null : new Date(r.discarded_at).toISOString(),
  };
};

const readReadyDish = (db: Database, id: number) =>
  toDish(
    db
      .prepare('SELECT * FROM ready_dishes WHERE id = ?')
      .get(id) as ReadyDishRow,
  );

/** Ready dishes changed in `(since, upTo]`, for `/api/sync` (ADR-0047 §5). */
export const readReadyDishesByRev = (
  db: Database,
  userId: number,
  since: number,
  upTo: number,
) =>
  (
    db
      .prepare(
        'SELECT * FROM ready_dishes WHERE user_id = ? AND rev > ? AND rev <= ? ORDER BY rev',
      )
      .all(userId, since, upTo) as ReadyDishRow[]
  ).map(toDish);

/** Keep a cooked recipe as leftovers and edit or discard them, online only (ADR-0047 §3). */
export function readyDishRoutes({ db }: AppDeps) {
  return new Hono<AuthEnv>()
    .post(
      '/ready-dishes',
      requireUser,
      validate('json', readyDishInputSchema),
      (c) => {
        const userId = c.var.user.id;
        const { recipeId, cookedG } = c.req.valid('json');
        const id = db.transaction(() => {
          const own = db
            .prepare('SELECT 1 FROM recipes WHERE id = ? AND user_id = ?')
            .get(recipeId, userId);
          if (!own) throw new ApiError(404, 'not_found');
          const recipe = readRecipe(db, recipeId);
          const n = per100(recipe);
          // A recipe given per 100 g has no servings but may keep a serving weight (ADR-0035).
          const servingG = recipe.servings
            ? cookedG / recipe.servings
            : recipe.servingG;
          return db
            .prepare(
              `INSERT INTO ready_dishes (user_id, recipe_id, name, kcal_100, protein_100, fat_100,
                 carbs_100, micros_100, serving_g, initial_g, cooked_at, rev)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
            )
            .pluck()
            .get(
              userId,
              recipeId,
              recipe.name,
              n.kcal,
              n.proteinG,
              n.fatG,
              n.carbsG,
              // An empty object stores as null, so no `micros: {}` comes back.
              n.micros && Object.keys(n.micros).length
                ? JSON.stringify(n.micros)
                : null,
              servingG,
              cookedG,
              Date.now(),
              bumpRev(db, userId),
            ) as number;
        })();
        return c.json(readReadyDish(db, id), 201);
      },
    )
    .patch(
      '/ready-dishes/:id',
      requireUser,
      validate('json', readyDishPatchSchema),
      (c) => {
        const userId = c.var.user.id;
        const body = c.req.valid('json');
        const param = c.req.param('id');
        const id = /^\d+$/.test(param) ? Number(param) : 0;
        db.transaction(() => {
          const dish = db
            .prepare(
              'SELECT initial_g FROM ready_dishes WHERE id = ? AND user_id = ?',
            )
            .get(id, userId) as { initial_g: number } | undefined;
          if (!dish) throw new ApiError(404, 'not_found');
          const rev = bumpRev(db, userId);
          if ('leftG' in body) {
            // Grams logged from it and given away on the server; the client counts its unsent ones itself (ADR-0047 §3).
            const logged = db
              .prepare(
                'SELECT COALESCE(SUM(grams + COALESCE(given_g, 0)), 0) FROM meal_items WHERE ready_dish_id = ?',
              )
              .pluck()
              .get(id) as number;
            db.prepare(
              'UPDATE ready_dishes SET adjust_g = ?, rev = ? WHERE id = ?',
            ).run(body.leftG - dish.initial_g + logged, rev, id);
          } else {
            db.prepare(
              'UPDATE ready_dishes SET discarded_at = ?, rev = ? WHERE id = ?',
            ).run(body.discarded ? Date.now() : null, rev, id);
          }
        })();
        return c.json(readReadyDish(db, id));
      },
    );
}
