import {
  daysBetween,
  kgToLb,
  round1,
  weightFromKg,
  type Units,
  type Weighing,
} from '@oct/shared';
import { useT } from '../../i18n';

/** Joins a number and its unit, and the parts of a date. */
export const NB = ' ';
const MINUS = '−';

/** A date range on one line: «16–22 Nov», «Nov 16 – 22», «30 Nov – 6 Dec» never break (OCT-1032). */
export const nbRange = (range: string) =>
  // Word joiners hold the dash and the thin spaces Intl puts around it.
  range.replaceAll(' ', NB).replace(/[–—\u2009]/g, '\u2060$&\u2060');

/** Weight and date formatting shared by the weight card and the weight screen (OCT-189 §5). */
export function useWeightFormat(units: Units) {
  const { t, locale } = useT();
  const unit = t(units === 'us' ? 'unit.lb' : 'unit.kg');
  // Built once per render, not per value: the list formats thousands of rows.
  const dateFormat = (options: Intl.DateTimeFormatOptions) => {
    const f = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' });
    return (d: string) =>
      f.format(new Date(`${d}T00:00:00Z`)).replaceAll(' ', NB);
  };
  const short = dateFormat({ day: 'numeric', month: 'short' });
  const shortYear = dateFormat({
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const long = dateFormat({ weekday: 'short', day: 'numeric', month: 'short' });
  const n1f = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  // A pace and a plan read «−0.25»: two decimals, unlike a weighing.
  const n2f = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  });
  const n1 = (v: number) => n1f.format(v);
  const pct01f = new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 1,
  });
  const pctf = new Intl.NumberFormat(locale, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  /** kg → the user's units, as shown: one decimal. */
  const shown = (kg: number) => round1(weightFromKg(kg, units));
  /** The change in the user's units, equal to the difference of the two weights as shown (OCT-1418). */
  const change = (fromKg: number, toKg: number) =>
    round1(shown(toKg) - shown(fromKg));
  /** Signed number, no color or arrow (AC-9.17); «0.0» has no sign. */
  const signed = (v: number) => {
    const d = round1(v);
    return `${d > 0 ? '+' : d < 0 ? MINUS : ''}${n1(Math.abs(d))}`;
  };
  /** kg → the user's units with two decimals, signed. */
  const n2 = (kg: number) => {
    // weightFromKg keeps one decimal only.
    const v = Math.round((units === 'us' ? kgToLb(kg) : kg) * 100) / 100;
    return `${v > 0 ? '+' : v < 0 ? MINUS : ''}${n2f.format(Math.abs(v))}`;
  };
  return {
    unit,
    n1,
    n2,
    /** The same without the sign. */
    abs2: (kg: number) => n2(Math.abs(kg)).replace('+', ''),
    shown,
    change,
    signed,
    short,
    shortYear,
    /** The year only when it is not this one. */
    near: (d: string, today: string) =>
      d.slice(0, 4) === today.slice(0, 4) ? short(d) : shortYear(d),
    /** A goal reads «73 kg», «160.9 lb». */
    n01: (v: number) =>
      new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(v),
    /** Body fat: «25.4%», «25,4 %». */
    fat: (pct: number) => pctf.format(pct / 100),
    /** A body fat bound reads «20%», «20 %». */
    fat01: (pct: number) => pct01f.format(pct / 100),
    /** «80.2 kg» */
    weight: (kg: number) => `${n1(shown(kg))}${NB}${unit}`,
    /** «Thu, Nov 12» */
    day: (d: string) => {
      const s = long(d);
      return s.charAt(0).toLocaleUpperCase(locale) + s.slice(1);
    },
    /** «today», «yesterday», «3 days ago» */
    when: (d: string, today: string) => {
      const ago = daysBetween(d, today);
      return ago <= 0
        ? t('weight_card.today')
        : ago === 1
          ? t('weight_card.yesterday')
          : t('weight_card.days_ago', { count: ago });
    },
    /** «−0.4 kg since Nov 12», or «First weigh-in». */
    since: (latest: Weighing, prev: Weighing | undefined) =>
      prev
        ? t('weight_card.since', {
            diff: `${signed(change(prev.weightKg, latest.weightKg))}${NB}${unit}`,
            date: short(prev.date),
          })
        : t('weight_card.first'),
  };
}

export {
  healthSource,
  type HealthSource,
} from '../../ui/HealthMark/HealthMark';
