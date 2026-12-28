import type { Meal } from '@oct/shared';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useDb } from '../../data/DataContext';
import { deleteMeal } from '../../data/outbox';
import { useT } from '../../i18n';
import { useDismissToast, useToast } from '../../ui/Toast/Toast';

/** How long «Undo» is offered before the delete is queued (OCT-19 6.3). */
export const UNDO_MS = 5000;

type UndoDelete = {
  /** clientIds deleted on screen and still in the undo window. */
  hidden: ReadonlySet<string>;
  /** Hides the meal with a «Deleted · Undo» toast; the local delete waits for the window. */
  remove: (meal: Meal) => void;
  /** The same for any row: `run` deletes it locally once the window ends. */
  hide: (clientId: string, text: string, run: () => Promise<void>) => void;
  /** Ends that row's undo window now and resolves once its delete is through, failed too. */
  settle: (clientId: string) => Promise<void>;
};

const Context = createContext<UndoDelete | null>(null);

/**
 * Above the screens, so «Undo» outlives the screen the delete came from
 * (the edit screen goes back to the day at once). Inside DataProvider.
 */
export function UndoDeleteProvider({ children }: { children: ReactNode }) {
  const { t } = useT();
  const db = useDb();
  const toast = useToast();
  const dismiss = useDismissToast();
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const pending = useRef<{
    clientId: string;
    run: () => Promise<void>;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);

  // Deletes on their way, by row.
  const running = useRef(new Map<string, Promise<void>>());

  const commit = useCallback(() => {
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    clearTimeout(p.timer);
    // Rejects only when the database is closed by a sign-out or user switch.
    running.current.set(
      p.clientId,
      p
        .run()
        .catch(() => {})
        .finally(() => running.current.delete(p.clientId)),
    );
  }, []);

  // Also when the app goes to the background or is left (AC-2.7).
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && commit();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      commit();
    };
  }, [commit]);

  const hide = (clientId: string, text: string, run: () => Promise<void>) => {
    commit(); // one undo at a time: the previous delete goes through
    pending.current = { clientId, run, timer: setTimeout(commit, UNDO_MS) };
    setHidden((s) => new Set(s).add(clientId));
    toast({
      key: clientId,
      text,
      ms: UNDO_MS,
      action: {
        label: t('diary.undo'),
        onClick: () => {
          if (pending.current?.clientId !== clientId) return;
          clearTimeout(pending.current.timer);
          pending.current = null;
          setHidden((s) => {
            const next = new Set(s);
            next.delete(clientId);
            return next;
          });
        },
      },
    });
  };

  const settle = async (clientId: string) => {
    if (pending.current?.clientId === clientId) {
      commit();
      dismiss(clientId); // its «Undo» no longer works
    }
    await running.current.get(clientId);
  };

  const remove = (meal: Meal) =>
    hide(
      meal.clientId,
      t('diary.deleted', { meal: t(`meal.type.${meal.mealType}`) }),
      () => deleteMeal(db, meal.clientId),
    );

  return <Context value={{ hidden, remove, hide, settle }}>{children}</Context>;
}

export function useUndoDelete() {
  const value = useContext(Context);
  if (!value) throw new Error('useUndoDelete outside UndoDeleteProvider');
  return value;
}
