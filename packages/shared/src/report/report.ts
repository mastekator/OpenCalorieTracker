import { activityOf, type ActivityResult } from '../activity.js';
import {
  periodDays,
  sumDay,
  summarize,
  type DayTotals,
  type Summary,
} from '../diary/summarize.js';
import { nameKey, type Meal, type MealItem, type MealType } from '../meals.js';
import type { EnergyDay } from '../energy.js';
import type { EffectiveNorm, Macros } from '../norm/calculate.js';
import { KCAL_FLOOR, type Profile, type Sex } from '../norm/schemas.js';
import type { Weighing } from '../weight/schemas.js';
import {
  buildFindings,
  takeawayOf,
  type Finding,
  type ReportPerson,
  type ReportPersonal,
  type WeightBlock,
} from './findings.js';
import { weightOf, type ReportPlan, type ReportWeight } from './weight.js';

/** What `buildReport` reads of a meal; no photos, no ids (ADR-0030 §1). */
export type ReportMeal = Pick<
  Meal,
  | 'localDate'
  | 'eatenAt'
  | 'tzOffsetMin'
  | 'mealType'
  | 'kcal'
  | 'proteinG'
  | 'fatG'
  | 'carbsG'
> & { items: readonly Pick<MealItem, 'name' | 'grams' | 'kcal'>[] };

export interface ReportInput {
  from: string;
  to: string;
  today: string;
  meals: readonly ReportMeal[];
  /** Drink entries, whatever the water module is: their kcal are in the day's totals (ADR-0086). */
  drinks: readonly (Macros & { date: string })[];
  /** The whole history: the trend at the start of the period needs earlier weighings. */
  weighings: readonly Weighing[];
  norm: Macros | null;
  /** Goal and planned pace; null without a goal. */
  plan: ReportPlan | null;
  /** Local date (YYYY-MM-DD, user zone) of `profiles.updated_at`; null when the profile was never saved. */
  profileUpdatedOn: string | null;
  /** "Data in the report" (ADR-0059 §2); both default to on (AC-P.2). Off weight: no weighings, no weight findings. */
  weight?: boolean;
  profile?: boolean;
  /** "Body composition" (ADR-0065 §5), default on; works only with `weight`. */
  body?: boolean;
  /** For `personal` and the `stale_norm` reason; null or absent without a profile. */
  person?: ReportPerson | null;
  /** "Activity" (ADR-0079 §3); null or absent when off. */
  activity?: {
    /** The period and the 28 days before it. */
    energy: readonly EnergyDay[];
    profile: Profile;
    norm: Pick<EffectiveNorm, 'source'> | null;
    /** The real weighings even with "Weight" off (E-12): they only forbid advice and never reach the snapshot. */
    weighings: readonly Weighing[];
  } | null;
}

/** ±10 % of the norm (AC-2.10); `has` / `none` without a norm (E-2.1). */
export type DayState = 'in' | 'above' | 'below' | 'none' | 'has';

export interface ReportDay extends DayTotals {
  state: DayState;
}

/** ≥ 2 days in a row in one state against the norm (AC-2.11). */
export interface ReportStreak {
  state: 'in' | 'above' | 'below';
  from: string;
  to: string;
  days: number;
}

/** "Above the norm on 3 of 4 Saturdays" (AC-2.11); `weekday` is ISO, 1 = Monday. */
export interface ReportWeekday {
  weekday: number;
  state: 'above' | 'below';
  k: number;
  n: number;
}

type MacroKey = 'proteinG' | 'fatG' | 'carbsG';
type Shares = Record<MacroKey, number>;

/** AC-2.3: average grams are `summary.average`; shares are of the macros' kcal (4/9/4). */
export interface ReportMacros {
  shares: Shares | null;
  normShares: Shares | null;
}

export interface ReportDish {
  /** The most frequent spelling. */
  name: string;
  times: number;
  kcalPerServing: number;
  totalKcal: number;
  /** kcal per 100 g over the servings with grams; null when none has grams. */
  density: number | null;
  /** Days the dish was eaten, in order. */
  days: string[];
}

export interface ReportDishes {
  /** Top 10 by times. */
  frequent: ReportDish[];
  /** Most frequent with ≥ 3 times, ties by total kcal. */
  favorite: ReportDish | null;
  /** How many different dishes there were; absent in older snapshots. */
  count?: number;
  /** Top 3 by total kcal among dishes eaten ≥ 2 times. */
  topKcal: ReportDish[];
}

