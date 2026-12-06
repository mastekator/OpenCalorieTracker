import {
  DISH_GRAMS,
  fromPer100,
  round1,
  type MealIdea,
  type MealIdeaIngredient,
  type RecipeInput,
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
