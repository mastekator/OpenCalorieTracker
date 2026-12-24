import { rankOwn, type IdeaRemaining, type MealIdea } from '@oct/shared';
import type { IdeasForm } from './IdeasSheet';
import type { OwnDish } from './ownIdeas';

export const LEFT: IdeaRemaining = {
  kcal: 540,
  proteinG: 45,
  fatG: 12,
  carbsG: 60,
};
export const FORM: IdeasForm = {
  mealType: 'dinner',
  chips: [],
  wish: '',
  fridge: false,
  rest: true,
};

const OWN: OwnDish[] = [
  {
    name: 'Buckwheat with chicken',
    grams: 250,
    totals: { kcal: 380, proteinG: 30, fatG: 9, carbsG: 44 },
    dish: {
      name: 'Buckwheat with chicken',
      grams: 250,
      kcal: 380,
      proteinG: 30,
      fatG: 9,
      carbsG: 44,
      eatenAt: '2026-11-13T12:00:00.000Z',
    },
  },
  {
    name: 'Cheese omelette',
    grams: 180,
    totals: { kcal: 356, proteinG: 24, fatG: 27, carbsG: 3 },
    recipe: { id: 1, name: 'Cheese omelette' } as never,
  },
];
/** Two own dishes ranked against `left`: the omelette goes over fat («+15»). */
export const own = (left = LEFT) => rankOwn(OWN, left);

// per100: reference values for the raw/dry/drained product, so drafts sum to the card totals.
const ing = (
  name: string,
  grams: number,
  [kcal, proteinG, fatG, carbsG]: [number, number, number, number],
) => ({ name, grams, per100: { kcal, proteinG, fatG, carbsG } });
/** Three AI ideas for LEFT (OCT-783 E): the bake goes over fat («+4»). */
export const IDEAS: MealIdea[] = [
  {
    name: 'Chicken with bulgur and cucumber',
    servings: 1,
    topProtein: true,
    totals: { kcal: 408, proteinG: 44, fatG: 5, carbsG: 47 },
    left: { kcal: 132, proteinG: 1, fatG: 7, carbsG: 13 },
    ingredients: [
      ing('Chicken breast', 140, [120, 22.5, 2.6, 0]),
      ing('Bulgur', 55, [342, 12.3, 1.3, 75.9]),
      ing('Cucumber', 100, [15, 0.7, 0.1, 3.6]),
      ing('Greek yogurt 2%', 50, [73, 10, 1.9, 3.9]),
    ],
    steps: [
      'Simmer the bulgur for 15 minutes.',
      'Pan-fry the chicken without oil for 10.',
      'Dice the cucumber, use the yogurt as a sauce.',
    ],
  },
  {
    name: 'Tuna with beans and tomatoes',
    servings: 1,
    topProtein: false,
    totals: { kcal: 374, proteinG: 40, fatG: 12, carbsG: 28 },
    left: { kcal: 166, proteinG: 5, fatG: 0, carbsG: 32 },
    ingredients: [
      ing('Tuna in water', 120, [116, 25.5, 0.8, 0]),
      ing('Canned beans', 100, [114, 7.3, 0.3, 21.1]),
      ing('Tomatoes', 180, [18, 0.9, 0.2, 3.9]),
      ing('Olive oil', 10, [884, 0, 100, 0]),
    ],
    steps: ['No cooking: mix, dress with the oil, add pepper.'],
  },
  {
    name: 'Cottage cheese bake with berries',
    servings: 1,
    topProtein: false,
    totals: { kcal: 437, proteinG: 44, fatG: 16, carbsG: 31 },
    left: { kcal: 103, proteinG: 1, fatG: -4, carbsG: 29 },
    ingredients: [
      ing('Cottage cheese 5%', 200, [121, 17.2, 5, 1.8]),
      ing('Egg', 50, [143, 12.6, 9.5, 0.7]),
      ing('Semolina', 20, [360, 12.7, 1.1, 72.8]),
      ing('Frozen blueberries', 100, [51, 0.4, 0.6, 12.2]),
    ],
    steps: [
      'Mix the cottage cheese, egg and semolina, berries on top.',
      '25 minutes at 180°C.',
    ],
  },
];

/** `n` ideas with names of their own, one «Most protein»: «More ideas» pressed a few times. */
export const manyIdeas = (n: number): MealIdea[] =>
  Array.from({ length: n }, (_, i) => {
    const idea = IDEAS[i % IDEAS.length]!;
    return i < IDEAS.length
      ? idea
      : { ...idea, name: `${idea.name} ${i + 1}`, topProtein: false };
  });

/** A fridge idea (ADR-0055 §5): 2 servings, grams for both, totals per one; the lemon is not at home. */
export const FRIDGE_IDEA: MealIdea = {
  name: 'Chicken and buckwheat with lemon',
  servings: 2,
  topProtein: false,
  totals: { kcal: 377, proteinG: 39, fatG: 6, carbsG: 41 },
  ingredients: [
    { ...ing('Chicken breast', 300, [120, 22.5, 2.6, 0]), fridgeItemId: 4 },
    { ...ing('Buckwheat', 120, [343, 13.3, 3.4, 71.5]), fridgeItemId: 9 },
    { ...ing('Lemon', 50, [29, 1.1, 0.3, 9.3]), missing: true },
  ],
  steps: ['Boil the buckwheat.', 'Bake the chicken with lemon for 25 minutes.'],
};

/** The dish the wish names (ADR-0069 §2): scaled down to fit, usual serving 550 kcal; noodles not at home. */
export const NAMED_IDEA: MealIdea = {
  name: 'Chicken noodle soup with meatballs',
  servings: 1,
  topProtein: false,
  totals: { kcal: 438, proteinG: 30, fatG: 11, carbsG: 52 },
  left: { kcal: 102, proteinG: 15, fatG: 1, carbsG: 8 },
  named: { usualKcal: 549.6, scaled: true, overKcal: null },
  ingredients: [
    ing('Egg noodles', 80, [384, 14.2, 4.4, 71.3]),
    ing('Beef meatballs', 90, [202, 14, 15, 5]),
    ing('Chicken broth', 300, [7, 1, 0.2, 0.4]),
    ing('Bok choy', 60, [13, 1.5, 0.2, 2.2]),
  ],
  steps: [
    'Boil the noodles.',
    'Heat the broth with the meatballs, add bok choy.',
  ],
};
