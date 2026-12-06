import { z } from 'zod';
import { mealTypeSchema } from '../meals.js';
import { fromPer100, type Nutrients } from '../nutrition.js';
import { nutrientsSchema, validPer100 } from '../recipes/lighter.js';

const amount = z.number().min(0).max(100_000);

/** Below this many kcal left there is nothing to suggest: no button, the server refuses (AC-B.3). */
export const IDEA_MIN_KCAL = 100;
/** Longest wish, characters. */
export const IDEA_WISH_MAX = 200;

/** `POST /api/ai/meal-ideas` body (ADR-0054 §1). The IDEA_MIN_KCAL floor is checked by the server. */
export const mealIdeasRequestSchema = z.object({
  /** What is left today, negatives already clamped by the client; no macros = kcal only (E-3). */
  remaining: z.object({
    kcal: amount,
    proteinG: amount.optional(),
    fatG: amount.optional(),
    carbsG: amount.optional(),
  }),
  mealType: mealTypeSchema,
  wish: z.string().max(IDEA_WISH_MAX).optional(),
  chips: z.array(z.enum(['noCook', 'quick'])).max(2),
  /** Names of frequent dishes. */
  history: z.array(z.string().max(80)).max(20),
  /** Names already shown, for "More ideas". */
  exclude: z.array(z.string().max(80)).max(12),
});
export type MealIdeasRequest = z.infer<typeof mealIdeasRequestSchema>;
export type IdeaRemaining = MealIdeasRequest['remaining'];

/**
 * Ideas as the model returns them: grams and values per 100 g, no portion totals. No range checks,
 * as in recognition: one bad idea must not fail the answer; `ideaTotals` drops it.
 */
export const mealIdeasModelSchema = z.object({
  ideas: z.array(
    z.object({
      name: z.string(),
      steps: z.array(z.string()).min(1).max(3),
      ingredients: z.array(
        z.object({
          name: z.string(),
          grams: z.number(),
          per100: nutrientsSchema,
        }),
      ),
    }),
  ),
});
export type MealIdeaModel = z.infer<
  typeof mealIdeasModelSchema
>['ideas'][number];

export type Ranked<T> = T & {
  totals: Nutrients;
  /** Remaining minus the item for each nutrient in the request; negative = over. */
  left: IdeaRemaining;
  /** The one item with the largest share of kcal from protein. */
  topProtein: boolean;
};
/** `POST /api/ai/meal-ideas` answer: filtered, sorted ideas. */
export type MealIdea = Ranked<MealIdeaModel>;
export interface MealIdeasResponse {
  ideas: MealIdea[];
}

const MAX_GRAMS = 5000;
/** Hard ceiling for one idea, kcal. */
export const IDEA_KCAL_CAP = 900;
/** How far an idea may go over the remaining kcal (AC-C.5). */
const KCAL_TOLERANCE = 1.15;
const KEYS = ['kcal', 'proteinG', 'fatG', 'carbsG'] as const;

/** Most kcal one idea may have for what is left: the tolerance, then the hard cap. */
export const ideaKcalLimit = (remainingKcal: number) =>
  Math.min(Math.max(0, remainingKcal) * KCAL_TOLERANCE, IDEA_KCAL_CAP);

/** Σ grams × per 100 g (ADR-0054 §2); null when the idea has no ingredients or an odd row. 0 g is fine. */
export function ideaTotals(
  idea: Pick<MealIdeaModel, 'ingredients'>,
): Nutrients | null {
  if (!idea.ingredients.length) return null;
  const sum: Nutrients = { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 };
  for (const i of idea.ingredients) {
    if (!validPer100(i.per100) || !(i.grams >= 0 && i.grams <= MAX_GRAMS))
      return null;
    const n = fromPer100(i.per100, i.grams);
    for (const k of KEYS) sum[k] += n[k];
  }
  return sum;
}

function rank<T>(
  items: readonly T[],
  remaining: IdeaRemaining,
  totalsOf: (item: T) => Nutrients | null,
): Ranked<T>[] {
  const keys = KEYS.filter((k) => remaining[k] !== undefined);
  const rest = Object.fromEntries(
    keys.map((k) => [k, Math.max(0, remaining[k] ?? 0)]),
  ) as IdeaRemaining;
  const limit = ideaKcalLimit(rest.kcal);
  const distance = (left: IdeaRemaining) =>
    keys.reduce((d, k) => {
      const r = rest[k] ?? 0;
      return r > 0
        ? d + ((k === 'proteinG' ? 2 : 1) * Math.abs(left[k] ?? 0)) / r
        : d;
    }, 0);

  const kept = items
    .map((item) => {
      const totals = totalsOf(item);
      // Epsilon: 400 × 1.15 is 459.99999999999994 in floats.
      if (!totals || totals.kcal - limit > 1e-6) return null;
      const left = Object.fromEntries(
        keys.map((k) => [k, (rest[k] ?? 0) - totals[k]]),
      ) as IdeaRemaining;
      return { ...item, totals, left, topProtein: false, d: distance(left) };
    })
    .filter((x) => x !== null)
    .sort((a, b) => a.d - b.d);

  const share = (n: Nutrients) => (n.kcal > 0 ? (n.proteinG * 4) / n.kcal : 0);
  const top = kept.reduce<(typeof kept)[number] | null>(
    (best, x) =>
      x.totals.proteinG > 0 && (!best || share(x.totals) > share(best.totals))
        ? x
        : best,
    null,
  );
  if (top) top.topProtein = true;
  for (const x of kept) delete (x as { d?: number }).d;
  return kept as Ranked<T>[];
}

/** Model ideas recalculated, filtered and sorted by closeness to what is left (ADR-0054 §2). */
export const rankIdeas = (
  ideas: readonly MealIdeaModel[],
  remaining: IdeaRemaining,
) => rank(ideas, remaining, ideaTotals);

/** "From your dishes" (AC-C.10): the same filter and order over saved totals. */
export const rankOwn = <T extends { totals: Nutrients }>(
  items: readonly T[],
  remaining: IdeaRemaining,
) => rank(items, remaining, (i) => i.totals);
