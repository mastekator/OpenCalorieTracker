import type { ActivityResult } from '../activity.js';
import { daysBetween } from '../dates.js';
import { mealTypeSchema, type MealType } from '../meals.js';
import { bmrOf } from '../norm/calculate.js';
import { ACTIVITY_FACTORS, type Activity, type Sex } from '../norm/schemas.js';
import { bodyChange, type BodyChange } from '../weight/body.js';
import type { Weighing } from '../weight/schemas.js';
import type { ReportDataBase, ReportMeal, ReportMealTimes } from './report.js';
import type { ReviewRef } from './review.js';
import type { ReportPlan, ReportWeight } from './weight.js';

/** A fact the code found in the period (ADR-0059 §1); the model only words it. */
export interface Finding {
  /** Stable: 'macro.protein', 'days.below', 'meal.lunch.share', 'gap.empty'… */
  id: string;
  kind: 'good' | 'improve' | 'gap';
  /** 'weight' is cut by the "Weight" switch; 'body' by "Body composition" and by sharing; 'activity' by `withoutActivity`. */
  topic: 'diet' | 'diary' | 'weight' | 'body' | 'activity';
  /** Ready numbers and date lists: { eaten: 83, norm: 124, diff: 41 }. */
  values: Record<string, number | string | string[]>;
  /** Deviation, for ordering. */
  score: number;
  /** Where a tap leads (AC-3.3). */
  details:
    | 'calories'
    | 'macros'
    | 'meals'
    | 'dishes'
    | 'weight'
    | 'calendar'
    | 'activity';
}

export type Likelihood = 'high' | 'medium' | 'low';

export interface WeightReason {
  id:
    | 'undercount'
    | 'gaps'
    | 'weekdays'
    | 'few_weighings'
    | 'water'
    | 'stale_norm'
    | 'lean_loss'
    | 'lean_gain'
    | 'activity_drop'
    | 'activity_profile_low'
    | 'activity_gain';
  likelihood: Likelihood;
  values: Record<string, number | string>;
}

/** A finding under the id of a weight reason says the same thing (AC-W.6). */
const REASON_FINDINGS: Record<string, string[]> = {
  undercount: ['gap.undercount'],
  gaps: ['gap.empty', 'gap.partial'],
  activity_drop: ['activity.dropped'],
  activity_profile_low: ['activity.profile_low'],
  activity_gain: ['activity.above'],
};
/** Body composition over the period (ADR-0065 §5); `significant`: |fatPp| ≥ FAT_PP_MIN. */
export type ReportBody = BodyChange & { significant: boolean };

/**
 * `body`: absent without "Body composition" or enough fat weighings. `fatDown`: the weight stands
 * or is slower than the plan to lose, but the fat went down (AC-3.3). `on_plan` and `faster` carry
 * `reasons` only for `lean_loss` / `lean_gain`.
 */
export type WeightBlock = (
  | { verdict: 'on_plan'; helped: Finding[]; reasons?: WeightReason[] }
  | { verdict: 'slower' | 'against'; reasons: WeightReason[] }
  | { verdict: 'faster'; reasons?: WeightReason[] }
  | {
      verdict: 'none';
      /**
       * `no_profile`: no goal. `no_pace`: the goal is set, the profile is not enough for its pace.
       * `minor`: under 18, no pace even with a full profile.
       */
      why: 'off' | 'few' | 'no_profile' | 'no_pace' | 'minor';
    }
) & { body?: ReportBody; fatDown?: true };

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
        ? [...(block.reasons ?? []).map((r) => r.id), ...named]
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
  today: string;
  meals: readonly ReportMeal[];
  weighings: readonly Weighing[];
  plan: ReportPlan | null;
  weight: boolean;
  /** "Body composition": the fat of the weighings; only with `weight`. */
  body: boolean;
  profile: boolean;
  person: ReportPerson | null;
  /** With the real pace of the weight, known even with "Weight" off (E-12); null without counted days. */
  activity: {
    result: ActivityResult;
    pace: Pick<ReportWeight, 'verdict' | 'perWeek'> | null;
    lowIntake: boolean;
  } | null;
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
/** Body composition needs this many weighings with fat in the period, this many days apart (AC-3.1). */
export const BODY_FAT_MIN = 4;
export const BODY_DAYS_MIN = 14;
/** A fat change of this many percentage points or more is significant (AC-3.2). */
export const FAT_PP_MIN = 1;
/** Lean mass above this part of the weight lost: the `lean_loss` reason (AC-3.4). */
export const LEAN_SHARE_MAX = 0.5;
/** Fewer counted days than this part of the period: an activity reason is `low` (AC-4.4). */
export const ACTIVITY_DAYS_SHARE = 0.8;
/** Activity stands after the findings about food, but no lower than this place in its kind. */
const ACTIVITY_PLACE = 3;
// shortcut: the body thresholds are heuristic (ADR-0065 §5); tune them by check-report, the schema stays.
// shortcut: likelihood thresholds are heuristic; if check-report shows a skew, tune the constants, the schema stays.

