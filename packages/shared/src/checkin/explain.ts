import { z } from 'zod';
import { ageYears } from '../dates.js';
import type { Macros } from '../norm/calculate.js';
import type { Profile } from '../norm/schemas.js';
import type { ErrorCode } from '../index.js';
import { LOCALES, type Locale } from '../locales.js';
import { dishesOf, mealTimesOf, type ReportMeal } from '../report/report.js';
import type { WeekCheckin } from './checkin.js';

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
export const checkinTextSchema = z
  .object({
    happened: z.string().trim().min(1).max(300),
    toTry: z.string().trim().min(1).max(250),
  })
  .refine((t) => t.happened.length + t.toTry.length <= 500, {
    message: 'too_long',
  });
export type CheckinText = z.infer<typeof checkinTextSchema>;

/** The user's one explanation row (ADR-0058 §1): `GET /api/checkin/explanation` and `/api/sync`. */
export interface CheckinExplanation {
  /** Monday of the week the text is about. */
  week: string;
  status: 'pending' | 'ready' | 'failed';
  error: ErrorCode | null;
  text: CheckinText | null;
  /** `checkinFingerprint` at request time; another one now means the week's data changed. */
  fingerprint: string;
  locale: Locale;
  useProfile: boolean;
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
  }: {
    /** Meals of any dates; only the week's are read. */
    meals: readonly ReportMeal[];
    profile: Profile | null;
    locale: Locale;
    useProfile: boolean;
  },
) {
  const week = meals.filter(
    (m) => m.localDate >= c.from && m.localDate <= c.to,
  );
  const kind = c.conclusion?.kind ?? null;
  const food = kind === 'insufficient';
  const { weight, pace, expenditure } = c;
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
      Object.entries(mealTimesOf(week).byType).map(([k, v]) => [
        k,
        v === null ? null : r0(v),
      ]),
    ),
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
    weight:
      useProfile && !food && weight.status === 'ok' && pace.status === 'ok'
        ? {
            changeKg: r1(weight.changeKg),
            kgPerWeek: r1(pace.kgPerWeek),
            planKgPerWeek:
              pace.planKgPerWeek === null ? null : r1(pace.planKgPerWeek),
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
  };
}
export type CheckinInput = ReturnType<typeof checkinInput>;

/**
 * "The week's data changed" (ADR-0058 §4): FNV-1a of the week's rounded kcal, its weighings and
 * the conclusion's kind. Not the expenditure, today's pace or the suggested number: they move daily.
 */
export function checkinFingerprint(c: WeekCheckin): string {
  const s = [
    c.days.map((d) => `${d.date}:${d.meals ? r0(d.kcal) : '-'}`).join(','),
    c.weighings.map((w) => `${w.date}:${r1(w.weightKg)}`).join(','),
    c.conclusion?.kind ?? 'none',
  ].join('|');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}
