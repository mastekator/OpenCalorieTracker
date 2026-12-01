import type { Meal, MealType } from '@oct/shared';
import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { useMeals } from '../../data/DataContext';
import { useT } from '../../i18n';
import { CopyMealSheet } from '../../ui/CopyMealSheet/CopyMealSheet';
import { localToday } from '../diary/day';
import type { TodayState } from '../diary/TodayScreen';
import { useUndoDelete } from '../diary/undoDelete';
import { useCopy } from './useCopy';

type Props = { meal: Meal; open: boolean; onClose: () => void };

/** «⋯» → «Copy to…» of a saved meal: queued at once, offline too (ADR-0044 §2). */
export function CopyMeal({ meal, open, onClose }: Props) {
  const { t } = useT();
  const [, navigate] = useLocation();
  const { hidden } = useUndoDelete();
  const [date, setDate] = useState(localToday);
  const run = useCopy(date, onClose);
  useEffect(() => {
    if (open) setDate(localToday());
  }, [open]);
  const dayMeals = useMeals(date)?.filter((m) => !hidden.has(m.clientId));

  const copy = (mealType: MealType) =>
    run([meal], mealType, {
      text: (shown) =>
        t('copy.meal_done', { meal: t(`meal.type.${mealType}`), date: shown }),
      secondary: (copyId) => ({
        label: t('copy.open'),
        onClick: () =>
          navigate(date === localToday() ? '/' : `/diary/${date}`, {
            state: { saved: copyId } satisfies TodayState,
          }),
      }),
    });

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
