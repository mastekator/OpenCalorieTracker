import { mealTypeSchema, type MealType } from '../meals.js';
import { bmrOf } from '../norm/calculate.js';
import { ACTIVITY_FACTORS, type Activity, type Sex } from '../norm/schemas.js';
import type { Weighing } from '../weight/schemas.js';
import type { ReportDataBase, ReportMeal } from './report.js';
import type { ReviewRef } from './review.js';
import type { ReportPlan } from './weight.js';

/** A fact the code found in the period (ADR-0059 §1); the model only words it. */
export interface Finding {
  /** Stable: 'macro.protein', 'days.below', 'meal.lunch.share', 'gap.empty'… */
  id: string;
  kind: 'good' | 'improve' | 'gap';
  /** 'weight' is cut by the "Weight" switch. */
  topic: 'diet' | 'diary' | 'weight';
  /** Ready numbers and date lists: { eaten: 83, norm: 124, diff: 41 }. */
  values: Record<string, number | string | string[]>;
  /** Deviation, for ordering. */
  score: number;
  /** Where a tap leads (AC-3.3). */
  details: 'calories' | 'macros' | 'meals' | 'dishes' | 'weight' | 'calendar';
}

export type Likelihood = 'high' | 'medium' | 'low';

export interface WeightReason {
  id:
    | 'undercount'
    | 'gaps'
    | 'weekdays'
    | 'few_weighings'
    | 'water'
    | 'stale_norm';
  likelihood: Likelihood;
  values: Record<string, number | string>;
}

/** A finding under the id of a weight reason says the same thing (AC-W.6). */
const REASON_FINDINGS: Record<string, string[]> = {
  undercount: ['gap.undercount'],
  gaps: ['gap.empty', 'gap.partial'],
};
export type WeightBlock =
  | { verdict: 'on_plan'; helped: Finding[] }
  | { verdict: 'slower' | 'against'; reasons: WeightReason[] }
  | { verdict: 'faster' }
  | {
      verdict: 'none';
      /**
       * `no_profile`: no goal. `no_pace`: the goal is set, the profile is not enough for its pace.
       * `minor`: under 18, no pace even with a full profile.
       */
      why: 'off' | 'few' | 'no_profile' | 'no_pace' | 'minor';
    };

/** AC-1.6: the weight block when it has a verdict, else the first "improve", else the first "good". */
export const takeawayOf = (
  findings: readonly Finding[],
  weightBlock: WeightBlock,
) =>
  weightBlock.verdict !== 'none'
    ? 'weight'
    : (findings.find((f) => f.kind === 'improve')?.id ??
      findings.find((f) => f.kind === 'good')?.id ??
      null);

/** Findings of «What helped» the weight, in the templates. */
export const HELPED_MAX = 3;

/**
 * The findings the weight block already tells on the screen, not repeated below it (AC-W.6).
 * `ai`: the items of the AI's weight text. Reasons are always shown; what helped, only without them.
 */
export function toldByWeight(
  block: WeightBlock,
  ai: readonly { ref: ReviewRef }[] = [],
) {
  const named = ai.flatMap(({ ref }) => ('finding' in ref ? ref.finding : []));
  const ids =
    block.verdict === 'on_plan'
      ? ai.length
        ? named
        : block.helped.slice(0, HELPED_MAX).map((f) => f.id)
      : 'reasons' in block
        ? [...block.reasons.map((r) => r.id), ...named]
        : [];
  return new Set(ids.flatMap((id) => [id, ...(REASON_FINDINGS[id] ?? [])]));
}

/** Only the fields switched on in "Data in the report" (E-P.1). */
export interface ReportPersonal {
  sex?: Sex;
  age?: number;
  heightCm?: number;
  weightKg?: number;
}

/** The profile a report may show; the age in full years, never the birth date. */
export interface ReportPerson {
  sex: Sex | null;
  age: number | null;
  heightCm: number | null;
  /** `profiles.weight_kg`, which the norm was calculated from. */
  weightKg: number | null;
  activity: Activity | null;
}

export interface FindingsInput {
  meals: readonly ReportMeal[];
  weighings: readonly Weighing[];
  plan: ReportPlan | null;
  weight: boolean;
  profile: boolean;
  person: ReportPerson | null;
}

