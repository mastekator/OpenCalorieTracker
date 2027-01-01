import type { DrinkEntry, Meal } from '@oct/shared';

type Item = Meal['items'][number];
type MacroValues = [proteinG: number, fatG: number, carbsG: number];

const dish = (
  name: string,
  grams: number | null,
  kcal: number,
  [proteinG, fatG, carbsG]: MacroValues,
  over: Partial<Item> = {},
) =>
  ({
    name,
    grams,
    unit: 'g',
    kcal,
    proteinG,
    fatG,
    carbsG,
    source: 'ai',
    micros: null,
    ...over,
  }) as Item;
export const quick = (name: string, kcal: number) =>
  dish(name, null, kcal, [0, 0, 0], { source: 'quick' });

export const sourceMeal = (
  clientId: string,
  mealType: Meal['mealType'],
  items: Item[],
) => {
  const sum = (k: 'kcal' | 'proteinG' | 'fatG' | 'carbsG') =>
    items.reduce((n, i) => n + i[k], 0);
  return {
    id: 1,
    clientId,
    eatenAt: '2026-12-31T09:00:00.000Z',
    tzOffsetMin: 0,
    localDate: '2026-12-31',
    mealType,
    photo: null,
    recalcOffer: false,
    items,
    kcal: sum('kcal'),
    proteinG: sum('proteinG'),
    fatG: sum('fatG'),
    carbsG: sum('carbsG'),
  } as Meal;
};
export const sourceDrink = (
  name: string,
  ml: number,
  kcal: number,
  [proteinG, fatG, carbsG]: MacroValues,
) =>
  ({
    clientId: name,
    date: '2026-12-31',
    takenAt: '2026-12-31T09:10:00.000Z',
    drinkKey: 'custom:1',
    name,
    ml,
    kcal,
    proteinG,
    fatG,
    carbsG,
    deleted: false,
  }) as DrinkEntry;

const partOf = (name: string): Partial<Item> => ({
  partOf: { id: name, name, illustration: 'plate', illustrationManual: false },
});
const burger = partOf('Beef burger');

/** Fat over: five rows, «Everything else» and a quick entry without macros. */
export const SOURCES_DAY = [
  sourceMeal('b', 'breakfast', [
    dish('Oatmeal with milk', 300, 317, [11, 9, 48]),
    dish('Cheese omelette', 180, 275, [22, 19, 4]),
  ]),
  sourceMeal('l', 'lunch', [
    dish('Beef patty', 120, 301, [26, 21, 2], burger),
    dish('Cheese', 30, 111, [7, 9, 0.5], burger),
    dish('Sauce', 25, 126, [0.3, 13, 2], burger),
    dish('Bun', 80, 215, [7, 3, 40], burger),
    dish('French fries', 120, 311, [4, 15, 40]),
  ]),
  sourceMeal('d', 'dinner', [
    dish('Chicken breast', 180, 213, [42, 5, 0]),
    dish('Buckwheat', 200, 210, [8, 2, 40]),
  ]),
  sourceMeal('s', 'snack', [quick('Quick entry', 250)]),
];
export const LATTE = sourceDrink('Latte', 300, 177, [10, 9, 14]);

/** Under half a gram of fat in a dish: «< 1 g», «< 1%». */
export const SIX_SOURCES = [
  sourceMeal('b', 'breakfast', [
    dish('Cheese omelette', 180, 275, [22, 19, 4]),
    dish('Pickles', 50, 6, [0.2, 0.1, 1]),
  ]),
  sourceMeal('d', 'dinner', [
    dish('French fries', 120, 311, [4, 15, 40]),
    dish('Chicken breast', 180, 213, [42, 5, 0]),
    dish('Buckwheat', 200, 210, [8, 2, 40]),
  ]),
];

const WORD = 'Featherstonehaughcholmondeleywolfeschleg';
const NAME =
  'Roast chicken breast with rosemary, garlic, lemon and a sauce of baked red peppe';

/** A name of 80 characters, a word of 40 and five-digit numbers. */
export const EDGE_DAY = [
  sourceMeal('l', 'lunch', [
    dish(NAME, 1450, 12480, [1250, 10400, 320]),
    dish(WORD, 2300, 9850, [640, 530, 980], partOf(NAME)),
    dish('Sauce', 25, 126, [0.3, 13, 2], partOf(WORD)),
  ]),
  ...SIX_SOURCES,
  sourceMeal('s', 'snack', [quick(WORD, 10000), quick(NAME, 500)]),
];
