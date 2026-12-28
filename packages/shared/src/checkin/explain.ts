import { z } from 'zod';
import { activityForAi, type AiActivity } from '../activity.js';
import { ageYears } from '../dates.js';
import type { EnergyDay } from '../energy.js';
import type { Macros } from '../norm/calculate.js';
import type { Profile } from '../norm/schemas.js';
import type { ErrorCode } from '../index.js';
import { LOCALES, type Locale } from '../locales.js';
import {
  dishesOf,
  isLowIntake,
  mealTimesOf,
  type ReportMeal,
} from '../report/report.js';
import type { CheckinConclusion, WeekCheckin } from './checkin.js';

/** Provider calls for one week's explanation (ADR-0058 §5). */
export const CHECKIN_EXPLAIN_WEEK_LIMIT = 3;

/** `POST /api/checkin/explanation` (ADR-0058 §2); `refresh` asks again for a ready or failed row. */
export const checkinExplainRequestSchema = z.object({
  /** Monday of the week before `today`. */
  week: z.iso.date(),
  today: z.iso.date(),
  useProfile: z.boolean(),
  locale: z.enum(LOCALES),
  refresh: z.boolean().optional(),
});
export type CheckinExplainRequest = z.infer<typeof checkinExplainRequestSchema>;

/** The model's answer (ADR-0058 §6): two short paragraphs, 500 characters together. */
const paragraphs = z.object({
  happened: z.string().trim().min(1).max(300),
  toTry: z.string().trim().min(1).max(250),
});
const fits = (t: z.infer<typeof paragraphs>) =>
  t.happened.length + t.toTry.length <= 500;
export const checkinTextSchema = paragraphs.refine(fits, {
  message: 'too_long',
});
/** The answer when activity went out (ADR-0079 §6): `move` words the step, null without one. */
export const checkinMoveTextSchema = paragraphs
  .extend({ move: z.string().trim().max(200).nullable() })
  .refine(fits, { message: 'too_long' });
/** The stored text of either kind. */
export const checkinStoredTextSchema = z.union([
  checkinMoveTextSchema,
  checkinTextSchema,
]);
export type CheckinText = z.infer<typeof checkinTextSchema> & {
  move?: string | null;
};

/** The user's one explanation row (ADR-0058 §1): `GET /api/checkin/explanation` and `/api/sync`. */
export interface CheckinExplanation {
  /** Monday of the week the text is about. */
  week: string;
  status: 'pending' | 'ready' | 'failed';
  error: ErrorCode | null;
  text: CheckinText | null;
  /**
   * `checkinFingerprint` of the data behind `text`; another one now means the week's data changed.
   * This, `locale`, `useProfile` and `useActivity` describe the stored text, also while a refresh
   * is pending or after it failed; without a text, the current request.
   */
  fingerprint: string;
  locale: Locale;
  useProfile: boolean;
  /** The model got the activity; absent in a copy kept by an older app or from an older server. */
  useActivity?: boolean;
  /** Who answered; null before the provider is asked. */
  provider: string | null;
  model: string | null;
  /** Provider calls this week, up to `CHECKIN_EXPLAIN_WEEK_LIMIT`. */
  calls: number;
  createdAt: number;
  updatedAt: number;
}

const r0 = Math.round;
const r1 = (v: number) => Math.round(v * 10) / 10;
/** A pace: two decimals, as the screen shows it. */
const r2 = (v: number) => Math.round(v * 100) / 100;
const macros = (m: Macros | null) =>
  m && {
    kcal: r0(m.kcal),
    proteinG: r0(m.proteinG),
    fatG: r0(m.fatG),
    carbsG: r0(m.carbsG),
  };
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const weekday = (date: string) =>
  WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]!;

/** Weight goes with the switch, `ok` weighings and pace, and a real conclusion (E-2, E-3). */
export const checkinSendsWeight = (c: WeekCheckin, useProfile: boolean) =>
  useProfile &&
  c.conclusion?.kind !== 'insufficient' &&
  c.weight.status === 'ok' &&
  c.pace.status === 'ok';

/** `activityForAi` for the week: what may go out, null when there is nothing to say; permission is the caller's. */
export const checkinActivity = (
  c: WeekCheckin,
  {
    energy,
    profile,
    today,
    useProfile,
  }: {
    energy: readonly EnergyDay[];
    profile: Pick<Profile, 'sex'> | null;
    today: string;
    useProfile: boolean;
  },
) =>
  activityForAi(c.activity, {
    energy,
    from: c.from,
    to: c.to,
    today,
    lowIntake: isLowIntake(c.week.average, profile?.sex ?? null),
    withWeight: checkinSendsWeight(c, useProfile),
  });

