import type { Database } from 'better-sqlite3';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  FRIDGE_ITEMS_LIMIT,
  fridgeAddSchema,
  fridgeItemInputSchema,
  fridgeItemUpdateSchema,
  nameKey,
  type FridgeItem,
  type FridgeItemInput,
  type FridgeItemUpdate,
} from '@oct/shared';
import type { AppDeps } from '../app.js';
import { requireUser, type AuthEnv } from '../auth/session.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { bumpRev } from '../sync/rev.js';

export interface FridgeRow {
  id: number;
  name: string;
  qty: number;
  unit: FridgeItem['unit'];
  piece_g: number | null;
  kcal_100: number | null;
  protein_100: number | null;
  fat_100: number | null;
  carbs_100: number | null;
  source: FridgeItem['source'];
  food_id: string | null;
  barcode: string | null;
  created_at: number;
  deleted_at: number | null;
}

export const toItem = (r: FridgeRow): FridgeItem => ({
  id: r.id,
  name: r.name,
  qty: r.qty,
  unit: r.unit,
  pieceG: r.piece_g,
  per100:
    r.kcal_100 === null
      ? null
      : {
          kcal: r.kcal_100,
          proteinG: r.protein_100!,
          fatG: r.fat_100!,
          carbsG: r.carbs_100!,
        },
  source: r.source,
  foodId: r.food_id,
  barcode: r.barcode,
  createdAt: new Date(r.created_at).toISOString(),
  deletedAt:
    r.deleted_at === null ? null : new Date(r.deleted_at).toISOString(),
});

/** Fridge items changed in `(since, upTo]`, deleted ones included, for `/api/sync` (ADR-0055 §4). */
export const readFridgeItemsByRev = (
  db: Database,
  userId: number,
  since: number,
  upTo: number,
) =>
  (
    db
      .prepare(
        'SELECT * FROM fridge_items WHERE user_id = ? AND rev > ? AND rev <= ? ORDER BY rev',
      )
      .all(userId, since, upTo) as FridgeRow[]
  ).map(toItem);

/** What «Ideas from the fridge» builds from (ADR-0055 §5): live items with qty > 0, at most 100, latest added first. */
export const readFridgeForIdeas = (db: Database, userId: number) =>
  (
    db
      .prepare(
        'SELECT * FROM fridge_items WHERE user_id = ? AND deleted_at IS NULL AND qty > 0 ORDER BY created_at DESC, id DESC LIMIT 100',
      )
      .all(userId) as FridgeRow[]
  ).map(toItem);

/** The columns a create or a replace writes, in `COLS` order. */
const COLS =
  'name, name_key, qty, unit, piece_g, kcal_100, protein_100, fat_100, carbs_100, source, food_id, barcode';
const values = (i: FridgeItemUpdate) => [
  i.name,
  nameKey(i.name),
  i.qty ?? null,
  i.unit,
  i.pieceG ?? null,
  i.per100?.kcal ?? null,
  i.per100?.proteinG ?? null,
  i.per100?.fatG ?? null,
  i.per100?.carbsG ?? null,
  i.source,
  i.foodId ?? null,
  i.barcode ?? null,
];

const createSchema = z.object({
  items: z.array(fridgeItemInputSchema).min(1).max(50),
});

/** Fridge writes shared by the routes and MCP (ADR-0062 §2); each in its own (nestable) transaction. */
export function fridgeStore(db: Database) {
  /** New items within the fridge limit, all or none; their ids. */
  const addFridgeItems = (userId: number, items: FridgeItemInput[]) =>
    db.transaction(() => {
      const insert = db.prepare(
        `INSERT INTO fridge_items (user_id, ${COLS}, created_at, rev)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      );
      const live = db
        .prepare(
          'SELECT COUNT(*) FROM fridge_items WHERE user_id = ? AND deleted_at IS NULL',
        )
        .pluck()
        .get(userId) as number;
      if (live + items.length > FRIDGE_ITEMS_LIMIT)
        throw new ApiError(409, 'limit_reached');
      const now = Date.now();
      return items.map(
        (i) =>
          insert
            .pluck()
            .get(userId, ...values(i), now, bumpRev(db, userId)) as number,
      );
    })();

  /** Sets the amount of one's own live item (0 = ran out); false if there is none. */
  const setFridgeQty = (userId: number, id: number, qty: number) =>
    db.transaction(
      () =>
        db
          .prepare(
            'UPDATE fridge_items SET qty = ?, rev = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
          )
          .run(qty, bumpRev(db, userId), id, userId).changes > 0,
    )();

  return { addFridgeItems, setFridgeQty };
}

/** Add, replace and delete one's own fridge items, online only (ADR-0055 §3); reads go through sync. */
export function fridgeRoutes({ db }: AppDeps) {
  const { addFridgeItems } = fridgeStore(db);
  const read = (id: number) =>
    toItem(
      db
        .prepare('SELECT * FROM fridge_items WHERE id = ?')
        .get(id) as FridgeRow,
    );
  /** The user's item id from the path, deleted ones included; undefined if not theirs. */
  const find = (userId: number, param: string) =>
    (/^\d+$/.test(param)
      ? db
          .prepare(
            'SELECT id, deleted_at FROM fridge_items WHERE id = ? AND user_id = ?',
          )
          .get(Number(param), userId)
      : undefined) as { id: number; deleted_at: number | null } | undefined;

  return new Hono<AuthEnv>()
    .post('/fridge/items', requireUser, validate('json', createSchema), (c) => {
      const ids = addFridgeItems(c.var.user.id, c.req.valid('json').items);
      return c.json(ids.map(read), 201);
    })
    .put(
      '/fridge/items/:id',
      requireUser,
      validate('json', fridgeItemUpdateSchema),
      (c) => {
        const userId = c.var.user.id;
        const item = find(userId, c.req.param('id'));
        if (!item || item.deleted_at !== null)
          throw new ApiError(404, 'not_found');
        db.transaction(() =>
          db
            .prepare(
              // Without qty the row keeps its own, so a cook since the sheet opened isn't lost (OCT-885).
              `UPDATE fridge_items SET (${COLS}, rev) = (?, ?, COALESCE(?, qty), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               WHERE id = ?`,
            )
            .run(...values(c.req.valid('json')), bumpRev(db, userId), item.id),
        )();
        return c.json(read(item.id));
      },
    )
    .post(
      '/fridge/items/:id/add',
      requireUser,
      validate('json', fridgeAddSchema),
      (c) => {
        const userId = c.var.user.id;
        const item = find(userId, c.req.param('id'));
        if (!item || item.deleted_at !== null)
          throw new ApiError(404, 'not_found');
        // Adds to what the server has, so a change not yet synced to the client isn't overwritten.
        db.transaction(() =>
          db
            .prepare(
              'UPDATE fridge_items SET qty = MIN(qty + ?, 100000), rev = ? WHERE id = ?',
            )
            .run(c.req.valid('json').qty, bumpRev(db, userId), item.id),
        )();
        return c.json(read(item.id));
      },
    )
    .delete('/fridge/items/:id', requireUser, (c) => {
      const userId = c.var.user.id;
      const item = find(userId, c.req.param('id'));
      if (!item) throw new ApiError(404, 'not_found');
      // Idempotent: an already deleted item stays as it is.
      if (item.deleted_at === null)
        db.transaction(() =>
          db
            .prepare(
              'UPDATE fridge_items SET deleted_at = ?, rev = ? WHERE id = ?',
            )
            .run(Date.now(), bumpRev(db, userId), item.id),
        )();
      return c.body(null, 204);
    });
}
