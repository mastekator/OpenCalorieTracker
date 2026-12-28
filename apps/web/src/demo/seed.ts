import {
  addDays,
  fromPer100,
  MICRO_KEYS,
  type FridgeItemInput,
  type Locale,
  type MealInput,
  type MealItemInput,
  type MealType,
  type ProfileRequest,
  type Recipe,
} from '@oct/shared';

/** Per 100 g: kcal, protein, fat, carbs; micros in MICRO_KEYS order (USDA-like); names by locale. */
const FOODS = {
  oatmeal: {
    en: 'Oatmeal',
    ru: 'Овсяная каша',
    per100: [88, 3, 1.7, 15],
    micros: [1.7, 4, 70, 9, 0.9, 27, 0, 0],
  },
  banana: {
    en: 'Banana',
    ru: 'Банан',
    per100: [89, 1.1, 0.3, 23],
    micros: [2.6, 1, 358, 5, 0.3, 27, 8.7, 0],
  },
  eggs: {
    en: 'Scrambled eggs',
    ru: 'Яичница',
    per100: [149, 10, 11, 1.6],
    micros: [0, 145, 132, 66, 1.2, 11, 0, 2],
  },
  toast: {
    en: 'Toast',
    ru: 'Тост',
    per100: [313, 11, 4, 57],
    micros: [2.7, 490, 125, 150, 3.6, 25, 0, 0],
  },
  yogurt: {
    en: 'Greek yogurt',
    ru: 'Греческий йогурт',
    per100: [97, 9, 5, 4],
    micros: [0, 35, 141, 100, 0.1, 11, 0, 0.1],
  },
  chicken: {
    en: 'Chicken breast',
    ru: 'Куриная грудка',
    per100: [165, 31, 3.6, 0],
    micros: [0, 74, 256, 15, 1, 29, 0, 0.1],
  },
  rice: {
    en: 'Rice',
    ru: 'Рис',
    per100: [130, 2.7, 0.3, 28],
    micros: [0.4, 1, 35, 10, 0.2, 12, 0, 0],
  },
  salad: {
    en: 'Green salad',
    ru: 'Зелёный салат',
    per100: [20, 1.3, 0.2, 3.5],
    micros: [1.5, 20, 230, 35, 0.9, 13, 10, 0],
  },
  soup: {
    en: 'Borscht',
    ru: 'Борщ',
    per100: [49, 1.1, 2.2, 6.7],
    micros: [1.5, 230, 180, 20, 0.6, 12, 5, 0],
  },
  pasta: {
    en: 'Pasta',
    ru: 'Паста',
    per100: [158, 5.8, 0.9, 31],
    micros: [1.8, 1, 44, 7, 0.5, 18, 0, 0],
  },
  salmon: {
    en: 'Salmon',
    ru: 'Лосось',
    per100: [208, 20, 13, 0],
    micros: [0, 61, 384, 15, 0.3, 30, 0, 13],
  },
  potatoes: {
    en: 'Mashed potatoes',
    ru: 'Картофельное пюре',
    per100: [88, 2, 3, 13],
    micros: [1.5, 320, 300, 20, 0.3, 19, 6, 0.1],
  },
  apple: {
    en: 'Apple',
    ru: 'Яблоко',
    per100: [52, 0.3, 0.2, 14],
    micros: [2.4, 1, 107, 6, 0.1, 5, 4.6, 0],
  },
  pizza: {
    en: 'Pizza',
    ru: 'Пицца',
    per100: [266, 11, 10, 33],
    micros: [2.3, 600, 170, 190, 2.4, 22, 1, 0.1],
  },
  cake: {
    en: 'Chocolate cake',
    ru: 'Шоколадный торт',
    per100: [371, 5, 17, 50],
    micros: [3, 300, 250, 40, 3, 50, 0, 0.2],
  },
} as const;
type Food = keyof typeof FOODS;
type Plate = [MealType, string, [Food, number][]];

/** The lunch that is one dish with parts (ADR-0084). */
const BOWL = {
  en: 'Chicken with rice and salad',
  ru: 'Курица с рисом и салатом',
};

const breakfasts: [Food, number][][] = [
  [
    ['oatmeal', 250],
    ['banana', 120],
  ],
  [
    ['eggs', 150],
    ['toast', 60],
  ],
  [
    ['yogurt', 200],
    ['apple', 150],
  ],
];
const lunches: [Food, number][][] = [
  [
    ['chicken', 150],
    ['rice', 200],
    ['salad', 100],
  ],
  [
    ['soup', 350],
    ['toast', 50],
  ],
  [
    ['pasta', 250],
    ['salad', 100],
  ],
];
const dinners: [Food, number][][] = [
  [
    ['salmon', 150],
    ['potatoes', 200],
  ],
  [
    ['chicken', 150],
    ['salad', 150],
  ],
  [['pasta', 200]],
];

