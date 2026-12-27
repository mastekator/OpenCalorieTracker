import { dishNames, type Meal, type MealType } from '@oct/shared';
import { useId, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { useT } from '../../i18n';
import { Button } from '../Button/Button';
import { DayGrid } from './DayGrid';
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
          <small>{dishNames(meal.items).join(', ')}</small>
        </span>
        <b className="tabular-nums">{t('meal.kcal', { n: num(meal.kcal) })}</b>
      </div>

      <p className="copy-meal__label" id={dayLabel}>
        {t('copy.which_day')}
      </p>
      <DayGrid
        today={today}
        date={date}
        onDate={onDate}
        labelledBy={dayLabel}
      />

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