/** Kcal and macros against the norm: ±10 %, as the calendar. */
export const NORM_BAND = 0.1;
/** A meal type with this share of the period's kcal or more. */
export const MEAL_SHARE_MIN = 45;
/** A logged day below this part of the norm is underlogged. */
export const PARTIAL_DAY = 0.5;
/** A meal type logged on fewer than this part of the days with meals. */
export const MEAL_DAYS_MIN = 0.5;
/** `missedKcalPerDay` from the weight reconciliation: a gap; ≥ the high mark, a likely reason. */
export const MISSED_KCAL_MIN = 150;
export const MISSED_KCAL_HIGH = 300;
/** In-norm streak worth a "good". */
export const STREAK_MIN = 3;
/** Days with meals for "logged consistently". */
export const LOGGED_SHARE_MIN = 0.8;
/** Part of empty and underlogged days: a medium and a high reason. */
export const GAPS_MEDIUM = 0.15;
export const GAPS_HIGH = 0.3;
/** Weighings in the period below this are a high reason; fewer than one a week, medium. */
export const WEIGHINGS_MIN = 4;
/** A period shorter than this leaves room for water. */
export const WATER_DAYS = 14;
/** Profile weight this far from the last weighing makes the norm stale. */
export const STALE_NORM_KG = 2;
/** Reasons shown in the weight block. */
export const REASONS_MAX = 3;
// shortcut: likelihood thresholds are heuristic; if check-report shows a skew, tune the constants, the schema stays.

const MEAL_TYPES = mealTypeSchema.options;
const MACRO_IDS = { proteinG: 'protein', fatG: 'fat', carbsG: 'carbs' };
const RANK: Record<Likelihood, number> = { high: 0, medium: 1, low: 2 };
const r = Math.round;
/** Diary-missed calories as every screen and export shows them: to tens, an estimate (OCT-975). */
export const roundMissedKcal = (kcal: number) => Math.round(kcal / 10) * 10;
const hh = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

/** Integer percents of each type's kcal in the period's; they add up to 100, the remainder goes to the largest (AC-1.7). */
export function mealShares(
  meals: readonly Pick<ReportMeal, 'mealType' | 'kcal'>[],
): Record<MealType, number> | null {
  return sharesOf(
    Object.fromEntries(
      MEAL_TYPES.map((t) => [
        t,
        meals.reduce((s, m) => s + (m.mealType === t ? m.kcal : 0), 0),
      ]),
    ) as Record<MealType, number>,
  );
}

/** The same from kcal by type, e.g. a snapshot's `mealTimes.byType`; null: never logged. */
export function sharesOf(
  byType: Record<MealType, number | null>,
): Record<MealType, number> | null {
  const sums = MEAL_TYPES.map((t) => byType[t] ?? 0);
  const total = sums.reduce((a, b) => a + b, 0);
  if (total <= 0) return null;
  const pct = sums.map((s) => r((s / total) * 100));
  const largest = sums.indexOf(Math.max(...sums));
  pct[largest]! += 100 - pct.reduce((a, b) => a + b, 0);
  return Object.fromEntries(MEAL_TYPES.map((t, i) => [t, pct[i]!])) as Record<
    MealType,
    number
  >;
}

