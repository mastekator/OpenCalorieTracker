import { isDeepStrictEqual } from 'node:util';
import { nameKey, round1, type MealItemInput } from '@oct/shared';

/** One dish of a split: whole, the sender's part as stored, and what was given. */
export interface SplitDish {
  before: MealItemInput;
  mine: MealItemInput;
  given: MealItemInput;
}

const givenOf = (i: MealItemInput) =>
  i.source === 'quick' ? 0 : (i.givenG ?? 0);
const gramsOf = (i: MealItemInput) => (i.source === 'quick' ? 0 : i.grams);
const readyOf = (i: MealItemInput) =>
  i.source === 'quick' ? undefined : i.readyDishId;

const withGiven = (i: MealItemInput, g: number): MealItemInput =>
  i.source === 'quick'
    ? i
    : { ...i, givenG: g > 0 ? round1(g) || undefined : undefined };

/** `givenG` belongs to all splits of the dish, and a deleted recipe is not an edit of it. */
const same = (a: MealItemInput, b: MealItemInput) =>
  isDeepStrictEqual(
    { ...a, givenG: undefined, recipeId: undefined },
    { ...b, givenG: undefined, recipeId: undefined },
  );

/**
 * The meal's dishes with a split undone (ADR-0073 §5): an untouched dish gets its whole values back,
 * for a changed or deleted one the given part is added as a dish of its own. Either way the given
 * grams leave `givenG`, so a ready dish keeps what is left and splits can be undone in any order.
 */
export function restoreDishes(
  current: MealItemInput[],
  split: SplitDish[],
): MealItemInput[] {
  const items = [...current];
  // Identical dishes are matched once each.
  const matched = new Set<number>();
  const changed = split.filter((d) => {
    const at = items.flatMap((item, i) =>
      !matched.has(i) && same(item, d.mine) ? [i] : [],
    );
    const i =
      at.find((n) => givenOf(items[n]!) >= gramsOf(d.given)) ?? at.at(0);
    if (i === undefined) return true;
    matched.add(i);
    items[i] = withGiven(d.before, givenOf(items[i]!) - gramsOf(d.given));
    return false;
  });
  for (const { mine, given } of changed) {
    // The edited dish this part was taken from: by its ready dish, else by name.
    const i = items.findIndex(
      (item, n) =>
        !matched.has(n) &&
        givenOf(item) > 0 &&
        givenOf(item) >= gramsOf(given) &&
        readyOf(item) === readyOf(mine) &&
        (readyOf(mine) !== undefined ||
          nameKey(item.name) === nameKey(mine.name)),
    );
    if (i >= 0)
      items[i] = withGiven(items[i]!, givenOf(items[i]!) - gramsOf(given));
    items.push(given);
  }
  return items;
}
