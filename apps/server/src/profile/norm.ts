import type { Database } from 'better-sqlite3';
import {
  effectiveNorm,
  NO_DIET,
  type Diet,
  type ManualNorm,
  type Profile,
  type ProfileResponse,
} from '@oct/shared';
import { hasDiet } from '../ai/diet.js';
import { bumpRev } from '../sync/rev.js';

interface ProfileRow {
  sex: 'male' | 'female' | null;
  birth_date: string | null;
  height_cm: number | null;
  weight_kg: number | null;
  activity: ProfileResponse['profile']['activity'];
  goal: ProfileResponse['profile']['goal'];
  target_weight_kg: number | null;
  deadline: string | null;
  target_fat_pct: number | null;
  kcal_override: number | null;
  protein_pct: number | null;
  fat_pct: number | null;
  carbs_pct: number | null;
  norm_adaptive_at: string | null;
  diet_type: Diet['type'];
  diet_avoid: string;
  diet_custom: string | null;
  rev: number;
}

/** The user's stored profile; no row yet means every field is null (AC-1.3). */
export function readProfile(db: Database, userId: number): ProfileResponse {
  const r = db
    .prepare('SELECT * FROM profiles WHERE user_id = ?')
    .get(userId) as ProfileRow | undefined;
  return {
    profile: {
      sex: r?.sex ?? null,
      birthDate: r?.birth_date ?? null,
      heightCm: r?.height_cm ?? null,
      weightKg: r?.weight_kg ?? null,
      activity: r?.activity ?? null,
      goal: r?.goal ?? null,
      targetWeightKg: r?.target_weight_kg ?? null,
      deadline: r?.deadline ?? null,
      targetFatPct: r?.target_fat_pct ?? null,
    },
    // The CHECK constraint keeps the four manual columns all set or all null.
    manual:
      r?.kcal_override == null
        ? null
        : {
            kcal: r.kcal_override,
            proteinPct: r.protein_pct!,
            fatPct: r.fat_pct!,
            carbsPct: r.carbs_pct!,
            adaptiveAt: r.norm_adaptive_at,
          },
    diet: r
      ? {
          type: r.diet_type,
          avoid: JSON.parse(r.diet_avoid) as Diet['avoid'],
          custom: r.diet_custom,
        }
      : NO_DIET,
    rev: r?.rev ?? 0,
  };
}

/** The norm the day's remainder is counted from (ADR-0010, ADR-0014 §5); null when there is none. */
export function getDailyNorm(db: Database, userId: number, today: string) {
  const { profile, manual } = readProfile(db, userId);
  return effectiveNorm(profile, manual, today);
}

/**
 * Saves the profile and manual norm (null clears it) with a new rev; call inside a transaction.
 * No `diet` or `targetFatPct` keeps the stored one (a client that predates it).
 * An emptied diet takes the recipe checks made for it along (ADR-0078 §2).
 */
export function writeProfile(
  db: Database,
  userId: number,
  p: Profile,
  m: ManualNorm | null,
  diet?: Diet,
) {
  db.prepare(
    `INSERT INTO profiles (user_id, sex, birth_date, height_cm, weight_kg, activity, goal,
       target_weight_kg, deadline, kcal_override, protein_pct, fat_pct, carbs_pct, norm_adaptive_at, updated_at, rev,
       diet_type, diet_avoid, diet_custom, target_fat_pct)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
       coalesce(?, 'none'), coalesce(?, '[]'), ?, ?)
     ON CONFLICT (user_id) DO UPDATE SET
       sex = excluded.sex, birth_date = excluded.birth_date, height_cm = excluded.height_cm,
       weight_kg = excluded.weight_kg, activity = excluded.activity, goal = excluded.goal,
       target_weight_kg = excluded.target_weight_kg, deadline = excluded.deadline,
       kcal_override = excluded.kcal_override, protein_pct = excluded.protein_pct,
       fat_pct = excluded.fat_pct, carbs_pct = excluded.carbs_pct,
       norm_adaptive_at = excluded.norm_adaptive_at,
       updated_at = excluded.updated_at, rev = excluded.rev,
       diet_type = iif(?, excluded.diet_type, diet_type),
       diet_avoid = iif(?, excluded.diet_avoid, diet_avoid),
       diet_custom = iif(?, excluded.diet_custom, diet_custom),
       target_fat_pct = iif(?, excluded.target_fat_pct, target_fat_pct)`,
  ).run(
    userId,
    p.sex,
    p.birthDate,
    p.heightCm,
    p.weightKg,
    p.activity,
    p.goal,
    p.targetWeightKg,
    p.deadline,
    m?.kcal ?? null,
    m?.proteinPct ?? null,
    m?.fatPct ?? null,
    m?.carbsPct ?? null,
    m?.adaptiveAt ?? null,
    Date.now(),
    bumpRev(db, userId),
    diet?.type ?? null,
    diet ? JSON.stringify(diet.avoid) : null,
    diet?.custom ?? null,
    p.targetFatPct ?? null,
    +!!diet,
    +!!diet,
    +!!diet,
    +(p.targetFatPct !== undefined),
  );
  if (diet && !hasDiet(diet))
    db.prepare('DELETE FROM recipe_checks WHERE user_id = ?').run(userId);
}
