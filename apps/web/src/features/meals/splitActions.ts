import type { Split, SplitStatus } from '@oct/shared';
import { ApiError } from '../../api/client';
import {
  hideSplit,
  recallSplit,
  restoreSplit,
  restoreSplits,
} from '../../api/splits';
import { DEMO } from '../../demo/flag';
import { useMealStatus } from '../../data/DataContext';
import type { Db } from '../../data/db';
import { MealNotSent, sentMeal, withSplit } from '../../data/splits';
import type { useT } from '../../i18n';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { statusOf } from '../../ui/SplitList/SplitList';
import type { SendBlock } from '../../ui/SplitSheet/SplitSheet';

/** Why the meal can't be sent or made whole now. */
export function useSendBlock(clientId: string): SendBlock | undefined {
  const online = useOnline();
  const status = useMealStatus(clientId);
  if (DEMO) return 'demo';
  if (!online) return 'offline';
  if (status === 'conflict') return 'conflict';
  if (status === 'pending' || status === 'error') return 'unsynced';
}

/** Requests about the meal's offers; they go around the queue, online only. */
export const splitActions = (db: Db, mealClientId: string) => ({
  /** The meal once its queue is sent; throws `MealNotSent`. */
  sent: () => sentMeal(db, mealClientId),
  recall: (id: number, restore: boolean) =>
    withSplit(db, recallSplit(id, restore)),
  restore: (id: number) => withSplit(db, restoreSplit(id)),
  /** All of them or none (ADR-0093 §1). */
  restoreAll: (ids: number[]) => withSplit(db, restoreSplits(ids)),
  hide: (id: number, restore: boolean) => withSplit(db, hideSplit(id, restore)),
});

/** Takes the given part back, with `remove` the row goes too: the meal now and what to tell the user. */
export async function restoreWhole(
  { sent, recall, restore, hide }: ReturnType<typeof splitActions>,
  split: Split,
  remove = false,
) {
  const before = await sent();
  const { meal, split: now } = await (remove
    ? hide(split.id, true)
    : statusOf(split) === 'pending'
      ? recall(split.id, true)
      : restore(split.id));
  // Removed on another device without taking the part back: a success, but nothing came back.
  if (remove && !now.restored) return { meal, done: 'split.hidden' as const };
  return {
    meal,
    done:
      meal && meal.items.length > before.items.length
        ? ('split.restored_dish' as const)
        : ('split.restored' as const),
  };
}

/** The server gave no answer of its own: whether the request went through is unknown. */
export const unanswered = (err: unknown) =>
  !(err instanceof ApiError) ||
  err.status === 0 ||
  (err.status >= 500 && err.code !== 'photo_copy_failed');

/** Why the offer was not withdrawn or the whole not restored; no `split` when there were several. */
export function refusalText(
  t: ReturnType<typeof useT>['t'],
  err: unknown,
  split?: Split,
) {
  if (err instanceof MealNotSent) return t('split.restore_unsynced');
  if (unanswered(err)) return t('split.restore_no_answer');
  const { code, details } = err as ApiError;
  // The server does not say which of several was closed.
  if (code !== 'split_closed' || !split) return t(`errors.${code}`);
  const name = split.toName ?? t('split.no_name');
  const { status, restored } = details as {
    status: SplitStatus;
    restored: boolean;
  };
  if (status === 'accepted') return t('split.accepted', { name });
  if (status === 'pending') return t('errors.split_closed');
  return t('split.closed', {
    name,
    status: t(`split.status.${restored ? 'restored' : status}`),
  });
}
