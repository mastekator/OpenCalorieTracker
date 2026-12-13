import {
  addDays,
  addYears,
  ageYears,
  birthDateError,
  deadlineError,
  targetWeightError,
  unitRanges,
  weightFromKg,
  weightToKg,
  type Profile,
  type Units,
} from '@oct/shared';
import type { useT } from '../../i18n';
import { formatDate, inchesError } from '../../ui/FormList/FormList';
import type { WheelColumn } from '../../ui/WheelPicker/WheelPicker';
import {
  clampDate,
  dateColumns,
  ftInColumns,
  numberOptions,
  setDatePart,
  setFtIn,
} from '../../ui/WheelPicker/columns';

/** Questions the goal assistant answers with a field (OCT-984); `age` is the birth date given as years. */
export type DockField =
  'birthDate' | 'age' | 'heightCm' | 'weightKg' | 'targetWeightKg' | 'deadline';

/** What the field holds: `num` for numbers and metric height, `ft`/`in` for US height, `date` for dates. */
export type Answer = {
  num: number | null;
  ft: number | null;
  in: number | null;
  date: string | null;
};
export const NO_ANSWER: Answer = { num: null, ft: null, in: null, date: null };

type Ctx = {
  t: ReturnType<typeof useT>['t'];
  locale: string;
  units: Units;
};

/** «12 March 1990»: the long date without the « г.» Russian adds after the year. */
export const longDate = (date: string, locale: string) =>
  formatDate(date, locale, 'long');

/**
 * The reply the field sends, with an explicit unit or a full date so the
 * model reads it like typed text; null while the field is incomplete.
 */
