import { daysBetween } from '../dates.js';
import type { DayTotals } from '../diary/summarize.js';
import { calculateNorm, type Macros } from '../norm/calculate.js';
import type { Goal, Profile } from '../norm/schemas.js';
import { weightJumps } from '../weight/jump.js';
import type { Weighing } from '../weight/schemas.js';
import { changeStart, weightTrend } from '../weight/trend.js';

/** The goal and `NormPace.kgPerWeek` (always positive); `kgPerWeek` is 0 for "maintain". */
export interface ReportPlan {
  goal: Goal;
  /** Null: the goal is to lose or gain, but the profile is not enough to calculate the pace. */
  kgPerWeek: number | null;
  /** `profiles.target_weight_kg`. */
  targetKg?: number | null;
}

/** The plan a report compares the weight with; null without a goal. */
export function reportPlan(profile: Profile, today: string): ReportPlan | null {
  const { goal, targetWeightKg: targetKg } = profile;
  if (!goal) return null;
  if (goal === 'maintain') return { goal, kgPerWeek: 0, targetKg };
  const norm = calculateNorm(profile, today);
  const pace = norm.status === 'ok' ? norm.pace : null;
  return { goal, kgPerWeek: pace?.kgPerWeek ?? null, targetKg };
}

export type WeightVerdict =
  'on_plan' | 'slower' | 'faster' | 'against' | 'steady';

export interface ReportJump {
  from: string;
  to: string;
  diffKg: number;
  /** How far the trend moved between the two dates; null below 3 weighings. */
  trendKg: number | null;
}

/** ADR-0030 §1, design 2W. */
export interface ReportWeight {
  /** < 3 weighings (with the last one on or before `from`) or a span under 6 days (ADR-0085). */
  few: boolean;
  /** 4 weighings or more over exactly 5 days: `few`, but with `change` (ADR-0085). Not a verdict. */
  preliminary?: true;
  /**
   * First and last weighing the change counts from and how many there are, the start before the
   * period included; null without any. Absent in snapshots made before OCT-1440.
   */
  span?: { from: string; to: string; count: number } | null;
  /** Trend change over the span; null when `few` and not `preliminary`. */
  change: number | null;
  /** kg a week over the span; null when `few`. */
  perWeek: number | null;
  /** Null without a plan or its pace, or when `few`. */
  verdict: WeightVerdict | null;
  /** `faster` and |pace| above 1 % of the trend weight a week. */
  fastWarn: boolean;
  /**
   * Weight against the diary: expected = ±kgPerWeek × weeks + Σ(kcal − norm)/7700 over logged
   * finished days (today is not over). Null without a norm or a known pace, when `few`, without
   * such days, or when they are fewer than half of the finished ones (E-2.3).
   */
  diary: { expectedKg: number; missedKcalPerDay: number | null } | null;
  jumps: ReportJump[];
  // Absent in snapshots made before OCT-749: the card then shows the verdict without tiles.
  /** Trend at the start and end of the span; null when `few`. */
  startKg?: number | null;
  /** Date of the weighing the span starts at (OCT-773); absent in older snapshots, read as `from`. */
  startDate?: string | null;
  endKg?: number | null;
  /** Weighings from `from` to the last day. */
  count?: number;
  /** Planned kg a week with its sign (−0.4 to lose); null without a plan or its pace. */
  planKgPerWeek?: number | null;
  goal?: Goal | null;
  targetKg?: number | null;
}

const KCAL_PER_KG = 7700;
/** A full week, Monday to Sunday, is 6 days from the first weighing to the last (ADR-0085). */
const SPAN_MIN_DAYS = 6;
const signOf = (plan: ReportPlan | null) =>
  plan?.goal === 'lose' ? -1 : plan?.goal === 'gain' ? 1 : 0;

