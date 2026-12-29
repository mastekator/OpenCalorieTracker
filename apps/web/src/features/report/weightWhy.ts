import type { Likelihood, ReportDataV2, ReviewTextV2 } from '@oct/shared';
import { capital } from './format';
import {
  activityStep,
  asksLevel,
  isActivity,
  reasonTitle,
  templateReview,
  withActivityItem,
  type ReviewFormat,
} from './templateReview';

/** A pace this slow reads as «stalled», the tolerance of `weightVerdict`; kg a week. */
const STALLED = 0.1;

export interface WeightWhyItem {
  /** Null: a point of «What helped», the text alone. */
  title: string | null;
  likelihood: Likelihood | null;
  text: string;
  /** The AI's own observation, not a finding of the code. */
  own: boolean;
}

export interface WeightWhy {
  warn: boolean;
  title: string;
  /** `kg` is the length, `text` the number as shown. */
  bars: { label: string; kg: number; text: string }[];
  /** The warning's text, or «no clear reason». */
  text: string | null;
  items: WeightWhyItem[];
  step: string | null;
  /** The step is about movement and the profile's level may be wrong: a link to it (AC-3.8). */
  checkLevel: boolean;
}

/** What «Why the weight moved» says, on the screen and in an export; null when there is nothing to say. */
export function weightWhy(
  data: ReportDataV2,
  review: ReviewTextV2 | null,
  f: ReviewFormat,
): WeightWhy | null {
  const { weightBlock: block, weight } = data;
  const { t } = f;
  if (block.verdict === 'none') return null;
  const change = weight?.change ?? 0;
  const perWeek = weight?.perWeek ?? 0;
  if (block.verdict === 'faster') {
    const gain = weight?.goal === 'gain';
    return {
      warn: true,
      title: t(gain ? 'report.why.fast_gain' : 'report.why.fast_lose'),
      bars: [],
      text: [
        t('report.why.fast_change', { change: f.weightChange(weight) }),
        weight?.fastWarn && t('report.why.fast_percent'),
        t(gain ? 'report.why.fast_gain_text' : 'report.why.fast_lose_text'),
      ]
        .filter(Boolean)
        .join(' '),
      items: [],
      step: null,
      checkLevel: false,
    };
  }
  const ai = review?.weight;
  const template = templateReview(data, f).weight!.items;
  const onPlan = block.verdict === 'on_plan';
  // The planned change over the same span as the trend's.
  const planned =
    weight?.planKgPerWeek && perWeek
      ? (weight.planKgPerWeek * change) / perWeek
      : null;
  const expected =
    !onPlan && weight?.diary
      ? { label: t('report.why.from_kcal'), kg: weight.diary.expectedKg }
      : planned !== null && { label: t('report.why.plan'), kg: planned };
  const items: WeightWhyItem[] =
    block.verdict === 'on_plan'
      ? withActivityItem(
          ai?.items.length ? ai.items : template,
          template.find(isActivity),
        ).map((it) => ({
          title: null,
          likelihood: null,
          text: it.text,
          own: 'days' in it.ref,
        }))
      : [
          ...block.reasons.map((r, i) => ({
            title: reasonTitle(r, f),
            likelihood: r.likelihood,
            text:
              ai?.items.find(
                (it) => 'finding' in it.ref && it.ref.finding === r.id,
              )?.text ?? template[i]!.text,
            own: false,
          })),
          // Reasons the AI added itself: the code has no title for them.
          ...(ai?.items ?? [])
            .filter(
              ({ ref }) =>
                'days' in ref ||
                (!isActivity({ ref }) &&
                  !block.reasons.some((r) => r.id === ref.finding)),
            )
            .map((it) => ({
              title: capital(t('report.why.own')),
              likelihood: it.likelihood,
              text: it.text,
              own: true,
            })),
        ];
  // The likeliest reason is activity: the step is about it, not the AI's about something else (AC-4.6).
  const own =
    block.verdict !== 'on_plan' && block.reasons[0]?.id.startsWith('activity_')
      ? activityStep(data.activity?.step, f)
      : null;
  return {
    warn: false,
    title: onPlan
      ? t(
          weight?.goal === 'maintain'
            ? 'report.why.holds'
            : 'report.why.helped',
        )
      : block.verdict === 'against'
        ? t('report.why.against')
        : t(
            Math.abs(perWeek) < STALLED
              ? 'report.why.stalled'
              : 'report.why.slower',
          ),
    bars: expected
      ? [
          { ...expected, text: f.signed(expected.kg) },
          {
            label: t('report.why.by_trend'),
            kg: change,
            text: f.weightChange(weight),
          },
        ]
      : [],
    text: !onPlan && !items.length ? t('report.why.no_reasons') : null,
    items,
    step: (own && !ai?.items.some(isActivity) ? own : ai?.step) ?? own,
    checkLevel: !!own && asksLevel(data),
  };
}
