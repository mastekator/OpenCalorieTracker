import type { ReportData } from '@oct/shared';
import { useT } from '../../i18n';
import { DayMark } from './PeriodCalendar';
import { capital, dateFormat, utc } from './format';
import type { ReviewFormat } from './templateReview';
import './SeriesList.css';

const MAX_STREAKS = 3;
const DAY_MS = 86_400_000;

/**
 * Runs to list: an above-the-norm run whose every day falls on a weekday already listed as
 * above the norm says nothing new (OCT-766), so it is dropped; other runs stay.
 */
export function visibleStreaks(
  streaks: ReportData['streaks'],
  weekdays: ReportData['weekdays'],
): ReportData['streaks'] {
  const above = new Set(
    weekdays.filter((w) => w.state === 'above').map((w) => w.weekday),
  );
  const covered = (from: string, to: string) => {
    for (let t = utc(from).getTime(); t <= utc(to).getTime(); t += DAY_MS)
      if (!above.has(new Date(t).getUTCDay() || 7)) return false;
    return true;
  };
  return streaks.filter((s) => s.state !== 'above' || !covered(s.from, s.to));
}

type Props = Pick<ReportData, 'days' | 'streaks' | 'weekdays'>;

/**
 * Series under the calendar (OCT-153 §2.3, AC-2.11): weekdays off the norm, runs of days in one
 * state and the days with no food entries. The screen and the export list the same ones.
 */
export function seriesItems(
  { days, streaks, weekdays }: Props,
  { t, locale }: Pick<ReviewFormat, 't' | 'locale'>,
) {
  const weekday = dateFormat(locale, { weekday: 'long' });
  const dayMonth = dateFormat(locale, { day: 'numeric', month: 'short' });
  const range = (from: string, to: string) =>
    dayMonth.formatRange(utc(from), utc(to));
  const gaps = days.filter((d) => d.state === 'none').map((d) => d.date);
  // Runs off the norm first (the longest three, in date order), then the longest one in it.
  const longest = (state: (s: string) => boolean) =>
    visibleStreaks(streaks, weekdays)
      .filter((s) => state(s.state))
      .sort((a, b) => b.days - a.days);
  const runs = [
    ...longest((s) => s !== 'in')
      .slice(0, MAX_STREAKS)
      .sort((a, b) => a.from.localeCompare(b.from)),
    ...longest((s) => s === 'in').slice(0, 1),
  ];
  // 2026-11-16 is a Monday: ISO weekday w is 2026-11-(15 + w).
  const weekdayName = (w: number) =>
    capital(weekday.format(utc(`2026-11-${15 + w}`)));

  return [
    ...weekdays.map((w) => ({
      key: `w${w.weekday}${w.state}`,
      state: w.state,
      text: t(`report.series.weekday.${w.state}`, {
        day: weekdayName(w.weekday),
        k: w.k,
        n: w.n,
      }),
    })),
    ...runs.map((s) => ({
      key: `s${s.from}`,
      state: s.state,
      text: t(`report.series.streak.${s.state}`, {
        count: s.days,
        range: range(s.from, s.to),
      }),
    })),
    ...(gaps.length && gaps.length < days.length
      ? [
          {
            key: 'none',
            state: 'none' as const,
            text: t('report.series.none', {
              dates: gaps.map((d) => dayMonth.format(utc(d))).join(', '),
            }),
          },
        ]
      : []),
  ];
}

/** The series, each with a day marker of its state. */
export function SeriesList(props: Props) {
  const { t, locale } = useT();
  const items = seriesItems(props, { t, locale });
  if (!items.length) return null;
  return (
    <ul className="series" aria-label={t('report.series.label')}>
      {items.map((item) => (
        <li key={item.key}>
          <DayMark state={item.state} />
          <span>{item.text}</span>
        </li>
      ))}
    </ul>
  );
}
