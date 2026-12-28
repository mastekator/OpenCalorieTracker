import {
  addDays,
  buildReport,
  type ActivityStatus,
  type EnergyDay,
  type Macros,
  type Profile,
  type ReportInput,
  type ReportListItem,
  type ReportDataV2,
  type ReportMeal,
  type ReportPerson,
  type ReportPlan,
  type ReviewTextV2,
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
    drinks = [] as ReportInput['drinks'],
    plan = null as ReportPlan | null,
    weight = true,
    person = null as ReportPerson | null,
    body = true,
    activity = null as ReportInput['activity'],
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
    drinks,
    weighings,
    norm,
    plan,
    profileUpdatedOn: null,
    weight,
    body,
    person,
    activity,
  });

/** OCT-153: last week, 2–8 November. */
export const WEEK = draftOf(
  '2026-11-02',
  [2050, 1890, 2600, 2200, 1720, 2900, 2400],
);

/** The same week with a latte on three days, one more day over the target, and only juice on a Wednesday (ADR-0086). */
export const DRINKS = draftOf(
  '2026-11-02',
  [2050, 1890, null, 2200, 1720, 2900, 2400],
  {
    drinks: (
      [
        ['02', 180],
        ['04', 210],
        ['05', 180],
        ['07', 180],
      ] as const
    ).map(([d, kcal]) => ({
      date: `2026-11-${d}`,
      kcal,
      proteinG: 9,
      fatG: 6,
      carbsG: 22,
    })),
  },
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
  updatedAt: Date.parse('2026-11-09T09:00:00Z'),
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
export const lose = (kgPerWeek: number | null): ReportPlan => ({
  goal: 'lose',
  kgPerWeek,
  targetKg: 73,
});
/** October with weighings at `perWeek` and this plan: the weight card's data and its weighings. */
export const weightMonth = (
  perWeek: number,
  plan: ReportPlan | null,
  jump = false,
  person: ReportPerson | null = null,
) => {
  const weighings = weighingsOf(perWeek, jump);
  return {
    data: draftOf('2026-10-01', KCALS, { weighings, plan, person }),
    weighings,
  };
};

/** A dish eaten `times` times in October: name, times, kcal a serving, grams (null without), meal type. */
export type DishSpec = readonly [
  string,
  number,
  number,
  number | null,
  ReportMeal['mealType'],
];

/**
 * OCT-1102: `weightMonth` with body fat changing `pp` a weigh-in; `fat` is how many of the last
 * weigh-ins have it (all by default). `body: false` is the switch «Body composition» off.
 */
export const fatMonth = (
  perWeek: number,
  plan: ReportPlan | null,
  pp: number,
  { fat = Infinity, body = true } = {},
) => {
  const all = weighingsOf(perWeek);
  const weighings = all.map((w, i) =>
    all.length - i > fat
      ? w
      : { ...w, bodyFatPct: Math.round((27 + pp * i) * 10) / 10 },
  );
  return {
    data: draftOf('2026-10-01', KCALS, { weighings, plan, body }),
    weighings,
  };
};

/** One entry per serving, spread over October 2026 (OCT-153 2.9). */
export const dishMealsOf = (specs: readonly DishSpec[]): ReportMeal[] =>
  specs.flatMap(([name, times, kcal, grams, mealType], s) =>
    Array.from({ length: times }, (_, i) => {
      const localDate = addDays('2026-10-01', (s + i * 3) % 31);
      return {
        localDate,
        eatenAt: `${localDate}T${String(8 + s).padStart(2, '0')}:00:00.000Z`,
        tzOffsetMin: 0,
        mealType,
        kcal,
        proteinG: 0,
        fatG: 0,
        carbsG: 0,
        items: [{ name, grams, kcal }],
      };
    }),
  );

export const dishesOf = (meals: readonly ReportMeal[]) =>
  buildReport({
    from: '2026-10-01',
    to: '2026-10-31',
    today: '2026-11-16',
    meals,
    drinks: [],
    weighings: [],
    norm: NORM,
    plan: null,
    profileUpdatedOn: null,
  }).dishes;

/** 2.9: a month with a favorite, ten frequent dishes and three with the most kcal. */
export const MONTH_DISH_MEALS = dishMealsOf([
  ['Oatmeal with milk', 18, 290, 250, 'breakfast'],
  ['Latte', 16, 60, 250, 'snack'],
  ['Buckwheat with mushrooms', 9, 230, 220, 'lunch'],
  ['Margherita pizza', 4, 820, 330, 'dinner'],
  ['Pasta carbonara', 4, 780, 370, 'dinner'],
  ['Borscht', 3, 240, 500, 'lunch'],
  ['Greek salad', 3, 210, 200, 'lunch'],
  ['Cottage cheese pancakes', 2, 380, 165, 'breakfast'],
  ['Apple', 2, 80, 160, 'snack'],
  ['Canteen lunch', 2, 650, null, 'lunch'],
  ['Caesar salad', 1, 420, 230, 'dinner'],
]);

export const PERSON: ReportPerson = {
  sex: 'male',
  age: 34,
  heightCm: 180,
  weightKg: 82.4,
  activity: 'light',
};

/** October by the verdict of its weight block (OCT-925 §2). */
export const BY_WEIGHT = {
  onPlan: weightMonth(-0.4, lose(0.4), false, PERSON).data,
  slower: weightMonth(-0.2, lose(0.4), true, PERSON).data,
  stalled: weightMonth(0, lose(0.4), false, PERSON).data,
  against: weightMonth(0.4, lose(0.4)).data,
  faster: weightMonth(-0.9, lose(0.4)).data,
  holds: weightMonth(0, { goal: 'maintain', kgPerWeek: 0 }).data,
  noGoal: weightMonth(-0.4, null).data,
  noPace: weightMonth(-0.4, lose(null)).data,
  minor: weightMonth(-0.4, lose(null), false, { ...PERSON, age: 16 }).data,
  few: draftOf('2026-10-01', KCALS, { plan: lose(0.4), person: PERSON }),
  off: draftOf('2026-10-01', KCALS, { weight: false }),
} satisfies Record<string, ReportDataV2>;

const weekWeight = (
  weights: readonly (readonly [string, number])[],
  plan = lose(0.4) as ReportPlan | null,
) => {
  const weighings = weights.map(([date, weightKg]) => ({ date, weightKg }));
  const kcals = [2050, 1890, 2600, 2200, 1720, 2900, 2400];
  return {
    data: draftOf('2026-11-02', kcals, { weighings, plan, person: PERSON }),
    weighings,
  };
};
/** The week of 2–8 November without a weight verdict (ADR-0085). */
export const WEIGHT_GAP = {
  /** Every day but Monday, the one before too old to start from. */
  preliminary: weekWeight([
    ['2026-10-25', 82.6],
    ['2026-11-03', 82.1],
    ['2026-11-04', 81.9],
    ['2026-11-05', 82],
    ['2026-11-06', 81.6],
    ['2026-11-07', 81.5],
    ['2026-11-08', 81.3],
  ]),
  none: weekWeight([]),
  underThree: weekWeight([
    ['2026-11-03', 82.1],
    ['2026-11-08', 81.3],
  ]),
  shortSpan: weekWeight([
    ['2026-11-04', 81.9],
    ['2026-11-06', 81.6],
    ['2026-11-08', 81.3],
  ]),
};

/** Kcal a day before October and in it, and how many days of it are counted. */
const MOVED: Record<ActivityStatus, [number | null, number, number]> = {
  dropped: [400, 310, 26],
  above: [400, 500, 26],
  usual: [400, 390, 26],
  profile_low: [170, 160, 26],
  no_baseline: [null, 310, 26],
  gap: [400, 120, 26],
  few: [400, 310, 3],
};
/** Finished days of active energy around October; Wednesdays are 60 kcal quieter. */
export const energyOf = (level: ActivityStatus, times = 1): EnergyDay[] => {
  const [usual, average, days] = MOVED[level];
  const of = (from: string, n: number, kcal: number) =>
    Array.from({ length: n }, (_, i) => {
      const date = addDays(from, i);
      const wednesday = new Date(date).getUTCDay() === 3;
      return {
        date,
        activeKcal: (wednesday ? kcal - 60 : kcal) * times,
        final: true,
      };
    });
  return [
    ...(usual === null ? [] : of('2026-09-03', 28, usual)),
    ...of('2026-10-01', days, average),
  ];
};

export const MOVER: Profile = {
  sex: 'male',
  birthDate: '1992-01-15',
  heightCm: 180,
  weightKg: 82.4,
  activity: 'light',
  goal: 'lose',
  targetWeightKg: 73,
  deadline: null,
};
/** October with this level of activity (OCT-1339); `perWeek` null: weight is off. */
export const activeMonth = (
  level: ActivityStatus,
  {
    perWeek = null as number | null,
    goal = 'lose' as 'lose' | 'gain',
    times = 1,
  } = {},
) => {
  const weighings = perWeek === null ? [] : weighingsOf(perWeek);
  return draftOf('2026-10-01', KCALS, {
    weighings,
    weight: perWeek !== null,
    plan: { goal, kgPerWeek: 0.4, targetKg: goal === 'lose' ? 73 : 90 },
    activity: {
      energy: energyOf(level, times),
      profile: { ...MOVER, goal },
      norm: { source: 'calculated' },
      weighings,
    },
  });
};
/** The same with activity as the likeliest reason, or behind the others. */
export const activityReason = (
  level: ActivityStatus,
  {
    first = true,
    ...more
  }: Parameters<typeof activeMonth>[1] & {
    first?: boolean;
  } = {},
): ReportDataV2 => {
  const data = activeMonth(level, { perWeek: 0, ...more });
  const block = data.weightBlock;
  if (block.verdict !== 'slower' && block.verdict !== 'against') return data;
  const own = block.reasons.filter((r) => r.id.startsWith('activity_'));
  const others = block.reasons.filter((r) => !own.includes(r));
  return {
    ...data,
    weightBlock: {
      ...block,
      reasons: first ? own : [...others.slice(0, 2), ...own],
    },
  };
};

/** 80 characters of a dish name with a 40-letter word that cannot break at a space. */
export const LONG_DISH =
  'Baked Donaudampfschifffahrtselektrizitaetenhau with mushrooms and sour cream sauce';

/** The AI's text for `BY_WEIGHT.slower`: a worded reason, its own one and the longest names. */
export const REVIEW_V2: ReviewTextV2 = {
  v: 2,
  takeaway:
    'Your weight moves slower than the calories suggest. Some food seems to be missing.',
  weight: {
    items: [
      {
        ref: { finding: 'water' },
        text: `Salty dinners before weigh-ins: ${LONG_DISH}.`,
        step: null,
        likelihood: 'low',
      },
      {
        ref: { days: ['2026-10-10'], dishes: [LONG_DISH] },
        text: `${LONG_DISH} may be bigger than you log.`,
        step: null,
        likelihood: 'medium',
      },
    ],
    step: `For two weeks, weigh ${LONG_DISH} before you log it.`,
  },
  good: [],
  improve: [],
  gaps: [],
};

/** The same with all three parts: items with a step and without, the longest names. */
export const REVIEW_RETRO: ReviewTextV2 = {
  ...REVIEW_V2,
  good: [
    {
      ref: { finding: 'diary.logged' },
      text: 'Entries on 28 of 31 days',
      step: null,
    },
  ],
  improve: [
    {
      ref: { finding: 'days.above' },
      text: 'Saturdays are 600 kcal above the target',
      step: 'Plan Saturday dinner ahead: half of the Margherita pizza.',
    },
    {
      ref: { days: ['2026-10-10'], dishes: [LONG_DISH] },
      text: `${LONG_DISH} takes a third of the day.`,
      step: `Split ${LONG_DISH} in two.`,
    },
  ],
  gaps: [
    {
      ref: { finding: 'gap.empty' },
      text: '3 days without entries: 7, 26 and 27 October',
      step: 'Turn on an evening reminder at 9 pm.',
    },
  ],
};

/** October on target all along: nothing to improve. */
export const EVEN: ReportDataV2 = {
  ...BY_WEIGHT.off,
  findings: BY_WEIGHT.off.findings.filter((f) => f.kind === 'good'),
  takeaway: null,
};
