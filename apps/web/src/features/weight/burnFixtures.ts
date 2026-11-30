import { addDays, type DayTotals, type Weighing } from '@oct/shared';

/** Test and story data for «Actual expenditure». */
export const BURN_TODAY = '2026-11-22';

/** `n` days ending yesterday, each with `kcal` eaten. */
export const burnDays = (kcal: number, n = 21): DayTotals[] =>
  Array.from({ length: n }, (_, i) => ({
    date: addDays(BURN_TODAY, i - n),
    meals: 2,
    kcal,
    proteinG: 0,
    fatG: 0,
    carbsG: 0,
  }));

/** A weighing every `every` days over `n` days ending yesterday, changing by `perDay`. */
export const burnWeighings = (
  n: number,
  perDay = 0,
  every = 1,
  start = 83.1,
): Weighing[] =>
  Array.from({ length: Math.ceil(n / every) }, (_, i) => ({
    date: addDays(BURN_TODAY, i * every - n),
    weightKg: Math.round((start + perDay * i * every) * 100) / 100,
  }));
