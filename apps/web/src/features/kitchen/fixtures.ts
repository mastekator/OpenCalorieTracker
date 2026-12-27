import type { OtherRecipe, ReadyLeft } from '../../data/DataContext';
import {
  checkedNames,
  type Cook,
  type Diet,
  type FridgeItem,
  type Meal,
  type MealType,
  type ReadyDish,
  type Recipe,
  type RecipeCheck,
} from '@oct/shared';

const ing = (name: string, grams: number, kcal: number, p = 0, f = 0, c = 0) =>
  ({
    name,
    grams,
    unit: 'g',
    kcal,
    proteinG: p,
    fatG: f,
    carbsG: c,
    source: 'manual',
  }) as const;

/** The design example (OCT-160): 3 487 kcal, cooked 2 100 g, 6 servings → 166 kcal/100 g, 581 per serving. */
export const PILAF: Recipe = {
  id: 1,
  name: 'Homemade pilaf',
  cookedG: 2100,
  servings: 6,
  note: null,
  // A server test photo, served by Storybook's staticDirs as /api/photos/<id>.
  photoId: 'pilaf.jpg',
  ingredients: [
    ing('Long-grain rice', 400, 1440, 28, 4, 312),
    ing('Pork shoulder', 500, 1300, 70, 112, 0),
    ing('Carrots', 400, 140, 4, 0, 28),
    ing('Onion', 200, 82, 2, 0, 18),
    ing('Sunflower oil', 50, 450, 0, 50, 0),
    ing('Garlic', 50, 75, 3, 0, 15),
    ing('Salt', 0, 0),
    ing('Cumin', 0, 0),
  ],
  steps: [
    {
      text: 'Dice the meat into 2–3 cm cubes, cut the carrots into strips and the onion into half rings.',
      photoId: null,
    },
    {
      text: 'Heat the oil in a cauldron and brown the meat, 8–10 minutes.',
      photoId: 'spaghetti.jpg',
    },
    {
      text: 'Add the onion, after 5 minutes the carrots. Fry 7 more minutes, salt, add cumin.',
      photoId: null,
    },
  ],
  per100: null,
  servingG: null,
  lastLoggedAt: '2026-11-18T12:00:00.000Z',
  updatedAt: '2026-11-10T10:00:00.000Z',
};

/** No servings, no cooked weight, no photo, no steps: per 100 g of the raw weight only. */
export const SALAD: Recipe = {
  id: 2,
  name: 'Greek salad',
  cookedG: null,
  servings: null,
  note: null,
  photoId: null,
  ingredients: [
    ing('Tomatoes', 300, 60, 3, 0, 12),
    ing('Cucumbers', 200, 30, 2, 0, 6),
    ing('Feta', 100, 264, 14, 21, 4),
    ing('Olive oil', 20, 180, 0, 20, 0),
  ],
  steps: [],
  per100: null,
  servingG: null,
  lastLoggedAt: null,
  updatedAt: '2026-11-12T10:00:00.000Z',
};

/** A recipe without ingredients (OCT-352): 160 kcal/100 g, a 150 g serving → 240 kcal. */
export const CHEESECAKE: Recipe = {
  id: 3,
  name: 'My cheesecake',
  cookedG: null,
  servings: null,
  note: null,
  photoId: null,
  ingredients: [],
  steps: [],
  per100: { kcal: 160, proteinG: 9, fatG: 8, carbsG: 13 },
  servingG: 150,
  lastLoggedAt: null,
  updatedAt: '2026-11-20T10:00:00.000Z',
};

/** OCT-627 §6: milk in ml makes it look like a drink; 611 kcal, 700 ml, 2 servings of 350 ml. Not marked a drink. */
export const SHAKE: Recipe = {
  id: 4,
  name: 'Protein shake',
  cookedG: 700,
  servings: 2,
  note: null,
  photoId: null,
  ingredients: [
    { ...ing('Milk 1.5%', 400, 188, 12, 6, 19), unit: 'ml' },
    ing('Vanilla protein', 60, 228, 45, 3, 5),
    ing('Banana', 120, 107, 1, 0, 27),
    ing('Rolled oats', 25, 88, 3, 2, 15),
    ing('Ice', 100, 0),
  ],
  steps: [],
  per100: null,
  servingG: null,
  lastLoggedAt: null,
  updatedAt: '2026-11-25T10:00:00.000Z',
};

