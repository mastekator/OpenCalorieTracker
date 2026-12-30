import type { Database } from 'better-sqlite3';
import type { FridgeEnded } from '@oct/shared';
import type { SplitDish } from '../splits/restore.js';
import { bumpFridge, bumpPeople, bumpRev } from '../sync/rev.js';
import { COLS, DISH_COLS } from './columns.js';

/** Copies what the viewer added and is still there to their own fridge; old id → new id. */
function copyItems(db: Database, ownerId: number, viewerId: number) {
  const ids = db
    .prepare(
      `SELECT id FROM fridge_items
       WHERE user_id = ? AND added_by = ? AND deleted_at IS NULL AND qty > 0 ORDER BY id`,
    )
    .pluck()
    .all(ownerId, viewerId) as number[];
  // No limit here: a full fridge must not lose what they had (AC-C.26).
  const copy = db
    .prepare(
      `INSERT INTO fridge_items (user_id, added_by, ${COLS}, created_at, rev, fridge_rev)
       SELECT ?, ?, ${COLS}, created_at, ?, ? FROM fridge_items WHERE id = ? RETURNING id`,
    )
    .pluck();
  return new Map(
    ids.map((id) => [
      id,
      copy.get(viewerId, viewerId, ...bumpFridge(db, viewerId), id) as number,
    ]),
  );
}

/** The same for ready dishes: a copy starts from what is left after everyone's portions. */
function copyDishes(db: Database, ownerId: number, viewerId: number) {
  const dishes = db
    .prepare(
      `SELECT * FROM (
         SELECT d.id, d.initial_g + d.adjust_g - (
           SELECT COALESCE(SUM(i.grams + COALESCE(i.given_g, 0)), 0)
           FROM meal_items i WHERE i.ready_dish_id = d.id) AS leftG
         FROM ready_dishes d
         WHERE d.user_id = ? AND d.added_by = ? AND d.discarded_at IS NULL)
       WHERE leftG > 0 ORDER BY id`,
    )
    .all(ownerId, viewerId) as { id: number; leftG: number }[];
  // Only their own recipe: in one's own fridge the app opens this id among one's own (ADR-0082).
  const copy = db.prepare(
    `INSERT INTO ready_dishes (user_id, added_by, recipe_id, ${DISH_COLS}, initial_g, rev)
     SELECT @viewerId, @viewerId,
       (SELECT id FROM recipes WHERE id = d.recipe_id AND user_id = @viewerId), ${DISH_COLS}, @leftG, @rev
     FROM ready_dishes d WHERE d.id = @id`,
  );
  for (const d of dishes)
    copy.run({ ...d, viewerId, rev: bumpRev(db, viewerId) });
  return dishes.length;
}

/**
 * The viewer's recipes linked to items of `ownerId`'s fridge point at the copies; where there is no
 * copy — at nothing (AC-C.28), or with `keepRest` as before.
 */
export function relinkRecipes(
  db: Database,
  ownerId: number,
  viewerId: number,
  copies: Map<number, number>,
  keepRest = false,
) {
  const all = db
    .prepare(
      `SELECT i.id, i.recipe_id AS recipeId, i.fridge_item_id AS itemId
       FROM recipes r JOIN recipe_ingredients i ON i.recipe_id = r.id
         JOIN fridge_items f ON f.id = i.fridge_item_id
       WHERE r.user_id = ? AND f.user_id = ?`,
    )
    .all(viewerId, ownerId) as {
    id: number;
    recipeId: number;
    itemId: number;
  }[];
  const links = keepRest ? all.filter((l) => copies.has(l.itemId)) : all;
  const relink = db.prepare(
    'UPDATE recipe_ingredients SET fridge_item_id = ? WHERE id = ?',
  );
  for (const l of links) relink.run(copies.get(l.itemId) ?? null, l.id);
  const touch = db.prepare('UPDATE recipes SET rev = ? WHERE id = ?');
  for (const id of new Set(links.map((l) => l.recipeId)))
    touch.run(bumpRev(db, viewerId), id);
}

/** What the viewer ate stays taken, whatever they do with those meals later (AC-C.38). */
function settlePortions(db: Database, ownerId: number, viewerId: number) {
  const portions = db
    .prepare(
      `SELECT i.id, i.meal_id AS mealId, i.ready_dish_id AS dishId,
         i.grams + COALESCE(i.given_g, 0) AS g
       FROM ready_dishes d JOIN meal_items i ON i.ready_dish_id = d.id
         JOIN meals m ON m.id = i.meal_id
       WHERE d.user_id = ? AND m.user_id = ?`,
    )
    .all(ownerId, viewerId) as {
    id: number;
    mealId: number;
    dishId: number;
    g: number;
  }[];
  // No rev: the pool the owner and the others see is the same number as before.
  const settle = db.prepare(
    'UPDATE ready_dishes SET adjust_g = adjust_g - ? WHERE id = ?',
  );
  const unlink = db.prepare(
    'UPDATE meal_items SET ready_dish_id = NULL WHERE id = ?',
  );
  for (const p of portions) {
    settle.run(p.g, p.dishId);
    unlink.run(p.id);
  }
  // Not edit_rev: an edit waiting in the viewer's offline queue must not get a conflict.
  const touch = db.prepare('UPDATE meals SET rev = ? WHERE id = ?');
  for (const id of new Set(portions.map((p) => p.mealId)))
    touch.run(bumpRev(db, viewerId), id);
}

