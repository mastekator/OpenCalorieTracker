import {
  nameKey,
  per100,
  rankOwn,
  recipePortion,
  servingG,
  type Goal,
  type IdeaRemaining,
  type MealType,
  type Nutrients,
  type Recipe,
} from '@oct/shared';
import type { FrequentDish, HistoryDish } from '../../data/DataContext';

/** A dish eaten before, or a serving of a recipe, as «From your dishes» offers it. */
export type OwnDish = { name: string; grams: number; totals: Nutrients } & (
  { dish: HistoryDish } | { recipe: Recipe }
);

/** How many of the diary dishes and of the latest recipes are ranked. */
const CANDIDATES = 10;
/** Shown at most (ADR-0054 §4). */
export const OWN_MAX = 3;

const totalsOf = ({ kcal, proteinG, fatG, carbsG }: Nutrients) => ({
  kcal,
  proteinG,
  fatG,
  carbsG,
});

/** Dishes eaten at `mealType` first, most often there first, ties newest first; the rest keep their order. */
export const forMeal = (
  dishes: readonly FrequentDish[],
  mealType: MealType,
): FrequentDish[] => [
  ...dishes
    .filter((d) => d.byMeal[mealType])
    .sort(
      (a, b) =>
        b.byMeal[mealType]! - a.byMeal[mealType]! ||
        b.eatenAt.localeCompare(a.eatenAt),
    ),
  ...dishes.filter((d) => !d.byMeal[mealType]),
];

/**
 * «From your dishes»: the dishes most eaten at `mealType` and the latest recipes that fit what is
 * left, best first by the §2a penalty (`rankOwn`), at most OWN_MAX. Dishes of other meals only
 * fill up when fewer than OWN_MAX of this meal fit (ADR-0080 §5).
 * `dishes` most eaten first, `recipes` latest first.
 */
export function ownIdeas(
  dishes: readonly FrequentDish[],
  recipes: readonly Recipe[],
  mealType: MealType,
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
  const diary = forMeal(dishes, mealType)
    .filter((d) => !names.has(nameKey(d.name)))
    .map((dish) => ({
      name: dish.name,
      grams: dish.grams,
      totals: totalsOf(dish),
      dish,
    }));
  const fitting = (list: typeof diary) =>
    list.filter((o) => rankOwn([o], remaining, goal).length);
  const ofMeal = diary.filter((o) => o.dish.byMeal[mealType]);
  let picked = ofMeal.slice(0, CANDIDATES);
  if (fitting(picked).length < OWN_MAX) {
    // Dishes of this meal that don't fit take no place from the others.
    picked = fitting(ofMeal);
    if (picked.length < OWN_MAX)
      picked.push(...diary.filter((o) => !o.dish.byMeal[mealType]));
  }
  own.push(...picked.slice(0, CANDIDATES));
  return rankOwn(own, remaining, goal).slice(0, OWN_MAX);
}
