import { addDays, daysBetween } from '../dates.js';
import { summarize, type DayTotals } from '../diary/summarize.js';
import { weightTrend } from '../weight/trend.js';
import type { Weighing } from '../weight/schemas.js';
import { calculateNorm, KCAL_PER_KG, macrosFor } from './calculate.js';
import { KCAL_FLOOR, type Profile } from './schemas.js';

/** The shortest window: the 21 days before `today`; «not enough data» goes by it. */
const WINDOW = 21;
/** The longest window (ADR-0087 §1). */
const MAX_WINDOW = 42;
const MIN_MEAL_DAYS = 17;
const MIN_WEIGHINGS = 4;
const MIN_SPREAD_DAYS = 10;
const MIN_HISTORY_DAYS = 14;
/** A window over 21 days needs a weighing this recent. */
const MAX_WEIGHING_AGE_DAYS = 14;
const PLAUSIBLE = { min: 1000, max: 5000 };
const MAX_STEP = 250;

/** The rules the UI explains (ADR-0045 §1); not for re-deriving the status. */
export const EXPENDITURE_RULES = {
  /** The window «not enough data» counts in; a computed one says its own `days`. */
  window: WINDOW,
  /** Days before `today` to load: the longest window, also as it was a week ago (ADR-0087 §3). */
  loadDays: MAX_WINDOW + 7,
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
      /** Pace over the window, negative when losing. */
      kgPerWeek: number;
      /** Length of the window, 21 to 42. */
      days: number;
      from: string;
      to: string;
    }
  | {
      status: 'insufficient';
      mealDays: number;
      mealDaysNeeded: number;
      /** Weighings in the 21 days. */
      weighings: number;
      weighingsNeeded: number;
      /** The weighings in the 21 days are less than 10 days apart. */
      tooClose: boolean;
      /**
       * The earliest day the 21-day window can be ready if every day from today has meals and a
       * weighing; a longer window may be ready sooner.
       */
      readyOn: string;
    }
  | { status: 'implausible'; kcal: number; days: number };

const windowOf = (today: string, days = WINDOW) => ({
  from: addDays(today, -days),
  to: addDays(today, -1),
});

const mealDaysIn = (
  mealDates: ReadonlySet<string>,
  today: string,
  days = WINDOW,
) => {
  let n = 0;
  for (let k = 1; k <= days; k++) if (mealDates.has(addDays(today, -k))) n++;
  return n;
};

/** The weight requirements of the 21-day window (ADR-0057 §2); `weighDates` sorted ascending. */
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

