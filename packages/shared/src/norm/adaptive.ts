import { addDays, daysBetween } from '../dates.js';
import { summarize, type DayTotals } from '../diary/summarize.js';
import { changeStart, weightTrend } from '../weight/trend.js';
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

const median = (values: readonly number[]) => {
  const sorted = values.toSorted((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2
    ? sorted[mid]!
    : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

/** Median slope of all pairs (Theil–Sen), kg a day: a few days of extra water barely move it. */
const medianSlope = (points: readonly Weighing[]) =>
  median(
    points.flatMap((a, i) =>
      points
        .slice(i + 1)
        .map((b) => (b.weightKg - a.weightKg) / daysBetween(a.date, b.date)),
    ),
  );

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

const burnOf = (avgKcal: number, kgPerWeek: number) =>
  round10(avgKcal - (kgPerWeek * KCAL_PER_KG) / 7);
const isPlausible = (kcal: number) =>
  kcal >= PLAUSIBLE.min && kcal <= PLAUSIBLE.max;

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
  const kcal = burnOf(avgKcal, kgPerWeek);
  if (!isPlausible(kcal)) return { status: 'implausible', kcal, days: w.days };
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

/** A spike: this far from the usual weight, at least twice in the last 14 days (ADR-0087 §3). */
const SPIKE_KG = 1;
const SPIKE_DAYS = 14;
/** Eating more than this over the norm is not trying it yet. */
const TRIED_KCAL = 100;

/**
 * A jump of the weight that is at least halfway back. The usual weight is the median of the 14 days
 * before the last 14, carried on at the window's pace, so a planned loss does not hide a jump.
 */
const spikeOf = (
  points: readonly Weighing[],
  kgPerWeek: number,
  today: string,
): 'spike_up' | 'spike_down' | null => {
  const recentFrom = addDays(today, -SPIKE_DAYS);
  const usualFrom = addDays(today, -2 * SPIKE_DAYS);
  const level = (p: Weighing) =>
    p.weightKg + (kgPerWeek / 7) * daysBetween(p.date, today);
  const usual = points
    .filter((p) => p.date >= usualFrom && p.date < recentFrom)
    .map(level);
  if (usual.length < 3) return null;
  const usualKg = median(usual);
  // To 10 g, so exactly 1 kg counts.
  const off = (p: Weighing) => Math.round((level(p) - usualKg) * 100) / 100;
  const recent = points.filter((p) => p.date >= recentFrom).map(off);
  const now = median(points.slice(-3).map(off));
  const jumped = (sign: 1 | -1) =>
    recent.filter((d) => d * sign >= SPIKE_KG).length >= 2 &&
    now * sign <= Math.max(...recent.map((d) => d * sign)) / 2;
  return jumped(1) ? 'spike_up' : jumped(-1) ? 'spike_down' : null;
};

export type NormWaitReason =
  'spike_up' | 'spike_down' | 'not_tried' | 'not_repeated';

export type NormAdvice =
  /** No expenditure or no calculated norm. */
  | { kind: 'insufficient' }
  | { kind: 'norm_fits' }
  | { kind: 'suggestion'; suggestion: NormSuggestion }
  /** `avgKcal`: a day over the last 21 days, what `not_tried` compares with the norm. */
  | { kind: 'wait'; reason: NormWaitReason; avgKcal: number };

/**
 * The only conclusion about the current norm (ADR-0087 §3): the check-in, «Weight» and the AI
 * explanation all take it from here. A lower norm also waits until the current one was tried and
 * the result was the same a week ago and by the smoothed trend. `expenditure` is
 * `actualExpenditure` of the same days, weighings and date.
 */
export const normAdvice = ({
  days,
  weighings,
  expenditure,
  profile,
  currentKcal,
  today,
}: {
  days: readonly DayTotals[];
  weighings: readonly Weighing[];
  expenditure: Expenditure;
  profile: Profile;
  currentKcal: number;
  today: string;
}): NormAdvice => {
  const suggest = (e: Expenditure) =>
    suggestNorm(e, profile, currentKcal, today);
  const suggestion = suggest(expenditure);
  if (expenditure.status !== 'ok' || !suggestion)
    return { kind: 'insufficient' };
  if (Math.abs(suggestion.kcal - currentKcal) < MIN_OFFER_DIFF)
    return { kind: 'norm_fits' };

  const { from, to } = windowOf(today);
  const avgKcal = Math.round(
    summarize(
      days.filter((d) => d.date >= from && d.date <= to),
      null,
      today,
    ).average!.kcal,
  );
  const wait = (reason: NormWaitReason): NormAdvice => ({
    kind: 'wait',
    reason,
    avgKcal,
  });
  const points = pointsOf(weighings, today);
  const spike = spikeOf(points, expenditure.kgPerWeek, today);
  if (spike) return wait(spike);
  if (suggestion.kcal > currentKcal) return { kind: 'suggestion', suggestion };

  if (avgKcal - currentKcal > TRIED_KCAL) return wait('not_tried');
  const lowers = (e: Expenditure) => {
    const s = suggest(e);
    return s !== null && currentKcal - s.kcal >= MIN_OFFER_DIFF;
  };
  const byTrend = (): Expenditure => {
    const trend = weightTrend(points)!;
    const start = changeStart(points, expenditure.from);
    const kgPerWeek =
      ((trend.at(-1)! - trend[start]!) /
        daysBetween(points[start]!.date, points.at(-1)!.date)) *
      7;
    const kcal = burnOf(expenditure.avgKcal, kgPerWeek);
    return isPlausible(kcal)
      ? { ...expenditure, kcal, kgPerWeek }
      : { status: 'implausible', kcal, days: expenditure.days };
  };
  return lowers(
    actualExpenditure(days, weighings, addDays(today, -OFFER_PAUSE_DAYS)),
  ) && lowers(byTrend())
    ? { kind: 'suggestion', suggestion }
    : wait('not_repeated');
};

/** Whether suggestions are on and the last applied one is at least a week old. */
export const adviceVisible = (
  {
    enabled,
    adaptiveAt,
  }: {
    enabled: boolean | null | undefined;
    adaptiveAt: string | null | undefined;
  },
  today: string,
) =>
  enabled !== false &&
  !(adaptiveAt && today < addDays(adaptiveAt, OFFER_PAUSE_DAYS));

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
  adviceVisible({ enabled, adaptiveAt }, today) &&
  !(snoozedUntil && today < snoozedUntil) &&
  Math.abs(suggestion.kcal - currentKcal) >= MIN_OFFER_DIFF;