/**
 * Why the norm waits (ADR-0087 §4). `not_tried` is about food and always goes; the other reasons
 * come from the weight and go only with it, else null for all three, so null tells nothing.
 */
const waitForAi = (
  c: WeekCheckin,
  { reason, avgKcal }: Extract<CheckinConclusion, { kind: 'wait' }>,
  useProfile: boolean,
) => ({
  waitReason:
    reason === 'not_tried' || checkinSendsWeight(c, useProfile) ? reason : null,
  ...(reason === 'not_tried' && { threeWeekAverageKcal: avgKcal }),
});

/**
 * What the provider gets for the week's explanation (ADR-0058 §3). Never photos, name, email,
 * birth date or the time of a meal. Weight, the goal and the profile only with `useProfile`; weight also
 * needs `ok` weighings and pace, and an `insufficient` conclusion sends the food alone (E-2, E-3).
 */
export function checkinInput(
  c: WeekCheckin,
  {
    meals,
    profile,
    locale,
    useProfile,
    activity,
  }: {
    /** Meals of any dates; only the week's are read. */
    meals: readonly ReportMeal[];
    profile: Profile | null;
    locale: Locale;
    useProfile: boolean;
    /** `checkinActivity`, when the user allows it; null or absent: not a word about activity goes. */
    activity?: AiActivity | null;
  },
) {
  const week = meals.filter(
    (m) => m.localDate >= c.from && m.localDate <= c.to,
  );
  const kind = c.conclusion?.kind ?? null;
  const food = kind === 'insufficient';
  const { weight, pace, expenditure } = c;
  const { byType } = mealTimesOf(week);
  // Drinks are in the average but in no meal (ADR-0086); both are per day with meals.
  const drinksKcal = r0(
    Object.values(byType).reduce<number>(
      (left, v) => left - (v ?? 0),
      c.week.average?.kcal ?? 0,
    ),
  );
  return {
    week: { from: c.from, to: c.to },
    locale,
    goal: (useProfile && profile?.goal) || null,
    days: c.days.map((d) => [
      d.date,
      weekday(d.date),
      d.meals ? r0(d.kcal) : null,
    ]),
    norm: macros(c.norm),
    average: macros(c.week.average),
    daysWithMeals: c.week.daysWithMeals,
    mealKcal: Object.fromEntries(
      Object.entries(byType).map(([k, v]) => [k, v === null ? null : r0(v)]),
    ),
    ...(drinksKcal > 0 && { drinksKcal }),
    dishes: dishesOf(week).frequent.map((d) => [
      d.name,
      d.times,
      r0(d.kcalPerServing),
    ]),
    expenditure:
      !food && expenditure.status === 'ok' ? r0(expenditure.kcal) : null,
    conclusion: kind,
    suggestedKcal:
      c.conclusion?.kind === 'suggestion' ? c.conclusion.suggestion.kcal : null,
    ...(c.conclusion?.kind === 'wait' &&
      waitForAi(c, c.conclusion, useProfile)),
    weight:
      checkinSendsWeight(c, useProfile) &&
      weight.status === 'ok' &&
      pace.status === 'ok'
        ? {
            changeKg: r1(weight.changeKg),
            kgPerWeek: r2(pace.kgPerWeek),
            planKgPerWeek:
              pace.planKgPerWeek === null ? null : r2(pace.planKgPerWeek),
            verdict: pace.verdict,
            toGoalKg: pace.toGoalKg === null ? null : r1(pace.toGoalKg),
          }
        : null,
    profile:
      useProfile && profile
        ? {
            age: profile.birthDate ? ageYears(profile.birthDate, c.to) : null,
            sex: profile.sex,
            heightCm: profile.heightCm,
          }
        : null,
    // No key at all without activity: the request says nothing about it.
    ...(activity && { activity }),
  };
}
export type CheckinInput = ReturnType<typeof checkinInput>;

/**
 * "The week's data changed" (ADR-0058 §4): FNV-1a of the week's rounded kcal, its weighings and
 * the conclusion's kind, with the reason of `wait`. Not the expenditure, today's pace or the suggested number: they move daily.
 * With `useActivity`, when the model got it, also the activity level as it is now (ADR-0079 §7).
 */
export function checkinFingerprint(
  c: WeekCheckin,
  useActivity = false,
): string {
  const s = [
    c.days.map((d) => `${d.date}:${d.meals ? r0(d.kcal) : '-'}`).join(','),
    c.weighings.map((w) => `${w.date}:${r1(w.weightKg)}`).join(','),
    c.conclusion?.kind === 'wait'
      ? `wait:${c.conclusion.reason}`
      : (c.conclusion?.kind ?? 'none'),
    ...(useActivity ? [c.activity?.level ?? 'none'] : []),
  ].join('|');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}
