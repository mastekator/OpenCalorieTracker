import {
  copyItem,
  DISH_GRAMS,
  fromPer100,
  round1,
  type MealIdea,
  type MealIdeaIngredient,
  type MealItem,
  type RecipeInput,
  uuid,
} from '@oct/shared';
import { toRow, type Row } from '../meals/refine';

/** An ingredient at `grams`, totals from its per-100 g values like any dish weighed anew. */
const atGrams = (i: MealIdeaIngredient, grams: number) => {
  const g = round1(grams);
  return { name: i.name, grams: g, ...fromPer100(i.per100, g) };
};

/**
 * «Log» on an AI idea (ADR-0054 §4): one serving, each ingredient a dish of its own, so the sum
 * matches the card. Below the smallest dish weight (salt «to taste») there is nothing to log.
 */
export const ideaRows = (idea: MealIdea): Row[] =>
  idea.ingredients
    .map((i) => atGrams(i, i.grams / idea.servings))
    .filter((d) => d.grams >= DISH_GRAMS.min)
    .map((d) => toRow(d, 'ai'));

/** «Log» on an own dish with parts: a copy of them as one new dish. */
export const partRows = (parts: readonly MealItem[]): Row[] => {
  const id = uuid();
  return parts.flatMap((p) => {
    const item = copyItem(p);
    // A quick row is never a part.
    if (item.source === 'quick') return [];
    const { source, recipeId, foodId, partOf, ...dish } = item;
    return {
      ...toRow(dish, source),
      // A part of a split dish may be under 1 g (ADR-0073): valid until edited.
      grams: dish.grams,
      ...(recipeId && { recipeId }),
      ...(foodId && { foodId }),
      ...(partOf && { partOf: { ...partOf, id } }),
    };
  });
};

/** «To recipes»: the whole idea, all its servings, as a /kitchen/new draft. */
export const ideaRecipe = (idea: MealIdea): RecipeInput => ({
  name: idea.name,
  cookedG: null,
  servings: idea.servings,
  note: null,
  photoId: null,
  ingredients: idea.ingredients.map((i) => ({
    ...atGrams(i, i.grams),
    source: 'ai',
    ...(i.fridgeItemId && { fridgeItemId: i.fridgeItemId }),
  })),
  steps: idea.steps.map((text) => ({ text, photoId: null })),
  per100: null,
  servingG: null,
});
