import { z } from 'zod';
import { round1 } from '../units.js';
import { fromPer100, type Nutrients } from '../nutrition.js';
import type { Micros } from '../micros/micros.js';
import { looseFood, looseNumber } from '../recognition.js';
import { nutrientsSchema, validPer100 } from './lighter.js';
import { COOKED_G_MAX, type RecipeInput } from './recipes.js';

/** Longest pasted recipe text, characters (AC-6.5); the web counter uses it too. */
export const RECIPE_TEXT_MAX = 10000;

/** `POST /api/ai/recipes/parse` body (ADR-0023 §8, AC-6.5). */
export const recipeParseRequestSchema = z.object({
  text: z.string().trim().min(1).max(RECIPE_TEXT_MAX),
});

/**
 * A pasted recipe as the model returns it. No range checks, as with recognition: one odd row
 * must not fail the whole answer; `parsedDraft` fixes or flags it.
 */
export const recipeParseModelSchema = z.object({
  name: z.string(),
  servings: z.number().nullable(),
  cookedG: z.number().nullable(),
  ingredients: z.array(
    z.object({
      name: z.string(),
      /** Null: "to taste" or no amount in the text. */
      grams: z.number().nullable(),
      /** Required even for water or salt (zeros): a nullable one let models skip it (OCT-670). */
      per100: nutrientsSchema,
      /** Fiber, g per 100 g; null when the model can't tell (ADR-0063 §2). */
      fiber100: looseNumber,
      food: looseFood,
    }),
  ),
  steps: z.array(z.string()),
});
export type RecipeParseModel = z.infer<typeof recipeParseModelSchema>;
export type RecipeParseModelRow = RecipeParseModel['ingredients'][number];

/** «Estimate fiber and vitamins» (ADR-0063 §3): per asked ingredient, by its index in the recipe. */
export const recipeMicrosModelSchema = z.object({
  ingredients: z.array(
    z.object({ index: z.number(), fiber100: looseNumber, food: looseFood }),
  ),
});

/** The draft for the editor; `unsure` are indexes of ingredients the user should check (AC-6.4). */
export interface RecipeParseResponse {
  draft: RecipeInput;
  unsure: number[];
}

const ZERO: Nutrients = { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 };
const inRange = (v: number | null, min: number, max: number) =>
  v !== null && Number.isFinite(v) && v >= min && v <= max;

/**
 * The model's answer made a valid `RecipeInput` by code (ADR-0023 §8): totals come from per 100 g ×
 * grams, texts and counts are cut to the limits of `recipeInputSchema`. A row without grams gets 0 g,
 * a row with impossible values gets zeros or the limit; both go to `unsure`. Null when nothing usable
 * is left: no name, no ingredients, or rows with grams but not one valid per 100 g (OCT-670).
 * `microsOf` gives a row's micronutrients for its grams (ADR-0063 §2).
 */
export function parsedDraft<
  R extends Pick<RecipeParseModelRow, 'name' | 'grams' | 'per100'>,
>(
  m: Omit<RecipeParseModel, 'ingredients'> & { ingredients: R[] },
  microsOf: (row: R, grams: number) => Micros | undefined = () => undefined,
): RecipeParseResponse | null {
  const name = m.name.trim().slice(0, 80);
  const unsure: number[] = [];
  let weighed = 0;
  let priced = 0;
  const ingredients = m.ingredients
    .map((row) => ({ ...row, name: row.name.trim().slice(0, 80) }))
    .filter((row) => row.name)
    .slice(0, 50)
    .map((row, i) => {
      const grams = inRange(row.grams, 0, Infinity)
        ? Math.min(round1(row.grams!), 5000)
        : 0;
      const per100 = validPer100(row.per100) ? row.per100 : ZERO;
      const n = fromPer100(per100, grams);
      if (grams > 0) {
        weighed++;
        if (per100 !== ZERO) priced++;
      }
      // Pure fat at 5000 g passes per 100 g but not the totals limits.
      const capped = n.kcal > 10000 || n.proteinG + n.fatG + n.carbsG > 1000;
      if (grams === 0 || per100 === ZERO || row.grams! > 5000 || capped)
        unsure.push(i);
      const micros = microsOf(row, grams);
      return {
        name: row.name,
        grams,
        kcal: Math.min(n.kcal, 10000),
        proteinG: Math.min(n.proteinG, 1000),
        fatG: Math.min(n.fatG, 1000),
        carbsG: Math.min(n.carbsG, 1000),
        ...(micros && { micros }),
        source: 'ai' as const,
      };
    });
  if (!name || !ingredients.length) return null;
  // Grams but not one usable per 100 g: a recipe of zeros reads as a bug, so it is a parse failure.
  if (weighed && !priced) return null;
  return {
    draft: {
      name,
      cookedG: inRange(m.cookedG, 1, COOKED_G_MAX) ? round1(m.cookedG!) : null,
      servings: inRange(m.servings, 1, 100) ? Math.round(m.servings!) : null,
      note: null,
      photoId: null,
      ingredients,
      steps: m.steps
        .map((text) => text.trim().slice(0, 1000))
        .filter(Boolean)
        .slice(0, 30)
        .map((text) => ({ text, photoId: null })),
      per100: null,
      servingG: null,
    },
    unsure,
  };
}
