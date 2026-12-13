import {
  addDays,
  addYears,
  ageYears,
  birthDateError,
  deadlineError,
  targetWeightError,
  unitRanges,
  weightToKg,
  type Profile,
  type Units,
} from '@oct/shared';
import type { useT } from '../../i18n';
import { formatDate, inchesError } from '../../ui/FormList/FormList';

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
