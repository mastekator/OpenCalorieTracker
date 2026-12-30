import { useEffect, useRef, useState } from 'react';
import {
  chooseFridge,
  closeMutual,
  cook,
  listCooks,
  refreshFridge,
  undoCook,
  useDb,
  useFridges,
  useReadyDishes,
  saveReadyDish,
  type FridgeChoice,
} from '../../data/DataContext';
import type { Cook, CookInput, FridgeItem } from '@oct/shared';
import { ApiError } from '../../api/client';
import { retryShared, type FridgeReads } from '../../data/shared';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';

/** A 404: in another person's fridge the item was removed or the access was closed. */
export const isGone = (err: unknown) =>
  err instanceof ApiError && err.status === 404;

/**
 * The fridge that is open: the one chosen last, while it is still open to the user. Not chosen yet:
 * another person's when the own one is empty, cooked dishes included, and there is exactly one, else the own one (AC-C.2).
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
      all.empty && all.others.length === 1 ? all.others[0]!.id : 'mine';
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
    if (missing && online) void retryShared(db);
  }, [db, missing, online, person]);

  return {
    items: other ? other.items : all?.own,
    own: all?.own,
    person,
    others: all?.others ?? [],
    together: all?.with ?? [],
    mutual: !!all?.mutual,
    onMutualSeen: () => void closeMutual(db),
    names: all?.names,
    failed: !!other?.failed,
    onRetry: () => void retryShared(db),
    onChoose: (next: FridgeChoice) => void chooseFridge(db, next),
    online,
    syncedAt,
  };
}

/** Visible leftovers of the chosen fridge (AC-C.3). */
export function useChosenReady(recipeId?: number) {
  return useReadyOf(useChosenFridge(), recipeId);
}

/** The same for a screen that has the chosen fridge already: a second one would read it twice. */
export function useReadyOf(
  { own, person }: ReturnType<typeof useChosenFridge>,
  recipeId?: number,
) {
  const ready = useReadyDishes(recipeId);
  // Before the choice is known the own ones would flash.
  return own && ready?.filter((r) => r.person === person);
}

/** A fridge to use up from; no `person`: the user's own one, no `items`: not loaded yet. */
export type CookFridge = {
  person?: number;
  name?: string;
  items?: FridgeItem[];
  failed?: boolean;
  /** Others use it too: they will see the kept dish (AC-C.30). */
  shared?: boolean;
};

/** The fridges «Use up ingredients» can take from, the own one first. */
export type CookFridges = {
  list: CookFridge[];
  /** Whose is chosen, everywhere in the app (AC-C.3). */
  person?: number;
  onChoose?: (choice: FridgeChoice) => void;
  onRetry?: () => void;
  /** Linked people by id, for who used up. */
  names?: Map<number, string>;
  /** The items as they are on the server now. */
  refresh?: (person?: number) => Promise<FridgeItem[]>;
  /** What was used up from it in the last day, for «already used up». */
  cooks?: (person?: number) => Promise<Cook[]>;
};

/** What «Done!» needs to use up ingredients from the chosen fridge and to keep the leftovers there; `recipePersonId`: whose recipe it is, when not the user's. */
export function useCookFridges(recipeId: number, recipePersonId?: number) {
  const db = useDb();
  const { own, others, together, person, names, onChoose, onRetry } =
    useChosenFridge();
  const fridge: CookFridges = {
    list: [
      { items: own, shared: together.length > 0 },
      ...others.map(({ id, ...other }) => ({
        ...other,
        person: id,
        shared: true,
      })),
    ],
    person,
    onChoose,
    onRetry,
    names,
    refresh: (from) => refreshFridge(db, from),
    cooks: (from) => listCooks(from, 1),
  };
  return {
    fridge,
    onCook: (input: CookInput, from?: number) =>
      cook(db, { ...input, recipePersonId }, from),
    onUndoCook: (id: number, from?: number) => undoCook(db, id, from),
    onKeep: (cookedG: number, to?: number) =>
      saveReadyDish(db, { recipeId, recipePersonId, cookedG }, undefined, to),
    onDiscard: (id: number, from?: number) =>
      saveReadyDish(db, { discarded: true }, id, from),
  };
}
