import { addDays, type ReportDay } from '@oct/shared';

export const utc = (date: string) => new Date(`${date}T00:00:00Z`);

/** `Intl` date in the calendar's own zone: dates are `YYYY-MM-DD`, not instants. */
export const dateFormat = (
  locale: string,
  options: Intl.DateTimeFormatOptions,
) => new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' });

/** «пн» → «Пн», as in the design. */
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Every date of `from..to`. */
export function datesOf(from: string, to: string) {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Monday-first column of a date, 0–6. */
export const columnOf = (date: string) => (utc(date).getUTCDay() + 6) % 7;

/** Dates grouped by month, in order. */
export function byMonth(dates: readonly string[]) {
  const months: string[][] = [];
  for (const d of dates)
    if (months.at(-1)?.[0]?.slice(0, 7) === d.slice(0, 7))
      months.at(-1)!.push(d);
    else months.push([d]);
  return months;
}

/** The calendar state of a day; `plain` is «has entries» without a norm (E-2.1). */
export type CellState = Exclude<ReportDay['state'], 'has'> | 'plain' | 'future';