/** AC-2.6: aggregates only, never the time of a single meal. */
export interface ReportMealTimes {
  /** Average kcal of a meal type per day with meals (as `summary.average`), so the types add up to it; null when never logged. */
  byType: Record<MealType, number | null>;
  /** The same for drinks, over the days with meals only: with it the rows add up to the average; null when it rounds to 0 kcal, absent in older snapshots. */
  drinks?: number | null;
  /** Local hour with the most kcal; null without meals. */
  peakHour: number | null;
  /** Meals at 00:00–03:59 local time. */
  late: { meals: number; kcal: number };
}

/** What v1 and v2 snapshots share; `buildFindings` reads only this. */
export interface ReportDataBase {
  from: string;
  to: string;
  /** `from..min(to, today)` in order; days after `today` are left out. */
  days: ReportDay[];
  summary: Summary;
  /** The current norm (AC-2.9). */
  norm: Macros | null;
  /** The profile changed inside the period: "Compared with the current norm". */
  normChanged: boolean;
  streaks: ReportStreak[];
  weekdays: ReportWeekday[];
  macros: ReportMacros;
  dishes: ReportDishes;
  mealTimes: ReportMealTimes;
  /** Null without any weighing on or before the last day. */
  weight: ReportWeight | null;
  /** The average of the finished days is below the sex floor (AC-3.5); absent in old snapshots. */
  lowIntake?: boolean;
}

/** Snapshots made before ADR-0059: read only (E-2.3). */
export interface ReportDataV1 extends ReportDataBase {
  v: 1;
  macros: ReportMacros & {
    /** Macros whose share is off the norm's by more than 20 %. */
    skewed: MacroKey[];
  };
}

/** ADR-0059 §1: the numbers plus what the code found in them. */
export interface ReportDataV2 extends ReportDataBase {
  v: 2;
  /** By `score`, largest first. */
  findings: Finding[];
  weightBlock: WeightBlock;
  /** The main finding (AC-1.6): a finding id, 'weight' for the weight block, or null. */
  takeaway: string | null;
  personal: ReportPersonal | null;
  /** Null without counted days or with "Activity" off; absent before ADR-0079. */
  activity?: ActivityResult | null;
}

export type ReportData = ReportDataV1 | ReportDataV2;

/**
 * A stored snapshot without its false weight verdict (OCT-971): an unknown pace was once saved as
 * zero, while a real pace to lose or gain is never zero.
 */
export function withoutFalsePace(data: ReportData): ReportData {
  const { weight } = data;
  if (
    !weight ||
    (weight.goal !== 'lose' && weight.goal !== 'gain') ||
    weight.planKgPerWeek !== 0
  )
    return data;
  const clean = {
    ...weight,
    planKgPerWeek: null,
    verdict: null,
    fastWarn: false,
    diary: null,
  };
  if (data.v === 1) return { ...data, weight: clean };
  const findings = data.findings.filter((f) => f.topic !== 'weight');
  const weightBlock: WeightBlock =
    data.weightBlock.verdict === 'none'
      ? data.weightBlock
      : { verdict: 'none', why: 'no_pace' };
  return {
    ...data,
    weight: clean,
    findings,
    weightBlock,
    takeaway: takeawayOf(findings, weightBlock),
  };
}

/** The report as if there were no activity: for the AI provider, MCP without the switch and an impersonal share (ADR-0079 §5, §8). */
export function withoutActivity<T extends ReportData>(data: T): T;
export function withoutActivity(data: ReportData): ReportData {
  if (data.v === 1 || !data.activity) return data;
  const findings = data.findings.filter((f) => f.topic !== 'activity');
  const weightBlock = { ...data.weightBlock };
  if ('helped' in weightBlock)
    weightBlock.helped = weightBlock.helped.filter(
      (f) => f.topic !== 'activity',
    );
  if ('reasons' in weightBlock && weightBlock.reasons)
    weightBlock.reasons = weightBlock.reasons.filter(
      (r) => !r.id.startsWith('activity_'),
    );
  return {
    ...data,
    activity: null,
    findings,
    weightBlock,
    takeaway: takeawayOf(findings, weightBlock),
  };
}

