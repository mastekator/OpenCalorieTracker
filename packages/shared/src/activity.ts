import { addDays, ageYears, daysBetween, type Period } from './dates.js';
import type { EnergyDay } from './energy.js';
import { calculateNorm, type EffectiveNorm } from './norm/calculate.js';
import type { Profile } from './norm/schemas.js';
import type { ReportWeight } from './report/weight.js';

export type ActivityStatus =
  /** Too few counted days. */
  | 'few'
  /** Far below the usual level: the watch was probably off, so no conclusions. */
  | 'gap'
  | 'dropped'
  | 'above'
  /** Under half of the movement the calculated norm assumes. */
  | 'profile_low'
  | 'usual'
  /** The usual level is not known yet. */
  | 'no_baseline';

export type ActivityStep =
  /** `weekday` is ISO, 1 = Monday; `kcal` is what that day usually burns. */
  | { kind: 'day'; weekday: number; kcal: number }
  | { kind: 'any' }
  /** Goal "gain": eat more, never move less (AC-5.2). */
  | { kind: 'food' };

/** Active energy over a period, whole kcal a day (ADR-0079 §2). */
export interface ActivityResult {
  level: ActivityStatus;
  /** Counted days, out of the period's days before today. */
  days: number;
  of: number;
  /** Null when `few`. */
  averageKcal: number | null;
  /** Average of the 28 days before the period; null below 14 counted days. */
  usualKcal: number | null;
  /** Counted days of those 28, also below 14. */
  usualDays: number;
  /** Movement the norm assumes, an estimate rounded to 10; only for `profile_low`. */
  profileKcal: number | null;
  /** Null: no advice. The reason is never told. */
  step: ActivityStep | null;
}

/** What decides whether to advise, besides the level. */
export interface ActivityContext {
  today: string;
  profile: Profile;
  /** Average intake below the safe floor (`isLowIntake`). */
  lowIntake: boolean;
  /** Pace against the plan; the verdict is null when unknown. */
  weight: Pick<ReportWeight, 'verdict' | 'perWeek'> | null;
}

export interface ActivityInput extends ActivityContext, Period {
  /** The period and the 28 days before it; other dates are ignored. */
  energy: readonly EnergyDay[];
  norm: Pick<EffectiveNorm, 'source'> | null;
}

const MIN_DAYS = 4;
/** The usual level is the average of this many days before the period. */
export const ACTIVITY_BASELINE_DAYS = 28;
const MIN_BASELINE_DAYS = 14;
const GAP_SHARE = 0.4;
const CHANGE_SHARE = 0.2;
/** Smaller differences, kcal a day, are noise: between levels and between days. */
const MIN_DIFF_KCAL = 50;
const PROFILE_SHARE = 0.5;
/** The rest of the expenditure is digesting food, which active energy leaves out. */
const TDEE_WITHOUT_DIGESTION = 0.9;
/** From this many days on, the step names a weekday by its average. */
const WEEKDAY_MIN_PERIOD = 21;
const WEEKDAY_MIN_DAYS = 3;
const MIN_BMI = 18.5;
// "Exactly 20 %" must not flip on float error.
const EPS = 1e-9;

const averageOf = (days: readonly EnergyDay[]) =>
  days.reduce((sum, d) => sum + d.activeKcal, 0) / days.length;

const isoWeekday = (date: string) =>
  new Date(`${date}T00:00:00Z`).getUTCDay() || 7;

/** Movement inside the calculated norm, kcal a day; a manual or adaptive norm says nothing about it. */
function assumedKcal({ norm, profile, today }: ActivityInput): number | null {
  if (norm?.source !== 'calculated') return null;
  const result = calculateNorm(profile, today);
  return result.status === 'ok'
    ? TDEE_WITHOUT_DIGESTION * result.steps.tdee - result.steps.bmr
    : null;
}

function levelOf(
  average: number,
  usual: number | null,
  assumed: number | null,
): ActivityStatus {
  if (usual !== null) {
    if (average < GAP_SHARE * usual - EPS) return 'gap';
    const change = average - usual;
    const enough = Math.max(CHANGE_SHARE * usual, MIN_DIFF_KCAL) - EPS;
    if (-change >= enough) return 'dropped';
    if (change >= enough) return 'above';
  }
  if (assumed !== null && average < PROFILE_SHARE * assumed - EPS)
    return 'profile_low';
  return usual === null ? 'no_baseline' : 'usual';
}

/** Whether a step may be advised and of what kind (AC-3.1, AC-3.2, AC-5.2); unknown age or height forbid nothing. */
export function activityAdvice(
  level: ActivityStatus,
  { today, profile, lowIntake, weight }: ActivityContext,
): 'move' | 'food' | null {
  const { goal, birthDate, heightCm, weightKg } = profile;
  const verdict = weight?.verdict ?? null;
  const behind = verdict === 'slower' || verdict === 'against';
  if (lowIntake) return null;
  if (birthDate !== null && ageYears(birthDate, today) < 18) return null;
  if (goal === 'gain') return level === 'above' && behind ? 'food' : null;
  if (
    heightCm !== null &&
    weightKg !== null &&
    weightKg / (heightCm / 100) ** 2 < MIN_BMI
  )
    return null;
  if (verdict === 'faster') return null;
  if (
    goal === 'maintain' &&
    verdict === 'against' &&
    (weight?.perWeek ?? 0) < 0
  )
    return null;
  if (level === 'dropped' || level === 'profile_low') return 'move';
  return level === 'usual' && goal === 'lose' && behind ? 'move' : null;
}