export const RECIPES: Recipe[] = [
  PILAF,
  {
    ...SALAD,
    id: 3,
    name: 'Syrniki',
    servings: 4,
    cookedG: 560,
    ingredients: [
      ing('Cottage cheese', 400, 476, 64, 20, 12),
      ing('Egg', 60, 94, 8, 6, 0),
      ing('Flour', 60, 200, 6, 1, 42),
      ing('Sugar', 30, 120, 0, 0, 30),
      ing('Oil', 30, 270, 0, 30, 0),
    ],
    lastLoggedAt: '2026-11-15T08:00:00.000Z',
  },
  {
    ...SALAD,
    id: 4,
    name: 'Chicken with vegetables baked in the oven with rosemary and garlic',
    lastLoggedAt: '2026-11-01T12:00:00.000Z',
  },
  SALAD,
];

const meal = (
  id: number,
  localDate: string,
  mealType: MealType,
  dishes: [string, number, number][],
): Meal => {
  const items = dishes.map(([name, grams, kcal]) => ({
    ...ing(name, grams, kcal, kcal / 20, kcal / 30, kcal / 10),
    aiProvider: null,
    aiModel: null,
    confidence: null,
    recipeId: null,
    barcode: null,
    illustration: 'grains' as const,
    illustrationManual: false,
  }));
  const sum = (k: 'kcal' | 'proteinG' | 'fatG' | 'carbsG') =>
    items.reduce((s, i) => s + i[k], 0);
  return {
    id,
    clientId: `m${id}`,
    eatenAt: `${localDate}T12:00:00.000Z`,
    tzOffsetMin: 0,
    localDate,
    mealType,
    photo: null,
    recalcOffer: false,
    items,
    kcal: sum('kcal'),
    proteinG: sum('proteinG'),
    fatG: sum('fatG'),
    carbsG: sum('carbsG'),
  };
};

/** «From a meal» (OCT-160 3.7): recent meals, newest first. */
export const MEALS: Meal[] = [
  meal(3, '2026-11-13', 'lunch', [
    ['Grilled chicken breast', 150, 248],
    ['Buckwheat with mushrooms', 180, 230],
    ['Boiled eggs, 2 pcs', 100, 155],
    ['Sour cream sauce', 40, 84],
  ]),
  meal(2, '2026-11-13', 'breakfast', [
    ['Oatmeal with berries', 250, 310],
    ['Coffee with milk', 200, 60],
  ]),
  meal(1, '2026-11-12', 'dinner', [['Homemade pilaf', 350, 581]]),
];

/** PILAF kept as leftovers (ADR-0047): 2 100 g, a serving of 350 g. */
export const PILAF_READY: ReadyDish = {
  id: 7,
  recipeId: 1,
  name: 'Homemade pilaf',
  per100: { kcal: 166, proteinG: 7, fatG: 7, carbsG: 20 },
  servingG: 350,
  poolG: 2100,
  cookedAt: '2026-11-18T08:00:00.000Z',
  discardedAt: null,
};

/** Borscht: recipe deleted, 4 days old; pilaf: cooked today. Oldest first (OCT-629 §2). */
export const READY_LEFT: ReadyLeft[] = [
  {
    dish: {
      ...PILAF_READY,
      id: 5,
      recipeId: null,
      name: 'Borscht',
      servingG: null,
      cookedAt: '2026-11-10T15:00:00.000Z',
    },
    leftG: 1400,
  },
  {
    dish: { ...PILAF_READY, cookedAt: '2026-11-14T08:00:00.000Z' },
    leftG: 1750,
  },
];

const fridgeItem = (
  id: number,
  name: string,
  qty: number,
  unit: FridgeItem['unit'],
  kcal: number | null,
): FridgeItem => ({
  id,
  name,
  qty,
  unit,
  pieceG: unit === 'pcs' ? 55 : null,
  per100: kcal === null ? null : { kcal, proteinG: 10, fatG: 5, carbsG: 3 },
  source: kcal === null ? 'manual' : 'food',
  foodId: null,
  barcode: null,
  createdAt: '2026-12-01T08:00:00.000Z',
  deletedAt: null,
});

/** The fridge (OCT-791 B): nine at home, two ran out. */
export const FRIDGE: FridgeItem[] = [
  fridgeItem(1, 'Chicken breast', 600, 'g', 113),
  fridgeItem(2, 'Eggs', 6, 'pcs', 157),
  fridgeItem(3, 'Milk 2.5%', 1000, 'ml', 52),
  fridgeItem(4, 'Buckwheat', 800, 'g', 313),
  fridgeItem(5, 'Carrots', 400, 'g', 35),
  fridgeItem(6, 'Onions', 300, 'g', 41),
  fridgeItem(7, 'Cottage cheese 5%', 350, 'g', 121),
  fridgeItem(8, 'Tomatoes', 500, 'g', 20),
  fridgeItem(9, 'Garlic', 50, 'g', null),
  fridgeItem(10, 'Butter', 0, 'g', 748),
  fridgeItem(11, 'Sour cream', 0, 'g', 206),
];

