import type { Database } from 'better-sqlite3';
import { Hono } from 'hono';
import {
  fridgeTransferSchema,
  readyLeftG,
  type FridgeTransferResult,
} from '@oct/shared';
import type { AppDeps } from '../app.js';
import { requireUser, type AuthEnv } from '../auth/session.js';
import { readOp, saveOp } from '../db/clientOps.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { fridgeOwner, personQuery } from '../people/links.js';
import { readyRows } from '../recipes/ready.js';
import { bumpFridge, bumpRev } from '../sync/rev.js';
import { relinkRecipes } from './end.js';
import { COLS, fridgeStore, toItem, type FridgeRow } from './routes.js';
import { READY_SHARED_MS } from './shared.js';

/** Kept in `client_ops`: whose fridge it went to, one's own ids and the new ones in the same order. */
type Transfer = {
  ownerId: number;
  items: number[];
  newItems: number[];
  dishes: number[];
  newDishes: number[];
  /** 1 once undone, so a repeated undo does nothing whatever was restored since. */
  undone: number;
};

/** Dishes with what is left of them after everyone's portions: no viewer has the id 0. */
const dishesLeft = (db: Database, where: string, ...params: unknown[]) =>
  readyRows(db, 0, where, ...params)
    .map((d) => ({
      id: d.id,
      leftG: readyLeftG({ id: d.id, poolG: d.pool_g }, []),
    }))
    .filter((d) => d.leftG > 0);