/** The quietest day of the period (AC-3.4); `any` when the days hardly differ. */
function quietestDay(days: readonly EnergyDay[], of: number): ActivityStep {
  const candidates =
    of >= WEEKDAY_MIN_PERIOD
      ? [1, 2, 3, 4, 5, 6, 7].flatMap((weekday) => {
          const same = days.filter((d) => isoWeekday(d.date) === weekday);
          return same.length >= WEEKDAY_MIN_DAYS
            ? [{ weekday, kcal: averageOf(same) }]
            : [];
        })
      : days
          .toSorted((a, b) => a.date.localeCompare(b.date))
          .map((d) => ({ weekday: isoWeekday(d.date), kcal: d.activeKcal }));
  // Stable: of equal days the earlier one stays first.
  const sorted = candidates.toSorted((a, b) => a.kcal - b.kcal);
  const quiet = sorted[0];
  if (!quiet || sorted.at(-1)!.kcal - quiet.kcal < MIN_DIFF_KCAL - EPS)
    return { kind: 'any' };
  return {
    kind: 'day',
    weekday: quiet.weekday,
    kcal: Math.round(quiet.kcal),
  };
}

/** A finished day before today: only such days count (AC-1.1). */
export const isCountedDay = (day: EnergyDay, today: string) =>
  !!day.final && day.date < today;

/**
 * The only activity calculation, for the report and the weekly check-in (AC-2.1). A counted day is
 * finished, before today and has a number; null without one in the period. It never changes the norm.
 */
export function activityOf(input: ActivityInput): ActivityResult | null {
  const { energy, from, to, today } = input;
  const countedIn = (first: string, last: string) =>
    energy.filter(
      (d) => isCountedDay(d, today) && d.date >= first && d.date <= last,
    );
  const counted = countedIn(from, to);
  if (!counted.length) return null;

  const yesterday = addDays(today, -1);
  const of = daysBetween(from, to < yesterday ? to : yesterday) + 1;
  const before = countedIn(
    addDays(from, -ACTIVITY_BASELINE_DAYS),
    addDays(from, -1),
  );
  const usual = before.length >= MIN_BASELINE_DAYS ? averageOf(before) : null;
  const average = averageOf(counted);
  const assumed = assumedKcal(input);
  const few = counted.length < MIN_DAYS || counted.length * 2 < of;
  const level = few ? 'few' : levelOf(average, usual, assumed);

  const advice = activityAdvice(level, input);
  let step: ActivityStep | null = null;
  if (advice === 'food') step = { kind: 'food' };
  else if (advice === 'move')
    step = level === 'usual' ? { kind: 'any' } : quietestDay(counted, of);

  return {
    level,
    days: counted.length,
    of,
    averageKcal: few ? null : Math.round(average),
    usualKcal: usual === null ? null : Math.round(usual),
    usualDays: before.length,
    profileKcal:
      level === 'profile_low' && assumed !== null
        ? Math.round(assumed / 10) * 10
        : null,
    step,
  };
}

/** What an AI provider gets about activity (ADR-0079 §5): these fields and nothing else, never `profileKcal`. */
export interface AiActivity {
  level: ActivityStatus;
  averageKcal: number;
  usualKcal: number | null;
  /** Counted days of the period. */
  days: number;
  /** [date, kcal] of those days, in order. */
  byDay: [string, number][];
  step: ActivityStep | null;
}

/**
 * The only choice of what the provider gets, for the report and the weekly check-in; permission is
 * checked by the caller. Null when there is nothing to say: `few`, `gap` or a low intake.
 */
export function activityForAi(
  result: ActivityResult | null | undefined,
  {
    energy,
    from,
    to,
    today,
    lowIntake,
    withWeight,
  }: Pick<ActivityInput, 'energy' | 'from' | 'to' | 'today' | 'lowIntake'> & {
    /** The weight goes in the same request. */
    withWeight: boolean;
  },
): AiActivity | null {
  if (!result || result.averageKcal === null || lowIntake) return null;
  const { level, averageKcal, usualKcal, days, step } = result;
  if (level === 'few' || level === 'gap') return null;
  return {
    level,
    averageKcal,
    usualKcal,
    days,
    byDay: energy
      .filter((d) => isCountedDay(d, today) && d.date >= from && d.date <= to)
      .map((d): [string, number] => [d.date, Math.round(d.activeKcal)])
      .sort(([a], [b]) => a.localeCompare(b)),
    // These steps rest on the weight and would tell its pace (E-12).
    step:
      !withWeight && (level === 'usual' || step?.kind === 'food') ? null : step,
  };
}
