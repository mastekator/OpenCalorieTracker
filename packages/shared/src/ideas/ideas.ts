import { z } from 'zod';
import { mealTypeSchema } from '../meals.js';
import { fromPer100, type Nutrients } from '../nutrition.js';
import { nutrientsSchema, validPer100 } from '../recipes/lighter.js';
import { orNull } from '../recognition.js';
import {
  isStaple,
  matchIngredient,
  type FridgeItem,
} from '../fridge/fridge.js';
import type { Goal } from '../norm/schemas.js';

const amount = z.number().min(0).max(100_000);

/** Below this many kcal left there is nothing to suggest: no button, the server refuses (AC-B.3). */
export const IDEA_MIN_KCAL = 100;
/** Longest wish, characters. */
export const IDEA_WISH_MAX = 200;

/**
 * `POST /api/ai/meal-ideas` body (ADR-0054 §1, ADR-0055 §5): `remaining`, `fromFridge` or both.
 * The IDEA_MIN_KCAL floor is checked by the server.
 */
export const mealIdeasRequestSchema = z
  .object({
    /** What is left today, negatives already clamped by the client; no macros = kcal only (E-3). */
    remaining: z
      .object({
        kcal: amount,
        proteinG: amount.optional(),
        fatG: amount.optional(),
        carbsG: amount.optional(),
      })
      .optional(),
    /** Build from the fridge, one's own or a linked person's; the server reads the items itself. */
    fromFridge: z
      .union([
        z.literal(true),
        z.object({ person: z.number().int().positive() }),
      ])
      .optional(),
    mealType: mealTypeSchema,
    wish: z.string().max(IDEA_WISH_MAX).optional(),
    chips: z.array(z.enum(['noCook', 'quick'])).max(2),
    /** Names of frequent dishes. */
    history: z.array(z.string().max(80)).max(20),
    /** Names already shown, for "More ideas". */
    exclude: z.array(z.string().max(80)).max(12),
    /** Names shown in the last days: asked not to repeat, never filtered by code (ADR-0080 §2). */
    recent: z.array(z.string().max(80)).max(60).optional(),
  })
  .refine((r) => r.remaining || r.fromFridge, { path: ['remaining'] });
export type MealIdeasRequest = z.infer<typeof mealIdeasRequestSchema>;
export type IdeaRemaining = NonNullable<MealIdeasRequest['remaining']>;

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
          /** Index in <fridge>; only with `fromFridge`. */
          fridge: orNull(z.number()),
        }),
      ),
      /** How many servings the grams make; only with `fromFridge`. */
      servings: orNull(z.number()),
      /** The dish the wish names; only the first such idea counts (ADR-0069 §1). */
      named: orNull(z.boolean()),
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
  /** The one item with the largest share of kcal from protein, of those with ≥ 20 g and ≥ 25 % (§2a). */
  topProtein: boolean;
};
export type MealIdeaIngredient = Omit<
  MealIdeaModel['ingredients'][number],
  'fridge'
> & {
  /** The fridge item the ingredient comes from. */
  fridgeItemId?: number;
  /** Not at home: from neither the model's index nor a match. */
  missing?: true;
};
/**
 * `POST /api/ai/meal-ideas` answer: filtered, sorted ideas. Grams are for all `servings`, `totals`
 * and `left` for one; no `left` without `remaining`.
 */
export type MealIdea = Omit<
  Ranked<
    Omit<MealIdeaModel, 'ingredients' | 'servings' | 'named'> & {
      servings: number;
      ingredients: MealIdeaIngredient[];
    }
  >,
  'left'