const MEAL_TYPES = mealTypeSchema.options;
const MACRO_IDS = { proteinG: 'protein', fatG: 'fat', carbsG: 'carbs' };
const RANK: Record<Likelihood, number> = { high: 0, medium: 1, low: 2 };
const r = Math.round;
/** Diary-missed calories as every screen and export shows them: to tens, an estimate (OCT-975). */
export const roundMissedKcal = (kcal: number) => Math.round(kcal / 10) * 10;
const hh = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

const SHARE_ROWS = [...MEAL_TYPES, 'drinks'] as const;

/** Integer percents of each meal type and of drinks in the average day; they add up to 100, the remainder goes to the largest (AC-1.7). */
export function sharesOf({
  byType,
  drinks,
}: Pick<ReportMealTimes, 'byType' | 'drinks'>): Record<
  MealType | 'drinks',
  number
> | null {
  const sums = SHARE_ROWS.map(
    (k) => (k === 'drinks' ? drinks : byType[k]) ?? 0,
  );
  const total = sums.reduce((a, b) => a + b, 0);
  if (total <= 0) return null;
  const pct = sums.map((s) => r((s / total) * 100));
  const largest = sums.indexOf(Math.max(...sums));
  pct[largest]! += 100 - pct.reduce((a, b) => a + b, 0);
  return Object.fromEntries(SHARE_ROWS.map((k, i) => [k, pct[i]!])) as Record<
    MealType | 'drinks',
    number
  >;
}

