import type { ActivityResult } from '@oct/shared';
import { NB } from '../weight/format';
import { capital } from './format';
import type { ReviewFormat } from './templateReview';

export interface ActivityView {
  /** «310 a day», or how many days there are so far. */
  value: string;
  /** The comparison in words. */
  sum: string;
  /** Usual, the target's share, this period; empty when there is nothing to compare. */
  bars: { label: string; value: number; text: string }[];
  /** «Based on 26 of 30 days.»; null when `few`, `value` says it. */
  days: string | null;
  /** All of it in one line, for a chat. */
  line: string;
}

/** What the report says about activity, on the screen and in an export (AC-4.1). */
export function activityView(
  a: ActivityResult,
  { t, num }: Pick<ReviewFormat, 't' | 'num'>,
): ActivityView {
  const { level, averageKcal, usualKcal, profileKcal } = a;
  const title = t('checkin.act');
  const count = { count: a.days, of: num(a.of) };
  if (averageKcal === null) {
    const value = t('report.activity.few_days', count);
    const sum = t('checkin.act_few');
    return {
      value,
      sum,
      bars: [],
      days: null,
      line: `${title}: ${sum}, ${value}`,
    };
  }
  const than = { n: num(Math.abs(averageKcal - (usualKcal ?? 0))) };
  const sum = {
    few: '',
    gap: t('checkin.act_gap'),
    dropped: t('checkin.act_below', than),
    above: t('checkin.act_above', than),
    profile_low: t('checkin.act_under_profile'),
    usual: t('checkin.act_usual'),
    no_baseline: t('report.activity.no_baseline'),
  }[level];
  const days = t('report.activity.days', count);
  // A plain space: in large text the unit may take its own line.
  const kcal = (n: number) => `${num(n)} ${t('today.kcal')}`;
  const bars = [
    ...(usualKcal === null
      ? []
      : [
          {
            label: t('report.activity.usual'),
            value: usualKcal,
            text: kcal(usualKcal),
          },
        ]),
    ...(profileKcal === null
      ? []
      : [
          {
            label: t('checkin.act_how_profile'),
            value: profileKcal,
            text: `≈${NB}${kcal(profileKcal)}`,
          },
        ]),
    {
      label: t('report.activity.period'),
      value: averageKcal,
      text: kcal(averageKcal),
    },
  ];
  const average = t('checkin.week_avg', { kcal: num(averageKcal) });
  // These two are sentences of their own.
  const apart = level === 'gap' || level === 'no_baseline';
  return {
    value: t('report.details.per_day', { n: num(averageKcal) }),
    sum: capital(sum),
    bars: bars.length > 1 ? bars : [],
    days: `${capital(days)}.`,
    line: `${title}: ${[average, !apart && sum, days].filter(Boolean).join(', ')}${apart ? `. ${sum}` : ''}`,
  };
}
