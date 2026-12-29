import { describe, expect, it } from 'vitest';
import { periodDays, summarize, sumDay } from '../diary/summarize.js';
import type { MealType } from '../meals.js';
import {
  buildReport,
  isLowIntake,
  type ReportInput,
  type ReportMeal,
} from './report.js';
import { reviewTextSchema } from './review.js';

const NORM = { kcal: 2000, proteinG: 100, fatG: 70, carbsG: 250 };

interface Opts {
  type?: MealType;
  /** Local 'HH:MM'. */
  time?: string;
  tz?: number;
  items?: { name: string; grams: number | null; kcal: number }[];
  proteinG?: number;
  fatG?: number;
  carbsG?: number;
}

const meal = (localDate: string, kcal: number, o: Opts = {}): ReportMeal => {
  const tz = o.tz ?? 0;
  const local = Date.parse(`${localDate}T${o.time ?? '12:00'}:00Z`);
  return {
    localDate,
    eatenAt: new Date(local - tz * 60_000).toISOString(),
    tzOffsetMin: tz,
    mealType: o.type ?? 'lunch',
    kcal,
    proteinG: o.proteinG ?? 0,
    fatG: o.fatG ?? 0,
    carbsG: o.carbsG ?? 0,
    items: o.items ?? [{ name: 'Dish', grams: null, kcal }],
  };
};

const report = (input: Partial<ReportInput>) =>
  buildReport({
    from: '2026-11-02',
    to: '2026-11-08',
    today: '2026-11-08',
    meals: [],
    drinks: [],
    weighings: [],
    norm: NORM,
    plan: null,
    profileUpdatedOn: null,
    ...input,
  });

describe('buildReport: calendar (AC-2.10, E-2.1)', () => {
  it('colors a day by ±10 % of the norm, both edges inclusive', () => {
    const r = report({
      meals: [
        meal('2026-11-02', 2200),
        meal('2026-11-03', 2201),
        meal('2026-11-04', 1800),
        meal('2026-11-05', 1799),
      ],
    });
    expect(r.days.map((d) => d.state)).toEqual([
      'in',
      'above',
      'in',
      'below',
      'none',
      'none',
      'none',
    ]);
    expect(r.v).toBe(2);
    expect(r.weight).toBeNull();
  });

  it('leaves out the days after today and the meals on them', () => {
    const r = report({
      today: '2026-11-04',
      meals: [meal('2026-11-04', 500), meal('2026-11-05', 900)],
    });
    expect(r.days.map((d) => d.date)).toEqual([
      '2026-11-02',
      '2026-11-03',
      '2026-11-04',
    ]);
    expect(r.summary.eaten.kcal).toBe(500);
    expect(r.dishes.frequent[0]!.times).toBe(1);
  });

  it('shows only has / none without a norm and compares nothing (E-2.1)', () => {
    const r = report({
      norm: null,
      meals: [
        meal('2026-11-02', 3000),
        meal('2026-11-03', 3000),
        meal('2026-11-04', 3000),
      ],
    });
    expect(r.days.slice(0, 4).map((d) => d.state)).toEqual([
      'has',
      'has',
      'has',
      'none',
    ]);
    expect(r.streaks).toEqual([]);
    expect(r.weekdays).toEqual([]);
    expect(r.summary.budget).toBeNull();
    expect(r.macros.normShares).toBeNull();
  });
});

describe('buildReport: day totals (AC-2.8)', () => {
  it('gives each day exactly the sumDay of its diary meals', () => {
    const meals = [
      meal('2026-11-02', 412.3, { proteinG: 10.05, fatG: 9.9, carbsG: 20.1 }),
      meal('2026-11-02', 2.2, { proteinG: 0.1, fatG: 0.1, carbsG: 0.7 }),
      meal('2026-11-04', 1999.9, { proteinG: 88.8, fatG: 66.6, carbsG: 222.2 }),
    ];
    const r = report({ meals });
    for (const day of r.days) {
      const of = meals.filter((m) => m.localDate === day.date);
      const { kcal, proteinG, fatG, carbsG } = day;
      expect({ kcal, proteinG, fatG, carbsG }).toEqual(sumDay(of));
      expect(day.meals).toBe(of.length);
    }
    expect(r.summary.daysWithMeals).toBe(2);
  });
});

