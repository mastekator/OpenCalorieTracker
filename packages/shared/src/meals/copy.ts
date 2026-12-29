import {
  uuid,
  type Meal,
  type MealInput,
  type MealItem,
  type MealItemInput,
  type MealType,
} from '../meals.js';
import { markEstimate } from '../micros/micros.js';
import { groupDishes } from './parts.js';

/** A stored dish as the API takes it back; `illustration` only when picked by hand, or it freezes. */
export const inputItem = (i: MealItem): MealItemInput =>
  i.source === 'quick'
    ? {
        source: 'quick',
        name: i.name,
        kcal: i.kcal,
        proteinG: i.proteinG,
        fatG: i.fatG,
        carbsG: i.carbsG,
      }
    : {
        name: i.name,
        // Only a quick dish has no amount (meal_items CHECK).
        grams: i.grams!,
        unit: i.unit!,
        kcal: i.kcal,
        proteinG: i.proteinG,
        fatG: i.fatG,
        carbsG: i.carbsG,
        source: i.source,
        ...(i.source === 'ai' &&
          i.confidence !== null && { confidence: i.confidence }),
        ...(i.source === 'ai' && i.aiGrams != null && { aiGrams: i.aiGrams }),
        ...(i.source === 'ai' && i.mayContain && { mayContain: i.mayContain }),
        ...(i.source === 'recipe' && i.recipeId && { recipeId: i.recipeId }),
        ...(i.source === 'recipe' &&
          i.readyDishId && { readyDishId: i.readyDishId }),
        ...(i.givenG && { givenG: i.givenG }),
        ...(i.source === 'food' && i.foodId && { foodId: i.foodId }),
        ...(i.micros && { micros: i.micros }),
        ...(i.barcode && { barcode: i.barcode }),
        ...(i.illustrationManual &&
          i.illustration !== 'quick' && { illustration: i.illustration }),
        ...(i.partOf && {
          partOf: {
            id: i.partOf.id,
            name: i.partOf.name,
            ...(i.partOf.illustrationManual && {
              illustration: i.partOf.illustration,
            }),
          },
        }),
      };

/**
 * A copied dish: a snapshot without AI fields. An AI dish becomes `history`, or the server
 * would credit the copy to the current model and set `recognized` (ADR-0044 §2).
 * A copy does not take from the ready dish's leftovers: no `readyDishId` (OCT-669),
 * and nothing of it was given away: no `givenG` (ADR-0073 §2).
 */
export function copyItem(i: MealItem): MealItemInput {
  const input = inputItem(i);
  if (input.source === 'quick') return input;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { readyDishId, givenG, ...item } = input;
  if (item.source !== 'ai') return item;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { confidence, aiGrams, mayContain, micros, ...rest } = item;
  return {
    ...rest,
    ...(micros && { micros: markEstimate(micros, 'ai') }),
    source: 'history',
  };
}

/** The copied dishes, each a block of rows; one with parts gets its own new `id`. */
const copyBlocks = (source: Meal): MealItemInput[][] =>
  groupDishes(source.items.map(copyItem)).flatMap(
    ({ partOf, items }): MealItemInput[][] => {
      if (!partOf) return [items];
      const id = uuid();
      // A quick row is never a part, so these are ordinary inputs.
      const parts = items.map(
        (i) => ({ ...i, partOf: { ...partOf, id } }) as MealItemInput,
      );
      // A dish that no meal can hold goes row by row.
      return parts.length > MAX_ITEMS ? parts.map((p) => [p]) : [parts];
    },
  );

/** Takes the first blocks that fit in `room` rows out of `blocks`. */
function takeBlocks(blocks: MealItemInput[][], room: number) {
  let n = 0;
  for (; n < blocks.length && blocks[n]!.length <= room; n++)
    room -= blocks[n]!.length;
  return blocks.splice(0, n).flat();
}

export type CopyAction =
  | { kind: 'create'; input: MealInput }
  /** New dishes for the end of a meal of the target day. */
  | { kind: 'append'; clientId: string; items: MealItemInput[] };

const MAX_ITEMS = 50;
const MIN_MS = 60_000;

/**
 * The source's local time of day on `toDate` in its own zone, never later than `now` (the server
 * refuses the future). Clamped to `now`, the meal takes the device's zone: the server checks
 * `localDate` (the device's today) against the day of `eatenAt` in `tzOffsetMin`.
 */
export function movedTime(
  source: Pick<Meal, 'eatenAt' | 'tzOffsetMin'>,
  toDate: string,
  now: number,
) {
  const offset = source.tzOffsetMin * MIN_MS;
  const time = new Date(Date.parse(source.eatenAt) + offset)
    .toISOString()
    .slice(10);
  const at = Date.parse(toDate + time) - offset;
  return at > now
    ? {
        eatenAt: new Date(now).toISOString(),
        tzOffsetMin: -new Date(now).getTimezoneOffset(),
      }
    : { eatenAt: new Date(at).toISOString(), tzOffsetMin: source.tzOffsetMin };
}

/**
 * How to copy `sources` (a meal or a day) to `toDate` (ADR-0044 §2): each source's dishes go to
 * the end of the latest meal of the same type on that day, and what does not fit in its 50 dishes
 * (or all of them, without such a meal) into new meals. A dish with parts is never cut between
 * meals (ADR-0084 §2). `mealType` overrides the sources' types.
 */
export function planCopy(
  sources: Meal[],
  targetDayMeals: Meal[],
  toDate: string,
  mealType?: MealType,
  now = Date.now(),
): CopyAction[] {
  const actions: CopyAction[] = [];
  const appends = new Map<
    string,
    { action: CopyAction & { kind: 'append' }; room: number }
  >();
  for (const source of sources) {
    const type = mealType ?? source.mealType;
    const blocks = copyBlocks(source);
    const target = targetDayMeals
      .filter((m) => m.mealType === type)
      .sort((a, b) => Date.parse(a.eatenAt) - Date.parse(b.eatenAt))
      .at(-1);
    if (target) {
      let a = appends.get(target.clientId);
      if (!a) {
        a = {
          action: { kind: 'append', clientId: target.clientId, items: [] },
          room: MAX_ITEMS - target.items.length,
        };
        appends.set(target.clientId, a);
        actions.push(a.action);
      }
      const fits = takeBlocks(blocks, a.room);
      a.action.items.push(...fits);
      // Once something did not fit, what follows goes after it.
      a.room = blocks.length ? 0 : a.room - fits.length;
    }
    while (blocks.length)
      actions.push({
        kind: 'create',
        input: {
          clientId: uuid(),
          ...movedTime(source, toDate, now),
          localDate: toDate,
          mealType: type,
          loggedAt: new Date(now).toISOString(),
          items: takeBlocks(blocks, MAX_ITEMS),
        },
      });
  }
  // A target with no room left gets nothing.
  return actions.filter((a) => a.kind === 'create' || a.items.length);
}
