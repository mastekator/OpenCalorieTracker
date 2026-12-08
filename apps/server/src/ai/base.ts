import {
  BASE_MAX_DIFF,
  type BaseHint,
  type Locale,
  type RecognizedDish,
} from '@oct/shared';
import { matchFood, type IndexedFood } from '../foods/search.js';

/**
 * Adds the `base` hint (ADR-0056 §3) to the dishes whose model `food` names a built-in food.
 * `dishes` are the answer after applyEdible, `model` the same dishes before it, still with `food`.
 * Runs on every request, after the cache; the dish's own numbers are never changed.
 */
export function withBase<D extends RecognizedDish>(
  dishes: D[],
  model: RecognizedDish[],
  index: IndexedFood[],
  locale: Locale,
): D[] {
  return dishes.map((dish, i) => {
    const named = model[i]?.food;
    const food =
      named && matchFood(index, named, dish.unit === 'ml' ? 'ml' : 'g');
    if (!food) return dish;
    const kcal100 = (dish.kcal / dish.grams) * 100;
    const base: BaseHint = {
      foodId: food.id,
      name: food.names[locale],
      kcal100: food.kcal,
      protein100: food.protein,
      fat100: food.fat,
      carbs100: food.carbs,
      ...(food.micros && { micros100: food.micros }),
      // Measured from the food's value; a dish without grams or kcal (NaN) or a 0 kcal food is never auto.
      auto:
        dish.kcal > 0 &&
        food.kcal > 0 &&
        Math.abs(kcal100 - food.kcal) / food.kcal <= BASE_MAX_DIFF,
    };
    return { ...dish, base };
  });
}
