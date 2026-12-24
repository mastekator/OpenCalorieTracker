import type { Database } from 'better-sqlite3';
import type { SharedFridge } from '@oct/shared';
import { dishFor, readyRows } from '../recipes/ready.js';
import { itemFor, type FridgeRow } from './routes.js';

/** Older dishes are not sent to others, even with something left. */
export const READY_SHARED_MS = 30 * 86_400_000;

/**
 * The owner's fridge as `viewerId` sees it (ADR-0075 §2, ADR-0081); check `sharesWith` in the same
 * transaction. Fields are listed by name, so a new one is not shared by accident.
 */
export function readSharedFridge(
  db: Database,
  ownerId: number,
  viewerId: number,
  cursor: number,
): SharedFridge {
  const last = db
    .prepare('SELECT fridge_rev FROM users WHERE id = ?')
    .pluck()
    .get(ownerId) as number;
  // Ahead of the server: the database was restored from a backup. Items older than the counter have
  // fridge_rev 0, so the first load goes by what is live.
  const where =
    cursor === 0 || cursor > last
      ? 'deleted_at IS NULL'
      : 'fridge_rev > @cursor';
  const items = db
    .prepare(
      `SELECT * FROM fridge_items WHERE user_id = @ownerId AND ${where} ORDER BY id`,
    )
    .all({ ownerId, cursor }) as FridgeRow[];
  return {
    cursor: last,
    items: items.map(itemFor(db, viewerId)).map((i) => ({
      id: i.id,
      name: i.name,
      qty: i.qty,
      unit: i.unit,
      pieceG: i.pieceG,
      per100: i.per100,
      source: i.source,
      foodId: i.foodId,
      barcode: i.barcode,
      createdAt: i.createdAt,
      deletedAt: i.deletedAt,
      fridgeRev: i.fridgeRev,
      addedBy: i.addedBy,
    })),
    // By id: the order of rev would tell what was eaten from last. The pool, not what is left of it:
    // a dish the viewer ate up stays, or undoing their portion offline would not bring it back.
    ready: readyRows(
      db,
      viewerId,
      'd.user_id = ? AND d.discarded_at IS NULL AND d.cooked_at >= ? ORDER BY d.id',
      ownerId,
      Date.now() - READY_SHARED_MS,
    )
      .filter((r) => r.pool_g > 0)
      .map(dishFor(db, viewerId))
      .map((d) => ({
        id: d.id,
        recipeId: d.recipeId,
        name: d.name,
        per100: d.per100,
        servingG: d.servingG,
        poolG: d.poolG,
        cookedAt: d.cookedAt,
        discardedAt: d.discardedAt,
        addedBy: d.addedBy,
      })),
  };
}
