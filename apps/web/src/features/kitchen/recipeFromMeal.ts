import {
  groupDishes,
  type DishUnit,
  type Meal,
  type Nutrients,
  type RecipeInput,
} from '@oct/shared';
import { unitOf } from '../../ui/weightUnits';
import type { RecipeEditorState } from './RecipeEditor';

type Source = Pick<Meal, 'mealType' | 'localDate'> & {
  items: (Nutrients & {
    name: string;
    grams: number | null;
    unit?: DishUnit | null;
    source?: string;
    partOf?: { id: string; name: string } | null;
  })[];
};

const cut = (name: string) => name.trim().slice(0, 80);

/**
 * A recipe draft from a meal (AC-6.2, OCT-160 3.6–3.7): dishes become ingredients,
 * the name is the only dish with parts (ADR-0084 §9), else the dish with the most kcal; cut to the limits of `recipeInputSchema`.
 */
export function recipeFromMeal(meal: Source): RecipeEditorState {
  // A quick dish has no amount to cook with (ADR-0044 §1).
  const dishes = meal.items.flatMap((i) =>
    i.grams === null ? [] : [{ ...i, grams: i.grams }],
  );
  const named = groupDishes(dishes).map(({ partOf, items }) => ({
    whole: !!partOf,
    name: partOf?.name ?? items[0]!.name,
    kcal: items.reduce((s, i) => s + i.kcal, 0),
  }));
  const whole = named.filter((d) => d.whole);
  const top = (whole.length === 1 ? whole : named).reduce<
    (typeof named)[number] | undefined
  >((a, b) => (a && a.kcal >= b.kcal ? a : b), undefined);
  const ingredients: RecipeInput['ingredients'] = dishes
    .slice(0, 50)
    .map((i) => ({
      name: cut(i.name),
      grams: Math.min(i.grams, 5000),
      ...unitOf(i.unit ?? undefined),
      kcal: i.kcal,
      proteinG: i.proteinG,
      fatG: i.fatG,
      carbsG: i.carbsG,
      source: 'history',
    }));
  return {
    draft: {
      name: cut(top?.name ?? ''),
      cookedG: null,
      servings: null,
      note: null,
      photoId: null,
      ingredients,
      steps: [],
      per100: null,
      servingG: null,
    },
    fromMeal: { mealType: meal.mealType, localDate: meal.localDate },
  };
}
