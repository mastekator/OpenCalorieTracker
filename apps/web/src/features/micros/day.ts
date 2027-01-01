import {
  dayMicros,
  dayMicrosTotal,
  daySupplementTotals,
  MICRO_COVERAGE_FULL,
  MICRO_COVERAGE_PARTIAL,
  microReference,
  microSign,
  percentShown,
  type DoseWithComposition,
  type Meal,
  type MicroKey,
  type Micros,
  type Sex,
} from '@oct/shared';
import { microShare } from './share';

export type MicrosProfile = {
  sex: Sex | null;
  birthDate: string | null;
};

/** The day's dishes with their meal and place in it, for the totals and «Top sources». */
export const dishesOf = (meals: readonly Meal[]) =>
  meals.flatMap((meal) =>
    meal.items.map((item, at) => ({ ...item, meal, at })),
  );

/**
 * The day's drinks: their kcal lower the coverage as they add to the day's total (OCT-890); a scanned
 * drink's micros count like a dish's (ADR-0064 §4).
 */
export type MicrosDrink = {
  kcal: number;
  micros?: Micros | null;
  deleted?: boolean;
};

/**
 * Totals over the local meals (unsent included), so it works offline (ADR-0053 §5),
 * plus the day's supplement marks (ADR-0060 §5): the line and the sheet count the day alike.
 */
export function microsDay<D extends MicrosDrink = MicrosDrink>(
  meals: readonly Meal[],
  profile: MicrosProfile,
  date: string,
  allDrinks: readonly D[] = [],
  doses: readonly DoseWithComposition[] = [],
) {
  const dishes = dishesOf(meals);
  const drinks = allDrinks.filter((d) => !d.deleted);
  const day = dayMicros([...dishes, ...drinks]);
  const refOf = (key: MicroKey) =>
    microReference(key, profile.sex, profile.birthDate, date);
  const supps = daySupplementTotals(doses);
  const totals = dayMicrosTotal(day, supps);
  // Any mark with a composition: the day counts supplements (E-6).
  const withSupps = doses.some((d) => !d.deleted && d.composition?.length);
  /** % of the reference from food plus supplements; supplements alone at the reference show it on low coverage. */
  const shareOf = (k: MicroKey) => {
    const tot = totals[k];
    if (!tot) return null;
    const ref = refOf(k);
    if (tot.supps === undefined)
      return microShare(tot.total, ref, day.coverage[k]);
    if (!percentShown(day.coverage[k], tot.supps, ref)) return null;
    return tot.total / ref;
  };
  const isEst = (k: MicroKey) => day.estimated.includes(k);
  /** The sign before the day's sum; no coverage means a 0 kcal day: nothing is missing. */
  const signOf = (k: MicroKey) =>
    microSign(k, isEst(k), (day.coverage[k] ?? 1) < MICRO_COVERAGE_FULL);
  /** Nothing known, or a sum shown as 0 on low coverage: «no data», not «≥ 0» (OCT-1228 §1). */
  const noData = (k: MicroKey) =>
    !totals[k] ||
    (totals[k].total < 0.05 && (day.coverage[k] ?? 1) < MICRO_COVERAGE_PARTIAL);
  return {
    dishes,
    drinks,
    day,
    refOf,
    supps,
    totals,
    withSupps,
    empty: meals.length === 0 && !withSupps,
    shareOf,
    isEst,
    signOf,
    noData,
  };
}