export function weightVerdict(
  perWeek: number,
  plan: ReportPlan & { kgPerWeek: number },
): WeightVerdict {
  // ±0.5 kg a month; drifting further while maintaining is against the plan.
  if (plan.goal === 'maintain')
    return Math.abs(perWeek) * 30 <= 0.5 * 7 ? 'steady' : 'against';
  const toward = perWeek * signOf(plan);
  if (toward < -0.1) return 'against';
  // 75–125 % of the plan, both edges inclusive; multiplied out to avoid dividing by the plan.
  if (4 * toward < 3 * plan.kgPerWeek) return 'slower';
  if (4 * toward > 5 * plan.kgPerWeek) return 'faster';
  return 'on_plan';
}

/**
 * The weight block of `buildReport`; null without any weighing on or before `last`.
 * `days`: the finished days of the period, for `diary`.
 */
export function weightOf(
  weighings: readonly Weighing[],
  from: string,
  last: string,
  days: readonly DayTotals[],
  norm: Macros | null,
  plan: ReportPlan | null,
): ReportWeight | null {
  const points = weighings
    .filter((w) => w.date <= last)
    .toSorted((a, b) => a.date.localeCompare(b.date));
  if (!points.length) return null;
  const base = changeStart(points, from);
  // No weighing in the period after a dropped base: no span.
  const span =
    base < 0
      ? null
      : {
          from: points[base]!.date,
          to: points.at(-1)!.date,
          count: points.length - base,
        };
  const spanDays = span ? daysBetween(span.from, span.to) : 0;
  const few = !span || span.count < 3 || spanDays < SPAN_MIN_DAYS;
  const preliminary =
    !!span && span.count >= 4 && spanDays === SPAN_MIN_DAYS - 1;
  const trend = weightTrend(points);
  const trendAt = new Map(points.map((p, i) => [p.date, trend?.[i] ?? null]));
  const jumps = weightJumps(points.filter((p) => p.date >= from)).map((j) => {
    const a = trendAt.get(j.from)!;
    const b = trendAt.get(j.to)!;
    return { ...j, trendKg: a === null || b === null ? null : b - a };
  });
  // An unknown pace is not a zero one: nothing to compare the weight with.
  const pace = plan?.kgPerWeek ?? null;
  const extra = {
    span,
    count: points.filter((p) => p.date >= from).length,
    planKgPerWeek: pace === null ? null : signOf(plan) * pace,
    goal: plan?.goal ?? null,
    targetKg: plan?.targetKg ?? null,
  };
  if (few)
    return {
      ...extra,
      startKg: null,
      startDate: null,
      endKg: null,
      few,
      ...(preliminary && { preliminary }),
      change: preliminary ? trend!.at(-1)! - trend![base]! : null,
      perWeek: null,
      verdict: null,
      fastWarn: false,
      diary: null,
      jumps,
    };
  const endKg = trend!.at(-1)!;
  const startKg = trend![base]!;
  const change = endKg - startKg;
  const perWeek = (change / spanDays) * 7;
  const verdict =
    plan && pace !== null
      ? weightVerdict(perWeek, { ...plan, kgPerWeek: pace })
      : null;
  const logged = days.filter((d) => d.meals > 0);
  let diary: ReportWeight['diary'] = null;
  if (
    norm &&
    (!plan || pace !== null) &&
    logged.length &&
    logged.length * 2 >= days.length
  ) {
    const expectedKg =
      (signOf(plan) * (pace ?? 0) * spanDays) / 7 +
      logged.reduce((s, d) => s + d.kcal - norm.kcal, 0) / KCAL_PER_KG;
    const over = change - expectedKg;
    diary = {
      expectedKg,
      missedKcalPerDay:
        over > 0.5 ? (over * KCAL_PER_KG) / logged.length : null,
    };
  }
  return {
    ...extra,
    startKg,
    startDate: span.from,
    endKg,
    few,
    change,
    perWeek,
    verdict,
    fastWarn: verdict === 'faster' && Math.abs(perWeek) > 0.01 * endKg,
    diary,
    jumps,
  };
}
