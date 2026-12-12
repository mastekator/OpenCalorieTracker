import {
  BASE_MAX_DIFF,
  MICRO_MAX_100,
  scaleMicros,
  type BaseHint,
  type Locale,
  type Micros,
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

/** At most this many kcal per 100 g from the model still agrees with a 0 kcal food (salt, water). */
const ZERO_KCAL_MAX = 5;

/**
 * The model's kcal per 100 g agrees with the built-in food's (ADR-0063 §2): within `BASE_MAX_DIFF`,
 * or near 0 for a 0 kcal food.
 */
export function baseReliable(kcal100: number, foodKcal100: number) {
  if (!Number.isFinite(kcal100) || kcal100 < 0) return false;
  return foodKcal100 > 0
    ? Math.abs(kcal100 - foodKcal100) / foodKcal100 <= BASE_MAX_DIFF
    : kcal100 <= ZERO_KCAL_MAX;
}

/**
 * Micronutrients for `grams` of an ingredient the model read (ADR-0063 §2): the built-in food's
 * when `food` matches one and the kcal agree, the model's fiber for what the food lacks. Fiber above
 * the per-100 cap (heavier than the ingredient) is dropped. Kcal and macros are never touched.
 */
export function aiMicros(
  row: {
    food: string | null;
    fiber100: number | null;
    kcal100: number;
    grams: number;
    unit?: 'g' | 'ml';
  },
  index: IndexedFood[],
): Micros | undefined {
  if (!(row.grams > 0)) return undefined;
  const food = row.food && matchFood(index, row.food, row.unit ?? 'g');
  const per100: Micros =
    food && baseReliable(row.kcal100, food.kcal) ? { ...food.micros } : {};
  const f = row.fiber100;
  if (
    per100.fiberG === undefined &&
    f !== null &&
    f >= 0 &&
    f <= MICRO_MAX_100.fiberG
  )
    per100.fiberG = f;
  return scaleMicros(per100, (v) => (v * row.grams) / 100);
}
