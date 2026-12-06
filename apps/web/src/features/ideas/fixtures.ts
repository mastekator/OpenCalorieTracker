import { rankOwn, type IdeaRemaining, type MealIdea } from '@oct/shared';
import type { IdeasForm } from './IdeasSheet';
import type { OwnDish } from './ownIdeas';

export const LEFT: IdeaRemaining = {
  kcal: 540,
  proteinG: 45,
  fatG: 12,
  carbsG: 60,
};
export const FORM: IdeasForm = { mealType: 'dinner', chips: [], wish: '' };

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

const ing = (name: string, grams: number) => ({
  name,
  grams,
  per100: { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 },
});
/** Three AI ideas for LEFT (OCT-783 E): the bake goes over fat («+4»). */
export const IDEAS: MealIdea[] = [
  {
    name: 'Chicken with bulgur and cucumber',
    servings: 1,
    topProtein: true,
    totals: { kcal: 408, proteinG: 44, fatG: 5, carbsG: 47 },
    left: { kcal: 132, proteinG: 1, fatG: 7, carbsG: 13 },
    ingredients: [
      ing('Chicken breast', 130),
      ing('Bulgur', 60),
      ing('Cucumber', 150),
      ing('Greek yogurt 2%', 50),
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
    totals: { kcal: 387, proteinG: 40, fatG: 12, carbsG: 28 },
    left: { kcal: 153, proteinG: 5, fatG: 0, carbsG: 32 },
    ingredients: [
      ing('Tuna in water', 130),
      ing('Canned beans', 150),
      ing('Tomatoes', 150),
      ing('Olive oil', 10),
    ],
    steps: ['No cooking: mix, dress with the oil, add pepper.'],
  },
  {
    name: 'Cottage cheese bake with berries',
    servings: 1,
    topProtein: false,
    totals: { kcal: 435, proteinG: 43, fatG: 16, carbsG: 29 },
    left: { kcal: 105, proteinG: 2, fatG: -4, carbsG: 31 },
    ingredients: [
      ing('Cottage cheese 5%', 200),
      ing('Egg', 50),
      ing('Semolina', 20),
      ing('Frozen berries', 100),
    ],
    steps: [
      'Mix the cottage cheese, egg and semolina, berries on top.',
      '25 minutes at 180°C.',
    ],
  },
];
