import { daysBetween, REPORT_MAX_DAYS } from '@oct/shared';
import { periodOf, type PeriodMode } from '../week/period';

export type ReportMode = PeriodMode | 'custom';

export const REPORT_PATH = '/report';
export const reportPath = (from: string, to: string) =>
  `${REPORT_PATH}?from=${from}&to=${to}`;

const isDate = (d: string) => {
  const ms = Date.parse(`${d}T00:00:00Z`);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    !Number.isNaN(ms) &&
    new Date(ms).toISOString().startsWith(d)
  );
};

/** The week or month holding `date`; an unfinished one ends today (OCT-741). */
export function reportPeriod(mode: PeriodMode, date: string, today: string) {
  const { from, to } = periodOf(mode, date);
  return { from, to: to < today ? to : today };
}

/** A `?from&to` the draft can show: real dates, in order, not after today, ≤ 92 days. */
export const isReportPeriod = (from: string, to: string, today: string) =>
  isDate(from) &&
  isDate(to) &&
  from <= to &&
  to <= today &&
  daysBetween(from, to) < REPORT_MAX_DAYS;

/** Week or month when `from..to` is exactly one (cut at today), otherwise a custom period. */
export function reportMode(
  from: string,
  to: string,
  today: string,
): ReportMode {
  for (const mode of ['week', 'month'] as const) {
    const p = reportPeriod(mode, from, today);
    if (p.from === from && p.to === to) return mode;
  }
  return 'custom';
}
