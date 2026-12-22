import {
  BASE_MAX_DIFF,
  MICRO_MAX_100,
  scaleMicros,
  type BaseHint,
  type Locale,
  type Micros,
  type PackageDish,
  type RecognizedDish,
} from '@oct/shared';
import {
  baseReliable,
  matchFood,
  matchIngredient,
  type IndexedFood,
} from '../foods/search.js';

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

/**
 * Micronutrients of the plain foods and drinks of a photo answer (ADR-0074 §3): the built-in food's
 * for the dish's own grams, marked `photo`; a key the food lacks stays unknown. `dishes` and `model`
 * are as in `withBase`. A package never gets an estimate; kcal, macros and grams never change.
 */
export function photoMicros<
  D extends RecognizedDish &
    Partial<Pick<PackageDish, 'barcode' | 'label' | 'printed' | 'micros'>>,
>(
  dishes: D[],
  model: RecognizedDish[],
  index: IndexedFood[],
): (D & { micros?: Micros })[] {
  return dishes.map((dish, i) => {
    const named = model[i]?.food;
    if (!named || !(dish.grams > 0)) return dish;
    if (dish.barcode || dish.label || dish.printed || dish.micros) return dish;
    const food = matchIngredient(
      index,
      named,
      (dish.kcal / dish.grams) * 100,
      dish.unit === 'ml' ? 'ml' : 'g',
    );
    const micros = scaleMicros(food?.micros, (v) => (v * dish.grams) / 100);
    return micros ? { ...dish, micros: { ...micros, photo: {} } } : dish;
  });
}
