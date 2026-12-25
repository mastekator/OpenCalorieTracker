import { isDeepStrictEqual } from 'node:util';
import { nameKey, round1, scaleMicros, type MealItemInput } from '@oct/shared';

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

const microsOf = (i: MealItemInput) =>
  i.source === 'quick' ? undefined : i.micros;

const withGiven = (i: MealItemInput, g: number): MealItemInput =>
  i.source === 'quick'
    ? i
    : { ...i, givenG: g > 0 ? round1(g) || undefined : undefined };

/**
 * `givenG` belongs to all splits of the dish, a deleted recipe is not an edit of it, and micros are
 * filled in without the user (the day's estimate, the food database).
 */
const same = (a: MealItemInput, b: MealItemInput) =>
  isDeepStrictEqual(
    { ...a, givenG: undefined, recipeId: undefined, micros: undefined },
    { ...b, givenG: undefined, recipeId: undefined, micros: undefined },
  );

const sameMicros = (a: MealItemInput, b: MealItemInput) =>
  isDeepStrictEqual(microsOf(a) ?? undefined, microsOf(b) ?? undefined);

/** The whole dish; micros that `now` got since the split are kept, at the whole's weight. */
const wholeOf = ({ before, mine }: SplitDish, now: MealItemInput) =>
  before.source === 'quick' || !microsOf(now) || sameMicros(now, mine)
    ? before
    : {
        ...before,
        micros: scaleMicros(
          microsOf(now),
          (v) => (v * before.grams) / gramsOf(mine),
        ),
      };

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
    const enough = at.filter((n) => givenOf(items[n]!) >= gramsOf(d.given));
    const from = enough.length ? enough : at;
    const i = from.find((n) => sameMicros(items[n]!, d.mine)) ?? from[0];
    if (i === undefined) return true;
    matched.add(i);
    items[i] = withGiven(
      wholeOf(d, items[i]!),
      givenOf(items[i]!) - gramsOf(d.given),
    );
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
