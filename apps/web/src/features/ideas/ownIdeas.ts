import {
  nameKey,
  per100,
  rankOwn,
  recipePortion,
  servingG,
  type Goal,
  type IdeaRemaining,
  type Nutrients,
  type Recipe,
} from '@oct/shared';
import type { HistoryDish } from '../../data/DataContext';

/** A dish eaten before, or a serving of a recipe, as «From your dishes» offers it. */
export type OwnDish = { name: string; grams: number; totals: Nutrients } & (
  { dish: HistoryDish } | { recipe: Recipe }
);

/** How many of the most eaten dishes and the latest recipes are ranked. */
const CANDIDATES = 10;
/** Shown at most (ADR-0054 §4). */
export const OWN_MAX = 3;

const totalsOf = ({ kcal, proteinG, fatG, carbsG }: Nutrients) => ({
  kcal,
  proteinG,
  fatG,
  carbsG,
});

/**
 * «From your dishes»: the most eaten dishes and the latest recipes that fit what is left,
 * best first by the §2a penalty (`rankOwn`), at most OWN_MAX. `dishes` most eaten first, `recipes` latest first.
 */
export function ownIdeas(
  dishes: readonly HistoryDish[],
  recipes: readonly Recipe[],
  remaining: IdeaRemaining,
  goal?: Goal | null,
) {
  const own: OwnDish[] = recipes
    // Offered as «1 serving»: a recipe without servings has none to offer.
    .filter((r) => !r.isDrink && servingG(r) && per100(r).kcal > 0)
    .slice(0, CANDIDATES)
    .map((recipe) => {
      const portion = recipePortion(recipe, servingG(recipe)!);
      return {
        name: recipe.name,
        grams: portion.grams,
        totals: totalsOf(portion),
        recipe,
      };
    });
  // A logged recipe serving is in the diary under the recipe's name: offered once, as the recipe.
  const names = new Set(own.map((r) => nameKey(r.name)));
  for (const dish of dishes
    .filter((d) => !names.has(nameKey(d.name)))
    .slice(0, CANDIDATES))
    own.push({
      name: dish.name,
      grams: dish.grams,
      totals: totalsOf(dish),
      dish,
    });
  return rankOwn(own, remaining, goal).slice(0, OWN_MAX);
}