/** Undoing a split would otherwise bring the link back, or not find the dish (ADR-0082). */
function unlinkSplits(db: Database, ownerId: number, viewerId: number) {
  const theirs = new Set(
    db
      .prepare('SELECT id FROM ready_dishes WHERE user_id = ?')
      .pluck()
      .all(ownerId) as number[],
  );
  const splits = db
    .prepare(
      'SELECT id, items FROM splits WHERE from_user = ? AND items IS NOT NULL',
    )
    .all(viewerId) as { id: number; items: string }[];
  const save = db.prepare('UPDATE splits SET items = ? WHERE id = ?');
  for (const s of splits) {
    const dishes = JSON.parse(s.items) as SplitDish[];
    let changed = false;
    for (const part of dishes.flatMap((d) => [d.before, d.mine, d.given]))
      if (
        part.source !== 'quick' &&
        part.readyDishId !== undefined &&
        theirs.has(part.readyDishId)
      ) {
        delete part.readyDishId;
        changed = true;
      }
    if (changed) save.run(JSON.stringify(dishes), s.id);
  }
}

/** What stays counts as the owner's, or opening and closing again would copy it once more (E-3). */
function handOver(db: Database, ownerId: number, viewerId: number) {
  const visible = (table: string, gone: string) =>
    db
      .prepare(
        `SELECT id FROM ${table} WHERE user_id = ? AND added_by = ? AND ${gone} IS NULL ORDER BY id`,
      )
      .pluck()
      .all(ownerId, viewerId) as number[];
  const item = db.prepare(
    'UPDATE fridge_items SET rev = ?, fridge_rev = ? WHERE id = ?',
  );
  for (const id of visible('fridge_items', 'deleted_at'))
    item.run(...bumpFridge(db, ownerId), id);
  const dish = db.prepare('UPDATE ready_dishes SET rev = ? WHERE id = ?');
  for (const id of visible('ready_dishes', 'discarded_at'))
    dish.run(bumpRev(db, ownerId), id);
  // Removed and discarded ones too: they can be brought back.
  for (const table of ['fridge_items', 'ready_dishes'])
    db.prepare(
      `UPDATE ${table} SET added_by = user_id WHERE user_id = ? AND added_by = ?`,
    ).run(ownerId, viewerId);
}

/** As stored: whose fridges ended is for the server only; messages from before 0.9.2 lack it. */
type StoredEnded = FridgeEnded & { owners?: number[] };

const readEnded = (db: Database, viewerId: number) => {
  const text = db
    .prepare('SELECT fridge_ended FROM users WHERE id = ?')
    .pluck()
    .get(viewerId) as string | null;
  return text === null ? null : (JSON.parse(text) as StoredEnded);
};

/** Not settings_edited_at: a settings edit waiting offline must not lose to this. */
const saveEnded = (
  db: Database,
  viewerId: number,
  ended: StoredEnded | null,
  rev: number,
) =>
  db
    .prepare('UPDATE users SET fridge_ended = ?, settings_rev = ? WHERE id = ?')
    .run(ended && JSON.stringify(ended), rev, viewerId);

/** The viewer is told until they dismiss it or it opens again; two endings in a row add up. */
function tellViewer(
  db: Database,
  ownerId: number,
  viewerId: number,
  copied: FridgeEnded,
) {
  const before = readEnded(db, viewerId) ?? { items: 0, dishes: 0, owners: [] };
  saveEnded(
    db,
    viewerId,
    {
      items: before.items + copied.items,
      dishes: before.dishes + copied.dishes,
      // Stays unknown over an old message: opening one fridge must not hide the other's.
      owners: before.owners && [...new Set([...before.owners, ownerId])],
    },
    bumpRev(db, viewerId),
  );
}

/**
 * `ownerId` opened their fridge to the viewer again: the message that it ended goes, unless it
 * lists copies or is about someone else's too (ADR-0082 §5). Call it inside a transaction.
 */
export function clearFridgeEnded(
  db: Database,
  ownerId: number,
  viewerId: number,
) {
  const ended = readEnded(db, viewerId);
  if (!ended?.owners?.includes(ownerId) || ended.items || ended.dishes) return;
  const owners = ended.owners.filter((id) => id !== ownerId);
  if (owners.length)
    // No new rev: the viewer sees the same message.
    db.prepare('UPDATE users SET fridge_ended = ? WHERE id = ?').run(
      JSON.stringify({ ...ended, owners } satisfies StoredEnded),
      viewerId,
    );
  else saveEnded(db, viewerId, null, bumpRev(db, viewerId));
}

/**
 * The only way to close `ownerId`'s fridge to `viewerId` (ADR-0075 §7): the owner keeps everything,
 * the viewer gets a copy of what they added. Does nothing when it is closed already, so the copy is
 * made once. Call it inside a transaction, and before the link or either account is deleted.
 */
export function endFridgeAccess(
  db: Database,
  ownerId: number,
  viewerId: number,
) {
  const { changes } = db
    .prepare(
      'UPDATE people SET share_fridge = 0 WHERE user_id = ? AND person_id = ? AND share_fridge = 1',
    )
    .run(ownerId, viewerId);
  if (!changes) return;
  const copies = copyItems(db, ownerId, viewerId);
  // Before settlePortions: the viewer's portions are still counted by their links.
  const dishes = copyDishes(db, ownerId, viewerId);
  relinkRecipes(db, ownerId, viewerId, copies);
  settlePortions(db, ownerId, viewerId);
  unlinkSplits(db, ownerId, viewerId);
  handOver(db, ownerId, viewerId);
  tellViewer(db, ownerId, viewerId, { items: copies.size, dishes });
  bumpPeople(db, ownerId);
  bumpPeople(db, viewerId);
}
