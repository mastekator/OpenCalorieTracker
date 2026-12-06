import { rankOwn, type IdeaRemaining } from '@oct/shared';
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