/** Data requirements of the 21-day window, on dates only; `weighDates` sorted ascending. */
const shortfall = (
  mealDates: ReadonlySet<string>,
  weighDates: readonly string[],
  today: string,
) => {
  const mealDays = mealDaysIn(mealDates, today);
  const upTo = weighDates.filter((d) => d < today);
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

/**
 * The longest window of 42 to 22 days that fits (ADR-0087 §1), null when only the 21-day one is
 * left to try. `weighDates`: up to yesterday, sorted ascending; without `mealDates` the weight
 * alone decides.
 */
const longWindow = (
  weighDates: readonly string[],
  today: string,
  mealDates?: ReadonlySet<string>,
): number | null => {
  const last = weighDates.at(-1);
  if (!last || daysBetween(last, today) > MAX_WEIGHING_AGE_DAYS) return null;
  for (let days = MAX_WINDOW; days > WINDOW; days--) {
    const { from } = windowOf(today, days);
    if (weighDates[0]! > from) continue;
    const inWindow = weighDates.filter((d) => d >= from);
    if (
      inWindow.length >= MIN_WEIGHINGS &&
      daysBetween(inWindow[0]!, last) * 2 >= days &&
      // 80 % of the days, in whole numbers.
      (!mealDates || mealDaysIn(mealDates, today, days) * 5 >= days * 4)
    )
      return days;
  }
  return null;
};

/** The weighings up to yesterday, sorted by date: what the window and the expenditure use. */
const pointsOf = (weighings: readonly Weighing[], today: string) =>
  [...weighings]
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .filter((p) => p.date < today);

/** Median slope of all pairs (Theil–Sen), kg a day: a few days of extra water barely move it. */
const medianSlope = (points: readonly Weighing[]) => {
  const slopes = points
    .flatMap((a, i) =>
      points
        .slice(i + 1)
        .map((b) => (b.weightKg - a.weightKg) / daysBetween(a.date, b.date)),
    )
    .sort((a, b) => a - b);
  const mid = slopes.length >> 1;
  return slopes.length % 2
    ? slopes[mid]!
    : (slopes[mid - 1]! + slopes[mid]!) / 2;
};

export type WeightWindow =
  | {
      status: 'ok';
      /** Pace over the window, negative when losing. */
      kgPerWeek: number;
      /** The smoothed trend at the last weighing: what is left to the goal counts from it. */
      trendKg: number;
      /** Length of the window, 21 to 42. */
      days: number;
      from: string;
      to: string;
    }
  | {
      status: 'insufficient';
      /** Weighings in the 21 days. */
      weighings: number;
      weighingsNeeded: number;
      /** The weighings in the 21 days are less than 10 days apart. */
      tooClose: boolean;
      /**
       * The earliest day the 21-day window can be ready if there is a weighing every day from
       * today; a longer window may be ready sooner.
       */
      readyOn: string;
    };

/**
 * The pace of the weight (ADR-0087 §1–2): the median slope over `days` before `today`, the window
 * the expenditure took. Without `days` the weight alone picks the longest one that fits, 21 days
 * need 4 weighings at least 10 days apart (ADR-0057 §2).
 */
export const weightWindow = (
  weighings: readonly Weighing[],
  today: string,
  days?: number,
): WeightWindow => {
  const points = pointsOf(weighings, today);
  const dates = points.map((p) => p.date);
  const length = days ?? longWindow(dates, today) ?? WINDOW;
  const now = weightShortfall(dates, today);
  if (length === WINDOW && !now.enough) {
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
  const { from, to } = windowOf(today, length);
  return {
    status: 'ok',
    kgPerWeek: medianSlope(points.filter((p) => p.date >= from)) * 7,
    trendKg: weightTrend(points)!.at(-1)!,
    days: length,
    from,
    to,
  };
};

/**
 * Actual daily expenditure over the longest window of 42 to 21 days before `today` that has
 * enough data (ADR-0087 §1): average kcal on the days with meals minus the energy of the weight's
 * pace. `days` may be longer than the window.
 */
export const actualExpenditure = (
  days: readonly DayTotals[],
  weighings: readonly Weighing[],
  today: string,
): Expenditure => {
  const mealDates = new Set(days.filter((d) => d.meals > 0).map((d) => d.date));
  const weighDates = pointsOf(weighings, today).map((p) => p.date);
  const long = longWindow(weighDates, today, mealDates);
  const now = shortfall(mealDates, weighDates, today);
  if (!long && !now.enough) {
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
  const w = weightWindow(weighings, today, long ?? WINDOW);
  if (w.status !== 'ok') throw new Error('unreachable: the weight is enough');
  const { from, to, kgPerWeek } = w;
  const window = days.filter((d) => d.date >= from && d.date <= to);
  const avgKcal = summarize(window, null, today).average!.kcal;
  const kcal = round10(avgKcal - (kgPerWeek * KCAL_PER_KG) / 7);
  if (kcal < PLAUSIBLE.min || kcal > PLAUSIBLE.max)
    return { status: 'implausible', kcal, days: w.days };
  return {
    status: 'ok',
    kcal,
    avgKcal,
    mealDays: mealDaysIn(mealDates, today, w.days),
    kgPerWeek,
    days: w.days,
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
