import {
  HELPED_MAX,
  REPORT_MIN_DAYS,
  toldByWeight,
  type ActivityResult,
  type Finding,
  type ReportDataV2,
  type ReportWeight,
  type ReviewRef,
  type ReviewTextV2,
  type Units,
  type WeightReason,
} from '@oct/shared';
import { useT } from '../../i18n';
import type { Key, Params } from '../../i18n/translate';
import { NB, useWeightFormat } from '../weight/format';
import { capital, dateFormat, utc } from './format';

/** What the templates need to write a number in the user's language and units. */
export interface ReviewFormat {
  t: (key: Key, params?: Params) => string;
  num: (value: number) => string;
  locale: string;
  /** «80.2 kg» */
  weight: (kg: number) => string;
  /** «−1.3 kg» */
  signed: (kg: number) => string;
  /** The weight change by trend as shown, «−1.3 kg» */
  weightChange: (weight: ReportWeight | null) => string;
}

/** The change by trend in the user's units: the difference of the shown ends (OCT-1419). */
export const shownWeightChange = (
  weight: ReportWeight | null,
  f: Pick<ReturnType<typeof useWeightFormat>, 'change' | 'shown'>,
) =>
  weight?.startKg != null && weight.endKg != null
    ? f.change(weight.startKg, weight.endKg)
    : // A preliminary change and old snapshots have no ends.
      f.shown(weight?.change ?? 0);

export function useReviewFormat(units: Units): ReviewFormat {
  const { t, num, locale } = useT();
  const f = useWeightFormat(units);
  return {
    t,
    num,
    locale,
    weight: f.weight,
    signed: (kg) => `${f.signed(f.shown(kg))}${NB}${f.unit}`,
    weightChange: (weight) =>
      `${f.signed(shownWeightChange(weight, f))}${NB}${f.unit}`,
  };
}

/** «1.4»: body fat percentage points, one decimal. */
const ppOf = (pp: number, locale: string) =>
  new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(pp);

/** «−1.4»: body fat percentage points with a sign. */
export const signedPp = (pp: number, locale: string) =>
  `${pp > 0 ? '+' : pp < 0 ? '\u2212' : ''}${ppOf(Math.abs(pp), locale)}`;

/** The step the code picked (ADR-0079 §2) in words, for the report and the weekly check-in. */
export function activityStep(
  step: ActivityResult['step'] | undefined,
  { t, num, locale }: Pick<ReviewFormat, 't' | 'num' | 'locale'>,
) {
  if (!step) return null;
  if (step.kind === 'day')
    return t('checkin.act_step_day', {
      // 2024-01-01 is a Monday.
      day: dateFormat(locale, { weekday: 'long' }).format(
        Date.UTC(2024, 0, step.weekday),
      ),
      n: num(step.kcal),
    });
  return t(
    step.kind === 'food' ? 'checkin.act_step_gain' : 'checkin.act_step_any',
  );
}

type Referring = { ref: ReviewRef };
/** An item about activity: a finding `activity.*` or a weight reason `activity_*`. */
export const isActivity = ({ ref }: Referring) =>
  'finding' in ref && ref.finding.startsWith('activity');

/** Movement under half of what the target assumes: the level in the profile may be wrong (AC-3.8). */
export const asksLevel = (data: ReportDataV2) =>
  data.activity?.level === 'profile_low';

/** Where activity stands among the items when the AI did not name it (ADR-0079 §3). */
const ACTIVITY_INDEX = 2;

/**
 * The items with exactly one about activity, or none when `own` is null. `own` is the template's:
 * the AI's words and step win, but a step is shown only when the code allows one (AC-4.13).
 */
export function withActivityItem<
  T extends Referring & { text: string; step: string | null },
>(items: readonly T[], own: T | null | undefined): T[] {
  const rest = items.filter((x) => !isActivity(x));
  if (!own) return rest;
  const at = items.findIndex(isActivity);
  const named = items[at];
  return rest.toSpliced(at < 0 ? ACTIVITY_INDEX : at, 0, {
    ...own,
    text: named?.text ?? own.text,
    step: own.step && (named?.step ?? own.step),
  });
}

/** On a low intake these never come without the fixed warning (ADR-0059 §1). */
const LOW_INTAKE_IDS = new Set(['kcal.below', 'days.below']);

