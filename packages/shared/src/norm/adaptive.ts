import { addDays, daysBetween } from '../dates.js';
import { summarize, type DayTotals } from '../diary/summarize.js';
import { changeStart, weightTrend } from '../weight/trend.js';
import type { Weighing } from '../weight/schemas.js';
import { calculateNorm, KCAL_PER_KG, macrosFor } from './calculate.js';
import { KCAL_FLOOR, type Profile } from './schemas.js';

/** Days in the window: the 21 days before `today` (ADR-0045 §1). */
const WINDOW = 21;
const MIN_MEAL_DAYS = 17;
const MIN_WEIGHINGS = 4;
const MIN_SPREAD_DAYS = 10;
const MIN_HISTORY_DAYS = 14;
const PLAUSIBLE = { min: 1000, max: 5000 };
const MAX_STEP = 250;

/** The rules the UI explains (ADR-0045 §1); not for re-deriving the status. */
export const EXPENDITURE_RULES = {
  window: WINDOW,
  minMealDays: MIN_MEAL_DAYS,
  minWeighings: MIN_WEIGHINGS,
  plausible: PLAUSIBLE,
} as const;

const round10 = (n: number) => Math.round(n / 10) * 10;

export type Expenditure =
  | {
      status: 'ok';
      kcal: number;
      /** Average kcal over the window's days with meals. */
      avgKcal: number;
      /** Days with meals in the window. */
      mealDays: number;
      /** Trend change over 21 days at the window's rate, negative when losing. */
      trendChangeKg: number;
      /** The trend at the last weighing. */
      trendKg: number;
      from: string;
      to: string;
    }
  | {
      status: 'insufficient';
      mealDays: number;
      mealDaysNeeded: number;
      /** Weighings in the window. */
      weighings: number;
      weighingsNeeded: number;
      /** The weighings in the window are less than 10 days apart. */
      tooClose: boolean;
      /** Lower bound: the earliest day it can be ready if every day from today has meals and a weighing. */
      readyOn: string;
    }
  | { status: 'implausible'; kcal: number };

const windowOf = (today: string) => ({
  from: addDays(today, -WINDOW),
  to: addDays(today, -1),
});

/** The weight requirements of the window (ADR-0057 §2); `weighDates` sorted ascending. */
const weightShortfall = (weighDates: readonly string[], today: string) => {
  const { from, to } = windowOf(today);
  const inWindow = weighDates.filter((d) => d >= from && d <= to);
  const spread = inWindow.length
    ? daysBetween(inWindow[0]!, inWindow.at(-1)!)
    : 0;
  return {
    enough: inWindow.length >= MIN_WEIGHINGS && spread >= MIN_SPREAD_DAYS,
    weighings: inWindow.length,
    weighingsNeeded: Math.max(0, MIN_WEIGHINGS - inWindow.length),
    /** The weighings in the window are less than 10 days apart. */
    tooClose: inWindow.length > 0 && spread < MIN_SPREAD_DAYS,
  };
};

/** Data requirements on dates only; `weighDates` sorted ascending. */
const shortfall = (
  mealDates: ReadonlySet<string>,
  weighDates: readonly string[],
  today: string,
) => {
  const { from, to } = windowOf(today);
  let mealDays = 0;
  for (let d = from; d <= to; d = addDays(d, 1))
    if (mealDates.has(d)) mealDays++;
  const upTo = weighDates.filter((d) => d <= to);
  const weight = weightShortfall(upTo, today);
  return {
    ...weight,
    enough:
      mealDays >= MIN_MEAL_DAYS &&
      weight.enough &&
      daysBetween(upTo[0]!, today) >= MIN_HISTORY_DAYS,
    mealDays,
    mealDaysNeeded: Math.max(0, MIN_MEAL_DAYS - mealDays),
  };
};

/** The weighings up to yesterday, sorted by date: what the window and the expenditure use. */
const pointsOf = (weighings: readonly Weighing[], today: string) =>
  [...weighings]
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .filter((p) => p.date < today);

export type WeightWindow =
  | {
      status: 'ok';
      /** Trend change per day over the window. */
      kgPerDay: number;
      /** Trend change over 21 days at the window's rate, negative when losing. */
      trendChangeKg: number;
      /** The trend at the last weighing. */
      trendKg: number;
    }
  | {
      status: 'insufficient';
      /** Weighings in the window. */
      weighings: number;
      weighingsNeeded: number;
      /** The weighings in the window are less than 10 days apart. */
      tooClose: boolean;
      /** Lower bound: the earliest day it can be ready if there is a weighing every day from today. */
      readyOn: string;
    };

/**
 * The weight trend over the 21 days before `today` (ADR-0057 §2): at least 4 weighings at
 * least 10 days apart, then the trend change from `changeStart` of the window to the last
 * weighing. Shared by the expenditure and the pace.
 */
export const weightWindow = (
  weighings: readonly Weighing[],
  today: string,
): WeightWindow => {
  const points = pointsOf(weighings, today);
  const dates = points.map((p) => p.date);
  const now = weightShortfall(dates, today);
  if (!now.enough) {
    let readyOn = today;
    for (let k = 1; k <= WINDOW; k++) {
      const added = addDays(today, k - 1);
      if (dates.at(-1) !== added) dates.push(added);
      readyOn = addDays(today, k);
      if (weightShortfall(dates, readyOn).enough) break;
    }
    const { weighings: n, weighingsNeeded, tooClose } = now;
    return {
      status: 'insufficient',
      weighings: n,
      weighingsNeeded,
      tooClose,
      readyOn,
    };
  }
  const { from } = windowOf(today);
  const trend = weightTrend(points)!;
  // Never -1 or the last point: the window has 4 weighings over 10 days or more.
  const start = changeStart(points, from);
  const kgPerDay =
    (trend.at(-1)! - trend[start]!) /
    daysBetween(points[start]!.date, points.at(-1)!.date);
  return {
    status: 'ok',
    kgPerDay,
    trendChangeKg: kgPerDay * WINDOW,
    trendKg: trend.at(-1)!,
  };
};

