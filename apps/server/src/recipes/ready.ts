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
import { readOp, saveOp } from '../db/clientOps.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { parseMicros } from '../meals/read.js';
import { fridgeOwner, personQuery, whoFor } from '../people/links.js';
import { bumpRev } from '../sync/rev.js';
import { readRecipe, visibleRecipeId } from './read.js';
import { findRecipe } from './shared.js';

export interface ReadyDishRow {
  id: number;
  recipe_id: number | null;
  /** `recipe_id` when the recipe is the viewer's own. */
  own_recipe_id: number | null;
  added_by: number | null;
  name: string;
  kcal_100: number;
  protein_100: number;
  fat_100: number;
  carbs_100: number;
  micros_100: string | null;
  serving_g: number | null;
  initial_g: number;
  pool_g: number;
  cooked_at: number;
  discarded_at: number | null;
}

/** Names only the viewer's own recipe and no one else: for export and MCP (ADR-0081). */
export const toDish = (r: ReadyDishRow): ReadyDish => {
  const micros = parseMicros(r.micros_100);
  return {
    id: r.id,
    recipeId: r.own_recipe_id,
    name: r.name,
    per100: {
      kcal: r.kcal_100,
      proteinG: r.protein_100,
      fatG: r.fat_100,
      carbsG: r.carbs_100,
      ...(micros && { micros }),
    },
    servingG: r.serving_g,
    poolG: r.pool_g,
    cookedAt: new Date(r.cooked_at).toISOString(),
    discardedAt:
      r.discarded_at === null ? null : new Date(r.discarded_at).toISOString(),
  };
};

/** Dishes as `viewerId`'s app gets them; `r` comes from `readyRows` of the same viewer. */
export function dishFor(db: Database, viewerId: number) {
  const who = whoFor(db, viewerId);
  return (r: ReadyDishRow): ReadyDish => ({
    ...toDish(r),
    recipeId: visibleRecipeId(db, viewerId, r.recipe_id),
    addedBy: who(r.added_by),
  });
}

/**
 * Ready dishes as `viewerId` sees them: `pool_g` is without the portions of everyone else, so the
 * viewer's own meals are all it takes to count what is left (ADR-0075 §5). `where` is on `d`.
 */
export const readyRows = (
  db: Database,
  viewerId: number,
  where: string,
  ...params: unknown[]
) =>
  db
    .prepare(
      `SELECT d.*, MAX(0, d.initial_g + d.adjust_g - (
         SELECT COALESCE(SUM(i.grams + COALESCE(i.given_g, 0)), 0)
         FROM meal_items i JOIN meals m ON m.id = i.meal_id
         WHERE i.ready_dish_id = d.id AND m.user_id <> ?)) AS pool_g,
         (SELECT id FROM recipes WHERE id = d.recipe_id AND user_id = ?) AS own_recipe_id
       FROM ready_dishes d WHERE ${where}`,
    )
    .all(viewerId, viewerId, ...params) as ReadyDishRow[];

/** Pools closer than this are the same amount. */
const POOL_TOLERANCE_G = 0.01;

/** The dish of `ownerId`'s fridge for `userId`; a 404 if it is in another one. */
function readReadyDish(
  db: Database,
  userId: number,
  ownerId: number,
  id: number,
) {
  const [row] = readyRows(
    db,
    userId,
    'd.id = ? AND d.user_id = ?',
    id,
    ownerId,
  );
  if (!row) throw new ApiError(404, 'not_found');
  return dishFor(db, userId)(row);
}

/** Ready dishes the meal takes from; read before its items are deleted or replaced. */
export const mealReadyIds = (db: Database, mealId: number) =>
  db
    .prepare(
      'SELECT DISTINCT ready_dish_id FROM meal_items WHERE meal_id = ? AND ready_dish_id IS NOT NULL',
    )
    .pluck()
    .all(mealId) as number[];

/**
 * Sends dishes to their owners' devices again after `writerId` changed a portion of them: the
 * owner's pool depends on it. The writer's own dishes stay, their device counts its own meals.
 * Call it in the transaction of the change.
 */
export const touchReady = (
  db: Database,
  writerId: number,
  dishIds: Iterable<number>,
) => {
  const owner = db
    .prepare('SELECT user_id FROM ready_dishes WHERE id = ? AND user_id <> ?')
    .pluck();
  const update = db.prepare('UPDATE ready_dishes SET rev = ? WHERE id = ?');
  for (const id of new Set(dishIds)) {
    const ownerId = owner.get(id, writerId) as number | undefined;
    if (ownerId !== undefined) update.run(bumpRev(db, ownerId), id);
  }
};