function findingText(finding: Finding, data: ReportDataV2, f: ReviewFormat) {
  const { id, values } = finding;
  if (id === 'weight.on_plan' && data.weight?.goal === 'maintain')
    return f.t('report.takeaway.holds');
  const params: Params = {};
  for (const [name, v] of Object.entries(values))
    if (typeof v === 'number') params[name] = f.num(Math.abs(v));
    else if (typeof v === 'string') params[name] = v;
  // The plural follows the days the text names: «15 of 23 days», «3 days in a row».
  params.count = Number(
    values.n ?? values.count ?? values.days ?? values.meals ?? 0,
  );
  if (typeof values.perWeek === 'number')
    params.perWeek = f.signed(values.perWeek);
  // Body composition: masses with sign and unit.
  if (typeof values.totalKg === 'number' && typeof values.leanKg === 'number') {
    params.total = f.signed(values.totalKg);
    params.lean = f.signed(values.leanKg);
  }
  if (typeof values.from === 'string' && typeof values.to === 'string')
    params.range = dateFormat(f.locale, {
      day: 'numeric',
      month: 'short',
    }).formatRange(utc(values.from), utc(values.to));
  const key =
    finding.kind === 'good' ? id.replace(/^macro\./, 'macro_in.') : id;
  // A Russian month abbreviation ends with its own full stop.
  return f.t(`report.finding.${key}` as Key, params).replace(/\.\.$/, '.');
}

/** An item's text: the finding and what must be said with it. */
function itemText(finding: Finding, data: ReportDataV2, f: ReviewFormat) {
  const { peak } = finding.values;
  return [
    findingText(finding, data, f),
    typeof peak === 'string' && f.t('report.finding.peak', { peak }),
    data.lowIntake &&
      LOW_INTAKE_IDS.has(finding.id) &&
      f.t('report.low_intake'),
  ]
    .filter(Boolean)
    .join(' ');
}

const weekdayName = (weekday: number, locale: string) =>
  // 2024-01-01 is a Monday.
  capital(
    dateFormat(locale, { weekday: 'long' }).format(
      new Date(Date.UTC(2024, 0, weekday)),
    ),
  );

export const reasonTitle = (r: WeightReason, f: ReviewFormat) =>
  f.t(`report.reason.${r.id}.title`, {
    day:
      r.id === 'weekdays'
        ? weekdayName(Number(r.values.weekday), f.locale)
        : '',
  });

function reasonText({ id, values }: WeightReason, f: ReviewFormat) {
  const n = (name: string) => Number(values[name]);
  switch (id) {
    case 'undercount':
      return f.t('report.reason.undercount.text', { kcal: f.num(n('kcal')) });
    case 'gaps':
      return f.t('report.reason.gaps.text', { share: n('share') });
    case 'weekdays':
      return f.t('report.reason.weekdays.text', { k: n('k'), n: n('n') });
    case 'few_weighings':
      return f.t('report.reason.few_weighings.text', { count: n('count') });
    case 'water':
      // Without a visible swing the reason is the short period itself.
      return n('swingKg') > 0
        ? f.t('report.reason.water.text', { swing: f.weight(n('swingKg')) })
        : f.t('report.reason.water.short');
    case 'stale_norm':
      return [
        f.t('report.reason.stale_norm.text', {
          profile: f.weight(n('profileKg')),
          last: f.weight(n('lastKg')),
        }),
        values.tdee !== undefined &&
          f.t('report.reason.stale_norm.tdee', { kcal: f.num(n('tdee')) }),
      ]
        .filter(Boolean)
        .join(' ');
    case 'lean_loss':
      return f.t('report.reason.lean_loss.text', {
        total: f.signed(n('totalKg')),
        lean: f.signed(n('leanKg')),
      });
    case 'lean_gain':
      return f.t('report.reason.lean_gain.text', {
        weight: f.signed(n('totalKg')),
        pp: signedPp(n('fatPp'), f.locale),
      });
    case 'activity_drop':
      return f.t('report.reason.activity_drop.text', {
        average: f.num(n('average')),
        usual: f.num(n('usual')),
      });
    case 'activity_profile_low':
      return f.t('report.reason.activity_profile_low.text', {
        average: f.num(n('average')),
      });
    case 'activity_gain':
      return f.t('report.reason.activity_gain.text', {
        average: f.num(n('average')),
        usual: f.num(n('usual')),
      });
  }
}

