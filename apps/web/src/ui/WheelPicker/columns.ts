import type { WheelColumn, WheelOption } from './WheelPicker';

/** min..max by step; each value is rebuilt from its index so 0.1 steps do not drift. */
export const numberOptions = (
  min: number,
  max: number,
  step = 1,
  format: (n: number) => string = String,
): WheelOption[] =>
  Array.from(
    { length: Math.max(0, Math.floor((max - min) / step + 1e-9) + 1) },
    (_, i) => {
      const value = Math.round((min + i * step) * 1e6) / 1e6;
      return { value, text: format(value) };
    },
  );

type Range = { min: number; max: number };
const clamp = (n: number, { min, max }: Range) =>
  Math.min(max, Math.max(min, n));

/** Height in whole inches as feet + inches; the inches column stops at the range ends. */
export function ftInColumns(
  range: Range,
  totalIn: number,
  labels: { feet: string; inches: string },
): WheelColumn[] {
  const total = clamp(totalIn, range);
  const ft = Math.floor(total / 12);
  return [
    {
      key: 'ft',
      label: labels.feet,
      value: ft,
      unit: '′',
      align: 'end',
      options: numberOptions(
        Math.floor(range.min / 12),
        Math.floor(range.max / 12),
      ),
    },
    {
      key: 'in',
      label: labels.inches,
      value: total % 12,
      unit: '″',
      align: 'end',
      options: numberOptions(
        Math.max(0, range.min - ft * 12),
        Math.min(11, range.max - ft * 12),
      ),
    },
  ];
}

/** Total inches after the feet or inches column moved, kept in the range. */
export const setFtIn = (
  totalIn: number,
  key: string,
  n: number,
  range: Range,
) =>
  clamp(
    key === 'ft' ? n * 12 + (totalIn % 12) : Math.floor(totalIn / 12) * 12 + n,
    range,
  );

export type DatePart = 'day' | 'month' | 'year';

/** Date columns in the locale's order: day month year in ru, month day year in en-US. */
export const dateOrder = (locale: string) =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'long' })
    .formatToParts(0)
    .map((p) => p.type)
    .filter((t): t is DatePart => t === 'day' || t === 'month' || t === 'year');

const daysIn = (y: number, m: number) =>
  new Date(Date.UTC(y, m, 0)).getUTCDate();
const pad = (n: number, width = 2) => String(n).padStart(width, '0');
const splitDate = (iso: string) => {
  const [year = 0, month = 1, day = 1] = iso.split('-').map(Number);
  return { year, month, day };
};

/** Nearest valid date: the day is cut to the month's length, then the date to [min, max]. */
export const clampDate = (
  y: number,
  m: number,
  d: number,
  min: string,
  max: string,
) => {
  const v = `${pad(y, 4)}-${pad(m)}-${pad(Math.min(d, daysIn(y, m)))}`;
  return v < min ? min : v > max ? max : v;
};

/** The ISO date after one date column moved to `n`. */
export const setDatePart = (
  iso: string,
  part: string,
  n: number,
  min: string,
  max: string,
) => {
  const v = { ...splitDate(iso), [part]: n };
  return clampDate(v.year, v.month, v.day, min, max);
};

/** Wheel columns for an ISO date in [min, max]: only reachable years, months and days. */
export function dateColumns(
  locale: string,
  iso: string,
  min: string,
  max: string,
  labels: Record<DatePart, string>,
): WheelColumn[] {
  const v = splitDate(iso);
  const lo = splitDate(min);
  const hi = splitDate(max);
  const fmt = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  const monthName = (m: number) =>
    fmt.formatToParts(Date.UTC(2020, m - 1, 1)).find((p) => p.type === 'month')
      ?.value ?? String(m);
  const columns: Record<DatePart, WheelColumn> = {
    day: {
      key: 'day',
      label: labels.day,
      value: v.day,
      align: 'end',
      options: numberOptions(
        v.year === lo.year && v.month === lo.month ? lo.day : 1,
        v.year === hi.year && v.month === hi.month
          ? hi.day
          : daysIn(v.year, v.month),
      ),
    },
    month: {
      key: 'month',
      label: labels.month,
      value: v.month,
      align: 'start',
      options: numberOptions(
        v.year === lo.year ? lo.month : 1,
        v.year === hi.year ? hi.month : 12,
        1,
        monthName,
      ),
    },
    year: {
      key: 'year',
      label: labels.year,
      value: v.year,
      align: 'end',
      options: numberOptions(lo.year, hi.year),
    },
  };
  return dateOrder(locale).map((k) => columns[k]);
}
