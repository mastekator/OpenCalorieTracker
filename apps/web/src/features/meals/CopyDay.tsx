import { addDays, sumDay, type Meal } from '@oct/shared';
import { useEffect, useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import { useDrinkEntries, useMeals } from '../../data/DataContext';
import { useT } from '../../i18n';
import { Button } from '../../ui/Button/Button';
import { CopyDaySheet } from '../../ui/CopyMealSheet/CopyDaySheet';
import { localToday } from '../diary/day';
import { useUndoDelete } from '../diary/undoDelete';
import { useCopy } from './useCopy';

type Props = {
  /** The day being copied. */
  date: string;
  /** Its meals as shown; water, supplements and weight are not meals, so never copied. */
  meals: Meal[];
  open: boolean;
  onClose: () => void;
};

/** «Copy day» of a meals list: every meal into the same types, one queued copy (ADR-0044 §2). */
export function CopyDay({ date: from, meals, open, onClose }: Props) {
  const { t } = useT();
  const { hidden } = useUndoDelete();
  // No day after today (OCT-611): today's copy goes to yesterday by default.
  const first = () => {
    const today = localToday();
    return from === today ? addDays(today, -1) : today;
  };
  const [date, setDate] = useState(first);
  const run = useCopy(date, onClose);
  useEffect(() => {
    if (open) setDate(first()); // on open only, like «Copy to…»
  }, [open]);
  const dayMeals = useMeals(date)?.filter((m) => !hidden.has(m.clientId));
  const dayDrinks = useDrinkEntries(date, date)?.filter(
    (e) => !hidden.has(e.clientId) && !e.deleted,
  );
  const dayKcal =
    date === from || !dayMeals || !dayDrinks
      ? undefined
      : sumDay([...dayMeals, ...dayDrinks]).kcal;

  const copy = () =>
    run(meals, undefined, {
      text: (shown) => t('copy.day_done', { count: meals.length, date: shown }),
    });

  return (
    <CopyDaySheet
      open={open}
      from={from}
      count={meals.length}
      kcal={sumDay(meals).kcal}
      today={localToday()}
      date={date}
      onDate={setDate}
      dayKcal={dayKcal}
      onCopy={copy}
      onClose={onClose}
    />
  );
}

/** «Copy day» at the end of a meals list title (OCT-592 5.1); not on a day without meals. */
export function CopyDayButton({ onClick }: { onClick: () => void }) {
  const { t } = useT();
  return (
    <Button variant="plain" small onClick={onClick}>
      <CalendarPlus aria-hidden="true" />
      {t('diary.copy_day')}
    </Button>
  );
}