/** Moves everything in the user's own fridge to another person's, and back (ADR-0075 §6); online only. */
export function fridgeTransferRoutes({ db }: AppDeps) {
  const { addFridgeItems, checkLimit } = fridgeStore(db);
  const query = personQuery.required();

  const find = (userId: number, ownerId: number, clientId: string) => {
    const op = readOp<Transfer>(db, userId, clientId);
    // Another action, or a transfer to another fridge.
    if (op && op.ownerId !== ownerId) throw new ApiError(404, 'not_found');
    return op;
  };

  const transfer = (userId: number, ownerId: number): Transfer => {
    // In the order they were added: the new ones all get the same time.
    const items = db
      .prepare(
        'SELECT * FROM fridge_items WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at, id',
      )
      .all(userId) as FridgeRow[];
    const newItems = addFridgeItems(ownerId, items.map(toItem), userId);
    const now = Date.now();
    const remove = db.prepare(
      'UPDATE fridge_items SET deleted_at = ?, rev = ?, fridge_rev = ? WHERE id = ?',
    );
    for (const i of items) remove.run(now, ...bumpFridge(db, userId), i.id);

    // Older ones are not sent to others: they would be on no screen there.
    const dishes = dishesLeft(
      db,
      'd.user_id = ? AND d.discarded_at IS NULL AND d.cooked_at >= ? ORDER BY d.id',
      userId,
      now - READY_SHARED_MS,
    );
    const DISH_COLS =
      'recipe_id, name, kcal_100, protein_100, fat_100, carbs_100, micros_100, serving_g, cooked_at';
    const copy = db
      .prepare(
        `INSERT INTO ready_dishes (user_id, added_by, ${DISH_COLS}, initial_g, rev)
         SELECT ?, ?, ${DISH_COLS}, ?, ? FROM ready_dishes WHERE id = ? RETURNING id`,
      )
      .pluck();
    const discard = db.prepare(
      'UPDATE ready_dishes SET discarded_at = ?, rev = ? WHERE id = ?',
    );
    const newDishes = dishes.map((d) => {
      discard.run(now, bumpRev(db, userId), d.id);
      return copy.get(
        ownerId,
        userId,
        d.leftG,
        bumpRev(db, ownerId),
        d.id,
      ) as number;
    });

    relinkRecipes(
      db,
      userId,
      userId,
      new Map(items.map((i, n) => [i.id, newItems[n]!])),
      true,
    );
    return {
      ownerId,
      items: items.map((i) => i.id),
      newItems,
      dishes: dishes.map((d) => d.id),
      newDishes,
      undone: 0,
    };
  };

  /** Only pairs where one's own is still removed and the new one still there, added by the user. */
  const undo = (userId: number, op: Transfer): FridgeTransferResult => {
    const pairs = (
      table: string,
      gone: string,
      ids: number[],
      news: number[],
    ) => {
      const isPair = db
        .prepare(
          `SELECT 1 FROM ${table} mine, ${table} theirs
           WHERE mine.id = ? AND mine.user_id = ? AND mine.${gone} IS NOT NULL
             AND theirs.id = ? AND theirs.user_id = ? AND theirs.added_by = ? AND theirs.${gone} IS NULL`,
        )
        .pluck();
      return ids
        .map((id, n) => ({ id, newId: news[n]! }))
        .filter((p) => isPair.get(p.id, userId, p.newId, op.ownerId, userId));
    };
    const now = Date.now();

    const items = pairs('fridge_items', 'deleted_at', op.items, op.newItems);
    checkLimit(userId, items.length);
    // Every property, not only the amount: the unit may have changed with it.
    const restore = db.prepare(
      `UPDATE fridge_items SET (${COLS}) = (SELECT ${COLS} FROM fridge_items WHERE id = ?),
         deleted_at = NULL, rev = ?, fridge_rev = ? WHERE id = ?`,
    );
    const remove = db.prepare(
      'UPDATE fridge_items SET deleted_at = ?, rev = ?, fridge_rev = ? WHERE id = ?',
    );
    for (const { id, newId } of items) {
      restore.run(newId, ...bumpFridge(db, userId), id);
      remove.run(now, ...bumpFridge(db, op.ownerId), newId);
    }

    // Portions of the old dish stay linked to it, so what is left is set over them.
    const keep = db.prepare(
      `UPDATE ready_dishes SET discarded_at = NULL, rev = ?, adjust_g = ? - initial_g + (
         SELECT COALESCE(SUM(i.grams + COALESCE(i.given_g, 0)), 0)
         FROM meal_items i WHERE i.ready_dish_id = ready_dishes.id) WHERE id = ?`,
    );
    const discard = db.prepare(
      'UPDATE ready_dishes SET discarded_at = ?, rev = ? WHERE id = ?',
    );
    let dishes = 0;
    for (const { id, newId } of pairs(
      'ready_dishes',
      'discarded_at',
      op.dishes,
      op.newDishes,
    )) {
      const [left] = dishesLeft(db, 'd.id = ?', newId);
      // Eaten up over there: nothing to bring back.
      if (!left) continue;
      keep.run(bumpRev(db, userId), left.leftG, id);
      discard.run(now, bumpRev(db, op.ownerId), newId);
      dishes++;
    }

    relinkRecipes(
      db,
      op.ownerId,
      userId,
      new Map(items.map((p) => [p.newId, p.id])),
      true,
    );
    return { items: items.length, dishes };
  };

  return new Hono<AuthEnv>()
    .post(
      '/fridge/transfer',
      requireUser,
      validate('query', query),
      validate('json', fridgeTransferSchema),
      (c) => {
        const userId = c.var.user.id;
        const { clientId } = c.req.valid('json');
        const op = db.transaction(() => {
          const ownerId = fridgeOwner(db, userId, c.req.valid('query').person);
          const done = find(userId, ownerId, clientId);
          if (done) return done;
          const made = transfer(userId, ownerId);
          saveOp(db, userId, clientId, made);
          return made;
        })();
        return c.json({
          items: op.items.length,
          dishes: op.dishes.length,
        } satisfies FridgeTransferResult);
      },
    )
    .post(
      '/fridge/transfer/undo',
      requireUser,
      validate('query', query),
      validate('json', fridgeTransferSchema),
      (c) => {
        const userId = c.var.user.id;
        const { clientId } = c.req.valid('json');
        const back = db.transaction((): FridgeTransferResult => {
          const ownerId = fridgeOwner(db, userId, c.req.valid('query').person);
          const op = find(userId, ownerId, clientId);
          if (!op) throw new ApiError(404, 'not_found');
          if (op.undone) return { items: 0, dishes: 0 };
          db.prepare(
            "UPDATE client_ops SET result = json_set(result, '$.undone', 1) WHERE user_id = ? AND client_id = ?",
          ).run(userId, clientId);
          return undo(userId, op);
        })();
        return c.json(back);
      },
    );
}
