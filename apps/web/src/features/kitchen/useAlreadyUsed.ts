import { useEffect, useState } from 'react';
import type { Cook } from '@oct/shared';

const RECENT_MS = 3 * 60 * 60 * 1000;

/**
 * The latest use-up of this recipe from this fridge in the last 3 hours, by anyone and not undone
 * (AC-C.18). A history that did not load says nothing.
 */
export function useAlreadyUsed({
  recipeId,
  person,
  load,
  again,
  skip,
}: {
  recipeId: number;
  person?: number;
  /** None: not needed now. */
  load?: (person?: number) => Promise<Cook[]>;
  /** A new number reads the history again. */
  again: number;
  /** Undone here, the server may not know yet. */
  skip: ReadonlySet<number>;
}) {
  const [found, setFound] = useState<Cook>();
  const on = !!load;
  // `load` is a new function each render.
  useEffect(() => {
    setFound(undefined);
    if (!load) return;
    let live = true;
    load(person).then(
      (cooks) => {
        const after = Date.now() - RECENT_MS;
        if (live)
          setFound(
            cooks.find(
              (c) =>
                c.recipeId === recipeId &&
                !c.undoneAt &&
                !skip.has(c.id) &&
                Date.parse(c.cookedAt) >= after,
            ),
          );
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [recipeId, person, on, again]);
  return found;
}