function weightTakeaway(data: ReportDataV2, f: ReviewFormat) {
  const { weightBlock, weight, findings } = data;
  const params = { change: f.weightChange(weight) };
  // The weight stands or lags, but the fat went down (ADR-0065 §5, AC-3.3).
  if (weightBlock.fatDown && weightBlock.body)
    return f.t('report.weight.fat_down', {
      pp: ppOf(Math.abs(weightBlock.body.fatPp), f.locale),
    });
  switch (weightBlock.verdict) {
    case 'on_plan':
      return weight?.goal === 'maintain'
        ? f.t('report.takeaway.holds')
        : f.t('report.takeaway.on_plan', params);
    case 'faster':
      return f.t('report.takeaway.faster', params);
    case 'against':
      return f.t(
        (weight?.change ?? 0) > 0
          ? 'report.takeaway.up'
          : 'report.takeaway.down',
        params,
      );
    default: {
      if (!weight?.diary) return f.t('report.takeaway.slower', params);
      const missed = findings.find((x) => x.id === 'gap.undercount');
      return [
        f.t('report.takeaway.diary', {
          ...params,
          expected: f.signed(weight.diary.expectedKg),
        }),
        missed && findingText(missed, data, f),
      ]
        .filter(Boolean)
        .join(' ');
    }
  }
}

function takeawayText(data: ReportDataV2, f: ReviewFormat) {
  if (data.takeaway === 'weight') return weightTakeaway(data, f);
  const main = data.findings.find((x) => x.id === data.takeaway);
  if (main) return findingText(main, data, f);
  return f.t(
    data.summary.daysWithMeals
      ? 'report.takeaway.none'
      : 'report.takeaway.empty',
  );
}

/**
 * The report's text without AI (ADR-0059 §4): the findings in words; only activity has a step. Never stored.
 * `ai`: the text these words stand in for; what its weight block names is left out too.
 */
export function templateReview(
  data: ReportDataV2,
  f: ReviewFormat,
  ai?: ReviewTextV2 | null,
): ReviewTextV2 {
  const { weightBlock: block } = data;
  const item = (x: Finding) => ({
    ref: { finding: x.id },
    text: itemText(x, data, f),
    step: x.topic === 'activity' ? activityStep(data.activity?.step, f) : null,
  });
  const helped =
    block.verdict === 'on_plan' ? block.helped.slice(0, HELPED_MAX) : [];
  const told = toldByWeight(block, ai?.weight?.items);
  const of = (kind: Finding['kind']) =>
    data.findings
      .filter((x) => x.kind === kind && !told.has(x.id))
      .slice(0, 3)
      .map(item);
  return {
    v: 2,
    takeaway: takeawayText(data, f),
    weight:
      block.verdict === 'none'
        ? null
        : {
            // On plan, body reasons (ADR-0065 §5) come before what helped.
            items: [
              ...(('reasons' in block && block.reasons) || []).map((r) => ({
                ref: { finding: r.id },
                text: reasonText(r, f),
                step: null,
                likelihood: r.likelihood,
              })),
              ...helped.map((x) => ({
                ...item(x),
                likelihood: 'high' as const,
              })),
            ],
            step: null,
          },
    good: of('good'),
    improve: of('improve'),
    gaps: of('gap'),
  };
}

/** The lists under the weight block, the same on the screen and in an export (AC-4.2). */
export function reviewLists(
  data: ReportDataV2,
  ai: ReviewTextV2 | null,
  f: ReviewFormat,
) {
  const template = templateReview(data, f, ai);
  // The AI may skip every «improve» finding: the templates name them, or the period would look even.
  // The weight card tells about activity itself, even when the AI left it out (AC-4.6).
  const inCard = toldByWeight(data.weightBlock);
  const moved = data.findings.find(
    (x) => x.topic === 'activity' && !inCard.has(x.id),
  );
  const place = (
    kind: Finding['kind'],
    items: ReviewTextV2['good'],
  ): ReviewTextV2['good'] =>
    withActivityItem(
      items,
      moved?.kind === kind
        ? {
            ref: { finding: moved.id },
            text: itemText(moved, data, f),
            step: activityStep(data.activity?.step, f),
          }
        : null,
    );
  const improve = place(
    'improve',
    ai?.improve.length ? ai.improve : template.improve,
  );
  return {
    good: place('good', ai?.good ?? template.good),
    improve,
    gaps: ai?.gaps ?? template.gaps,
    /** Nothing to improve: «improve» says the period was even. */
    even:
      !improve.length &&
      !!data.norm &&
      !data.lowIntake &&
      data.summary.daysWithMeals >= REPORT_MIN_DAYS &&
      !data.findings.some((x) => x.kind === 'improve'),
  };
}
