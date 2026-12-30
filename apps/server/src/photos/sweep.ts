import { readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Database } from 'better-sqlite3';
import { sweepSplits } from '../splits/close.js';
import { bumpRev } from '../sync/rev.js';
import { removePhoto } from './store.js';

export const SWEEP_INTERVAL_MS = 3_600_000;
/** An upload not saved into a meal within 30 days is abandoned; the offline queue may hold its meal that long (ADR-0008). */
export const ORPHAN_AGE_MS = 30 * 86_400_000;

// `<photoId>.jpg|.webp`, optionally with the `.tmp` suffix of an unfinished write.
const FILE_RE = /^([A-Za-z0-9_-]{22})\.(jpg|webp)(\.tmp)?$/;

/**
 * Drink entry photos whose full file ran out: the period counts from the latest entry that shares the
 * photo (ADR-0091 §3), `< now` as for meals. `days` replaces the user's own setting.
 */
export const expiredDrinkPhotos = (
  db: Database,
  now: number,
  userId: number | null = null,
  days?: number | null,
) =>
  db
    .prepare(
      `SELECT e.user_id AS userId, e.photo_id AS photoId
       FROM drink_entries e JOIN users u ON u.id = e.user_id
       WHERE e.photo_id IS NOT NULL AND (@userId IS NULL OR e.user_id = @userId)
       GROUP BY e.user_id, e.photo_id
       HAVING max(e.photo_full) = 1
         AND max(e.taken_at) + iif(@own, u.photo_retention_days, @days) * 86400000 < @now`,
    )
    .all({ now, userId, days: days ?? null, own: +(days === undefined) }) as {
    userId: number;
    photoId: string;
  }[];

const list = (dir: string) => readdir(dir).catch(() => [] as string[]);

/**
 * Closes expired offers (ADR-0073 §5), then deletes the photos of closed ones, expired full photos
 * (keeping the preview and the meal or drink entries), files nothing owns older than 30 days, and the photo folders of
 * deleted users. Only names the server itself creates are touched.
 */
export async function sweepPhotos(db: Database, dataDir: string, now: number) {
  sweepSplits(db, now);
  // DB first, files second: a crash in between leaves a stray file for the next sweep, never a meal without its photo.
  const expired = db.transaction(() => {
    const rows = db
      .prepare(
        `SELECT id, user_id AS userId, photo_id AS photoId FROM meals
         WHERE photo_full = 1 AND photo_expires_at < ?`,
      )
      .all(now) as { id: number; userId: number; photoId: string }[];
    const update = db.prepare(
      'UPDATE meals SET photo_full = 0, rev = ? WHERE id = ?',
    );
    for (const r of rows) update.run(bumpRev(db, r.userId), r.id);
    const drinkPhotos = expiredDrinkPhotos(db, now);
    const entries = db
      .prepare(
        'SELECT id FROM drink_entries WHERE user_id = ? AND photo_id = ?',
      )
      .pluck();
    const updateEntry = db.prepare(
      'UPDATE drink_entries SET photo_full = 0, rev = ? WHERE id = ?',
    );
    for (const p of drinkPhotos)
      for (const id of entries.all(p.userId, p.photoId))
        updateEntry.run(bumpRev(db, p.userId), id);
    return [...rows, ...drinkPhotos];
  })();
  await Promise.all(
    expired.map((r) => removePhoto(dataDir, r.userId, r.photoId, ['full'])),
  );

  // Read once, when the meal is saved: kept as long as an unsaved upload (ADR-0052 §5).
  db.prepare('DELETE FROM photo_ai WHERE at < ?').run(now - ORPHAN_AGE_MS);

  const root = join(dataDir, 'photos');
  const userExists = db.prepare('SELECT 1 FROM users WHERE id = ?');
  // Entries that share a photo have the same photo_full.
  const logged = db.prepare(
    `SELECT photo_full FROM meals WHERE user_id = @u AND photo_id = @p
     UNION ALL SELECT photo_full FROM drink_entries WHERE user_id = @u AND photo_id = @p`,
  );
  // Recipe and own drink photos are kept whole while the owner lives; retention applies to
  // meals and drink entries only (ADR-0023 §7, ADR-0046 §1). A deleted drink has no photo_id.
  const recipe = db.prepare(
    `SELECT 1 FROM recipes WHERE user_id = @u AND photo_id = @p
     UNION ALL SELECT 1 FROM recipe_steps s JOIN recipes r ON r.id = s.recipe_id
     WHERE r.user_id = @u AND s.photo_id = @p
     UNION ALL SELECT 1 FROM drinks WHERE user_id = @u AND photo_id = @p`,
  );
  const offer = db
    .prepare(
      "SELECT status FROM splits WHERE to_user = ? AND photo_id = ? AND status <> 'accepted'",
    )
    .pluck();
  for (const name of await list(root)) {
    if (!/^[1-9]\d*$/.test(name)) continue;
    const dir = join(root, name);
    const userId = Number(name);
    if (!userExists.get(userId)) {
      await rm(dir, { recursive: true, force: true });
      continue;
    }
    for (const file of await list(dir)) {
      const m = FILE_RE.exec(file);
      if (!m) continue;
      const offered = offer.get(userId, m[1]) as string | undefined;
      if (offered) {
        // Closed: the removal right after closing failed, no need to wait 30 days.
        if (offered !== 'pending') await rm(join(dir, file), { force: true });
        continue;
      }
      const row = logged.get({ u: userId, p: m[1] }) as
        { photo_full: number } | undefined;
      const kept =
        !m[3] &&
        ((row && (m[2] === 'webp' || row.photo_full === 1)) ||
          recipe.get({ u: userId, p: m[1] }));
      if (kept) continue;
      const path = join(dir, file);
      const info = await stat(path).catch(() => null);
      if (info && info.mtimeMs < now - ORPHAN_AGE_MS)
        await rm(path, { force: true });
    }
  }
}