/**
 * Actual daily expenditure over the 21 days before `today` (ADR-0045 §1): average kcal on the
 * days with meals plus the energy of the weight trend change. `days` may be longer than the
 * window; the trend is computed over the whole weighing history.
 */
export const actualExpenditure = (
  days: readonly DayTotals[],
  weighings: readonly Weighing[],
  today: string,
): Expenditure => {
  const { from, to } = windowOf(today);
  const points = pointsOf(weighings, today);
  const mealDates = new Set(days.filter((d) => d.meals > 0).map((d) => d.date));
  const weighDates = points.map((p) => p.date);
  const now = shortfall(mealDates, weighDates, today);
  if (!now.enough) {
    // Pretend every day from today on has meals and a weighing until the data is enough.
    let readyOn = today;
    const meals = new Set(mealDates);
    const weighs = [...weighDates];
    for (let k = 1; k <= WINDOW + MIN_HISTORY_DAYS; k++) {
      const added = addDays(today, k - 1);
      meals.add(added);
      if (weighs.at(-1) !== added) weighs.push(added);
      readyOn = addDays(today, k);
      if (shortfall(meals, weighs, readyOn).enough) break;
    }
    return {
      status: 'insufficient',
      mealDays: now.mealDays,
      mealDaysNeeded: now.mealDaysNeeded,
      weighings: now.weighings,
      weighingsNeeded: now.weighingsNeeded,
      tooClose: now.tooClose,
      readyOn,
    };
  }
  const window = days.filter((d) => d.date >= from && d.date <= to);
  const avgKcal = summarize(window, null, today).average!.kcal;
  const w = weightWindow(weighings, today);
  if (w.status !== 'ok') throw new Error('unreachable: the weight is enough');
  const kcal = round10(avgKcal - w.kgPerDay * KCAL_PER_KG);
  if (kcal < PLAUSIBLE.min || kcal > PLAUSIBLE.max)
    return { status: 'implausible', kcal };
  return {
    status: 'ok',
    kcal,
    avgKcal,
    mealDays: now.mealDays,
    trendChangeKg: w.trendChangeKg,
    trendKg: w.trendKg,
    from,
    to,
  };
};

export interface NormSuggestion {
  kcal: number;
  proteinPct: number;
  fatPct: number;
  carbsPct: number;
  /** The sex floor raised the norm. */
  floorHit: boolean;
  /** The ±250 kcal step limit held the norm back. */
  capped: boolean;
}

/**
 * Norm from the actual expenditure and the goal's pace (ADR-0045 §1): `expenditure + deltaKcal`,
 * then the ±250 step from `currentKcal` (unless `capStep: false` or no current norm), then the
 * sex floor, rounded to 10. Null without an `ok` expenditure or an `ok` calculated norm (minor,
 * incomplete profile). When to show it (weekly, "Not now", difference < 100) is the caller's rule.
 */
export const suggestNorm = (
  expenditure: Expenditure,
  profile: Profile,
  currentKcal: number | null,
  today: string,
  { capStep = true }: { capStep?: boolean } = {},
): NormSuggestion | null => {
  if (expenditure.status !== 'ok') return null;
  const norm = calculateNorm(profile, today);
  const { sex, weightKg } = profile;
  if (norm.status !== 'ok' || sex === null || weightKg === null) return null;
  let kcal = expenditure.kcal + norm.steps.deltaKcal;
  let capped = false;
  if (capStep && currentKcal !== null) {
    const limited = Math.min(
      Math.max(kcal, currentKcal - MAX_STEP),
      currentKcal + MAX_STEP,
    );
    capped = limited !== kcal;
    kcal = limited;
  }
  const floor = KCAL_FLOOR[sex];
  const floorHit = kcal < floor;
  kcal = round10(Math.max(kcal, floor));
  const proteinPct = Math.round(
    ((macrosFor(kcal, { ...profile, weightKg }).proteinG * 4) / kcal) * 100,
  );
  const fatPct = 30;
  return {
    kcal,
    proteinPct,
    fatPct,
    carbsPct: 100 - proteinPct - fatPct,
    floorHit,
    capped,
  };
};

/** Smaller differences from the current norm are not offered (ADR-0045 §3). */
export const MIN_OFFER_DIFF = 100;
/** Days between offers: after «Apply» and after «Not now». */
export const OFFER_PAUSE_DAYS = 7;

/**
 * Whether to offer `suggestion` (ADR-0045 §3): suggestions are on (null = on), not snoozed
 * («no suggestion until» that day), the last applied one is at least a week old, and the new
 * norm differs from the current one by 100 kcal or more. Dates are ISO `YYYY-MM-DD` strings.
 */
export const offerVisible = (
  suggestion: NormSuggestion | null,
  currentKcal: number | null,
  {
    enabled,
    snoozedUntil,
    adaptiveAt,
  }: {
    enabled: boolean | null | undefined;
    snoozedUntil: string | null | undefined;
    adaptiveAt: string | null | undefined;
  },
  today: string,
): suggestion is NormSuggestion =>
  suggestion !== null &&
  currentKcal !== null &&
  enabled !== false &&
  !(snoozedUntil && today < snoozedUntil) &&
  !(adaptiveAt && today < addDays(adaptiveAt, OFFER_PAUSE_DAYS)) &&
  Math.abs(suggestion.kcal - currentKcal) >= MIN_OFFER_DIFF;
