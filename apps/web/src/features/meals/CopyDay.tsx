import { addDays, planCopy, sumDay, type Meal } from '@oct/shared';
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { CalendarPlus, Check } from 'lucide-react';
import { useDb, useDrinkEntries, useMeals } from '../../data/DataContext';
import { copyMeals, undoCopy } from '../../data/outbox';
import { useT } from '../../i18n';
import { Button } from '../../ui/Button/Button';
import { CopyDaySheet } from '../../ui/CopyMealSheet/CopyDaySheet';
import { useToast } from '../../ui/Toast/Toast';
import { localToday } from '../diary/day';
import { UNDO_MS, useUndoDelete } from '../diary/undoDelete';
import { copyToastKey } from './CopyMeal';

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
  const { t, locale } = useT();
  const db = useDb();
  const toast = useToast();
  const { hidden } = useUndoDelete();
  // No day after today (OCT-611): today's copy goes to yesterday by default.
  const first = () => {
    const today = localToday();
    return from === today ? addDays(today, -1) : today;
  };
  const [date, setDate] = useState(first);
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

  const copy = async () => {
    // Read here, not from the hook: the plan must see the day as it is now.
    const run = async () => {
      const day = (await db.getAllFromIndex('meals', 'localDate', date)).filter(
        (m) => !hidden.has(m.clientId),
      );
      return copyMeals(db, planCopy(meals, day, date));
    };
    // A meal it was joining is gone since: plan once more, then give up whole.
    const done = await run()
      .catch(run)
      .catch(() => null);
    if (!done) {
      toast({ text: t('copy.error') });
      return;
    }
    // Closed now, not on the next render: the toast must not go into this sheet's dialog.
    flushSync(onClose);
    toast({
      text: t('copy.day_done', {
        count: meals.length,
        date: new Intl.DateTimeFormat(locale, {
          day: 'numeric',
          month: 'short',
          timeZone: 'UTC',
        }).format(new Date(`${date}T00:00:00Z`)),
      }),
      icon: <Check />,
      key: copyToastKey(done.created[0] ?? done.appended[0]!.clientId),
      ms: UNDO_MS,
      action: {
        label: t('copy.undo'),
        onClick: () =>
          void undoCopy(db, done).then(() => toast({ text: t('copy.undone') })),
      },
    });
  };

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
