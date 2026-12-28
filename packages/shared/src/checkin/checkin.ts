import { activityOf, type ActivityResult } from '../activity.js';
import { addDays, ageYears, weekOf } from '../dates.js';
import { summarize, type DayTotals, type Summary } from '../diary/summarize.js';
import {
  actualExpenditure,
  normAdvice,
  offerVisible,
  weightWindow,
  type Expenditure,
  type NormAdvice,
  type NormSuggestion,
  type WeightWindow,
} from '../norm/adaptive.js';
import type { EnergyDay } from '../energy.js';
import type { EffectiveNorm, Macros } from '../norm/calculate.js';
import type { Profile } from '../norm/schemas.js';
import {
  reportPlan,
  weightVerdict,
  type WeightVerdict,
} from '../report/weight.js';
import { isLowIntake } from '../report/report.js';
import type { Weighing } from '../weight/schemas.js';
import { changeStart, weightTrend } from '../weight/trend.js';

export interface CheckinSettings {
  /** `normSuggestEnabled`: the card's switch; null is on. */
  normSuggestEnabled: boolean | null | undefined;
  normSnoozedUntil: string | null | undefined;
  /** `manual.adaptiveAt` of the profile: when a suggestion was last applied. */
  adaptiveAt: string | null | undefined;
  /** The Monday of the week whose check-in was opened or dismissed. */
  checkinSeenWeek: string | null | undefined;
  /** The target weight «Keep going» was chosen with. */
  goalKeptAtKg: number | null | undefined;
}

export type CheckinWeight =
  | {
      status: 'ok';
      /** Trend at `changeStart` of the week and at the week's end. */
      startKg: number;
      endKg: number;
      changeKg: number;
      /** The day of `startKg` when it is after Monday: nothing recent enough before it. */
      startedOn?: string;
      /** Weighings in the week. */
      count: number;
    }
  /** No trend, or no weighing after the start; `count` can still be above 0. */
  | { status: 'insufficient'; count: number };

export type CheckinPace =
  | (Extract<WeightWindow, { status: 'ok' }> & {
      /** Planned kg a week with its sign; null without a goal or its pace (E-2.1). */
      planKgPerWeek: number | null;
      verdict: WeightVerdict | null;
      /** Target − `trendKg`; null without a target. */
      toGoalKg: number | null;
    })
  | Extract<WeightWindow, { status: 'insufficient' }>;

export type CheckinConclusion =
  /** `trendKg`: the trend `goalProgress` judged by; known even while the pace is not. */
  | { kind: 'goal_reached'; targetKg: number; trendKg: number }
  /** `answered`: «Not now» or a recent «Apply» holds it back; the screen hides the buttons. */
  | { kind: 'suggestion'; suggestion: NormSuggestion; answered: boolean }
  | Exclude<NormAdvice, { kind: 'suggestion' }>;

export interface WeekCheckin {
  /** The past Monday–Sunday week. */
  from: string;
  to: string;
  /** The week's days, Monday to Sunday, as `days` gave them. */
  days: DayTotals[];
  week: Summary;
  /** Active energy of the week (ADR-0079 §4); null without counted days. It changes nothing else here. */
  activity: ActivityResult | null;
  norm: Macros | null;
  /** The week's weighings, by date. */
  weighings: Weighing[];
  weight: CheckinWeight;
  pace: CheckinPace;
  expenditure: Expenditure;
  /** Null without a norm or a profile and with no goal reached (E-6). */
  conclusion: CheckinConclusion | null;
  card: { show: boolean; state: CheckinConclusion['kind'] | null };
}

/**
 * Whether the lose / gain target is reached (ADR-0057 §5), judged by the trend up to yesterday
 * as the pace window is; the check-in, the weight card and the profile form all ask here.
 * `trendKg` is null below 3 weighings before today. Null without a lose / gain target.
 */
export function goalProgress(
  profile: Profile,
  weighings: readonly Weighing[],
  today: string,
) {
  const { goal, targetWeightKg: targetKg } = profile;
  if ((goal !== 'lose' && goal !== 'gain') || targetKg === null) return null;
  const trendKg =
    weightTrend(
      weighings
        .filter((w) => w.date < today)
        .toSorted((a, b) => a.date.localeCompare(b.date)),
    )?.at(-1) ?? null;
  const reached =
    trendKg !== null &&
    (goal === 'lose' ? trendKg <= targetKg : trendKg >= targetKg);
  return { targetKg, trendKg, reached };
}

