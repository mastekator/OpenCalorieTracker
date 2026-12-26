import { Hono } from 'hono';
import { z } from 'zod';
import {
  searchKey,
  type Food,
  type FoodHit,
  type FoodSearchResponse,
} from '@oct/shared';
import type { RouteDeps } from '../app.js';
import { requireUser, type AuthEnv } from '../auth/session.js';
import { offClient } from '../barcodes/off.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { offNameSearch } from './off.js';
import { foodIndex, isExactMatch, searchFoods } from './search.js';

export const PAGE = 10;
const MAX_QUERY = 100;

// Built once per process: every createApp in tests shares it.
let byId: Map<string, Food> | undefined;
/** A built-in food by its id. */
export const findFood = (id: string) =>
  (byId ??= new Map(foodIndex().map(({ food }) => [food.id, food]))).get(id);

export const hitOf = (
  food: Food,
  name: string,
  last: number | null,
): FoodHit => ({
  id: food.id,
  name,
  kcal100: food.kcal,
  protein100: food.protein,
  fat100: food.fat,
  carbs100: food.carbs,
  per: food.per,
  portions: food.portions,
  ...(food.micros && { micros100: food.micros }),
  last,
});

/** ADR-0042 §4. `q` stays in the query string only: never logged, never stored. */
export function foodRoutes({ db, config, fetch }: RouteDeps) {
  const index = foodIndex();
  const lastOf = db.prepare(
    `SELECT code, amount_value FROM product_prefs
     WHERE user_id = ? AND amount_mode = 'weight' AND code IN (SELECT value FROM json_each(?))`,
  );
  const offSearch = offNameSearch({
    db,
    config,
    fetch,
    askOff: offClient(fetch),
  });
  return (
    new Hono<AuthEnv>()
      .get(
        '/foods/off',
        requireUser,
        validate(
          'query',
          z.object({ q: z.string().trim().min(3).max(MAX_QUERY) }),
        ),
        async (c) =>
          c.json(await offSearch(c.var.user, c.req.valid('query').q)),
      )
      .get('/foods/search', requireUser, (c) => {
        const key = searchKey((c.req.query('q') ?? '').slice(0, MAX_QUERY));
        const offset = Math.max(
          0,
          Math.trunc(Number(c.req.query('offset')) || 0),
        );
        // Under 2 letters or digits only: nothing to search (E-10.2).
        if ((key.match(/\p{L}/gu)?.length ?? 0) < 2)
          return c.json({
            foods: [],
            more: false,
          } satisfies FoodSearchResponse);
        const user = c.var.user;
        const found = searchFoods(index, key, user.locale);
        const page = found.slice(offset, offset + PAGE);
        const last = new Map(
          (
            lastOf.all(user.id, JSON.stringify(page.map((m) => m.food.id))) as {
              code: string;
              amount_value: number | null;
            }[]
          ).map((r) => [r.code, r.amount_value]),
        );
        return c.json({
          foods: page.map(({ food, name }) =>
            hitOf(food, name, last.get(food.id) ?? null),
          ),
          more: found.length > offset + PAGE,
          exact: found.some((m) => isExactMatch(m.food, key)),
        } satisfies FoodSearchResponse);
      })
      // One food by its id, e.g. a fridge item's `foodId` for its micronutrients (OCT-890).
      .get('/foods/:id', requireUser, (c) => {
        const hit = findFood(c.req.param('id'));
        if (!hit) throw new ApiError(404, 'not_found');
        return c.json(hitOf(hit, hit.names[c.var.user.locale], null));
      })
  );
}
