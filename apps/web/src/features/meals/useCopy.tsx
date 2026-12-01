import { planCopy, type Meal, type MealType } from '@oct/shared';
import { flushSync } from 'react-dom';
import { Check } from 'lucide-react';
import { useDb } from '../../data/DataContext';
import { copyMeals, undoCopy } from '../../data/outbox';
import { useT } from '../../i18n';
import { useToast, type ToastOptions } from '../../ui/Toast/Toast';
import { UNDO_MS, useUndoDelete } from '../diary/undoDelete';

/** The toast key of a copy: an edit or delete of `clientId` hides «Undo» (OCT-592 4.4). */
export const copyToastKey = (clientId: string) => `copy:${clientId}`;

type Toast = {
  /** The toast text, given the target date as shown. */
  text: (date: string) => string;
  /** «Open» and the like, given the first meal the copy made or joined. */
  secondary?: (copyId: string) => ToastOptions['secondary'];
};

/** «Copy to…» and «Copy day»: copies `meals` into `date`, then a toast with «Undo» (ADR-0044 §2). */
export function useCopy(date: string, onClose: () => void) {
  const { t, locale } = useT();
  const db = useDb();
  const toast = useToast();
  const { hidden } = useUndoDelete();

  return async (
    meals: Meal[],
    mealType: MealType | undefined,
    shown: Toast,
  ) => {
    // Read here, not from the hook: the plan must see the day as it is now.
    const run = async () => {
      const day = (await db.getAllFromIndex('meals', 'localDate', date)).filter(
        (m) => !hidden.has(m.clientId),
      );
      return copyMeals(db, planCopy(meals, day, date, mealType));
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
    const ids = [...done.created, ...done.appended.map((a) => a.clientId)];
    toast({
      text: shown.text(
        new Intl.DateTimeFormat(locale, {
          day: 'numeric',
          month: 'short',
          timeZone: 'UTC',
        }).format(new Date(`${date}T00:00:00Z`)),
      ),
      icon: <Check />,
      // An edit or delete of any meal the copy made or joined takes «Undo» away.
      key: [...new Set(ids)].map(copyToastKey),
      ms: UNDO_MS,
      secondary: shown.secondary?.(ids[0]!),
      action: {
        label: t('copy.undo'),
        onClick: () =>
          void undoCopy(db, done).then(() => toast({ text: t('copy.undone') })),
      },
    });
  };
}