describe('buildReport: drinks (ADR-0086)', () => {
  const drink = (date: string, kcal: number) => ({
    date,
    kcal,
    proteinG: 3,
    fatG: 2,
    carbsG: 10,
  });
  const meals = [
    meal('2026-11-02', 1000, { type: 'breakfast' }),
    meal('2026-11-02', 1100),
    meal('2026-11-03', 1700, { type: 'dinner' }),
  ];
  const drinks = [
    drink('2026-11-02', 150),
    drink('2026-11-02', 60),
    drink('2026-11-03', 100),
    drink('2026-11-04', 300),
  ];

  it('has the days and the average of the Week screen', () => {
    const r = report({ meals, drinks });
    const days = periodDays(meals, '2026-11-02', '2026-11-08', drinks);
    expect(r.days).toEqual(days.map((d) => expect.objectContaining(d)));
    expect(r.summary).toEqual(summarize(days, NORM, '2026-11-08'));
    expect(r.summary.average).toEqual({
      kcal: 2055,
      proteinG: 4.5,
      fatG: 3,
      carbsG: 15,
    });
  });

  it('drinks take a day over an edge of the norm', () => {
    const states = (r: ReturnType<typeof report>) =>
      r.days.slice(0, 2).map((d) => d.state);
    expect(states(report({ meals }))).toEqual(['in', 'below']);
    expect(states(report({ meals, drinks }))).toEqual(['above', 'in']);
  });

  it('a day with drinks only has kcal, no meals and no mark, and is not in the average', () => {
    const r = report({ meals, drinks });
    expect(r.days[2]).toMatchObject({ kcal: 300, meals: 0, state: 'none' });
    expect(r.summary.daysWithMeals).toBe(2);
    const only = report({ drinks });
    expect(only.summary.average).toBeNull();
    expect(only.mealTimes.drinks).toBeNull();
  });

  it('the meal types and the drinks add up to the average; hours and dishes are food only', () => {
    const r = report({ meals, drinks });
    const { byType, drinks: rest } = r.mealTimes;
    expect(rest).toBe(155);
    expect(
      Object.values(byType).reduce<number>((a, v) => a + (v ?? 0), rest!),
    ).toBeCloseTo(r.summary.average!.kcal);
    const food = report({ meals });
    expect(food.mealTimes.drinks).toBeNull();
    expect({ ...r.mealTimes, drinks: null }).toEqual(food.mealTimes);
    expect(r.dishes).toEqual(food.dishes);
  });

  it('has no drinks row when they average to 0 kcal: one 2 kcal coffee', () => {
    const week = Array.from({ length: 7 }, (_, i) =>
      meal(`2026-11-0${i + 2}`, 2000),
    );
    const of = (kcal: number) =>
      report({ meals: week, drinks: [drink('2026-11-02', kcal)] });
    expect(of(2).mealTimes.drinks).toBeNull();
    expect(of(2).days[0]!.kcal).toBe(2002);
    expect(of(4).mealTimes.drinks).toBeCloseTo(4 / 7);
  });
});

describe('buildReport: streaks and weekdays (AC-2.11)', () => {
  it('finds runs of ≥ 2 days in one state, not counting no-data days', () => {
    const r = report({
      meals: [
        meal('2026-11-02', 2500),
        meal('2026-11-03', 2500),
        meal('2026-11-04', 2000),
        meal('2026-11-05', 1000),
        meal('2026-11-08', 2000),
      ],
    });
    expect(r.streaks).toEqual([
      { state: 'above', from: '2026-11-02', to: '2026-11-03', days: 2 },
    ]);
  });

  it('reports a weekday off the norm on 3 of 4 or on all of ≥ 2', () => {
    // Saturdays 7, 14, 21, 28; Mondays 2, 9, 16, 23.
    const r = report({
      from: '2026-11-01',
      to: '2026-11-28',
      today: '2026-12-03',
      meals: [
        ...['07', '14', '21'].map((d) => meal(`2026-11-${d}`, 2600)),
        meal('2026-11-28', 2000),
        ...['02', '09'].map((d) => meal(`2026-11-${d}`, 1000)),
      ],
    });
    expect(r.weekdays).toEqual([{ weekday: 6, state: 'above', k: 3, n: 4 }]);
    const two = report({
      from: '2026-11-02',
      to: '2026-11-15',
      today: '2026-11-15',
      meals: [meal('2026-11-07', 2600), meal('2026-11-14', 2600)],
    });
    expect(two.weekdays).toEqual([{ weekday: 6, state: 'above', k: 2, n: 2 }]);
  });
});

