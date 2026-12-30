import type { Database } from 'better-sqlite3';
import type { SplitStatus } from '@oct/shared';
import { removePhoto } from '../photos/store.js';
import { bumpPeople, bumpRev } from '../sync/rev.js';

const DAY_MS = 86_400_000;
export const SPLIT_TTL_MS = 7 * DAY_MS;
/** A closed offer whose meal is gone has nothing to restore (ADR-0073 §7). */
const KEEP_CLOSED_MS = 30 * DAY_MS;

/** A photo copy in the recipient's folder. */
export interface SplitPhoto {
  userId: number;
  photoId: string;
}

/**
 * The only way out of `pending` without an answer from the recipient: closes the waiting offers
 * matching `where` and returns their photos. Call inside a transaction, then `removeSplitPhotos`.
 */
export function closeSplits(
  db: Database,
  status: Exclude<SplitStatus, 'pending' | 'accepted'>,
  where: string,
  params: Record<string, number>,
): SplitPhoto[] {
  const rows = db
    .prepare(
      `SELECT id, from_user AS fromUser, to_user AS toUser, photo_id AS photoId
       FROM splits WHERE status = 'pending' AND (${where})`,
    )
    .all(params) as {
    id: number;
    fromUser: number;
    toUser: number;
    photoId: string | null;
  }[];
  const close = db.prepare(
    'UPDATE splits SET status = ?, rev = ? WHERE id = ?',
  );
  for (const r of rows) {
    close.run(status, bumpRev(db, r.fromUser), r.id);
    bumpPeople(db, r.toUser);
  }
  return rows.flatMap((r) =>
    r.photoId ? [{ userId: r.toUser, photoId: r.photoId }] : [],
  );
}

/**
 * The meal describes the whole again: what was given before is in it, and never comes back, even
 * once the meal is split anew (ADR-0093 §7). Call inside the transaction of the edit.
 */
export function markWhole(db: Database, userId: number, mealClientId: string) {
  const ids = db
    .prepare(
      `SELECT id FROM splits WHERE from_user = ? AND meal_client_id = ? AND status <> 'accepted'
         AND restored_at IS NULL AND hidden_at IS NULL AND whole_at IS NULL`,
    )
    .pluck()
    .all(userId, mealClientId) as number[];
  const mark = db.prepare(
    'UPDATE splits SET whole_at = ?, rev = ? WHERE id = ?',
  );
  for (const id of ids) mark.run(Date.now(), bumpRev(db, userId), id);
}

/** Before a recipient's account is deleted: their name leaves the senders' rows, closed long ago or not. */
export function forgetRecipient(db: Database, userId: number) {
  const rows = db
    .prepare(
      'SELECT id, from_user AS fromUser FROM splits WHERE to_user = ? AND to_name IS NOT NULL',
    )
    .all(userId) as { id: number; fromUser: number }[];
  const forget = db.prepare(
    'UPDATE splits SET to_name = NULL, rev = ? WHERE id = ?',
  );
  for (const r of rows) forget.run(bumpRev(db, r.fromUser), r.id);
}

/** After the commit. The offer is closed already; a file that stays is retried by the hourly sweep. */
export async function removeSplitPhotos(dataDir: string, photos: SplitPhoto[]) {
  for (const { userId, photoId } of photos)
    await removePhoto(dataDir, userId, photoId).catch((err) =>
      console.error(
        `[splits] photo not removed: ${(err as NodeJS.ErrnoException).code}`,
      ),
    );
}

/** Overdue but not swept yet: closed first and for good, whatever the request then answers. */
export const closeOverdue = (
  db: Database,
  dataDir: string,
  id: number,
  now: number,
) =>
  removeSplitPhotos(
    dataDir,
    db.transaction(() =>
      closeSplits(db, 'expired', 'id = @id AND expires_at <= @now', {
        id,
        now,
      }),
    )(),
  );

/** Hourly, before the photo sweep, which removes the files of closed offers. */
export const sweepSplits = (db: Database, now: number) =>
  db.transaction(() => {
    closeSplits(db, 'expired', 'expires_at <= @now', { now });
    db.prepare(
      `DELETE FROM splits WHERE status <> 'pending' AND expires_at < ?
         AND NOT EXISTS (SELECT 1 FROM meals m
           WHERE m.user_id = splits.from_user AND m.client_id = splits.meal_client_id)`,
    ).run(now - KEEP_CLOSED_MS);
  })();
