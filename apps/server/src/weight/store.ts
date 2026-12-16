import type { Database } from 'better-sqlite3';
import type { Diet, ManualNorm, Profile } from '@oct/shared';
import { writeProfile } from '../profile/norm.js';
import { bumpRev } from '../sync/rev.js';

/**
 * Saves the day's weighing, replacing one already there; call inside a transaction. No
 * `bodyFatPct` keeps the stored one, `null` clears it (ADR-0065 §2). A write of the user is no
 * longer the import's.
 */
export function putWeighing(
  db: Database,
  userId: number,
  date: string,
  weightKg: number,
  bodyFatPct?: number | null,
) {
  const fat =
    bodyFatPct === undefined ? '' : ', body_fat_pct = excluded.body_fat_pct';
  db.prepare(
    `INSERT INTO weighings (user_id, date, weight_kg, body_fat_pct, rev, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_id, date) DO UPDATE SET
       weight_kg = excluded.weight_kg${fat}, import_id = NULL, rev = excluded.rev, updated_at = excluded.updated_at`,
  ).run(
    userId,
    date,
    weightKg,
    bodyFatPct ?? null,
    bumpRev(db, userId),
    Date.now(),
  );
}

/** Marks the day's weighing deleted (NULL keeps it for sync); no weighing is a no-op. Inside a transaction. */
export function deleteWeighing(db: Database, userId: number, date: string) {
  const exists = db
    .prepare(
      'SELECT 1 FROM weighings WHERE user_id = ? AND date = ? AND weight_kg IS NOT NULL',
    )
    .get(userId, date);
  if (!exists) return;
  db.prepare(
    'UPDATE weighings SET weight_kg = NULL, body_fat_pct = NULL, import_id = NULL, rev = ?, updated_at = ? WHERE user_id = ? AND date = ?',
  ).run(bumpRev(db, userId), Date.now(), userId, date);
}

/**
 * Writes an imported weighing (ADR-0065 §4) on a day without one; a live weighing is never
 * overwritten, a deleted day is free. Inside a transaction.
 */
export function importWeighing(
  db: Database,
  userId: number,
  importId: number,
  date: string,
  weightKg: number,
  bodyFatPct: number | null,
) {
  const live = db
    .prepare(
      'SELECT 1 FROM weighings WHERE user_id = ? AND date = ? AND weight_kg IS NOT NULL',
    )
    .get(userId, date);
  if (live) return;
  db.prepare(
    `INSERT INTO weighings (user_id, date, weight_kg, body_fat_pct, import_id, rev, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_id, date) DO UPDATE SET
       weight_kg = excluded.weight_kg, body_fat_pct = excluded.body_fat_pct,
       import_id = excluded.import_id, rev = excluded.rev, updated_at = excluded.updated_at
     WHERE weighings.weight_kg IS NULL`,
  ).run(
    userId,
    date,
    weightKg,
    bodyFatPct,
    importId,
    bumpRev(db, userId),
    Date.now(),
  );
}

/**
 * Deletes the weighings import `importId` still holds; ones the user edited since are no longer
 * the import's (putWeighing clears `import_id`) and stay. Inside a transaction.
 */
export function deleteImportWeighings(
  db: Database,
  userId: number,
  importId: number,
) {
  const dates = db
    .prepare(
      'SELECT date FROM weighings WHERE user_id = ? AND import_id = ? AND weight_kg IS NOT NULL',
    )
    .pluck()
    .all(userId, importId) as string[];
  for (const date of dates) deleteWeighing(db, userId, date);
}

/**
 * The profile weight follows the latest weighing by date (ADR-0016 §2); with no weighings the
 * profile is left as is, so deleting the last one never erases it (E-9.7). Inside a transaction.
 */
export function syncProfileWeight(db: Database, userId: number) {
  const latest = db
    .prepare(
      'SELECT weight_kg FROM weighings WHERE user_id = ? AND weight_kg IS NOT NULL ORDER BY date DESC LIMIT 1',
    )
    .pluck()
    .get(userId) as number | undefined;
  if (latest === undefined) return;
  const current = db
    .prepare('SELECT weight_kg FROM profiles WHERE user_id = ?')
    .pluck()
    .get(userId) as number | null | undefined;
  if (current === latest) return;
  db.prepare(
    `INSERT INTO profiles (user_id, weight_kg, rev, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (user_id) DO UPDATE SET
       weight_kg = excluded.weight_kg, rev = excluded.rev, updated_at = excluded.updated_at`,
  ).run(userId, latest, bumpRev(db, userId), Date.now());
}

/**
 * Saves the profile; a new weight first becomes today's weighing (AC-9.10), so in the usual case
 * the profile's rev is the last one. The profile weight then follows the latest weighing either
 * way, so a full-replace PUT cannot drift from the diary. A new goal or target weight drops the
 * check-in's "keep going" mark, so reaching the goal again is reported again. Inside a transaction.
 */
export function saveProfile(
  db: Database,
  userId: number,
  p: Profile,
  m: ManualNorm | null,
  old: Profile,
  today: string,
  diet?: Diet,
) {
  if (p.weightKg !== null && p.weightKg !== old.weightKg)
    putWeighing(db, userId, today, p.weightKg);
  if (
    (p.goal !== old.goal || p.targetWeightKg !== old.targetWeightKg) &&
    db
      .prepare('SELECT goal_kept_at_kg FROM users WHERE id = ?')
      .pluck()
      .get(userId) !== null
  )
    // settings_rev moves so other devices drop the mark on sync (ADR-0011 §3).
    db.prepare(
      'UPDATE users SET goal_kept_at_kg = NULL, settings_rev = ? WHERE id = ?',
    ).run(bumpRev(db, userId), userId);
  writeProfile(db, userId, p, m, diet);
  syncProfileWeight(db, userId);
}