/** AC-3.5: the average over the days with meals is below 1200 (female) / 1500 kcal (male or unknown). */
export const isLowIntake = (average: Macros | null, sex: Sex | null) =>
  !!average && average.kcal < KCAL_FLOOR[sex ?? 'male'];

const MACRO_KCAL: Shares = { proteinG: 4, fatG: 9, carbsG: 4 };
const MACROS = Object.keys(MACRO_KCAL) as MacroKey[];
const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

// Multiplied out, not divided, so the 10 % and 20 % edges compare exactly.
const stateOf = (kcal: number, meals: number, norm: Macros | null): DayState =>
  !meals
    ? 'none'
    : !norm
      ? 'has'
      : 10 * Math.abs(kcal - norm.kcal) <= norm.kcal
        ? 'in'
        : kcal > norm.kcal
          ? 'above'
          : 'below';

const macroKcal = (m: Macros) =>
  MACROS.reduce((s, k) => s + m[k] * MACRO_KCAL[k], 0);

const sharesOf = (m: Macros): Shares | null => {
  const total = macroKcal(m);
  return total
    ? {
        proteinG: (m.proteinG * 4) / total,
        fatG: (m.fatG * 9) / total,
        carbsG: (m.carbsG * 4) / total,
      }
    : null;
};

function streaksOf(days: readonly ReportDay[]): ReportStreak[] {
  const out: ReportStreak[] = [];
  let start = 0;
  for (let i = 1; i <= days.length; i++) {
    const s = days[start]!.state;
    if (i < days.length && days[i]!.state === s) continue;
    if (i - start >= 2 && (s === 'in' || s === 'above' || s === 'below'))
      out.push({
        state: s,
        from: days[start]!.date,
        to: days[i - 1]!.date,
        days: i - start,
      });
    start = i;
  }
  return out;
}

function weekdaysOf(days: readonly ReportDay[]): ReportWeekday[] {
  const out: ReportWeekday[] = [];
  for (let weekday = 1; weekday <= 7; weekday++) {
    const same = days.filter(
      (d) => (new Date(`${d.date}T00:00:00Z`).getUTCDay() || 7) === weekday,
    );
    for (const state of ['above', 'below'] as const) {
      const k = same.filter((d) => d.state === state).length;
      const n = same.length;
      if (k >= 3 || (k === n && n >= 2)) out.push({ weekday, state, k, n });
    }
  }
  return out;
}

export function dishesOf(meals: readonly ReportMeal[]): ReportDishes {
  const groups = new Map<
    string,
    {
      spellings: Map<string, number>;
      times: number;
      kcal: number;
      gKcal: number;
      grams: number;
      days: Set<string>;
    }
  >();
  for (const meal of meals)
    for (const item of meal.items) {
      const key = nameKey(item.name);
      if (!key) continue;
      let g = groups.get(key);
      if (!g)
        groups.set(
          key,
          (g = {
            spellings: new Map(),
            times: 0,
            kcal: 0,
            gKcal: 0,
            grams: 0,
            days: new Set(),
          }),
        );
      const name = item.name.trim();
      g.spellings.set(name, (g.spellings.get(name) ?? 0) + 1);
      g.times++;
      g.kcal += item.kcal;
      g.days.add(meal.localDate);
      if (item.grams) {
        g.gKcal += item.kcal;
        g.grams += item.grams;
      }
    }
  const all: ReportDish[] = [...groups.values()].map((g) => ({
    name: [...g.spellings].reduce((a, b) => (b[1] > a[1] ? b : a))[0],
    times: g.times,
    kcalPerServing: g.kcal / g.times,
    totalKcal: g.kcal,
    density: g.grams ? (g.gKcal / g.grams) * 100 : null,
    days: [...g.days].sort(),
  }));
  const byTimes = all.toSorted(
    (a, b) => b.times - a.times || b.totalKcal - a.totalKcal,
  );
  const repeated = byTimes.filter((d) => d.times >= 2);
  // E-2.4: fewer than 2 repeated dishes — only "Frequent".
  const enough = repeated.length >= 2;
  return {
    count: all.length,
    frequent: byTimes.slice(0, 10),
    favorite: enough && byTimes[0]!.times >= 3 ? byTimes[0]! : null,
    topKcal: enough
      ? repeated.toSorted((a, b) => b.totalKcal - a.totalKcal).slice(0, 3)
      : [],
  };
}