describe('buildReport: macros (AC-2.3)', () => {
  // Norm shares are a third each.
  const norm = { kcal: 1350, proteinG: 112.5, fatG: 50, carbsG: 112.5 };

  it("gives the shares of the macros' kcal", () => {
    // Protein 540 / 1350 kcal = 1.2 × ⅓, carbs 360 / 1350 = 0.8 × ⅓.
    const r = report({
      norm,
      meals: [
        meal('2026-11-02', 1350, { proteinG: 135, fatG: 50, carbsG: 90 }),
      ],
    });
    expect(r.macros.shares!.proteinG).toBeCloseTo(0.4, 10);
    expect(r.macros.normShares!.fatG).toBeCloseTo(1 / 3, 10);
    expect(r.summary.average!.proteinG).toBe(135);
  });
});

describe('buildReport: dishes (AC-2.5, E-2.4)', () => {
  const dish = (name: string, kcal: number, grams: number | null = null) => ({
    name,
    grams,
    kcal,
  });

  it('groups by name, picks the favorite and the most-calorie repeated dishes', () => {
    const r = report({
      meals: [
        meal('2026-11-02', 0, {
          items: [dish('Pasta', 600, 200), dish('Tea', 10)],
        }),
        meal('2026-11-03', 0, {
          items: [dish(' pasta ', 300, 100), dish('Tea', 10)],
        }),
        meal('2026-11-04', 0, { items: [dish('PASTA', 500), dish('Tea', 10)] }),
        meal('2026-11-05', 0, {
          items: [dish('Pasta', 400, 100), dish('Tea', 10)],
        }),
        meal('2026-11-05', 0, {
          items: [dish('Cake', 800), dish('Cake', 700)],
        }),
        meal('2026-11-06', 0, {
          items: [dish('Cake', 900), dish('Soup', 200)],
        }),
        meal('2026-11-06', 0, {
          items: [dish('Cake', 900), dish('Soup', 200)],
        }),
      ],
    });
    const pasta = r.dishes.frequent.find((d) => d.name === 'Pasta')!;
    expect(pasta).toEqual({
      name: 'Pasta',
      times: 4,
      kcalPerServing: 450,
      totalKcal: 1800,
      density: (1300 / 400) * 100,
      days: ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05'],
    });
    expect(
      r.dishes.frequent.find((d) => d.name === 'Soup')!.density,
    ).toBeNull();
    // Cake and Tea and Pasta are all 4 times: the favorite has the largest sum.
    expect(r.dishes.favorite!.name).toBe('Cake');
    expect(r.dishes.topKcal.map((d) => d.name)).toEqual([
      'Cake',
      'Pasta',
      'Soup',
    ]);
  });

  it('keeps the frequent list to 10 dishes', () => {
    const items = Array.from({ length: 12 }, (_, i) => dish(`Dish ${i}`, 100));
    expect(
      report({ meals: [meal('2026-11-02', 1200, { items })] }).dishes.frequent,
    ).toHaveLength(10);
  });

  it('shows only frequent dishes with fewer than 2 repeated ones (E-2.4)', () => {
    const r = report({
      meals: ['02', '03', '04'].map((d) =>
        meal(`2026-11-${d}`, 0, {
          items: [dish('Oats', 300), dish(`Once ${d}`, 100)],
        }),
      ),
    });
    expect(r.dishes.frequent).toHaveLength(4);
    expect(r.dishes.favorite).toBeNull();
    expect(r.dishes.topKcal).toEqual([]);
  });
});