export function answerText(
  field: DockField,
  a: Answer,
  { t, locale, units }: Ctx,
): string | null {
  const num = (n: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(n);
  switch (field) {
    case 'birthDate':
    case 'deadline':
      return a.date && longDate(a.date, locale);
    case 'age':
      return a.num === null ? null : t('field.age', { count: a.num });
    case 'heightCm':
      if (units === 'us')
        return a.ft === null ? null : `${a.ft}′ ${a.in ?? 0}″`;
      return a.num === null ? null : `${num(a.num)} ${t('unit.cm')}`;
    case 'weightKg':
    case 'targetWeightKg':
      return a.num === null
        ? null
        : `${num(a.num)} ${t(units === 'us' ? 'unit.lb' : 'unit.kg')}`;
  }
}

/** Same limits as the server and the profile form; the message shown under the field. */
export function answerError(
  field: DockField,
  a: Answer,
  ctx: Ctx & { today: string; draft: Profile | null },
): string | null {
  const { t, locale, units, today, draft } = ctx;
  const num = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const ranges = unitRanges(units);
  const range = (
    label: string,
    value: number,
    { min, max }: { min: number; max: number },
    unit: string,
    format: (n: number) => string = num.format,
  ) =>
    value < min || value > max
      ? t('range.error', {
          field: label,
          min: format(min),
          max: format(max),
          unit,
        }).trim()
      : null;
  switch (field) {
    case 'birthDate':
      // Under a year: iOS puts today into an empty picker (OCT-984).
      return a.date &&
        (birthDateError(a.date, today) || ageYears(a.date, today) < 1)
        ? t('chat.dock.birth_check')
        : null;
    case 'age':
      return a.num !== null && (a.num < 1 || a.num > 100)
        ? t('chat.dock.age_range')
        : null;
    case 'deadline':
      return a.date && deadlineError(a.date, today)
        ? t('chat.invalid.deadline', {
            min: formatDate(addDays(today, 14), locale),
            max: formatDate(addYears(today, 2), locale),
          })
        : null;
    case 'heightCm':
      if (units === 'metric')
        return a.num === null
          ? null
          : range(t('field.height'), a.num, ranges.height, t('unit.cm'));
      if (a.ft === null) return null;
      if (inchesError(a.in))
        return `${t('field.height')}: ${t('range.inches')}`;
      return range(
        t('field.height'),
        a.ft * 12 + (a.in ?? 0),
        ranges.height,
        '',
        (n) => `${Math.floor(n / 12)}′ ${n % 12}″`,
      );
    case 'weightKg':
    case 'targetWeightKg': {
      if (a.num === null) return null;
      const label = t(
        field === 'weightKg' ? 'field.weight' : 'chat.dock.target',
      );
      const unit = t(units === 'us' ? 'unit.lb' : 'unit.kg');
      const out = range(label, a.num, ranges.weight, unit);
      if (out || field === 'weightKg' || !draft) return out;
      const code = targetWeightError({
        ...draft,
        targetWeightKg: weightToKg(a.num, units),
      });
      return code && t(`profile.err.${code}`);
    }
  }
}

type Wheel = {
  columns: WheelColumn[];
  /** What the wheel shows: the answer moved into the limits, or the design's start (OCT-984). */
  value: Answer;
  /** The answer after one column moved. */
  pick: (key: string, n: number) => Answer;
};

/**
 * Wheel for a phone (OCT-984): only values that pass answerError, so the
 * wheel never shows an error. An empty answer starts at the design's value.
 */
export function answerWheel(
  field: DockField,
  a: Answer,
  ctx: Ctx & { today: string; draft: Profile | null },
): Wheel {
  const { t, locale, units, today, draft } = ctx;
  const ranges = unitRanges(units);
  switch (field) {
    case 'birthDate':
    case 'deadline': {
      // Same limits as answerError: age 1..100, deadline 2 weeks..2 years.
      const [min, max] =
        field === 'birthDate'
          ? [addDays(addYears(today, -101), 1), addYears(today, -1)]
          : [addDays(today, 14), addYears(today, 2)];
      const [y, m, d] = (
        a.date ?? (field === 'birthDate' ? '1990-01-01' : addMonths3(today))
      )
        .split('-')
        .map(Number);
      const date = clampDate(y!, m!, d!, min, max);
      return {
        columns: dateColumns(locale, date, min, max, {
          day: t('field.day'),
          month: t('field.month'),
          year: t('field.year'),
        }),
        value: { ...NO_ANSWER, date },
        pick: (key, n) => ({
          ...NO_ANSWER,
          date: setDatePart(date, key, n, min, max),
        }),
      };
    }
    case 'age': {
      const num = Math.min(100, Math.max(1, a.num ?? 30));
      return {
        columns: [
          {
            key: 'age',
            label: t('chat.dock.age'),
            value: num,
            options: numberOptions(1, 100, 1, (n) =>
              t('field.age', { count: n }),
            ),
          },
        ],
        value: { ...NO_ANSWER, num },
        pick: (_, n) => ({ ...NO_ANSWER, num: n }),
      };
    }
    case 'heightCm': {
      const range = ranges.height;
      const clamp = (n: number) =>
        Math.min(range.max, Math.max(range.min, Math.round(n)));
      if (units === 'us') {
        const total = clamp(a.ft === null ? 67 : a.ft * 12 + (a.in ?? 0));
        const value = (n: number) => ({
          ...NO_ANSWER,
          ft: Math.floor(n / 12),
          in: n % 12,
        });
        return {
          columns: ftInColumns(range, total, {
            feet: `${t('field.height')}, ${t('field.feet')}`,
            inches: `${t('field.height')}, ${t('field.inches')}`,
          }),
          value: value(total),
          pick: (key, n) => value(setFtIn(total, key, n, range)),
        };
      }
      const num = clamp(a.num ?? 170);
      return {
        columns: [
          {
            key: 'cm',
            label: t('field.height'),
            value: num,
            unit: t('unit.cm'),
            options: numberOptions(range.min, range.max),
          },
        ],
        value: { ...NO_ANSWER, num },
        pick: (_, n) => ({ ...NO_ANSWER, num: n }),
      };
    }
    case 'weightKg':
    case 'targetWeightKg': {
      // Whole tenths, so 0.1 steps do not drift; the target also passes targetWeightError.
      let lo = Math.ceil(ranges.weight.min * 10);
      let hi = Math.floor(ranges.weight.max * 10);
      const current = draft?.weightKg ?? null;
      if (field === 'targetWeightKg' && draft) {
        const ok = (x: number) =>
          !targetWeightError({
            ...draft,
            targetWeightKg: weightToKg(x / 10, units),
          });
        while (lo < hi && !ok(lo)) lo++;
        while (hi > lo && !ok(hi)) hi--;
      }
      const start =
        field === 'targetWeightKg' && current !== null
          ? Math.floor(weightFromKg(current, units) - 1)
          : units === 'us'
            ? 150
            : 70;
      const at = (x: number) => Math.min(hi, Math.max(lo, x));
      const x = at(Math.round((a.num ?? start) * 10));
      const whole = Math.floor(x / 10);
      const sep = locale === 'ru' ? ',' : '.';
      const value = (n: number) => ({ ...NO_ANSWER, num: n / 10 });
      return {
        columns: [
          {
            key: 'whole',
            label: t(
              field === 'weightKg' ? 'field.weight' : 'chat.dock.target',
            ),
            value: whole,
            align: 'end',
            options: numberOptions(Math.floor(lo / 10), Math.floor(hi / 10)),
          },
          {
            key: 'tenths',
            label: t('chat.dock.tenths'),
            value: x % 10,
            align: 'start',
            unit: t(units === 'us' ? 'unit.lb' : 'unit.kg'),
            options: numberOptions(
              Math.max(0, lo - whole * 10),
              Math.min(9, hi - whole * 10),
              1,
              (n) => `${sep}${n}`,
            ),
          },
        ],
        value: value(x),
        pick: (key, n) =>
          value(at(key === 'whole' ? n * 10 + (x % 10) : whole * 10 + n)),
      };
    }
  }
}

/** Three months ahead, the day cut to the month's length. */
const addMonths3 = (today: string) => {
  const [y, m, d] = today.split('-').map(Number);
  const k = m! + 2;
  return clampDate(y! + Math.floor(k / 12), (k % 12) + 1, d!, '0000', '9999');
};