export function mealTimesOf(meals: readonly ReportMeal[]): ReportMealTimes {
  const byType = {} as Record<MealType, number | null>;
  const days = new Set(meals.map((m) => m.localDate)).size;
  for (const type of MEAL_TYPES) {
    const of = meals.filter((m) => m.mealType === type);
    byType[type] = of.length ? sumDay(of).kcal / days : null;
  }
  const hours = Array<number>(24).fill(0);
  const late = { meals: 0, kcal: 0 };
  for (const m of meals) {
    const hour = new Date(
      Date.parse(m.eatenAt) + m.tzOffsetMin * 60_000,
    ).getUTCHours();
    hours[hour]! += m.kcal;
    if (hour < 4) {
      late.meals++;
      late.kcal += m.kcal;
    }
  }
  const peak = hours.indexOf(Math.max(...hours));
  return { byType, peakHour: meals.length ? peak : null, late };
}

/** Today is not over: a breakfast alone must not look like eating too little. */
const finishedDays = (days: readonly ReportDay[], today: string) =>
  days.filter((d) => d.date < today);

/** Activity of the period and what decides its findings; null without counted days. */
function reportActivity(
  { activity, from, to, today, norm, plan }: ReportInput,
  { days, weight }: ReportDataBase,
  useWeight: boolean,
  lowIntake: boolean,
) {
  if (!activity) return null;
  const { energy, profile, weighings } = activity;
  const pace = useWeight
    ? weight
    : weightOf(
        weighings,
        from,
        to < today ? to : today,
        finishedDays(days, today),
        norm,
        plan,
      );
  const result = activityOf({
    energy,
    from,
    to,
    today,
    profile,
    norm: activity.norm,
    lowIntake,
    weight: pace,
  });
  if (!result) return null;
  // With "Weight" off a step that rests on the weight would tell its pace (E-12).
  if (!useWeight && (result.level === 'usual' || result.step?.kind === 'food'))
    result.step = null;
  return { result, pace, lowIntake };
}

/** Every number of the period report, unrounded (ADR-0030 §1); the client's draft and the server's snapshot. */
export function buildReport(input: ReportInput): ReportDataV2 {
  const { from, to, today, norm } = input;
  const last = to < today ? to : today;
  const meals = input.meals.filter(
    (m) => m.localDate >= from && m.localDate <= last,
  );
  const days: ReportDay[] = periodDays(meals, from, last, input.drinks).map(
    (d) => ({ ...d, state: stateOf(d.kcal, d.meals, norm) }),
  );
  const summary = summarize(days, norm, today);
  const eaten = new Set(meals.map((m) => m.localDate));
  const drinksKcal =
    sumDay(input.drinks.filter((d) => eaten.has(d.date))).kcal /
    summary.daysWithMeals;
  const useWeight = input.weight ?? true;
  const finished = finishedDays(days, today);
  // A safety flag, so the sex counts even with "Profile" off.
  const lowIntake = isLowIntake(
    summarize(finished, norm, today).average,
    input.person?.sex ?? null,
  );
  const base: ReportDataBase = {
    from,
    to,
    days,
    summary,
    norm,
    normChanged: !!input.profileUpdatedOn && input.profileUpdatedOn >= from,
    streaks: streaksOf(days),
    weekdays: weekdaysOf(days),
    macros: {
      shares: summary.average && sharesOf(summary.average),
      normShares: norm && sharesOf(norm),
    },
    dishes: dishesOf(meals),
    mealTimes: {
      ...mealTimesOf(meals),
      // NaN without days with meals.
      drinks: Math.round(drinksKcal) > 0 ? drinksKcal : null,
    },
    weight: useWeight
      ? weightOf(input.weighings, from, last, finished, norm, input.plan)
      : null,
    lowIntake,
  };
  const activity = reportActivity(input, base, useWeight, lowIntake);
  return {
    v: 2,
    ...base,
    activity: activity?.result ?? null,
    ...buildFindings(base, {
      today,
      meals,
      weighings: useWeight ? input.weighings : [],
      plan: input.plan,
      weight: useWeight,
      body: useWeight && (input.body ?? true),
      profile: input.profile ?? true,
      person: input.person ?? null,
      activity,
    }),
  };
}