> & {
  left?: IdeaRemaining;
  /** Only on the dish the wish names, always first (ADR-0069 §2). kcal per serving. */
  named?: { usualKcal: number; scaled: boolean; overKcal: number | null };
};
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
export function ideaTotals(idea: {
  ingredients: readonly { name?: string; grams: number; per100: Nutrients }[];
}): Nutrients | null {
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

/** Protein, fat and carbs as a share of the idea's kcal budget: the floors of §2a. */
const FLOOR = { proteinG: 0.2 / 4, fatG: 0.3 / 9, carbsG: 0.45 / 4 } as const;
/** An idea's protein must reach this, and this share of its kcal, for «Most protein». */
const TOP_PROTEIN_G = 20;
const TOP_PROTEIN_SHARE = 0.25;

/**
 * ADR-0054 §2a, lower is better: kcal, fat and carbs are ceilings, protein a minimum. Each term is
 * divided by a floor from the kcal budget, so a small or zero rest stays finite. `gain` also counts
 * kcal short of the budget.
 */
function penalty(
  t: Nutrients,
  rest: IdeaRemaining,
  goal: Goal | null | undefined,
) {
  const budget = Math.max(1, Math.min(rest.kcal, IDEA_KCAL_CAP));
  const over = (k: 'fatG' | 'carbsG') => {
    const r = rest[k];
    return r === undefined
      ? 0
      : Math.max(0, t[k] - r) / Math.max(r, FLOOR[k] * budget);
  };
  const p = rest.proteinG;
  const goalP = p === undefined ? 0 : Math.max(p, FLOOR.proteinG * budget);
  return (
    (goalP ? (2 * Math.max(0, goalP - t.proteinG)) / goalP : 0) +
    over('fatG') +
    over('carbsG') +
    Math.max(0, t.kcal - rest.kcal) / budget +
    (goal === 'gain' ? Math.max(0, budget - t.kcal) / budget : 0)
  );
}

/** The nutrients the request has, negatives as 0. */
const restOf = (remaining: IdeaRemaining | undefined) => {
  const keys = remaining ? KEYS.filter((k) => remaining[k] !== undefined) : [];
  const rest = Object.fromEntries(
    keys.map((k) => [k, Math.max(0, remaining?.[k] ?? 0)]),
  ) as IdeaRemaining;
  const leftOf = (totals: Nutrients) =>
    Object.fromEntries(
      keys.map((k) => [k, (rest[k] ?? 0) - totals[k]]),
    ) as IdeaRemaining;
  return { rest, leftOf };
};

/** The one idea of a list for «Most protein» (ADR-0054 §2a); the dish the wish names never gets it. */
export function topProteinOf<T extends { totals: Nutrients; named?: unknown }>(
  items: readonly T[],
): T | undefined {
  const share = (n: Nutrients) => (n.kcal > 0 ? (n.proteinG * 4) / n.kcal : 0);
  return items.reduce<T | undefined>(
    (best, x) =>
      !x.named &&
      x.totals.proteinG >= TOP_PROTEIN_G &&
      share(x.totals) >= TOP_PROTEIN_SHARE &&
      (!best || share(x.totals) > share(best.totals))
        ? x
        : best,
    undefined,
  );
}

/** Without `remaining`: no cap, no `left`, the input order. `goal` unknown = maintain. */
function rank<T>(
  items: readonly T[],
  remaining: IdeaRemaining | undefined,
  totalsOf: (item: T) => Nutrients | null,
  goal?: Goal | null,
): Ranked<T>[] {
  const { rest, leftOf } = restOf(remaining);
  const limit = remaining ? ideaKcalLimit(rest.kcal) : Infinity;

  const kept = items
    .map((item) => {
      const totals = totalsOf(item);
      // Epsilon: 400 × 1.15 is 459.99999999999994 in floats.
      if (!totals || totals.kcal - limit > 1e-6) return null;
      const left = leftOf(totals);
      return {
        ...item,
        totals,
        ...(remaining && { left }),
        topProtein: false,
        d: remaining ? penalty(totals, rest, goal) : 0,
        near: remaining ? Math.abs(left.kcal) : 0,
      };
    })
    .filter((x) => x !== null)
    .sort((a, b) => a.d - b.d || a.near - b.near);

  const top = topProteinOf(kept);
  if (top) top.topProtein = true;
  for (const x of kept) {
    delete (x as { d?: number }).d;
    delete (x as { near?: number }).near;
  }
  return kept as Ranked<T>[];
}

const MAX_SERVINGS = 6;

/** The model's fridge index → `fridgeItemId`, else a match by name, else `missing` (ADR-0055 §5). 0 g: neither. */
function resolveIngredient(
  ing: MealIdeaIngredient,
  index: number | null,
  fridge: readonly FridgeItem[],
): MealIdeaIngredient {
  if (!(ing.grams > 0) || isStaple(ing.name)) return ing;
  const item =
    (index !== null && Number.isInteger(index) ? fridge[index] : undefined) ??
    matchIngredient(ing, fridge)?.item;
  return item ? { ...ing, fridgeItemId: item.id } : { ...ing, missing: true };
}

/**
 * Model ideas recalculated per serving, filtered and sorted by penalty against what is left
 * (ADR-0054 §2a), then fewer `missing` first (ADR-0055 §5). `fridge`: the list sent in <fridge>,
 * in the same order; without it there is one serving and no fridge marks. The first `named` idea
 * not in `exclude` skips all that and goes first, its portion fitted to what is left (ADR-0069 §2).
 */
export function rankIdeas(
  ideas: readonly MealIdeaModel[],
  remaining: IdeaRemaining | undefined,
  fridge?: readonly FridgeItem[],
  goal?: Goal | null,
  exclude: readonly string[] = [],
): MealIdea[] {
  const resolved = ideas.map(({ name, steps, servings, ingredients }) => ({
    name,
    steps,
    servings: fridge
      ? Math.min(MAX_SERVINGS, Math.max(1, Math.round(servings ?? 1) || 1))
      : 1,
    ingredients: ingredients.map(({ fridge: index, ...ing }) =>
      fridge ? resolveIngredient(ing, index, fridge) : ing,
    ),
  }));
  const perServing = (i: (typeof resolved)[number]) => {
    const t = ideaTotals(i);
    return t && fromPer100(t, 100 / i.servings);
  };
  const missing = (i: MealIdea) =>
    i.ingredients.filter((x) => x.missing).length;

  const key = (name: string) => name.trim().toLowerCase();
  const at = ideas.findIndex((i) => i.named === true);
  const isNamed =
    at >= 0 && !exclude.some((x) => key(x) === key(ideas[at]!.name));
  const named = isNamed ? resolved[at]! : undefined;
  const others = rank(
    named ? resolved.filter((_, i) => i !== at) : resolved,
    remaining,
    perServing,
    goal,
  ).sort((a, b) => missing(a) - missing(b));

  const usual = named && perServing(named);
  if (!named || !usual) return others; // no totals: dropped (AC-D.2)
  const N = usual.kcal;
  const R = remaining && Math.max(0, remaining.kcal);
  const L = R === undefined ? Infinity : R * KCAL_TOLERANCE; // no 900 cap (AC-B.7)
  const scaled = R !== undefined && N - L > 1e-6 && L >= 0.5 * N;
  let dish = named;
  if (scaled) {
    const f = R / N;
    dish = {
      ...named,
      ingredients: named.ingredients.map((x) => ({
        ...x,
        grams: x.grams > 0 ? Math.max(1, Math.round(x.grams * f)) : x.grams,
      })),
    };
  }
  const totals = scaled ? perServing(dish)! : usual;
  const overKcal =
    R !== undefined && !scaled && N - L > 1e-6 ? Math.round(N - R) : null;
  return [
    {
      ...dish,
      totals,
      ...(remaining && { left: restOf(remaining).leftOf(totals) }),
      topProtein: false,
      named: { usualKcal: N, scaled, overKcal },
    },
    ...others,
  ];
}

/** "From your dishes" (AC-C.10): the same filter and order over saved totals. */
export const rankOwn = <T extends { totals: Nutrients }>(
  items: readonly T[],
  remaining: IdeaRemaining,
  goal?: Goal | null,
) => rank(items, remaining, (i) => i.totals, goal);