/** Ready dishes changed in `(since, upTo]`, for `/api/sync` (ADR-0047 §5). */
export const readReadyDishesByRev = (
  db: Database,
  userId: number,
  since: number,
  upTo: number,
) =>
  readyRows(
    db,
    userId,
    'd.user_id = ? AND d.rev > ? AND d.rev <= ? ORDER BY d.rev',
    userId,
    since,
    upTo,
  ).map(dishFor(db, userId));

/**
 * Keep a cooked recipe as leftovers and edit or discard them, online only (ADR-0047 §3). With
 * `?person=` — in another person's fridge (ADR-0075 §4).
 */
export function readyDishRoutes({ db }: AppDeps) {
  return new Hono<AuthEnv>()
    .post(
      '/ready-dishes',
      requireUser,
      validate('query', personQuery),
      validate('json', readyDishInputSchema),
      (c) => {
        const userId = c.var.user.id;
        const { person } = c.req.valid('query');
        const { recipeId, recipePersonId, cookedG, clientId } =
          c.req.valid('json');
        const { dish, created } = db.transaction(() => {
          const ownerId = fridgeOwner(db, userId, person);
          const read = (id: number) => readReadyDish(db, userId, ownerId, id);
          // Before the recipe: a repeat still answers what it did after the recipe is gone.
          const done = clientId && readOp<{ id: number }>(db, userId, clientId);
          if (done) return { dish: read(done.id), created: false };
          findRecipe(db, userId, recipeId, recipePersonId);
          const recipe = readRecipe(db, recipeId);
          const n = per100(recipe);
          // A recipe given per 100 g has no servings but may keep a serving weight (ADR-0035).
          const servingG = recipe.servings
            ? cookedG / recipe.servings
            : recipe.servingG;
          const id = db
            .prepare(
              `INSERT INTO ready_dishes (user_id, added_by, recipe_id, name, kcal_100, protein_100, fat_100,
                 carbs_100, micros_100, serving_g, initial_g, cooked_at, rev)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
            )
            .pluck()
            .get(
              ownerId,
              userId,
              // In one's own fridge the app opens this id among one's own recipes (ADR-0081).
              recipePersonId === undefined || ownerId !== userId
                ? recipeId
                : null,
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
              bumpRev(db, ownerId),
            ) as number;
          if (clientId) saveOp(db, userId, clientId, { id });
          return { dish: read(id), created: true };
        })();
        return c.json(dish, created ? 201 : 200);
      },
    )
    .patch(
      '/ready-dishes/:id',
      requireUser,
      validate('query', personQuery),
      validate('json', readyDishPatchSchema),
      (c) => {
        const userId = c.var.user.id;
        const { person } = c.req.valid('query');
        const body = c.req.valid('json');
        const param = c.req.param('id');
        const id = /^\d+$/.test(param) ? Number(param) : 0;
        const updated = db.transaction(() => {
          const ownerId = fridgeOwner(db, userId, person);
          const [dish] = readyRows(
            db,
            userId,
            'd.id = ? AND d.user_id = ?',
            id,
            ownerId,
          );
          if (!dish) throw new ApiError(404, 'not_found');
          const rev = bumpRev(db, ownerId);
          if ('leftG' in body) {
            // Grams logged from it and given away on the server; the client counts its unsent ones itself (ADR-0047 §3).
            const { logged, own } = db
              .prepare(
                `SELECT COALESCE(SUM(i.grams + COALESCE(i.given_g, 0)), 0) AS logged,
                   COALESCE(SUM((i.grams + COALESCE(i.given_g, 0)) * (m.user_id = ?)), 0) AS own
                 FROM meal_items i JOIN meals m ON m.id = i.meal_id WHERE i.ready_dish_id = ?`,
              )
              .get(userId, id) as { logged: number; own: number };
            const { basePoolG } = body;
            const differs = (g: number) =>
              Math.abs(g - dish.pool_g) > POOL_TOLERANCE_G;
            // The user's own portions are not in the pool, so they never make a conflict (ADR-0075 §5).
            if (
              basePoolG !== undefined &&
              differs(basePoolG) &&
              differs(body.leftG + own)
            )
              throw new ApiError(
                409,
                'fridge_conflict',
                dishFor(db, userId)(dish),
              );
            db.prepare(
              'UPDATE ready_dishes SET adjust_g = ?, rev = ? WHERE id = ?',
            ).run(body.leftG - dish.initial_g + logged, rev, id);
          } else {
            db.prepare(
              'UPDATE ready_dishes SET discarded_at = ?, rev = ? WHERE id = ?',
            ).run(body.discarded ? Date.now() : null, rev, id);
          }
          return readReadyDish(db, userId, ownerId, id);
        })();
        return c.json(updated);
      },
    );
}
