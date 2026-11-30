import { planCopy, type Meal, type MealType } from '@oct/shared';
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { Check } from 'lucide-react';
import { useLocation } from 'wouter';
import { useDb, useMeals } from '../../data/DataContext';
import { copyMeals, undoCopy } from '../../data/outbox';
import { useT } from '../../i18n';
import { CopyMealSheet } from '../../ui/CopyMealSheet/CopyMealSheet';
import { useToast } from '../../ui/Toast/Toast';
import { localToday } from '../diary/day';
import type { TodayState } from '../diary/TodayScreen';
import { UNDO_MS, useUndoDelete } from '../diary/undoDelete';

/** The toast key of a copy: an edit or delete of `clientId` hides «Undo» (OCT-592 4.4). */
export const copyToastKey = (clientId: string) => `copy:${clientId}`;

type Props = { meal: Meal; open: boolean; onClose: () => void };

/** «⋯» → «Copy to…» of a saved meal: queued at once, offline too (ADR-0044 §2). */
export function CopyMeal({ meal, open, onClose }: Props) {
  const { t, locale } = useT();
  const db = useDb();
  const toast = useToast();
  const [, navigate] = useLocation();
  const { hidden } = useUndoDelete();
  const [date, setDate] = useState(localToday);
  useEffect(() => {
    if (open) setDate(localToday());
  }, [open]);
  const dayMeals = useMeals(date)?.filter((m) => !hidden.has(m.clientId));

  const copy = async (mealType: MealType) => {
    // Read here, not from the hook: the plan must see the day as it is now.
    const run = async () => {
      const day = (await db.getAllFromIndex('meals', 'localDate', date)).filter(
        (m) => !hidden.has(m.clientId),
      );
      return copyMeals(db, planCopy([meal], day, date, mealType));
    };
    // The meal it was joining is gone since: plan once more, then give up whole.
    const done = await run()
      .catch(run)
      .catch(() => null);
    if (!done) {
      toast({ text: t('copy.error') });
      return;
    }
    // Closed now, not on the next render: the toast must not go into this sheet's dialog.
    flushSync(onClose);
    const copyId = done.created[0] ?? done.appended[0]!.clientId;
    toast({
      text: t('copy.meal_done', {
        meal: t(`meal.type.${mealType}`),
        date: new Intl.DateTimeFormat(locale, {
          day: 'numeric',
          month: 'short',
          timeZone: 'UTC',
        }).format(new Date(`${date}T00:00:00Z`)),
      }),
      icon: <Check />,
      key: copyToastKey(copyId),
      ms: UNDO_MS,
      secondary: {
        label: t('copy.open'),
        onClick: () =>
          navigate(date === localToday() ? '/' : `/diary/${date}`, {
            state: { saved: copyId } satisfies TodayState,
          }),
      },
      action: {
        label: t('copy.undo'),
        onClick: () =>
          void undoCopy(db, done).then(() => toast({ text: t('copy.undone') })),
      },
    });
  };

  return (
    <CopyMealSheet
      open={open}
      meal={meal}
      today={localToday()}
      date={date}
      onDate={setDate}
      dayMeals={dayMeals}
      onCopy={copy}
      onClose={onClose}
    />
  );
}