describe('buildReport: meal times (AC-2.6)', () => {
  it('averages kcal per meal type over all days with meals, finds the peak and late meals by local time', () => {
    const tz = 180;
    const meals = [
      meal('2026-11-02', 400, { type: 'breakfast', time: '08:00', tz }),
      meal('2026-11-03', 600, { type: 'breakfast', time: '09:30', tz }),
      meal('2026-11-03', 900, { type: 'dinner', time: '19:10', tz }),
      meal('2026-11-03', 100, { type: 'dinner', time: '19:40', tz }),
      meal('2026-11-04', 300, { type: 'snack', time: '03:59', tz }),
      meal('2026-11-04', 250, { type: 'snack', time: '04:00', tz }),
    ];
    const r = report({ meals });
    // OCT-918: each type is divided by the 3 days with meals, not by its own days.
    expect(r.mealTimes.byType).toEqual({
      breakfast: 1000 / 3,
      lunch: null,
      dinner: 1000 / 3,
      snack: 550 / 3,
    });
    const sum = Object.values(r.mealTimes.byType).reduce<number>(
      (a, v) => a + (v ?? 0),
      0,
    );
    expect(sum).toBeCloseTo(r.summary.average!.kcal);
    expect(r.mealTimes.peakHour).toBe(19);
    expect(r.mealTimes.late).toEqual({ meals: 1, kcal: 300 });
    // Only aggregates leave: no meal's time is in the report.
    const json = JSON.stringify(r);
    expect(json).not.toContain('eatenAt');
    for (const m of meals) expect(json).not.toContain(m.eatenAt.slice(0, 16));
  });

  it('has no peak hour without meals', () => {
    expect(report({}).mealTimes.peakHour).toBeNull();
  });
});

describe('buildReport: normChanged (AC-2.9)', () => {
  it('is set when the profile changed on or after the period start', () => {
    expect(report({ profileUpdatedOn: '2026-11-01' }).normChanged).toBe(false);
    expect(report({ profileUpdatedOn: '2026-11-02' }).normChanged).toBe(true);
    expect(report({ profileUpdatedOn: '2026-11-05' }).normChanged).toBe(true);
    expect(report({ profileUpdatedOn: null }).normChanged).toBe(false);
  });
});

describe('reviewTextSchema', () => {
  const lines = (n: number) => Array.from({ length: n }, (_, i) => `Line ${i}`);
  const ok = (happened: number, toTry: number, weight: string | null = null) =>
    reviewTextSchema.safeParse({
      happened: lines(happened),
      weight,
      toTry: lines(toTry),
    }).success;

  it('takes 3–6 happened and 2–5 to-try lines, weight text or null', () => {
    expect(ok(3, 2)).toBe(true);
    expect(ok(6, 5, 'Weight went down')).toBe(true);
    expect(ok(2, 2)).toBe(false);
    expect(ok(7, 2)).toBe(false);
    expect(ok(3, 1)).toBe(false);
    expect(ok(3, 6)).toBe(false);
    expect(ok(3, 2, '')).toBe(false);
  });
});

describe('isLowIntake (AC-3.5)', () => {
  const avg = (kcal: number) => ({ ...NORM, kcal });
  it.each([
    ['female', 1199, true],
    ['female', 1200, false],
    ['male', 1499, true],
    ['male', 1500, false],
    [null, 1499, true],
    [null, 1500, false],
  ] as const)('%s, %d kcal: %s', (sex, kcal, low) =>
    expect(isLowIntake(avg(kcal), sex)).toBe(low),
  );
  it('no days with meals is not low', () =>
    expect(isLowIntake(null, 'female')).toBe(false));
});

describe('lowIntake counts the finished days only (OCT-1494)', () => {
  const week = (kcal: number, today: number | null) => [
    ...[2, 3, 4, 5, 6, 7].map((d) => meal(`2026-11-0${d}`, kcal)),
    ...(today === null ? [] : [meal('2026-11-08', today)]),
  ];
  it.each([
    ['nothing today', 1650, null, false],
    ['only a breakfast today', 1650, 200, false],
    ['low, nothing today', 1400, null, true],
    ['low, a breakfast today', 1400, 200, true],
    ['low, a feast today', 1400, 4000, true],
  ])('%s', (_, kcal, today, low) =>
    expect(report({ meals: week(kcal, today) }).lowIntake).toBe(low),
  );

  it('the shown average keeps today', () => {
    const kcal = (today: number, usual: number) =>
      Math.round(report({ meals: week(usual, today) }).summary.average!.kcal);
    expect(kcal(200, 1650)).toBe(1443);
    expect(kcal(4000, 1400)).toBe(1771);
  });

  it('no finished day with meals is not low', () =>
    expect(report({ meals: [meal('2026-11-08', 200)] }).lowIntake).toBe(false));

  it('a past period counts all its days', () =>
    expect(
      report({ today: '2026-11-09', meals: week(1650, 200) }).lowIntake,
    ).toBe(true));

  it('uses the floor of the sex with "Activity" and "Profile" off', () => {
    const low = (sex: 'male' | 'female') =>
      report({
        meals: week(1300, 200),
        profile: false,
        activity: null,
        person: {
          sex,
          age: null,
          heightCm: null,
          weightKg: null,
          activity: null,
        },
      }).lowIntake;
    expect(low('female')).toBe(false);
    expect(low('male')).toBe(true);
  });
});

