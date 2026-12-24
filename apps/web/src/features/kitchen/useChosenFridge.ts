import { useEffect, useRef, useState } from 'react';
import {
  chooseFridge,
  useDb,
  useFridges,
  type FridgeChoice,
} from '../../data/DataContext';
import { ApiError } from '../../api/client';
import { pullShared, type FridgeReads } from '../../data/shared';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';

/** A 404: in another person's fridge the item was removed or the access was closed. */
export const isGone = (err: unknown) =>
  err instanceof ApiError && err.status === 404;

/**
 * The fridge that is open: the one chosen last, while it is still open to the user. Not chosen yet:
 * another person's when the own one is empty and there is exactly one, else the own one (AC-C.2).
 */
export function useChosenFridge() {
  const db = useDb();
  const online = useOnline();
  const all = useFridges();
  // Kept while the screen is open: deleting the last own item must not switch the list.
  const auto = useRef<FridgeChoice>(undefined);
  // Before the first full sync «empty» may only mean «not here yet».
  if (all?.synced && all.others.length && auto.current === undefined)
    auto.current =
      !all.own.length && all.others.length === 1 ? all.others[0]!.id : 'mine';
  const choice = all?.choice ?? auto.current;
  const other = all?.others.find((o) => o.id === choice);
  const person = other?.id;

  // Read when the connection drops: the offline banner says how fresh the copy is (OCT-872).
  const [syncedAt, setSyncedAt] = useState<number>();
  useEffect(() => {
    if (online) return;
    let live = true;
    const read = async () =>
      person === undefined
        ? ((await db.get('kv', 'pulledAt')) as number | undefined)
        : ((await db.get('kv', 'fridgeReads')) as FridgeReads | undefined)?.[
            person
          ]?.at;
    void read().then((at) => live && setSyncedAt(at));
    return () => {
      live = false;
    };
  }, [db, online, person]);

  // The sync that brought the person may have failed to bring their fridge.
  const missing = !!other && !other.items;
  useEffect(() => {
    if (missing && online) void pullShared(db);
  }, [db, missing, online, person]);

  return {
    items: other ? other.items : all?.own,
    person,
    others: all?.others ?? [],
    together: all?.with ?? [],
    names: all?.names,
    failed: !!other?.failed,
    onRetry: () => void pullShared(db),
    onChoose: (next: FridgeChoice) => void chooseFridge(db, next),
    online,
    syncedAt,
  };
}