/** Use up for the pilaf (OCT-791 I): rice is enough, carrots short, onions in pieces, pork under another name. */
export const FRIDGE_PILAF: FridgeItem[] = [
  fridgeItem(1, 'Long-grain rice', 1000, 'g', 344),
  fridgeItem(2, 'Carrots', 300, 'g', 35),
  fridgeItem(3, 'Onion', 6, 'pcs', 41),
  fridgeItem(4, 'Pork neck', 800, 'g', 260),
  fridgeItem(5, 'Tomatoes', 500, 'g', 20),
];

/** «Can cook» (OCT-791 N): the pilaf is all at home, the salads lack only feta. */
export const FRIDGE_COOK: FridgeItem[] = [
  ...FRIDGE,
  fridgeItem(12, 'Long-grain rice', 1000, 'g', 344),
  fridgeItem(13, 'Pork shoulder', 800, 'g', 260),
  fridgeItem(14, 'Onion', 500, 'g', 41),
  fridgeItem(15, 'Sunflower oil', 900, 'ml', 899),
  fridgeItem(16, 'Cucumbers', 600, 'g', 15),
  fridgeItem(17, 'Olive oil', 500, 'ml', 884),
];

/** «Cooking, last 7 days» (OCT-791 M): one live, one undone. */
export const COOKS: Cook[] = [
  {
    id: 12,
    recipeId: 3,
    name: 'Chicken pilaf',
    times: 1.5,
    cookedAt: '2026-12-07T07:10:00.000Z',
    undoneAt: null,
    writeoffs: 5,
    by: 'me' as const,
    products: [],
  },
  {
    id: 9,
    recipeId: null,
    name: 'Cheese omelette',
    times: 2,
    cookedAt: '2026-12-03T01:05:00.000Z',
    undoneAt: '2026-12-03T02:00:00.000Z',
    writeoffs: 3,
    by: 'me' as const,
    products: [],
  },
];

/** The longest a recipe's author and name may be, and a word that does not break (OCT-1233). */
export const LONG_AUTHOR =
  'Maximiliana-Alexandra Featherstonehaugh-Cholmondeley';
const theirs = (
  recipe: Recipe,
  id: number,
  personId: number,
  author: string,
): OtherRecipe => ({ ...recipe, id, personId, author, lastLoggedAt: null });
export const OTHER_PILAF = theirs(PILAF, 21, 1, 'Anna');
/** Sorted as `useOtherRecipes` does; the pilaf has the name of an own one. */
export const OTHERS = [
  OTHER_PILAF,
  theirs(SALAD, 22, 1, 'Anna'),
  theirs(CHEESECAKE, 23, 2, 'Boris'),
];
export const LONG_OTHERS = [
  theirs(
    {
      ...PILAF,
      name: 'Slow-cooked homemade lamb pilaf with carrots, chickpea, raisins and whole garlic',
      note: `Longgrainbasmatirice${'Longgrainbasmatirice'} keeps its shape`,
    },
    31,
    3,
    LONG_AUTHOR,
  ),
  theirs(
    { ...SALAD, name: 'Longgrainbasmatirice'.repeat(2) },
    32,
    3,
    LONG_AUTHOR,
  ),
];

export const GLUTEN_FREE: Diet = {
  type: 'none',
  avoid: ['gluten_free'],
  custom: null,
};

/** Checked against `diet`: marks by ingredient name, 'unclear' for a name that says too little. */
export const checkOf = (
  recipe: Recipe,
  marks: Record<string, string[] | 'unclear'> = {},
  diet = GLUTEN_FREE,
): RecipeCheck => ({
  recipeId: recipe.id,
  ...('personId' in recipe && { personId: recipe.personId as number }),
  diet,
  items: checkedNames(recipe.ingredients).map((name) => {
    const m = marks[name];
    if (!m) return { name };
    return m === 'unclear'
      ? { name, unclear: true }
      : { name, mark: { items: m, allergy: m.includes('gluten') } };
  }),
  checkedAt: '2026-11-19T08:00:00.000Z',
});
