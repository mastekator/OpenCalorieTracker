import {
  addDays,
  buildReport,
  type Macros,
  type ReportListItem,
  type ReportMeal,
  type ReportPlan,
  type Weighing,
} from '@oct/shared';

export const NORM: Macros = {
  kcal: 2100,
  proteinG: 120,
  fatG: 70,
  carbsG: 240,
};

/** Grams per kcal of protein, fat and carbs. */
const RATIOS = [0.045, 0.034, 0.11] as const;

/** A day's kcal split by meal type: share and local time. */
const DAY = [
  ['breakfast', 0.25, '08:30'],
  ['lunch', 0.35, '13:00'],
  ['snack', 0.1, '16:30'],
  ['dinner', 0.3, '19:30'],
] as const;

const meal = (
  localDate: string,
  kcal: number,
  [p, f, c]: readonly number[],
  [mealType, time]: readonly [ReportMeal['mealType'], string],
): ReportMeal => ({
  localDate,
  eatenAt: `${localDate}T${time}:00.000Z`,
  tzOffsetMin: 0,
  mealType,
  kcal,
  proteinG: kcal * p!,
  fatG: kcal * f!,
  carbsG: kcal * c!,
  items: [{ name: 'Oatmeal', grams: 300, kcal }],
});

/**
 * A draft over `from..`: these kcal a day split into four meals, null for a day
 * with no entries; the first day's snack is a late one at 01:30.
 */
export const draftOf = (
  from: string,
  kcals: readonly (number | null)[],
  {
    norm = NORM as Macros | null,
    today = '2026-11-16',
    ratios = RATIOS as readonly number[],
    weighings = [] as readonly Weighing[],
    plan = null as ReportPlan | null,
  } = {},
) =>
  buildReport({
    from,
    to: addDays(from, kcals.length - 1),
    today,
    meals: kcals.flatMap((k, i) =>
      k === null
        ? []
        : DAY.map(([type, share, time]) =>
            meal(addDays(from, i), Math.round(k * share), ratios, [
              type,
              i === 0 && type === 'snack' ? '01:30' : time,
            ]),
          ),
    ),
    weighings,
    norm,
    plan,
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

/** E-2.1: last week without a norm. */
export const NO_NORM = draftOf(
  '2026-11-02',
  [2050, 1890, 2600, 2200, 1720, 2900, 2400],
  { norm: null },
);

/** A week with no entries at all. */
export const EMPTY = draftOf('2026-11-02', Array(7).fill(null));

/** Last week, protein below and fat above the target's share by more than 20 % (2.3). */
export const SKEWED = draftOf(
  '2026-11-02',
  [2050, 1890, 2600, 2200, 1720, 2900, 2400],
  { ratios: [0.03, 0.05, 0.1] },
);

const item = (
  id: number,
  from: string,
  to: string,
  more: Partial<ReportListItem> = {},
): ReportListItem => ({
  id,
  from,
  to,
  createdAt: Date.parse('2026-11-09T09:00:00Z'),
  averageKcal: 2251.4,
  status: 'ready',
  stale: false,
  ...more,
});
/** «My reports» (OCT-153 3.1): writing, stale, plain; id 1 opened on this device. */
export const REPORT_LIST: ReportListItem[] = [
  item(3, '2026-11-01', '2026-11-15', { status: 'pending' }),
  item(2, '2026-10-01', '2026-10-31', { stale: true }),
  item(1, '2026-11-02', '2026-11-08'),
];

/**
 * Weighings every 3 days from 20 Sep to 31 Oct at `perWeek` kg a week from 81.3, ±0.15 kg wobble;
 * `jump` puts +1.2 kg on 5 Oct and skips 8 Oct so only one jump is found.
 */
export const weighingsOf = (perWeek: number, jump = false): Weighing[] =>
  Array.from({ length: 15 }, (_, i) => ({
    date: addDays('2026-09-20', i * 3),
    weightKg:
      Math.round(
        (81.3 +
          (perWeek / 7) * i * 3 +
          (((i * 7) % 3) - 1) * 0.15 +
          (jump && i === 5 ? 1.2 : 0)) *
          10,
      ) / 10,
  })).filter((_, i) => !(jump && i === 6));

const KCALS = OCTOBER.days.map((d) => (d.meals ? d.kcal : null));
export const lose = (kgPerWeek: number): ReportPlan => ({
  goal: 'lose',
  kgPerWeek,
  targetKg: 73,
});
/** October with weighings at `perWeek` and this plan: the weight card's data and its weighings. */
export const weightMonth = (
  perWeek: number,
  plan: ReportPlan | null,
  jump = false,
) => {
  const weighings = weighingsOf(perWeek, jump);
  return {
    data: draftOf('2026-10-01', KCALS, { weighings, plan }),
    weighings,
  };
};
