import { z } from 'zod';
import { HEIGHT_CM, round1 } from '../units.js';
import {
  bodyFatPctSchema,
  weightKgSchema as weightKg,
} from '../weight/schemas.js';
import { addDays, addYears, ageYears } from '../dates.js';

export const sexSchema = z.enum(['male', 'female']);
export type Sex = z.infer<typeof sexSchema>;

export const activitySchema = z.enum([
  'minimal',
  'light',
  'moderate',
  'high',
  'very_high',
]);
export type Activity = z.infer<typeof activitySchema>;

export const goalSchema = z.enum(['lose', 'maintain', 'gain']);
export type Goal = z.infer<typeof goalSchema>;

export const ACTIVITY_FACTORS: Record<Activity, number> = {
  minimal: 1.2,
  light: 1.375,
  moderate: 1.55,
  high: 1.725,
  very_high: 1.9,
};

export const KCAL_FLOOR: Record<Sex, number> = { male: 1500, female: 1200 };

export const DEFAULT_MANUAL_PCT = { protein: 20, fat: 30, carbs: 50 } as const;

/**
 * Profile in cm and kg; every field may be empty (partial profile, AC-1.3).
 * Rules that depend on today or on what changed are separate functions below.
 */
export const profileSchema = z
  .object({
    sex: sexSchema.nullable(),
    birthDate: z.iso.date().nullable(),
    heightCm: z.number().min(HEIGHT_CM.min).max(HEIGHT_CM.max).nullable(),
    weightKg: weightKg.nullable(),
    activity: activitySchema.nullable(),
    goal: goalSchema.nullable(),
    targetWeightKg: weightKg.nullable(),
    deadline: z.iso.date().nullable(),
    /** Body fat goal, % (ADR-0070 §1): any goal, needs no target weight; absent = not sent by an older client. */
    targetFatPct: bodyFatPctSchema.nullable().optional(),
  })
  .refine(
    (p) => p.targetWeightKg === null || p.goal === 'lose' || p.goal === 'gain',
    { path: ['targetWeightKg'], message: 'target_requires_lose_or_gain' },
  )
  .refine((p) => p.deadline === null || p.targetWeightKg !== null, {
    path: ['deadline'],
    message: 'deadline_requires_target',
  });
export type Profile = z.infer<typeof profileSchema>;

export const manualNormSchema = z
  .object({
    kcal: z.number().int().min(800).max(6000),
    proteinPct: z.number().int().min(0).max(100),
    fatPct: z.number().int().min(0).max(100),
    carbsPct: z.number().int().min(0).max(100),
    /** Day the norm was applied from the actual expenditure (ADR-0045 §2); null or absent = set by hand. */
    adaptiveAt: z.iso.date().nullable().optional(),
  })
  .refine((m) => m.proteinPct + m.fatPct + m.carbsPct === 100, {
    message: 'pct_sum_not_100',
  });
export type ManualNorm = z.infer<typeof manualNormSchema>;

/** Deadline must be 2 weeks – 2 years from today; the server checks it only when it changed (E-1.8). */
export const deadlineError = (deadline: string, today: string) => {
  if (deadline < addDays(today, 14)) return 'deadline_too_soon';
  if (deadline > addYears(today, 2)) return 'deadline_too_far';
  return null;
};

/** Under 18 is not an error: it yields `minor` (AC-4.1). */
export const birthDateError = (birthDate: string, today: string) => {
  if (birthDate > today) return 'birth_date_in_future';
  if (ageYears(birthDate, today) > 100) return 'age_over_100';
  return null;
};

/**
 * Target below current weight to lose, above to gain. Checked only when goal or
 * target changed, so saving a new weight after reaching the goal works (E-1.7).
 */
export const targetWeightError = (p: Profile) => {
  if (p.targetWeightKg === null || p.weightKg === null) return null;
  if (p.goal === 'lose' && p.targetWeightKg >= p.weightKg)
    return 'target_not_below_weight';
  if (p.goal === 'gain' && p.targetWeightKg <= p.weightKg)
    return 'target_not_above_weight';
  return null;
};

/**
 * To lose, the body fat goal is below the current % as the user sees it (ADR-0070 §1). Without
 * readings (`basis` null) there is nothing to compare. Checked like `targetWeightError`.
 */
export const targetFatError = (p: Profile, basis: { fatPct: number } | null) =>
  p.goal === 'lose' &&
  p.targetFatPct != null &&
  basis !== null &&
  p.targetFatPct >= round1(basis.fatPct)
    ? 'target_fat_not_below_current'
    : null;

export const DIET_TYPES = [
  'none',
  'pescatarian',
  'vegetarian',
  'vegan',
] as const;
export const DIET_AVOIDS = [
  'lactose_free',
  'gluten_free',
  'halal',
  'kosher',
] as const;
export const DIET_CUSTOM_MAX = 100;

/** Dietary restrictions (ADR-0029 §1); `avoid` comes back deduplicated in list order. */
export const dietSchema = z.object({
  type: z.enum(DIET_TYPES),
  avoid: z
    .array(z.enum(DIET_AVOIDS))
    .transform((a) => DIET_AVOIDS.filter((x) => a.includes(x))),
  custom: z
    .string()
    .trim()
    .max(DIET_CUSTOM_MAX)
    .nullable()
    .transform((s) => s || null),
});
export type Diet = z.infer<typeof dietSchema>;

/** Whether there is any restriction at all. */
export const hasDiet = (d: Diet) =>
  d.type !== 'none' || d.avoid.length > 0 || !!d.custom;
export const NO_DIET: Diet = { type: 'none', avoid: [], custom: null };

/**
 * `PUT /api/profile` body: full replacement of the profile and the manual norm.
 * `diet` is optional so a client that predates it does not clear it.
 */
export const profileRequestSchema = z.object({
  profile: profileSchema,
  manual: manualNormSchema.nullable(),
  diet: dietSchema.optional(),
});
export type ProfileRequest = z.infer<typeof profileRequestSchema>;

export interface ProfileResponse extends ProfileRequest {
  rev: number;
}
