import { isDeepStrictEqual } from 'node:util';
import {
  nameKey,
  round1,
  scaleItem,
  scaleMicros,
  type MealItemInput,
} from '@oct/shared';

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

const dishIdOf = (i: MealItemInput) =>
  i.source === 'quick' ? undefined : i.partOf?.id;

const microsOf = (i: MealItemInput) =>
  i.source === 'quick' ? undefined : i.micros;

const withGiven = (i: MealItemInput, g: number): MealItemInput =>
  i.source === 'quick'
    ? i
    : { ...i, givenG: g > 0 ? round1(g) || undefined : undefined };

/**
 * `givenG` belongs to all splits of the dish, a deleted recipe is not an edit of it, micros are
 * filled in without the user (the day's estimate, the food database), and taking the dish apart or
 * renaming it does not change its parts (ADR-0084 §8).
 */
const ignored = {
  givenG: undefined,
  recipeId: undefined,
  micros: undefined,
  partOf: undefined,
};
const same = (a: MealItemInput, b: MealItemInput) =>
  isDeepStrictEqual({ ...a, ...ignored }, { ...b, ...ignored });

const sameMicros = (a: MealItemInput, b: MealItemInput) =>
  isDeepStrictEqual(microsOf(a) ?? undefined, microsOf(b) ?? undefined);

/** The whole row in the dish it is in now; micros that `now` got since are kept, at the whole's weight. */
const wholeOf = ({ before, mine }: SplitDish, now: MealItemInput) =>
  before.source === 'quick' || now.source === 'quick'
    ? before
    : {
        ...before,
        partOf: now.partOf,
        ...(now.micros &&
          !sameMicros(now, mine) && {
            micros: scaleMicros(
              now.micros,
              (v) => (v * before.grams) / gramsOf(mine),
            ),
          }),
      };

/**
 * The given part as the row it returns to counts now: once the row's ready dish is another one or
 * none, the part follows it, with its values, so both come from one food (ADR-0095 §4).
 */
const partOfRow = (row: MealItemInput, given: MealItemInput): MealItemInput =>
  row.source === 'quick' ||
  given.source === 'quick' ||
  readyOf(row) === readyOf(given)
    ? given
    : {
        ...scaleItem(row, given.grams),
        givenG: undefined,
        aiGrams: undefined,
        partOf: given.partOf,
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
  /**
   * Free rows that pass `test`: of the same dish, then of none, then of another one. Another dish
   * may have an equal part, so it counts only once the split dish is no longer in the meal.
   */
  const find = (
    mine: MealItemInput,
    test: (item: MealItemInput) => boolean,
  ) => {
    const id = dishIdOf(mine);
    const kept = id !== undefined && current.some((i) => dishIdOf(i) === id);
    const rank = (n: number) => {
      const own = dishIdOf(items[n]!);
      return own === id ? 0 : own === undefined ? 1 : 2;
    };
    return items
      .flatMap((item, n) => (!matched.has(n) && test(item) ? [n] : []))
      .filter((n) => !kept || rank(n) < 2)
      .sort((a, b) => rank(a) - rank(b));
  };
  const changed = split.filter((d) => {
    const at = find(d.mine, (item) => same(item, d.mine));
    const enough = at.filter((n) => givenOf(items[n]!) >= gramsOf(d.given));
    const from = enough.length ? enough : at;
    if (!from.length) return true;
    const dish = dishIdOf(items[from[0]!]!);
    const i =
      from.find(
        (n) => dishIdOf(items[n]!) === dish && sameMicros(items[n]!, d.mine),
      ) ?? from[0]!;
    matched.add(i);
    items[i] = withGiven(
      wholeOf(d, items[i]!),
      givenOf(items[i]!) - gramsOf(d.given),
    );
    return false;
  });
  for (const { mine, given } of changed) {
    // The edited dish this part was taken from: by its ready dish, else by name, also when it was
    // linked to leftovers or unlinked since (ADR-0095 §4).
    const enough = (item: MealItemInput) =>
      givenOf(item) > 0 && givenOf(item) >= gramsOf(given);
    const named = (item: MealItemInput) =>
      enough(item) && nameKey(item.name) === nameKey(mine.name);
    const [i] = [
      ...find(
        mine,
        (item) =>
          readyOf(item) === readyOf(mine) &&
          (readyOf(mine) === undefined ? named(item) : enough(item)),
      ),
      ...find(mine, named),
    ];
    if (i === undefined) {
      items.push(given);
      continue;
    }
    const row = items[i]!;
    items[i] = withGiven(row, givenOf(row) - gramsOf(given));
    items.push(partOfRow(row, given));
  }
  return items;
}
