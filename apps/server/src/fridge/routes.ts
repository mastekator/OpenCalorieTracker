import type { Database } from 'better-sqlite3';
import { Hono } from 'hono';
import {
  FRIDGE_ITEMS_LIMIT,
  fridgeAddSchema,
  fridgeCreateSchema,
  fridgeItemUpdateSchema,
  nameKey,
  type FridgeItem,
  type FridgeItemInput,
  type FridgeItemUpdate,
} from '@oct/shared';
import type { AppDeps } from '../app.js';
import { requireUser, type AuthEnv } from '../auth/session.js';
import { readOp, saveOp } from '../db/clientOps.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { fridgeOwner, personQuery, whoFor } from '../people/links.js';
import { bumpFridge } from '../sync/rev.js';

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
  fridge_rev: number;
  added_by: number | null;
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
  fridgeRev: r.fridge_rev,
});

/** Items as `viewerId`'s app gets them; export and MCP take `toItem`, which tells nothing of others. */
export function itemFor(db: Database, viewerId: number) {
  const who = whoFor(db, viewerId);
  return (r: FridgeRow): FridgeItem => ({
    ...toItem(r),
    addedBy: who(r.added_by),
  });
}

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
  ).map(itemFor(db, userId));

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
export const COLS =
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

/** Fridge writes shared by the routes and MCP (ADR-0062 §2); each in its own (nestable) transaction. */
export function fridgeStore(db: Database) {
  /** Refuses when `n` more live items don't fit; call in the transaction that adds them. */
  const checkLimit = (userId: number, n: number) => {
    const live = db
      .prepare(
        'SELECT COUNT(*) FROM fridge_items WHERE user_id = ? AND deleted_at IS NULL',
      )
      .pluck()
      .get(userId) as number;
    if (live + n > FRIDGE_ITEMS_LIMIT) throw new ApiError(409, 'limit_reached');
  };

  /** New items in `userId`'s fridge within its limit, all or none; their ids. */
  const addFridgeItems = (
    userId: number,
    items: FridgeItemInput[],
    addedBy = userId,
  ) =>
    db.transaction(() => {
      const insert = db.prepare(
        `INSERT INTO fridge_items (user_id, added_by, ${COLS}, created_at, rev, fridge_rev)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      );
      checkLimit(userId, items.length);
      const now = Date.now();
      return items.map(
        (i) =>
          insert
            .pluck()
            .get(
              userId,
              addedBy,
              ...values(i),
              now,
              ...bumpFridge(db, userId),
            ) as number,
      );
    })();

  /** Sets the amount of one's own live item (0 = ran out); false if there is none. */
  const setFridgeQty = (userId: number, id: number, qty: number) =>
    db.transaction(
      () =>
        db
          .prepare(
            'UPDATE fridge_items SET qty = ?, rev = ?, fridge_rev = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
          )
          .run(qty, ...bumpFridge(db, userId), id, userId).changes > 0,
    )();

  return { addFridgeItems, setFridgeQty, checkLimit };
}

/**
 * Add, replace, delete and restore fridge items, online only (ADR-0055 §3); reads go through sync.
 * With `?person=` the fridge is another person's: `ownerId` is whose rows, limit and counters are
 * used, `userId` is who acts and reads the answer (ADR-0075 §4). Every check is in the transaction of its write, a repeated `clientId` first of all (ADR-0075 §4).
 */
export function fridgeRoutes({ db }: AppDeps) {
  const { addFridgeItems, checkLimit } = fridgeStore(db);
  /** The item of this fridge by id, deleted ones included; a 404 if it is in another one. */
  const find = (ownerId: number, id: string | number) => {
    const item = /^\d+$/.test(String(id))
      ? (db
          .prepare('SELECT * FROM fridge_items WHERE id = ? AND user_id = ?')
          .get(Number(id), ownerId) as FridgeRow | undefined)
      : undefined;
    if (!item) throw new ApiError(404, 'not_found');
    return item;
  };
  const findLive = (ownerId: number, id: string) => {
    const item = find(ownerId, id);
    if (item.deleted_at !== null) throw new ApiError(404, 'not_found');
    return item;
  };
  const setDeleted = (ownerId: number, id: number, at: number | null) =>
    db
      .prepare(
        'UPDATE fridge_items SET deleted_at = ?, rev = ?, fridge_rev = ? WHERE id = ?',
      )
      .run(at, ...bumpFridge(db, ownerId), id);

  return new Hono<AuthEnv>()
    .post(
      '/fridge/items',
      requireUser,
      validate('query', personQuery),
      validate('json', fridgeCreateSchema),
      (c) => {
        const userId = c.var.user.id;
        const { person } = c.req.valid('query');
        const { items, clientId } = c.req.valid('json');
        const { made, created } = db.transaction(() => {
          const ownerId = fridgeOwner(db, userId, person);
          const read = (ids: number[]) =>
            ids.map((id) => itemFor(db, userId)(find(ownerId, id)));
          const done =
            clientId && readOp<{ ids: number[] }>(db, userId, clientId);
          if (done) return { made: read(done.ids), created: false };
          const ids = addFridgeItems(ownerId, items, userId);
          if (clientId) saveOp(db, userId, clientId, { ids });
          return { made: read(ids), created: true };
        })();
        return c.json(made, created ? 201 : 200);
      },
    )
    .put(
      '/fridge/items/:id',
      requireUser,
      validate('query', personQuery),
      validate('json', fridgeItemUpdateSchema),
      (c) => {
        const userId = c.var.user.id;
        const { person } = c.req.valid('query');
        const { baseRev, ...input } = c.req.valid('json');
        const item = db.transaction(() => {
          const ownerId = fridgeOwner(db, userId, person);
          const show = itemFor(db, userId);
          const item = findLive(ownerId, c.req.param('id'));
          // Without qty the row keeps its own, so a cook since the sheet opened isn't lost (OCT-885).
          const next = values({ ...input, qty: input.qty ?? item.qty });
          if (baseRev !== undefined && baseRev !== item.fridge_rev) {
            const now = values(toItem(item));
            // The edit already went through, or another device made the same one.
            if (next.every((v, i) => v === now[i])) return show(item);
            throw new ApiError(409, 'fridge_conflict', show(item));
          }
          db.prepare(
            `UPDATE fridge_items SET (${COLS}, rev, fridge_rev) = (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             WHERE id = ?`,
          ).run(...next, ...bumpFridge(db, ownerId), item.id);
          return show(find(ownerId, item.id));
        })();
        return c.json(item);
      },
    )
    .post(
      '/fridge/items/:id/add',
      requireUser,
      validate('query', personQuery),
      validate('json', fridgeAddSchema),
      (c) => {
        const userId = c.var.user.id;
        const { person } = c.req.valid('query');
        const { qty, clientId } = c.req.valid('json');
        const item = db.transaction(() => {
          const ownerId = fridgeOwner(db, userId, person);
          const read = (id: number) => itemFor(db, userId)(find(ownerId, id));
          const done = clientId && readOp<{ id: number }>(db, userId, clientId);
          if (done) return read(done.id);
          const item = findLive(ownerId, c.req.param('id'));
          // Adds to what the server has, so a change not yet synced to the client isn't overwritten.
          db.prepare(
            'UPDATE fridge_items SET qty = MIN(qty + ?, 100000), rev = ?, fridge_rev = ? WHERE id = ?',
          ).run(qty, ...bumpFridge(db, ownerId), item.id);
          if (clientId) saveOp(db, userId, clientId, { id: item.id });
          return read(item.id);
        })();
        return c.json(item);
      },
    )
    .post(
      '/fridge/items/:id/restore',
      requireUser,
      validate('query', personQuery),
      (c) => {
        const userId = c.var.user.id;
        const { person } = c.req.valid('query');
        const item = db.transaction(() => {
          const ownerId = fridgeOwner(db, userId, person);
          const item = find(ownerId, c.req.param('id'));
          // Idempotent: an item that is there stays as it is.
          if (item.deleted_at !== null) {
            checkLimit(ownerId, 1);
            setDeleted(ownerId, item.id, null);
          }
          return itemFor(db, userId)(find(ownerId, item.id));
        })();
        return c.json(item);
      },
    )
    .delete(
      '/fridge/items/:id',
      requireUser,
      validate('query', personQuery),
      (c) => {
        const { person } = c.req.valid('query');
        db.transaction(() => {
          const ownerId = fridgeOwner(db, c.var.user.id, person);
          const item = find(ownerId, c.req.param('id'));
          // Idempotent: an already deleted item stays as it is.
          if (item.deleted_at === null)
            setDeleted(ownerId, item.id, Date.now());
        })();
        return c.body(null, 204);
      },
    );
}
