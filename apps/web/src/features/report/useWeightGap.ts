import type { ReportData, Units } from '@oct/shared';
import { useT } from '../../i18n';
import { dateFormat, utc } from './format';
import { useReviewFormat } from './templateReview';

/**
 * What to say when the weight has no verdict for lack of data (ADR-0085): the same words in both
 * weight cards. `logged`: weigh-ins of the period in the diary, for snapshots without a count.
 */
export function useWeightGap(
  data: ReportData,
  units: Units,
  today: string,
  logged = 0,
) {
  const { t, locale } = useT();
  const f = useReviewFormat(units);
  const w = data.weight;
  const span = w?.span;
  const count = w?.count ?? logged;
  // A weigh-in logged now gets into the report only while its period runs.
  const running = data.to >= today;
  // The long month: a short one ends with a dot in Russian, in the middle of the sentence.
  const day = dateFormat(locale, { day: 'numeric', month: 'long' });
  const dates = span && {
    count: span.count,
    from: day.format(utc(span.from)),
    to: day.format(utc(span.to)),
  };

  if (w?.preliminary && dates && w.change !== null)
    return {
      running,
      title: t('report.why.preliminary_title', { change: f.signed(w.change) }),
      text: t('report.why.preliminary', dates),
    };
  if (!count)
    return {
      running,
      title: t('report.why.none_title'),
      text: t('report.why.none'),
    };
  return {
    running,
    title: t(
      running ? 'report.why.little_title' : 'report.why.little_title_past',
    ),
    text:
      (span?.count ?? count) < 3
        ? t('report.why.under_three', { count })
        : dates
          ? t('report.why.short_span', dates)
          : // An old snapshot: which rule it missed is unknown.
            t('report.why.logged', { count }),
  };
}
