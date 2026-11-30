import { addDays, type Meal, type MealType } from '@oct/shared';
import { useId, useRef, useState } from 'react';
import { Calendar, Info } from 'lucide-react';
import { useT } from '../../i18n';
import { Button } from '../Button/Button';
import { MealTypeSegment } from '../MealTypeSegment/MealTypeSegment';
import { Sheet } from '../Sheet/Sheet';
import './CopyMealSheet.css';

type Props = {
  open: boolean;
  /** The saved meal being copied. */
  meal: Meal;
  today: string;
  /** The chosen day, today by default; no day after today (OCT-611). */
  date: string;
  onDate: (date: string) => void;
  /** The chosen day's meals; undefined while loading. */
  dayMeals: Meal[] | undefined;
  /** Copies to `date` as `mealType`; the button stays locked until it settles. */
  onCopy: (mealType: MealType) => Promise<void>;
  onClose: () => void;
};

const TILES = 5; // today, yesterday and three days before; then «Other day»

/** «Copy to…» of a meal (OCT-592 4.2–4.3): the day, the meal type, and whether it joins a meal there. */
export function CopyMealSheet({ open, meal, onClose, ...rest }: Props) {
  const { t } = useT();
  return (
    <Sheet
      open={open}
      title={t('copy.title', {
        meal: t(`meal.type.${meal.mealType}`).toLowerCase(),
      })}
      onClose={onClose}
    >
      <Body meal={meal} {...rest} />
    </Sheet>
  );
}

// Inside the sheet: a closed sheet unmounts it, so the type and the lock start over on each open.
function Body({
  meal,
  today,
  date,
  onDate,
  dayMeals,
  onCopy,
}: Omit<Props, 'open' | 'onClose'>) {
  const { t, num, locale } = useT();
  const [mealType, setMealType] = useState(meal.mealType);
  const [busy, setBusy] = useState(false);
  // A ref, not the state: a double tap lands before the re-render (AC-3.4, one copy).
  const lock = useRef(false);
  const dayLabel = useId();
  const format = (day: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(
      new Date(`${day}T00:00:00Z`),
    );
  const days = Array.from({ length: TILES }, (_, i) => addDays(today, -i));
  const other = !days.includes(date);
  const typeName = t(`meal.type.${mealType}`).toLowerCase();

  const copy = async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await onCopy(mealType);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="copy-meal">
      <div className="copy-meal__what">
        <span className="copy-meal__meal">
          <span>
            {t('copy.what', {
              meal: t(`meal.type.${meal.mealType}`),
              date: format(meal.localDate, {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
              }),
            })}
          </span>
          <small>{meal.items.map((i) => i.name).join(', ')}</small>
        </span>
        <b className="tabular-nums">{t('meal.kcal', { n: num(meal.kcal) })}</b>
      </div>

      <p className="copy-meal__label" id={dayLabel}>
        {t('copy.which_day')}
      </p>
      <div className="copy-meal__days" role="group" aria-labelledby={dayLabel}>
        {days.map((day, i) => {
          const label =
            i === 0
              ? t('day.today')
              : i === 1
                ? t('day.yesterday')
                : format(day, { weekday: 'long' });
          const sub =
            i < 2
              ? format(day, { weekday: 'short', day: 'numeric' })
              : format(day, { day: 'numeric' });
          return (
            <button
              key={day}
              type="button"
              className="copy-meal__day"
              aria-pressed={day === date}
              onClick={() => onDate(day)}
            >
              <span className="copy-meal__day-name">{label}</span>
              <small>{sub}</small>
            </button>
          );
        })}
        <label className="copy-meal__day" data-pressed={other}>
          <Calendar aria-hidden="true" />
          <small>
            {other
              ? format(date, { day: 'numeric', month: 'short' })
              : t('copy.other_day')}
          </small>
          <input
            type="date"
            className="copy-meal__input"
            aria-label={t('copy.other_day')}
            value={date}
            max={today}
            onClick={(event) => {
              // Desktop browsers open the picker only from its icon.
              try {
                event.currentTarget.showPicker();
              } catch {
                // Not supported or not allowed: the field still takes typing.
              }
            }}
            onChange={(event) => {
              const value = event.target.value;
              if (value) onDate(value > today ? today : value);
            }}
          />
        </label>
      </div>

      <p className="copy-meal__label">{t('copy.which_meal')}</p>
      <MealTypeSegment value={mealType} onChange={setMealType} />

      {dayMeals?.some((m) => m.mealType === mealType) && (
        <p className="copy-meal__note copy-meal__note--merge">
          <Info aria-hidden="true" />
          <span>{t('copy.merge', { meal: typeName })}</span>
        </p>
      )}
      <p className="copy-meal__note">
        <Info aria-hidden="true" />
        <span>{t('copy.no_photo')}</span>
      </p>

      <Button loading={busy} onClick={() => void copy()}>
        {t('copy.meal_btn', {
          date: format(date, { day: 'numeric', month: 'long' }),
        })}
      </Button>
    </div>
  );
}
