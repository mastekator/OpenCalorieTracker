import {
  dayMicros,
  microReference,
  type Meal,
  type MicroKey,
  type Sex,
} from '@oct/shared';

export type MicrosProfile = {
  sex: Sex | null;
  birthDate: string | null;
};

/** The day's dishes with their meal, for the totals and «Top sources». */
export const dishesOf = (meals: readonly Meal[]) =>
  meals.flatMap((meal) => meal.items.map((item) => ({ ...item, meal })));

/** Totals over the local meals (unsent included), so it works offline (ADR-0053 §5). */
export function microsDay(
  meals: readonly Meal[],
  profile: MicrosProfile,
  date: string,
) {
  const dishes = dishesOf(meals);
  return {
    dishes,
    day: dayMicros(dishes),
    refOf: (key: MicroKey) =>
      microReference(key, profile.sex, profile.birthDate, date),
  };
}