describe('the diary against the weight and meal gaps count the finished days only (OCT-1498)', () => {
  const dates = [2, 3, 4, 5, 6, 7].map((d) => `2026-11-0${d}`);
  const TODAY = '2026-11-08';
  const breakfast = meal(TODAY, 200, { type: 'breakfast' });
  /** Lunch every finished day, dinner on the first `dinners` of them; `kcal` a day. */
  const week = (kcal: number, dinners = 3) =>
    dates.flatMap((d, i) =>
      i < dinners
        ? [meal(d, kcal / 2), meal(d, kcal / 2, { type: 'dinner' })]
        : [meal(d, kcal)],
    );
  // The weight stands.
  const weighings = [...dates, TODAY].map((date) => ({ date, weightKg: 80 }));
  const run = (meals: ReportMeal[], input: Partial<ReportInput> = {}) =>
    report({ meals, weighings, ...input });
  const mealGaps = (r: ReturnType<typeof report>) =>
    r.findings.filter((f) => f.id.startsWith('gap.meal.'));

  it.each([
    // −0.39 kg expected; with the breakfast it would be −0.62, over the 0.5 kg threshold.
    ['dinner on half of the days, no miss', 1500, 3, false, []],
    ['a miss and a dinner gap', 1000, 2, true, ['gap.meal.dinner']],
  ])(
    'a breakfast today changes nothing: %s',
    (_, kcal, dinners, miss, gaps) => {
      const before = run(week(kcal, dinners));
      const after = run([...week(kcal, dinners), breakfast]);
      expect(before.weight!.diary!.expectedKg).toBeCloseTo(
        ((kcal - 2000) * 6) / 7700,
      );
      expect(before.weight!.diary!.missedKcalPerDay !== null).toBe(miss);
      expect(mealGaps(before).map((f) => f.id)).toEqual(gaps);
      expect(after.weight).toEqual(before.weight);
      expect(mealGaps(after)).toEqual(mealGaps(before));
      // What describes the period keeps today.
      expect(after.summary.daysWithMeals).toBe(7);
    },
  );

  it('a meal logged today only is not a gap', () =>
    expect(
      mealGaps(run([...week(2000, 0), meal(TODAY, 300, { type: 'snack' })])),
    ).toEqual([]));

  it('today does not decide whether half of the days are logged (E-2.3)', () => {
    const three = dates.slice(0, 3).map((d) => meal(d, 2000));
    expect(run(three).weight!.diary).not.toBeNull();
    const two = [...three.slice(0, 2), meal(TODAY, 2000)];
    expect(run(two).weight!.diary).toBeNull();
  });

  it('no finished day with meals: no diary and no gaps', () => {
    const r = run([breakfast]);
    expect(r.weight!.few).toBe(false);
    expect(r.weight!.diary).toBeNull();
    expect(mealGaps(r)).toEqual([]);
    // The first day of the period is today: no finished days at all.
    const first = run([breakfast], {
      from: TODAY,
    });
    expect(first.weight?.diary ?? null).toBeNull();
    expect(mealGaps(first)).toEqual([]);
  });

  it('yesterday and a past period count all their days', () => {
    const r = run([...week(1500), breakfast], { today: '2026-11-09' });
    expect(r.weight!.diary!.expectedKg).toBeCloseTo((-500 * 6 - 1800) / 7700);
    expect(r.weight!.diary!.missedKcalPerDay).not.toBeNull();
    expect(mealGaps(r)).toMatchObject([
      { id: 'gap.meal.breakfast', values: { k: 1, n: 7 } },
      { id: 'gap.meal.dinner', values: { k: 3, n: 7 } },
    ]);
  });
});
