import {
  BASE_MAX_DIFF,
  MICRO_MAX_100,
  round1,
  scaleMicros,
  sumMicros,
  type BaseHint,
  type DishIngredient,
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
 * Micronutrients of a composite dish from the ingredients the model named (ADR-0074 §3): their grams
 * are scaled to the dish's, the found ones summed. Undefined when less than half of the kcal is found
 * or the ingredients' kcal are more than 40 % off the dish's.
 */
function ingredientMicros(
  dish: RecognizedDish,
  rows: DishIngredient[],
  index: IndexedFood[],
): Micros | undefined {
  const k = dish.grams / rows.reduce((s, r) => s + r.grams, 0);
  const items = rows.map((r) => {
    const grams = r.grams * k;
    const food =
      r.food && matchIngredient(index, r.food, (r.kcal / r.grams) * 100, 'g');
    return {
      name: r.name.trim().slice(0, 80).trim(),
      grams,
      // Not scaled: only the shares of it count below.
      kcal: r.kcal,
      micros: food
        ? scaleMicros(food.micros, (v) => (v * grams) / 100)
        : undefined,
    };
  });
  const kcal = items.reduce((s, i) => s + i.kcal, 0);
  const found = items.reduce((s, i) => s + (i.micros ? i.kcal : 0), 0);
  // Rounded like the dish's kcal, so exactly 40 % is not lost to float noise.
  if (!(dish.kcal > 0) || !baseReliable(round1(kcal * k), dish.kcal))
    return undefined;
  if (kcal === 0 || found / kcal < 0.5) return undefined;
  const sum: Micros = {
    ...sumMicros(items),
    photo: {
      items: items.map((i) => ({
        name: i.name,
        grams: i.grams,
        known: !!i.micros,
      })),
    },
  };
  // The model's fiber is for the whole dish, so it is not partial.
  if (typeof dish.fiberG === 'number') {
    sum.fiberG = dish.fiberG;
    delete sum.known?.fiberG;
  }
  // A key above the per-100 cap would make the meal impossible to save (OCT-856).
  return scaleMicros(sum, (v, key) =>
    v > (MICRO_MAX_100[key] * dish.grams) / 100 ? undefined : v,
  );
}

/**
 * Micronutrients of the dishes of a photo answer (ADR-0074 §3), marked `photo`: a plain food's or
 * drink's from the built-in food for the dish's own grams, where a key the food lacks stays unknown;
 * otherwise from the ingredients. `dishes` and `model` are as in `withBase`. A package never gets an
 * estimate; kcal, macros and grams never change.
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
    const { food: named, ingredients } = model[i] ?? {};
    if (!(dish.grams > 0)) return dish;
    if (dish.barcode || dish.label || dish.printed || dish.micros) return dish;
    const food =
      named &&
      matchIngredient(
        index,
        named,
        (dish.kcal / dish.grams) * 100,
        dish.unit === 'ml' ? 'ml' : 'g',
      );
    const plain = food
      ? scaleMicros(food.micros, (v) => (v * dish.grams) / 100)
      : undefined;
    if (plain) return { ...dish, micros: { ...plain, photo: {} } };
    const micros =
      ingredients?.length && ingredientMicros(dish, ingredients, index);
    return micros ? { ...dish, micros } : dish;
  });
}