/** What the activity level says in a report (ADR-0079 §3); no finding on a low intake. */
function activityFacts(
  { activity }: FindingsInput,
  goal: ReportPlan['goal'] | null,
): {
  finding: Finding | null;
  reason: (WeightReason & { size: number }) | null;
} {
  const none = { finding: null, reason: null };
  if (!activity || activity.lowIntake) return none;
  const { result, pace } = activity;
  const { level, averageKcal, usualKcal, profileKcal, step } = result;
  if (averageKcal === null) return none;
  const verdict = pace?.verdict ?? null;
  const behind = verdict === 'slower' || verdict === 'against';
  const gain = goal === 'gain';
  const values = {
    average: averageKcal,
    ...(usualKcal !== null && { usual: usualKcal }),
  };
  const base = level === 'profile_low' ? profileKcal : usualKcal;
  const size = base ? Math.abs(averageKcal - base) / base : 0;
  const finding = (kind: 'good' | 'improve'): Finding => ({
    id: `activity.${level}`,
    kind,
    topic: 'activity',
    values,
    score: size,
    details: 'activity',
  });
  const reason = (id: WeightReason['id']) => ({
    id,
    likelihood:
      result.days < ACTIVITY_DAYS_SHARE * result.of
        ? ('low' as const)
        : ('medium' as const),
    values,
    size,
  });
  switch (level) {
    case 'dropped':
    case 'profile_low':
      if (gain) return none;
      return {
        finding: finding('improve'),
        reason:
          goal === 'lose' || (goal === 'maintain' && (pace?.perWeek ?? 0) > 0)
            ? reason(
                level === 'dropped' ? 'activity_drop' : 'activity_profile_low',
              )
            : null,
      };
    case 'usual':
      return { finding: step && finding('improve'), reason: null };
    case 'above':
      return {
        // More movement is no success when it takes from the gain or the weight falls too fast.
        finding:
          verdict === 'faster' || (gain && behind) ? null : finding('good'),
        reason: gain ? reason('activity_gain') : null,
      };
    default:
      return none;
  }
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
  const shares = sharesOf(data.mealTimes);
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

  // Gaps. Today is not over, so it is neither empty nor underlogged yet, and a meal may still come.
  const finished = data.days.filter((d) => d.date < input.today);
  const empty = finished.filter((d) => d.meals === 0).map((d) => d.date);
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
    ? finished
        .filter((d) => d.meals > 0 && d.kcal < PARTIAL_DAY * norm.kcal)
        .map((d) => d.date)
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
  const mealDays = finished.filter((d) => d.meals > 0).length;
  for (const type of MEAL_TYPES) {
    const k = new Set(
      input.meals
        .filter((m) => m.mealType === type && m.localDate < input.today)
        .map((m) => m.localDate),
    ).size;
    // Never logged is a habit, not a gap.
    if (k && k < MEAL_DAYS_MIN * mealDays)
      add({
        id: `gap.meal.${type}`,
        kind: 'gap',
        topic: 'diary',
        values: { k, n: mealDays },
        score: 1 - k / mealDays,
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

  // Body composition (ADR-0065 §5): whole history for the trends, enough fat in the period.
  const history = input.weighings
    .filter((p) => p.date <= last)
    .toSorted((a, b) => a.date.localeCompare(b.date));
  const inPeriod = history.filter((p) => p.date >= data.from);
  const fatDays = inPeriod.filter((p) => p.bodyFatPct != null);
  const change =
    w &&
    input.body &&
    fatDays.length >= BODY_FAT_MIN &&
    daysBetween(fatDays[0]!.date, fatDays.at(-1)!.date) >= BODY_DAYS_MIN
      ? bodyChange(history, data.from)
      : null;
  const body: ReportBody | null = change && {
    ...change,
    significant: Math.abs(change.fatPp) >= FAT_PP_MIN,
  };
  const bodyKg = body ? body.fatMassKg + body.leanMassKg : 0;
  const leanGain = !!body && bodyKg > 0 && body.fatMassKg <= 0;
  const gainOnPlan = w?.goal === 'gain' && w.verdict === 'on_plan';
  const bodyValues = body && {
    fatPp: Math.round(body.fatPp * 10) / 10,
    fatKg: Math.round(body.fatMassKg * 10) / 10,
    leanKg: Math.round(body.leanMassKg * 10) / 10,
    totalKg: Math.round(bodyKg * 10) / 10,
  };
  if (leanGain && gainOnPlan)
    add({
      id: 'body.lean_gain',
      kind: 'good',
      topic: 'body',
      values: bodyValues!,
      score: 1,
      details: 'weight',
    });
  // Ahead of the other reasons, never above medium.
  const bodyReasons: WeightReason[] = [];
  if (
    body &&
    w?.goal === 'lose' &&
    (w.verdict === 'on_plan' || w.verdict === 'faster') &&
    bodyKg < 0 &&
    body.leanMassKg / bodyKg > LEAN_SHARE_MAX
  )
    bodyReasons.push({
      id: 'lean_loss',
      likelihood: 'medium',
      values: bodyValues!,
    });
  if (
    leanGain &&
    (w?.verdict === 'slower' ||
      w?.verdict === 'against' ||
      w?.verdict === 'faster')
  )
    bodyReasons.push({
      id: 'lean_gain',
      likelihood: 'medium',
      values: bodyValues!,
    });
  const fatDown =
    !!body?.significant &&
    body.fatPp < 0 &&
    w?.goal === 'lose' &&
    (w.verdict === 'steady' || w.verdict === 'slower');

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
  const activity = activityFacts(input, input.plan?.goal ?? null);
  if (activity.finding) {
    const { kind } = activity.finding;
    const next = findings.filter((f) => f.kind === kind)[ACTIVITY_PLACE - 1];
    findings.splice(
      next ? findings.indexOf(next) : findings.length,
      0,
      activity.finding,
    );
  }

  // The weight block.
  let weightBlock: WeightBlock;
  const underage = (input.person?.age ?? 18) < 18;
  if (!input.weight) weightBlock = { verdict: 'none', why: 'off' };
  // No block about a change under 18, with or without a goal (ADR-0085).
  else if (w?.preliminary && underage)
    weightBlock = { verdict: 'none', why: 'minor' };
  else if (!w || w.few) weightBlock = { verdict: 'none', why: 'few' };
  else if (!w.verdict)
    weightBlock = {
      verdict: 'none',
      why: !w.goal ? 'no_profile' : underage ? 'minor' : 'no_pace',
    };
  else if (w.verdict === 'on_plan' || w.verdict === 'steady')
    weightBlock = {
      verdict: 'on_plan',
      helped: findings.filter((f) => f.kind === 'good' && f.topic !== 'weight'),
      ...(bodyReasons.length && { reasons: bodyReasons }),
    };
  else if (w.verdict === 'faster')
    weightBlock = {
      verdict: 'faster',
      ...(bodyReasons.length && { reasons: bodyReasons }),
    };
  else {
    const reasons: (WeightReason & { size: number })[] = [];
    if (missed !== null && missed >= MISSED_KCAL_MIN)
      reasons.push({
        id: 'undercount',
        // The fat went down: missed calories are a weaker explanation (AC-3.3).
        likelihood: missed >= MISSED_KCAL_HIGH && !fatDown ? 'high' : 'medium',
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
    // Last, so a reason about food wins a tie.
    if (activity.reason) reasons.push(activity.reason);
    weightBlock = {
      verdict: w.verdict,
      reasons: [
        ...bodyReasons,
        ...reasons
          .sort(
            (a, b) =>
              RANK[a.likelihood] - RANK[b.likelihood] || b.size - a.size,
          )
          .map(({ id, likelihood, values }) => ({ id, likelihood, values })),
      ].slice(0, REASONS_MAX),
    };
  }
  if (body) weightBlock.body = body;
  if (fatDown) weightBlock.fatDown = true;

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