/** Findings, the weight block and the main finding of a report (ADR-0059 §1). */
export function buildFindings(data: ReportDataBase, input: FindingsInput) {
  const { norm, summary } = data;
  const findings: Finding[] = [];
  const add = (f: Finding) => findings.push(f);
  const logged = data.days.filter((d) => d.meals > 0);
  const n = logged.length;
  const average = summary.average;
  const last = data.days.at(-1)?.date ?? data.to;

  // Against the norm (E-1.1: none without one).
  if (norm && average) {
    const kcalDiff = average.kcal - norm.kcal;
    const kcalScore = Math.abs(kcalDiff) / norm.kcal;
    const kcalIn = 10 * Math.abs(kcalDiff) <= norm.kcal;
    add({
      id: kcalIn ? 'kcal.in' : kcalDiff < 0 ? 'kcal.below' : 'kcal.above',
      kind: kcalIn ? 'good' : 'improve',
      topic: 'diet',
      values: { eaten: r(average.kcal), norm: r(norm.kcal), diff: r(kcalDiff) },
      score: kcalScore,
      details: 'calories',
    });
    for (const state of ['below', 'above'] as const) {
      const k = logged.filter((d) => d.state === state).length;
      if (k * 2 > n)
        add({
          id: `days.${state}`,
          kind: 'improve',
          topic: 'diet',
          values: { k, n },
          score: k / n,
          details: 'calories',
        });
    }
    for (const [key, id] of Object.entries(MACRO_IDS) as [
      keyof typeof MACRO_IDS,
      string,
    ][]) {
      if (!norm[key]) continue;
      const diff = average[key] - norm[key];
      const inBand = 10 * Math.abs(diff) <= norm[key];
      add({
        id: `macro.${id}`,
        kind: inBand ? 'good' : 'improve',
        topic: 'diet',
        values: { eaten: r(average[key]), norm: r(norm[key]), diff: r(diff) },
        score: Math.abs(diff) / norm[key],
        details: 'macros',
      });
    }
    const streak = data.streaks
      .filter((s) => s.state === 'in' && s.days >= STREAK_MIN)
      .reduce<(typeof data.streaks)[number] | null>(
        (a, b) => (a && a.days >= b.days ? a : b),
        null,
      );
    if (streak)
      add({
        id: 'streak.in',
        kind: 'good',
        topic: 'diet',
        values: { days: streak.days, from: streak.from, to: streak.to },
        score: streak.days / data.days.length,
        details: 'calendar',
      });
  }

  // Meals: shares, peak hour, late meals.
  const shares = mealShares(input.meals);
  if (shares)
    for (const type of MEAL_TYPES)
      if (shares[type] >= MEAL_SHARE_MIN)
        add({
          id: `meal.${type}.share`,
          kind: 'improve',
          topic: 'diet',
          values: {
            share: shares[type],
            ...(data.mealTimes.peakHour !== null && {
              peak: hh(data.mealTimes.peakHour),
            }),
          },
          score: shares[type] / 100,
          details: 'meals',
        });
  const { late } = data.mealTimes;
  // A 0 kcal tea at night is no finding, and an all-zero period would score NaN.
  const eatenKcal = summary.eaten?.kcal ?? 0;
  if (late.meals && late.kcal > 0 && eatenKcal > 0)
    add({
      id: 'meal.late',
      kind: 'improve',
      topic: 'diet',
      values: { meals: late.meals, kcal: r(late.kcal) },
      score: late.kcal / eatenKcal,
      details: 'meals',
    });

  // Gaps.
  const empty = data.days.filter((d) => d.meals === 0).map((d) => d.date);
  if (empty.length)
    add({
      id: 'gap.empty',
      kind: 'gap',
      topic: 'diary',
      values: { count: empty.length, dates: empty },
      score: empty.length / data.days.length,
      details: 'calendar',
    });
  const partial = norm
    ? logged.filter((d) => d.kcal < PARTIAL_DAY * norm.kcal).map((d) => d.date)
    : [];
  if (partial.length)
    add({
      id: 'gap.partial',
      kind: 'gap',
      topic: 'diary',
      values: { count: partial.length, dates: partial },
      score: partial.length / data.days.length,
      details: 'calendar',
    });
  for (const type of MEAL_TYPES) {
    const k = new Set(
      input.meals.filter((m) => m.mealType === type).map((m) => m.localDate),
    ).size;
    // Never logged is a habit, not a gap.
    if (k && k < MEAL_DAYS_MIN * n)
      add({
        id: `gap.meal.${type}`,
        kind: 'gap',
        topic: 'diary',
        values: { k, n },
        score: 1 - k / n,
        details: 'meals',
      });
  }
  const w = input.weight ? data.weight : null;
  const missed = w?.diary?.missedKcalPerDay ?? null;
  if (missed !== null && missed >= MISSED_KCAL_MIN)
    add({
      id: 'gap.undercount',
      kind: 'gap',
      topic: 'weight',
      values: { kcal: roundMissedKcal(missed) },
      score: missed / (norm?.kcal ?? missed),
      details: 'weight',
    });

  // Good: the diary itself and the weight on plan.
  if (n && n >= LOGGED_SHARE_MIN * data.days.length)
    add({
      id: 'diary.logged',
      kind: 'good',
      topic: 'diary',
      values: { k: n, n: data.days.length },
      score: n / data.days.length,
      details: 'calendar',
    });
  // «Maintain» with a steady weight is a success too.
  const onPlan = w?.verdict === 'on_plan' || w?.verdict === 'steady';
  if (w && onPlan && w.perWeek !== null)
    add({
      id: 'weight.on_plan',
      kind: 'good',
      topic: 'weight',
      values: { perWeek: Math.round(w.perWeek * 10) / 10 },
      score: 1,
      details: 'weight',
    });

  findings.sort((a, b) => b.score - a.score);

  // The weight block.
  let weightBlock: WeightBlock;
  if (!input.weight) weightBlock = { verdict: 'none', why: 'off' };
  else if (!w || w.few) weightBlock = { verdict: 'none', why: 'few' };
  else if (!w.verdict)
    weightBlock = {
      verdict: 'none',
      why: !w.goal
        ? 'no_profile'
        : (input.person?.age ?? 18) < 18
          ? 'minor'
          : 'no_pace',
    };
  else if (w.verdict === 'on_plan' || w.verdict === 'steady')
    weightBlock = {
      verdict: 'on_plan',
      helped: findings.filter((f) => f.kind === 'good' && f.topic !== 'weight'),
    };
  else if (w.verdict === 'faster') weightBlock = { verdict: 'faster' };
  else {
    const reasons: (WeightReason & { size: number })[] = [];
    if (missed !== null && missed >= MISSED_KCAL_MIN)
      reasons.push({
        id: 'undercount',
        likelihood: missed >= MISSED_KCAL_HIGH ? 'high' : 'medium',
        values: { kcal: roundMissedKcal(missed) },
        size: missed / (norm?.kcal ?? missed),
      });
    const gaps = (empty.length + partial.length) / data.days.length;
    if (gaps >= GAPS_MEDIUM)
      reasons.push({
        id: 'gaps',
        likelihood: gaps >= GAPS_HIGH ? 'high' : 'medium',
        values: {
          share: r(gaps * 100),
          empty: empty.length,
          partial: partial.length,
        },
        size: gaps,
      });
    const weekday = data.weekdays
      .filter((d) => d.state === 'above')
      .reduce<(typeof data.weekdays)[number] | null>(
        (a, b) => (a && a.k / a.n >= b.k / b.n ? a : b),
        null,
      );
    if (weekday)
      reasons.push({
        id: 'weekdays',
        likelihood: 'medium',
        values: { weekday: weekday.weekday, k: weekday.k, n: weekday.n },
        size: weekday.k / weekday.n,
      });
    const count = w.count ?? 0;
    const weeks = data.days.length / 7;
    if (count < WEIGHINGS_MIN || count < weeks)
      reasons.push({
        id: 'few_weighings',
        likelihood: count < WEIGHINGS_MIN ? 'high' : 'medium',
        values: { count, days: data.days.length },
        size: 1 - count / Math.max(WEIGHINGS_MIN, weeks),
      });
    const inPeriod = input.weighings
      .filter((p) => p.date >= data.from && p.date <= last)
      .toSorted((a, b) => a.date.localeCompare(b.date));
    const swing = inPeriod.reduce(
      (s, p, i) =>
        i ? Math.max(s, Math.abs(p.weightKg - inPeriod[i - 1]!.weightKg)) : s,
      0,
    );
    const change = Math.abs(w.change ?? 0);
    if (data.days.length < WATER_DAYS || swing > change)
      reasons.push({
        id: 'water',
        likelihood: 'low',
        values: {
          days: data.days.length,
          swingKg: Math.round(swing * 10) / 10,
        },
        size: change ? swing / change : 1,
      });
    const lastKg = inPeriod.at(-1)?.weightKg;
    const person = input.person;
    if (
      lastKg !== undefined &&
      person?.weightKg != null &&
      Math.abs(lastKg - person.weightKg) >= STALE_NORM_KG
    ) {
      const values: Record<string, number> = {
        profileKg: person.weightKg,
        lastKg,
      };
      if (
        input.profile &&
        person.sex &&
        person.age !== null &&
        person.heightCm !== null &&
        person.activity
      )
        values.tdee = r(
          bmrOf(person.sex, person.age, person.heightCm, lastKg) *
            ACTIVITY_FACTORS[person.activity],
        );
      reasons.push({
        id: 'stale_norm',
        likelihood: 'medium',
        values,
        size: Math.abs(lastKg - person.weightKg) / person.weightKg,
      });
    }
    weightBlock = {
      verdict: w.verdict,
      reasons: reasons
        .sort(
          (a, b) => RANK[a.likelihood] - RANK[b.likelihood] || b.size - a.size,
        )
        .slice(0, REASONS_MAX)
        .map(({ id, likelihood, values }) => ({ id, likelihood, values })),
    };
  }

  const person = input.person;
  const lastWeighing = input.weighings
    .filter((p) => p.date <= last)
    .reduce<Weighing | null>((a, b) => (a && a.date >= b.date ? a : b), null);
  const personal: ReportPersonal = {
    ...(input.profile &&
      person && {
        ...(person.sex && { sex: person.sex }),
        ...(person.age !== null && { age: person.age }),
        ...(person.heightCm !== null && { heightCm: person.heightCm }),
      }),
  };
  const weightKg = lastWeighing?.weightKg ?? person?.weightKg ?? null;
  if (input.weight && weightKg !== null) personal.weightKg = weightKg;

  return {
    findings,
    weightBlock,
    /** A finding id, 'weight' for the weight block, or null without findings. */
    takeaway: takeawayOf(findings, weightBlock),
    personal: Object.keys(personal).length ? personal : null,
  };
}