/**
 * The weekly check-in (ADR-0057 §1–§2) from the same functions as the week, weight and report
 * screens. `days`: every day from `EXPENDITURE_RULES.loadDays` before `today` (as `periodDays` builds them, drinks
 * as kcal); `weighings`: the whole history; `energy`: the week and the 28 days before it. Null for an under-18 user (E-7).
 */
export function weekCheckin({
  days,
  weighings,
  energy,
  profile,
  norm,
  settings,
  today,
}: {
  days: readonly DayTotals[];
  weighings: readonly Weighing[];
  energy: readonly EnergyDay[];
  profile: Profile | null;
  norm: EffectiveNorm | null;
  settings: CheckinSettings;
  today: string;
}): WeekCheckin | null {
  if (profile?.birthDate && ageYears(profile.birthDate, today) < 18)
    return null;
  const { from, to } = weekOf(addDays(today, -7));
  const weekDays = days.filter((d) => d.date >= from && d.date <= to);
  const week = summarize(weekDays, norm, today);

  const sorted = weighings.toSorted((a, b) => a.date.localeCompare(b.date));
  const toSunday = sorted.filter((w) => w.date <= to);
  const count = toSunday.filter((w) => w.date >= from).length;
  const trend = weightTrend(toSunday);
  let weight: CheckinWeight = { status: 'insufficient', count };
  const start = changeStart(toSunday, from);
  if (trend && start >= 0 && start < toSunday.length - 1) {
    const startKg = trend[start]!;
    const endKg = trend.at(-1)!;
    const { date } = toSunday[start]!;
    weight = {
      status: 'ok',
      startKg,
      endKg,
      changeKg: endKg - startKg,
      ...(date > from && { startedOn: date }),
      count,
    };
  }

  const plan = profile && reportPlan(profile, today);
  const targetKg = plan?.targetKg ?? null;
  const expenditure = actualExpenditure(days, weighings, today);
  // The expenditure's own window, so both rows say the same; without one the weight alone picks.
  const window = weightWindow(
    weighings,
    today,
    expenditure.status === 'insufficient' ? undefined : expenditure.days,
  );
  let pace: CheckinPace = window as CheckinPace;
  if (window.status === 'ok') {
    const { kgPerWeek } = window;
    const k = plan?.kgPerWeek ?? null;
    pace = {
      ...window,
      planKgPerWeek:
        k === null
          ? null
          : plan!.goal === 'lose'
            ? -k
            : plan!.goal === 'gain'
              ? k
              : 0,
      verdict:
        k === null
          ? null
          : weightVerdict(kgPerWeek, { ...plan!, kgPerWeek: k }),
      toGoalKg: targetKg === null ? null : targetKg - window.trendKg,
    };
  }

  const activity =
    profile &&
    activityOf({
      energy,
      from,
      to,
      today,
      profile,
      norm,
      lowIntake: isLowIntake(week.average, profile.sex),
      weight:
        pace.status === 'ok'
          ? { verdict: pace.verdict, perWeek: pace.kgPerWeek }
          : null,
    });

  let conclusion: CheckinConclusion | null = null;
  const goal = profile && goalProgress(profile, weighings, today);
  if (
    goal?.reached &&
    goal.trendKg !== null &&
    settings.goalKeptAtKg !== goal.targetKg
  )
    conclusion = {
      kind: 'goal_reached',
      targetKg: goal.targetKg,
      trendKg: goal.trendKg,
    };
  else if (profile && norm) {
    const advice = normAdvice({
      days,
      weighings,
      expenditure,
      profile,
      currentKcal: norm.kcal,
      today,
    });
    conclusion =
      advice.kind === 'suggestion'
        ? {
            ...advice,
            // The switch only hides the card; the screen opened from «Weight» still shows the offer.
            answered: !offerVisible(
              advice.suggestion,
              norm.kcal,
              {
                enabled: true,
                snoozedUntil: settings.normSnoozedUntil,
                adaptiveAt: settings.adaptiveAt,
              },
              today,
            ),
          }
        : advice;
  }

  const empty = !count && weekDays.every((d) => d.meals === 0 && d.kcal === 0);
  return {
    from,
    to,
    days: weekDays,
    week,
    activity,
    norm,
    weighings: sorted.filter((w) => w.date >= from && w.date <= to),
    weight,
    pace,
    expenditure,
    conclusion,
    card: {
      show:
        settings.normSuggestEnabled !== false &&
        !empty &&
        settings.checkinSeenWeek !== from,
      state: conclusion?.kind ?? null,
    },
  };
}