/** Day offsets from today: one empty day, one over the ~2000 kcal norm. */
export const EMPTY_DAY = -5;
export const BIG_DAY = -3;

function plates(day: number): Plate[] {
  if (day === EMPTY_DAY) return [];
  const i = -day % 3;
  const list: Plate[] = [
    ['breakfast', '08:30', breakfasts[i]!],
    ['lunch', '13:00', lunches[i]!],
  ];
  // Today: the day has just started (AC-4.6).
  if (day === 0) return list;
  list.push(['dinner', '19:30', dinners[i]!]);
  if (day === BIG_DAY)
    list.push([
      'snack',
      '21:00',
      [
        ['pizza', 300],
        ['cake', 150],
      ],
    ]);
  else if (day % 2) list.push(['snack', '16:30', [['apple', 150]]]);
  return list;
}

const item = (food: Food, grams: number, locale: Locale): MealItemInput => ({
  name: FOODS[food][locale],
  grams,
  source: 'manual',
  ...fromPer100(per100(food), grams),
});

const per100 = (food: Food) => {
  const [kcal, proteinG, fatG, carbsG] = FOODS[food].per100;
  const m = FOODS[food].micros;
  const micros = Object.fromEntries(MICRO_KEYS.map((k, i) => [k, m[i]!]));
  return { kcal, proteinG, fatG, carbsG, micros };
};

/** The fridge (ADR-0055 §6): the recipe's chicken and rice are at home, the salad is not. */
const fridge = (locale: Locale): FridgeItemInput[] => [
  {
    name: FOODS.chicken[locale],
    qty: 400,
    unit: 'g',
    per100: per100('chicken'),
    source: 'manual',
  },
  {
    name: FOODS.rice[locale],
    qty: 1000,
    unit: 'g',
    per100: per100('rice'),
    source: 'manual',
  },
  {
    name: FOODS.banana[locale],
    qty: 3,
    unit: 'pcs',
    pieceG: 120,
    per100: per100('banana'),
    source: 'manual',
  },
  {
    name: FOODS.yogurt[locale],
    qty: 400,
    unit: 'g',
    per100: per100('yogurt'),
    source: 'manual',
  },
];

/** One recipe with ingredients, so cooking has something to write off. */
const recipe = (locale: Locale): Omit<Recipe, 'id' | 'updatedAt'> => {
  const ingredients = (
    [
      ['chicken', 300],
      ['rice', 200],
      ['salad', 150],
    ] as const
  ).map(([food, grams]) => ({
    name: FOODS[food][locale],
    grams,
    unit: 'g' as const,
    source: 'manual' as const,
    fridgeItemId: null,
    ...fromPer100(per100(food), grams),
  }));
  return {
    name: locale === 'ru' ? 'Курица с рисом' : 'Chicken with rice',
    cookedG: null,
    servings: 2,
    note: null,
    photoId: null,
    ingredients,
    steps: [],
    per100: null,
    // Set only on a recipe without ingredients (ADR-0035), or the edit schema refuses it.
    servingG: null,
    isDrink: false,
    lastLoggedAt: null,
  };
};

/**
 * The demo's sample data (ADR-0043 §5): a profile and 14 days up to `today` (local date),
 * dish names in `locale`. Pure: the same input gives the same meals, clientIds included.
 */
export function seed(today: string, locale: Locale, tzOffsetMin: number) {
  const profile: ProfileRequest = {
    profile: {
      sex: 'female',
      birthDate: '1992-04-15',
      heightCm: 165,
      weightKg: 62,
      activity: 'moderate',
      goal: 'maintain',
      targetWeightKg: null,
      deadline: null,
    },
    manual: null,
  };
  const meals: MealInput[] = [];
  for (let day = -13; day <= 0; day++) {
    const localDate = addDays(today, day);
    for (const [mealType, time, foods] of plates(day)) {
      const eatenAt = new Date(
        Date.parse(`${localDate}T${time}:00Z`) - tzOffsetMin * 60_000,
      ).toISOString();
      meals.push({
        // Stable per day and meal, so a reseed never duplicates a meal.
        clientId: `00000000-0000-4000-8000-${String(meals.length).padStart(12, '0')}`,
        eatenAt,
        tzOffsetMin,
        localDate,
        mealType,
        loggedAt: eatenAt,
        items: foods.map(([food, grams]) => ({
          ...item(food, grams, locale),
          ...(foods === lunches[0] && {
            partOf: { id: `bowl-${meals.length}`, name: BOWL[locale] },
          }),
        })),
      });
    }
  }
  return { profile, meals, fridge: fridge(locale), recipe: recipe(locale) };
}
