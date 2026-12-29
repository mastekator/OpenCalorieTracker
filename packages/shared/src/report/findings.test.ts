import { describe, expect, it } from 'vitest';
import { addDays } from '../dates.js';
import type { MealType } from '../meals.js';
import type { Profile } from '../norm/schemas.js';
import { roundMissedKcal, sharesOf, type Finding } from './findings.js';
import {
  buildReport,
  withoutFalsePace,
  type ReportData,
  type ReportDataV1,
  type ReportInput,
  type ReportMeal,
} from './report.js';
import { reviewTextSchema, reviewTextV2Schema } from './review.js';
import { reportPlan, type ReportPlan } from './weight.js';

const NORM = { kcal: 2000, proteinG: 100, fatG: 70, carbsG: 250 };
const FROM = '2026-11-02';

const meal = (
  localDate: string,
  kcal: number,
  o: { type?: MealType; proteinG?: number; time?: string } = {},
): ReportMeal => ({
  localDate,
  eatenAt: `${localDate}T${o.time ?? '12:00'}:00Z`,
  tzOffsetMin: 0,
  mealType: o.type ?? 'lunch',
  kcal,
  proteinG: o.proteinG ?? 0,
  fatG: 0,
  carbsG: 0,
  items: [{ name: 'Dish', grams: null, kcal }],
});

/** One lunch a day from FROM, kcal by day. */
const days = (kcal: number[], o: Parameters<typeof meal>[2] = {}) =>
  kcal.map((k, i) => meal(addDays(FROM, i), k, o));

