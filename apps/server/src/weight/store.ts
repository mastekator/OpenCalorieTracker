import type { Database } from 'better-sqlite3';
import type { Diet, ManualNorm, Profile } from '@oct/shared';
import { writeProfile } from '../profile/norm.js';
import { bumpRev } from '../sync/rev.js';

/**
 * Saves the day's weighing, replacing one already there; call inside a transaction. No
 * `bodyFatPct` keeps the stored one, `null` clears it (ADR-0065 §2). A write of the user is no
 * longer the import's, one over a weighing from Health marks it edited, and one over a deleted
 * weighing from Health drops its `health_id` (ADR-0066 §1).
 * With `healthId` it is written from Health: a live weighing entered by hand or a deletion of
 * that same sample stays. Returns whether anything was written.
 */
export function putWeighing(
  db: Database,
  userId: number,
  date: string,
  weightKg: number,
  bodyFatPct?: number | null,
  healthId?: string,
) {
  if (healthId !== undefined) {
    const row = db
      .prepare(
        'SELECT weight_kg AS kg, health_id AS id, health_edited AS edited FROM weighings WHERE user_id = ? AND date = ?',
      )
      .get(userId, date) as
      { kg: number | null; id: string | null; edited: number } | undefined;
    if (row && row.kg !== null && (row.id === null || row.edited)) return false;
    if (row && row.kg === null && row.id === healthId) return false;
  }
  const fat =
    bodyFatPct === undefined ? '' : ', body_fat_pct = excluded.body_fat_pct';
  // Typed over the user's deletion it is a new weighing of their own; the old sample is then
  // kept out only by the device's `seen`, which has already read it (OCT-1161).
  const origin =
    healthId === undefined
      ? 'health_id = CASE WHEN weighings.weight_kg IS NULL THEN NULL ELSE weighings.health_id END, health_edited = weighings.weight_kg IS NOT NULL AND weighings.health_id IS NOT NULL'
      : 'health_id = excluded.health_id, health_edited = 0';
  db.prepare(
    `INSERT INTO weighings (user_id, date, weight_kg, body_fat_pct, health_id, rev, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_id, date) DO UPDATE SET
       weight_kg = excluded.weight_kg${fat}, import_id = NULL, ${origin}, rev = excluded.rev, updated_at = excluded.updated_at`,
  ).run(
    userId,
    date,
    weightKg,
    bodyFatPct ?? null,
    healthId ?? null,
    bumpRev(db, userId),
    Date.now(),
  );
  return true;
}

/**
 * Marks the day's weighing deleted (NULL keeps it for sync); no weighing is a no-op. Inside a
 * transaction. The user's deletion keeps `health_id`, so the same Health sample never returns;
 * with `healthId` (deleted in Health) only an unedited weighing from that sample goes; it keeps
 * the id too, so a late repeat of that sample from another device stays out, while its day is
 * free for another sample (ADR-0066 §1, OCT-1172). `forget` drops the id, so the sample may
 * come back. Returns whether anything was deleted.
 */
export function deleteWeighing(
  db: Database,
  userId: number,
  date: string,
  healthId?: string,
  forget = false,
) {
  const exists = db
    .prepare(
      `SELECT 1 FROM weighings WHERE user_id = ? AND date = ? AND weight_kg IS NOT NULL${
        healthId === undefined ? '' : ' AND health_id = ? AND health_edited = 0'
      }`,
    )
    .get(userId, date, ...(healthId === undefined ? [] : [healthId]));
  if (!exists) return false;
  db.prepare(
    `UPDATE weighings SET weight_kg = NULL, body_fat_pct = NULL, import_id = NULL${
      forget ? ', health_id = NULL' : ''
    }, rev = ?, updated_at = ? WHERE user_id = ? AND date = ?`,
  ).run(bumpRev(db, userId), Date.now(), userId, date);
  return true;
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
       import_id = excluded.import_id, health_id = NULL, health_edited = 0,
       rev = excluded.rev, updated_at = excluded.updated_at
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
 * "Delete weighings from Health" (ADR-0066 §1): the unedited ones; edited, typed and imported
 * stay. As deleted in Health, so turning the sync on again brings them back. Inside a transaction.
 */
export function deleteHealthWeighings(db: Database, userId: number) {
  const rows = db
    .prepare(
      'SELECT date, health_id AS id FROM weighings WHERE user_id = ? AND health_id IS NOT NULL AND health_edited = 0 AND weight_kg IS NOT NULL',
    )
    .all(userId) as { date: string; id: string }[];
  for (const r of rows) deleteWeighing(db, userId, r.date, r.id, true);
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
