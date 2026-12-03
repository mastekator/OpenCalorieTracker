import {
  addDays,
  buildReport,
  type Macros,
  type ReportMeal,
} from '@oct/shared';

export const NORM: Macros = {
  kcal: 2100,
  proteinG: 120,
  fatG: 70,
  carbsG: 240,
};

const meal = (localDate: string, kcal: number): ReportMeal => ({
  localDate,
  eatenAt: `${localDate}T12:00:00.000Z`,
  tzOffsetMin: 0,
  mealType: 'lunch',
  kcal,
  proteinG: kcal * 0.045,
  fatG: kcal * 0.034,
  carbsG: kcal * 0.11,
  items: [{ name: 'Oatmeal', grams: 300, kcal }],
});

/** A draft over `from..`: one meal a day of these kcal, null for a day with no entries. */
export const draftOf = (
  from: string,
  kcals: readonly (number | null)[],
  { norm = NORM as Macros | null, today = '2026-11-16' } = {},
) =>
  buildReport({
    from,
    to: addDays(from, kcals.length - 1),
    today,
    meals: kcals.flatMap((k, i) =>
      k === null ? [] : [meal(addDays(from, i), k)],
    ),
    weighings: [],
    norm,
    plan: null,
    profileUpdatedAt: null,
  });

/** OCT-153: last week, 2–8 November. */
export const WEEK = draftOf(
  '2026-11-02',
  [2050, 1890, 2600, 2200, 1720, 2900, 2400],
);

/** October 2026: 28 days with entries, 3 without (OCT-153 2.1). */
export const OCTOBER = draftOf('2026-10-01', [
  2100,
  2050,
  2650,
  2480,
  1980,
  2160,
  null,
  2250,
  2050,
  2900,
  2600,
  1700,
  1750,
  2080,
  2120,
  2000,
  2850,
  2100,
  2050,
  2150,
  2000,
  1990,
  2080,
  2600,
  2900,
  null,
  null,
  2050,
  2140,
  1880,
  2700,
]);

/** This week on Wednesday, 1.5: two days in, the rest still ahead. */
export const THIS_WEEK = draftOf('2026-11-16', [1850, 2380, null], {
  today: '2026-11-18',
});
