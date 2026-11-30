import type { DishUnit, Meal, Nutrients, RecipeInput } from '@oct/shared';
import { unitOf } from '../../ui/weightUnits';
import type { RecipeEditorState } from './RecipeEditor';

type Source = Pick<Meal, 'mealType' | 'localDate'> & {
  items: (Nutrients & {
    name: string;
    grams: number | null;
    unit?: DishUnit | null;
  })[];
};

const cut = (name: string) => name.trim().slice(0, 80);

/**
 * A recipe draft from a meal (AC-6.2, OCT-160 3.6–3.7): dishes become ingredients,
 * the name is the dish with the most kcal; cut to the limits of `recipeInputSchema`.
 */
export function recipeFromMeal(meal: Source): RecipeEditorState {
  // A quick dish has no amount to cook with (ADR-0044 §1).
  const dishes = meal.items.flatMap((i) =>
    i.grams === null ? [] : [{ ...i, grams: i.grams }],
  );
  const top = dishes.reduce<(typeof dishes)[number] | undefined>(
    (a, b) => (a && a.kcal >= b.kcal ? a : b),
    undefined,
  );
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