const report = (input: Partial<ReportInput>) =>
  buildReport({
    from: FROM,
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

const find = (r: { findings: Finding[] }, id: string) =>
  r.findings.find((f) => f.id === id);
const ids = (r: { findings: Finding[] }) => r.findings.map((f) => f.id);

describe('findings: kcal and days against the norm', () => {
  it('is in the norm at ±10 %, both edges inclusive', () => {
    expect(find(report({ meals: days([2200]) }), 'kcal.in')?.kind).toBe('good');
    expect(find(report({ meals: days([1800]) }), 'kcal.in')).toBeTruthy();
    expect(find(report({ meals: days([2201]) }), 'kcal.above')).toMatchObject({
      kind: 'improve',
      values: { eaten: 2201, norm: 2000, diff: 201 },
    });
    expect(find(report({ meals: days([1799]) }), 'kcal.below')).toBeTruthy();
  });

  it('counts days below when they are more than half of the logged days', () => {
    expect(
      find(report({ meals: days([1500, 1500, 2000, 2000]) }), 'days.below'),
    ).toBeUndefined();
    expect(
      find(report({ meals: days([1500, 1500, 1500, 2000]) }), 'days.below'),
    ).toMatchObject({ values: { k: 3, n: 4 } });
  });

  it('E-1.2: low intake keeps "below the norm"', () => {
    const r = report({ meals: days([900, 900, 900]) });
    expect(ids(r)).toEqual(
      expect.arrayContaining(['kcal.below', 'days.below']),
    );
  });

  it('E-1.1: no finding against the norm without one', () => {
    const r = report({
      norm: null,
      meals: days([500, 3000, 3000, 3000], { proteinG: 10 }),
    });
    expect(
      ids(r).filter((id) =>
        /^(kcal|days|macro|streak)\.|^gap\.partial/.test(id),
      ),
    ).toEqual([]);
    expect(ids(r)).toContain('gap.empty');
    expect(r.takeaway).not.toBeNull();
  });
});

describe('findings: macros in grams', () => {
  it('is good within ±10 % of the norm grams, improve outside', () => {
    expect(
      find(report({ meals: days([2000], { proteinG: 110 }) }), 'macro.protein')
        ?.kind,
    ).toBe('good');
    expect(
      find(report({ meals: days([2000], { proteinG: 90 }) }), 'macro.protein')
        ?.kind,
    ).toBe('good');
    expect(
      find(report({ meals: days([2000], { proteinG: 111 }) }), 'macro.protein'),
    ).toMatchObject({ kind: 'improve', values: { eaten: 111, diff: 11 } });
  });

  it('has no share-based skew in v2', () =>
    expect('skewed' in report({}).macros).toBe(false));
});

describe('findings: meals', () => {
  it('shares add up to 100, the remainder to the largest (AC-1.7)', () => {
    const byType = { breakfast: 100, lunch: 100, dinner: 101, snack: null };
    // A snapshot made before ADR-0086 has no `drinks`.
    expect(sharesOf({ byType })).toEqual({
      breakfast: 33,
      lunch: 33,
      dinner: 34,
      snack: 0,
      drinks: 0,
    });
    expect(sharesOf({ byType, drinks: 99 })).toEqual({
      breakfast: 25,
      lunch: 25,
      dinner: 25,
      snack: 0,
      drinks: 25,
    });
    expect(sharesOf(report({}).mealTimes)).toBeNull();
  });

  it('takes the share of a meal from the kcal with drinks (ADR-0086)', () => {
    const lunch = (kcal: number) =>
      report({
        meals: [
          meal(FROM, 500, { type: 'lunch' }),
          meal(FROM, 500, { type: 'dinner' }),
        ],
        drinks: [{ date: FROM, kcal, proteinG: 0, fatG: 0, carbsG: 0 }],
      }).findings.find((f) => f.id === 'meal.lunch.share');
    expect(lunch(0)?.values.share).toBe(50);
    expect(lunch(250)).toBeUndefined();
  });

  it('flags a meal type at 45 % of the kcal or more, with the peak hour', () => {
    const at = (lunch: number) =>
      report({
        meals: [
          meal(FROM, lunch, { type: 'lunch', time: '13:30' }),
          meal(FROM, 100 - lunch, { type: 'dinner', time: '19:00' }),
          meal(FROM, 100, { type: 'breakfast', time: '08:00' }),
        ],
      });
    // 44 of 200 = 22 %; the threshold is checked on the share, so double it.
    expect(find(at(90), 'meal.lunch.share')).toMatchObject({
      values: { share: 45, peak: '08:00' },
    });
    expect(find(at(88), 'meal.lunch.share')).toBeUndefined();
  });

  it('counts late meals', () =>
    expect(
      find(
        report({
          meals: [meal(FROM, 2000), meal(FROM, 300, { time: '01:00' })],
        }),
        'meal.late',
      ),
    ).toMatchObject({ values: { meals: 1, kcal: 300 } }));

  it('skips a 0 kcal late drink and keeps scores sortable (OCT-1080)', () => {
    const tea = meal(FROM, 0, { time: '01:00' });
    expect(
      find(report({ meals: [meal(FROM, 2000), tea] }), 'meal.late'),
    ).toBeUndefined();
    const r = report({ meals: [...days([0, 0, 0, 0, 0, 0, 0]), tea] });
    expect(find(r, 'meal.late')).toBeUndefined();
    const scores = r.findings.map((f) => f.score);
    expect(scores.every(Number.isFinite)).toBe(true);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });
});

describe('findings: gaps and good', () => {
  it('finds empty and underlogged days (< 50 % of the norm)', () => {
    const r = report({
      today: '2026-11-09',
      meals: days([999, 1000, 2000, 2000, 2000, 2000]),
    });
    expect(find(r, 'gap.empty')).toMatchObject({
      values: { count: 1, dates: ['2026-11-08'] },
    });
    expect(find(r, 'gap.partial')).toMatchObject({
      values: { count: 1, dates: ['2026-11-02'] },
    });
  });

  it('leaves out today, which is not over; yesterday counts (OCT-1494)', () => {
    const full = Array<number>(5).fill(2000);
    for (const kcals of [full, [...full, 200], [...full, 0, 200]]) {
      const r = report({
        today: addDays(FROM, kcals.length === 5 ? 5 : kcals.length - 1),
        meals: days(kcals).filter((m) => m.kcal > 0),
      });
      expect(find(r, 'gap.partial')).toBeUndefined();
      expect(find(r, 'gap.empty')?.values).toEqual(
        kcals.length === 7 ? { count: 1, dates: ['2026-11-07'] } : undefined,
      );
    }
    const yesterday = report({ meals: days([...full, 200, 200]) });
    expect(find(yesterday, 'gap.partial')?.values).toEqual({
      count: 1,
      dates: ['2026-11-07'],
    });
  });

  it('finds a meal type logged on fewer than half of the logged days', () => {
    const base = days([2000, 2000, 2000, 2000]);
    const breakfasts = (n: number) =>
      base.slice(0, n).map((m) => ({ ...m, mealType: 'breakfast' as const }));
    expect(
      find(
        report({ meals: [...base, ...breakfasts(1)] }),
        'gap.meal.breakfast',
      ),
    ).toMatchObject({ values: { k: 1, n: 4 } });
    expect(
      find(
        report({ meals: [...base, ...breakfasts(2)] }),
        'gap.meal.breakfast',
      ),
    ).toBeUndefined();
    expect(ids(report({ meals: base }))).not.toContain('gap.meal.breakfast');
  });

  it('finds a streak of 3 days in the norm and logging on 80 % of days', () => {
    const r = report({ meals: days([2000, 2000, 2000, 1000, 2000, 2000]) });
    expect(find(r, 'streak.in')).toMatchObject({ values: { days: 3 } });
    expect(find(r, 'diary.logged')).toMatchObject({ values: { k: 6, n: 7 } });
    const short = report({ meals: days([2000, 2000, 1000, 2000, 2000]) });
    expect(ids(short)).not.toContain('streak.in');
    expect(ids(short)).not.toContain('diary.logged');
  });

  it('orders findings by score and takes the first "improve" as the main one', () => {
    const r = report({
      meals: days([2000, 2000, 2000, 1500], { proteinG: 50 }),
    });
    const scores = r.findings.map((f) => f.score);
    expect(scores).toEqual(scores.toSorted((a, b) => b - a));
    expect(r.takeaway).toBe(r.findings.find((f) => f.kind === 'improve')!.id);
    const good = report({
      norm: { kcal: 2000, proteinG: 100, fatG: 0, carbsG: 0 },
      meals: [
        meal(FROM, 700, { type: 'breakfast', proteinG: 35 }),
        meal(FROM, 700, { proteinG: 35 }),
        meal(FROM, 600, { type: 'dinner', proteinG: 30 }),
      ],
    });
    expect(good.findings.some((f) => f.kind === 'improve')).toBe(false);
    expect(good.takeaway).toBe('kcal.in');
  });
});

/** 23 days, 7 weighings over 21 days, losing `kg` linearly; lunch is half of every day. */
function control(
  o: {
    kg?: number;
    person?: ReportInput['person'];
    weight?: boolean;
    profile?: boolean;
  } = {},
) {
  const from = '2026-11-17';
  const meals: ReportMeal[] = [];
  for (let i = 0; i < 23; i++) {
    const date = addDays(from, i);
    const kcal = i % 3 === 2 || i === 0 ? 2200 : 1790;
    for (const [type, part, time] of [
      ['breakfast', 0.25, '08:30'],
      ['lunch', 0.5, '13:00'],
      ['dinner', 0.25, '19:30'],
    ] as const)
      meals.push({
        ...meal(date, kcal * part, { type, time, proteinG: 83 * part }),
      });
  }
  const weighings = [0, 3, 7, 10, 14, 17, 21].map((d) => ({
    date: addDays(from, d),
    weightKg: 90 - ((o.kg ?? 1.25) * d) / 21,
  }));
  return buildReport({
    from,
    to: '2026-12-09',
    today: '2026-12-09',
    meals,
    drinks: [],
    weighings,
    norm: { kcal: 2000, proteinG: 124, fatG: 67, carbsG: 250 },
    plan: { goal: 'lose', kgPerWeek: 0.5 },
    profileUpdatedOn: null,
    person: o.person ?? {
      sex: 'female',
      age: 34,
      heightCm: 168,
      weightKg: 90,
      activity: 'light',
    },
    weight: o.weight,
    profile: o.profile,
  });
}

describe('findings: the control case (product OCT-917 §2)', () => {
  const r = control();

  it('leads with the weight block: slower, undercount ≈ 290 kcal first', () => {
    expect(r.takeaway).toBe('weight');
    expect(r.weightBlock).toMatchObject({ verdict: 'slower' });
    const reasons =
      r.weightBlock.verdict === 'slower' ? r.weightBlock.reasons : [];
    expect(reasons[0]).toEqual({
      id: 'undercount',
      likelihood: 'medium',
      values: { kcal: 290 },
    });
  });

  it('shows the undercount to tens, the same as the weight card (OCT-975)', () => {
    expect(r.weight?.diary?.missedKcalPerDay).not.toBe(290);
    expect(find(r, 'gap.undercount')?.values).toEqual({
      kcal: roundMissedKcal(r.weight!.diary!.missedKcalPerDay!),
    });
    expect(roundMissedKcal(455)).toBe(460);
    expect(roundMissedKcal(454)).toBe(450);
  });

  it('improves protein 83 of 124, 15 of 23 days below, lunch half of the kcal', () => {
    expect(find(r, 'macro.protein')).toMatchObject({
      kind: 'improve',
      values: { eaten: 83, norm: 124, diff: -41 },
    });
    expect(find(r, 'days.below')).toMatchObject({
      values: { k: 15, n: 23 },
      details: 'calories',
    });
    expect(find(r, 'meal.lunch.share')).toMatchObject({
      values: { share: 50, peak: '13:00' },
    });
    expect(find(r, 'gap.undercount')).toMatchObject({ topic: 'weight' });
  });

  it('shows the profile and the last weighing in the header', () =>
    expect(r.personal).toEqual({
      sex: 'female',
      age: 34,
      heightCm: 168,
      weightKg: 88.75,
    }));

  it('leaves no weight or profile data with both switches off', () => {
    const off = control({ weight: false, profile: false });
    expect(off.weight).toBeNull();
    expect(off.weightBlock).toEqual({ verdict: 'none', why: 'off' });
    expect(off.findings.filter((f) => f.topic === 'weight')).toEqual([]);
    expect(off.personal).toBeNull();
    expect(off.takeaway).not.toBe('weight');
    expect(control({ profile: false }).personal).toEqual({ weightKg: 88.75 });
    expect(control({ weight: false }).personal).toEqual({
      sex: 'female',
      age: 34,
      heightCm: 168,
    });
  });
});

describe('weight block', () => {
  const block = (r: ReturnType<typeof control>) =>
    ('reasons' in r.weightBlock && r.weightBlock.reasons) || [];

  it('undercount is high from 300 kcal a day', () => {
    expect(block(control({ kg: 1.1 }))[0]).toMatchObject({
      id: 'undercount',
      likelihood: 'high',
    });
  });

  it('a stale norm is a medium reason with the expenditure by the last weighing', () => {
    const r = control({
      person: {
        sex: 'female',
        age: 34,
        heightCm: 168,
        weightKg: 91,
        activity: 'light',
      },
    });
    const stale = block(r).find((x) => x.id === 'stale_norm');
    expect(stale).toMatchObject({
      likelihood: 'medium',
      values: { profileKg: 91, lastKg: 88.75 },
    });
    expect(stale!.values.tdee).toBeGreaterThan(1500);
    const noProfile = control({
      profile: false,
      person: {
        sex: 'female',
        age: 34,
        heightCm: 168,
        weightKg: 91,
        activity: 'light',
      },
    });
    expect(block(noProfile).find((x) => x.id === 'stale_norm')?.values).toEqual(
      {
        profileKg: 91,
        lastKg: 88.75,
      },
    );
  });

  const weighed = (input: Partial<ReportInput>) =>
    report({
      to: '2026-11-15',
      today: '2026-11-15',
      plan: { goal: 'lose', kgPerWeek: 0.5 },
      ...input,
    });

  it('gaps: 15 % of the days medium, 30 % high; few weighings; water on a short period', () => {
    // 14 days, 2 of them empty (14 %), weighings on 3 days only.
    const weighings = ['2026-11-02', '2026-11-09', '2026-11-15'].map(
      (date, i) => ({ date, weightKg: 80 - i * 0.05 }),
    );
    const kcal = Array<number>(14).fill(2000);
    const reasons = (k: number[]) => {
      const r = weighed({ meals: days(k).filter((m) => m.kcal), weighings });
      return r.weightBlock.verdict === 'slower' ? r.weightBlock.reasons : null;
    };
    const two = kcal.map((k, i) => (i < 2 ? 0 : k));
    expect(reasons(two)!.find((x) => x.id === 'gaps')).toBeUndefined();
    const three = kcal.map((k, i) => (i < 3 ? 0 : k));
    expect(reasons(three)!.find((x) => x.id === 'gaps')?.likelihood).toBe(
      'medium',
    );
    const five = kcal.map((k, i) => (i < 5 ? 0 : k));
    const r5 = reasons(five)!;
    expect(r5.map((x) => [x.id, x.likelihood])).toEqual(
      expect.arrayContaining([
        ['few_weighings', 'high'],
        ['gaps', 'high'],
      ]),
    );
    expect(r5.map((x) => x.likelihood)).not.toContain('low');
    expect(r5.length).toBe(3);
  });

  it('water is always low, on a period under 14 days', () => {
    const weighings = [
      '2026-11-02',
      '2026-11-05',
      '2026-11-08',
      '2026-11-12',
    ].map((date, i) => ({ date, weightKg: 80 - i * 0.02 }));
    const r = weighed({
      to: '2026-11-12',
      today: '2026-11-12',
      meals: days(Array<number>(11).fill(2000)),
      weighings,
    });
    expect(r.weightBlock.verdict).toBe('slower');
    expect(
      r.weightBlock.verdict === 'slower' &&
        r.weightBlock.reasons.find((x) => x.id === 'water'),
    ).toMatchObject({ likelihood: 'low', values: { days: 11 } });
  });

  it('is on plan without reasons when «maintain» holds the weight', () => {
    const r = report({
      to: '2026-11-15',
      today: '2026-11-15',
      meals: days(Array<number>(14).fill(1800)),
      weighings: [0, 4, 9, 13].map((i) => ({
        date: addDays(FROM, i),
        weightKg: 80,
      })),
      plan: { goal: 'maintain', kgPerWeek: 0 },
    });
    expect(r.weight?.verdict).toBe('steady');
    expect(r.weightBlock).toMatchObject({ verdict: 'on_plan' });
    expect(r.weightBlock).not.toHaveProperty('reasons');
    expect(r.takeaway).toBe('weight');
    expect(find(r, 'weight.on_plan')?.kind).toBe('good');
  });

  it('is none: few weighings, no plan', () => {
    expect(report({ meals: days([2000]) }).weightBlock).toEqual({
      verdict: 'none',
      why: 'few',
    });
    const noPlan = control();
    expect(
      buildReport({
        from: '2026-11-17',
        to: '2026-12-09',
        today: '2026-12-09',
        meals: [],
        drinks: [],
        weighings: [0, 7, 14, 21].map((d) => ({
          date: addDays('2026-11-17', d),
          weightKg: 80,
        })),
        norm: noPlan.norm,
        plan: null,
        profileUpdatedOn: null,
      }).weightBlock,
    ).toEqual({ verdict: 'none', why: 'no_profile' });
  });

  it('on plan lists what helped', () => {
    const r = control({ kg: 2.2 });
    expect(r.weightBlock.verdict).toBe('on_plan');
    if (r.weightBlock.verdict === 'on_plan')
      expect(r.weightBlock.helped.map((f) => f.kind)).toContain('good');
    expect(find(r, 'weight.on_plan')?.topic).toBe('weight');
  });
});

describe('old snapshots', () => {
  it('a v1 snapshot still types and reads', () => {
    const rest = report({ meals: days([2000]) });
    const old: ReportDataV1 = {
      ...rest,
      v: 1,
      macros: { ...rest.macros, skewed: ['proteinG'] },
    };
    const data: ReportData = JSON.parse(JSON.stringify(old)) as ReportData;
    expect(data.v === 1 && data.macros.skewed).toEqual(['proteinG']);
    expect(
      reviewTextSchema.safeParse({
        happened: ['a', 'b', 'c'],
        weight: null,
        toTry: ['d', 'e'],
      }).success,
    ).toBe(true);
  });
});

describe('reviewTextV2Schema', () => {
  const item = {
    ref: { finding: 'macro.protein' },
    text: 'Protein',
    step: 'Add eggs',
  };
  const ok = (o: Record<string, unknown> = {}) =>
    reviewTextV2Schema.safeParse({
      v: 2,
      takeaway: 'Slower than planned',
      weight: {
        items: [
          { ...item, ref: { finding: 'undercount' }, likelihood: 'medium' },
        ],
        step: null,
      },
      good: [{ ...item, step: null }],
      improve: [item],
      gaps: [
        {
          ref: { days: ['2026-11-20'], dishes: ['Soup'] },
          text: 'x',
          step: null,
        },
      ],
      ...o,
    }).success;

  it('takes a valid answer', () => {
    expect(ok()).toBe(true);
    expect(ok({ weight: null, improve: [], gaps: [] })).toBe(true);
  });

  it('rejects broken answers', () => {
    expect(ok({ takeaway: 'x'.repeat(201) })).toBe(false);
    expect(ok({ good: [] })).toBe(false);
    expect(ok({ improve: [item, item, item, item] })).toBe(false);
    expect(ok({ improve: [{ ...item, step: null }] })).toBe(false);
    expect(ok({ gaps: [{ ...item, ref: { days: ['20.11'] } }] })).toBe(false);
    expect(ok({ gaps: [{ ...item, ref: {} }] })).toBe(false);
    expect(ok({ v: 1 })).toBe(false);
  });
});

describe('unknown pace of the plan (OCT-971)', () => {
  const FULL: Profile = {
    sex: 'female',
    birthDate: '1992-06-01',
    heightCm: 168,
    weightKg: 90,
    activity: 'light',
    goal: 'lose',
    targetWeightKg: 80,
    deadline: null,
  };
  const TODAY = '2026-12-09';
  const weighed = (
    plan: ReportPlan | null,
    kg: number,
    more: Partial<ReportInput> = {},
  ) =>
    report({
      to: '2026-11-15',
      today: '2026-11-15',
      meals: days(Array<number>(14).fill(1800)),
      weighings: [0, 3, 6, 9, 13].map((d) => ({
        date: addDays(FROM, d),
        weightKg: 80 + (kg * d) / 13,
      })),
      plan,
      ...more,
    });

  it.each(['lose', 'gain'] as const)(
    '%s: the plan has no pace without the profile, and a positive one with it',
    (goal) => {
      const full = { ...FULL, goal };
      expect(reportPlan({ ...full, sex: null, heightCm: null }, TODAY)).toEqual(
        { goal, kgPerWeek: null, targetKg: 80 },
      );
      expect(
        reportPlan({ ...full, birthDate: '2012-01-01' }, TODAY)!.kgPerWeek,
      ).toBeNull();
      expect(reportPlan(full, TODAY)!.kgPerWeek).toBeGreaterThan(0);
    },
  );

  it('maintain is 0 without the profile, no goal is no plan', () => {
    expect(
      reportPlan({ ...FULL, goal: 'maintain', sex: null }, TODAY)!.kgPerWeek,
    ).toBe(0);
    expect(reportPlan({ ...FULL, goal: null }, TODAY)).toBeNull();
  });

  it.each([
    ['lose', -1.1],
    ['lose', 1.1],
    ['lose', 0],
    ['gain', -1.1],
    ['gain', 1.1],
    ['gain', 0],
  ] as const)('%s and %s kg: no verdict from the weight', (goal, kg) => {
    const r = weighed({ goal, kgPerWeek: null }, kg);
    expect(r.weight).toMatchObject({
      verdict: null,
      fastWarn: false,
      diary: null,
      planKgPerWeek: null,
      goal,
      few: false,
    });
    expect(r.weight!.perWeek).not.toBeNull();
    expect(r.weightBlock).toEqual({ verdict: 'none', why: 'no_pace' });
    expect(r.findings.filter((f) => f.topic === 'weight')).toEqual([]);
    expect(r.takeaway).not.toBe('weight');
    expect(r.takeaway).not.toBeNull();
  });

  it('few weighings and weight off come first; under 18 is told apart', () => {
    const plan = { goal: 'lose', kgPerWeek: null } as const;
    const why = (more: Partial<ReportInput>) =>
      weighed(plan, -1.1, more).weightBlock;
    expect(why({ weighings: [] })).toMatchObject({ why: 'few' });
    expect(why({ weight: false })).toMatchObject({ why: 'off' });
    const person = {
      sex: null,
      age: 17,
      heightCm: null,
      weightKg: null,
      activity: null,
    };
    expect(why({ person, profile: false })).toMatchObject({ why: 'minor' });
    expect(why({ person: { ...person, age: 18 } })).toMatchObject({
      why: 'no_pace',
    });
  });

  it('a preliminary change: no weight verdict or finding, no block under 18 (ADR-0085)', () => {
    const of = (more: Partial<ReportInput>) =>
      report({
        meals: days([2600, 2600, 2600, 2600, 2600, 2600, 2600]),
        weighings: [1, 2, 3, 4, 5, 6].map((d) => ({
          date: addDays(FROM, d),
          weightKg: 80 - d / 5,
        })),
        plan: { goal: 'lose', kgPerWeek: 0.4 },
        ...more,
      });
    const r = of({});
    expect(r.weight).toMatchObject({ preliminary: true, few: true });
    expect(r.weightBlock).toEqual({ verdict: 'none', why: 'few' });
    expect(r.findings.filter((f) => f.topic === 'weight')).toEqual([]);
    expect(r.takeaway).toBe('days.above');
    const person = {
      sex: null,
      age: 17,
      heightCm: null,
      weightKg: null,
      activity: null,
    };
    expect(of({ person }).weightBlock).toMatchObject({ why: 'minor' });
    expect(of({ person, plan: null }).weightBlock).toMatchObject({
      why: 'minor',
    });
    expect(of({ person, weighings: [] }).weightBlock).toMatchObject({
      why: 'few',
    });
  });

  describe('withoutFalsePace: a stored snapshot', () => {
    const stored = (r: ReportData) =>
      JSON.parse(JSON.stringify(r)) as ReportData;
    const bad = (goal: 'lose' | 'gain') =>
      weighed({ goal, kgPerWeek: 0 }, goal === 'lose' ? -1.1 : 1.1);

    it.each(['lose', 'gain'] as const)('v2, %s: as made today', (goal) => {
      const old = bad(goal);
      expect(old.weightBlock.verdict).toBe('faster');
      expect(withoutFalsePace(stored(old))).toEqual(
        weighed({ goal, kgPerWeek: null }, goal === 'lose' ? -1.1 : 1.1),
      );
    });

    it('v2 on a missed-kcal finding: it goes too', () => {
      const old = weighed({ goal: 'lose', kgPerWeek: 0 }, 1.5, {
        meals: days(Array<number>(14).fill(1500)),
      });
      expect(find(old, 'gap.undercount')).toBeTruthy();
      const r = withoutFalsePace(stored(old)) as typeof old;
      expect(find(r, 'gap.undercount')).toBeUndefined();
      expect(r.takeaway).not.toBe('weight');
    });

    it('v1: the verdict, the warning, the plan and the diary check go', () => {
      const old = { ...bad('lose'), v: 1 } as unknown as ReportDataV1;
      old.weight!.fastWarn = true;
      const r = withoutFalsePace(stored(old));
      expect(r.v).toBe(1);
      expect(r.weight).toMatchObject({
        verdict: null,
        fastWarn: false,
        diary: null,
        planKgPerWeek: null,
        change: old.weight!.change,
      });
    });

    it('leaves a real pace, «maintain», no weight and snapshots without the field', () => {
      const noField = stored(bad('lose'));
      delete noField.weight!.planKgPerWeek;
      for (const data of [
        weighed({ goal: 'lose', kgPerWeek: 0.5 }, -1.1),
        weighed({ goal: 'maintain', kgPerWeek: 0 }, 0),
        weighed(null, -1.1),
        weighed({ goal: 'lose', kgPerWeek: 0 }, -1.1, { weight: false }),
        noField,
      ])
        expect(withoutFalsePace(data)).toBe(data);
    });
  });
});
