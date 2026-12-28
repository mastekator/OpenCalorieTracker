import { describe, expect, it } from 'vitest';
import { addDays } from '../dates.js';
import type { DayTotals } from '../diary/summarize.js';
import type { Macros } from '../norm/calculate.js';
import { weightJumps } from '../weight/jump.js';
import { weightTrend } from '../weight/trend.js';
import { buildReport } from './report.js';
import { weightOf, weightVerdict, type ReportPlan } from './weight.js';

const FROM = '2026-11-01';
const LAST = '2026-11-28';
const NORM: Macros = { kcal: 2000, proteinG: 100, fatG: 70, carbsG: 240 };

/** Daily weighings from 2026-10-01 to LAST, `kgPerDay` slope from 80 kg. */
const series = (kgPerDay: number, start = '2026-10-01') => {
  const out = [];
  for (let d = start, i = 0; d <= LAST; d = addDays(d, 1), i++)
    out.push({ date: d, weightKg: 80 + kgPerDay * i });
  return out;
};

/** The 28 days of the period; the first `logged` of them with meals at `kcal`. */
const days = (kcal: number, logged = 28): DayTotals[] =>
  Array.from({ length: 28 }, (_, i) => ({
    date: addDays(FROM, i),
    kcal: i < logged ? kcal : 0,
    proteinG: 0,
    fatG: 0,
    carbsG: 0,
    meals: i < logged ? 1 : 0,
  }));

const lose = (kgPerWeek: number) => ({ goal: 'lose' as const, kgPerWeek });
const run = (
  weighings: ReturnType<typeof series>,
  plan: ReportPlan | null,
  d = days(2000),
  norm: Macros | null = NORM,
) => weightOf(weighings, FROM, LAST, d, norm, plan)!;

describe('weightOf: verdict against the plan (AC-2.12)', () => {
  it.each([
    [-0.5, lose(0.5), 'on_plan'],
    [-0.2, lose(0.5), 'slower'],
    [-1, lose(0.5), 'faster'],
    [0.3, lose(0.5), 'against'],
    [0.25, { goal: 'gain', kgPerWeek: 0.25 }, 'on_plan'],
    [0, { goal: 'maintain', kgPerWeek: 0 }, 'steady'],
    [0.3, { goal: 'maintain', kgPerWeek: 0 }, 'against'],
  ] as const)('%s kg a week with %o → %s', (perWeek, plan, verdict) => {
    const w = run(series(perWeek / 7), plan);
    expect(w.few).toBe(false);
    expect(w.perWeek).toBeCloseTo(perWeek, 1);
    expect(w.verdict).toBe(verdict);
  });

  it('flags faster above 1 % of the weight a week', () => {
    expect(run(series(-1 / 7), lose(0.5)).fastWarn).toBe(true);
    expect(run(series(-0.7 / 7), lose(0.5)).fastWarn).toBe(false);
    expect(run(series(-0.5 / 7), lose(0.1)).fastWarn).toBe(false);
  });

  it('keeps the 75 % / 125 % edges on plan', () => {
    expect(weightVerdict(-0.375, lose(0.5))).toBe('on_plan');
    expect(weightVerdict(-0.625, lose(0.5))).toBe('on_plan');
    expect(weightVerdict(-0.37, lose(0.5))).toBe('slower');
    expect(weightVerdict(-0.63, lose(0.5))).toBe('faster');
  });

  it('calls a reverse drift over 0.1 kg a week against', () => {
    expect(weightVerdict(0.1, lose(0.4))).toBe('slower');
    expect(weightVerdict(0.11, lose(0.4))).toBe('against');
    expect(weightVerdict(-0.11, { goal: 'gain', kgPerWeek: 0.2 })).toBe(
      'against',
    );
  });

  it('maintains within ±0.5 kg a month', () => {
    const keep = { goal: 'maintain' as const, kgPerWeek: 0 };
    expect(weightVerdict(-0.11, keep)).toBe('steady');
    expect(weightVerdict(0.12, keep)).toBe('against');
  });

  it('has no verdict without a goal (E-2.2)', () => {
    const w = run(series(-0.5 / 7), null);
    expect(w.verdict).toBeNull();
    expect(w.change).toBeCloseTo(-0.5 * (27 / 7), 1);
  });
});

describe('weightOf: card fields (OCT-749)', () => {
  it('fills the trend ends, the count and the signed plan', () => {
    const w = run(series(-0.5 / 7), { ...lose(0.5), targetKg: 73 });
    expect(w.count).toBe(28);
    expect(w.endKg! - w.startKg!).toBeCloseTo(w.change!, 6);
    expect(w.endKg).toBeLessThan(80);
    expect(w).toMatchObject({
      planKgPerWeek: -0.5,
      goal: 'lose',
      targetKg: 73,
    });
  });

  it('has no plan fields without a goal and counts nothing before the period', () => {
    const w = run([{ date: '2026-10-20', weightKg: 80 }], null);
    expect(w).toMatchObject({
      count: 0,
      planKgPerWeek: null,
      goal: null,
      targetKg: null,
    });
  });
});

describe('weightOf: the span start (OCT-773)', () => {
  const lateDaily = series(-0.5 / 7, '2026-11-03');

  it('drops a base weighing long before the period: start, pace and verdict from the period', () => {
    const all = [{ date: '2026-08-01', weightKg: 90 }, ...lateDaily];
    const w = run(all, lose(0.5));
    const trend = weightTrend(all)!.slice(1);
    expect(w.startDate).toBe('2026-11-03');
    expect(w.startKg).toBeCloseTo(trend[0]!, 6);
    expect(w.change).toBeCloseTo(w.endKg! - w.startKg!, 9);
    expect(w.perWeek).toBeCloseTo(((trend.at(-1)! - trend[0]!) / 25) * 7, 6);
    expect(w.verdict).not.toBeNull();
  });

  it('keeps a base weighing up to 7 days before the period', () => {
    const w = run(
      [{ date: '2026-10-25', weightKg: 80 }, ...lateDaily],
      lose(0.5),
    );
    expect(w.startDate).toBe('2026-10-25');
  });

  it('is few when the old base is dropped and the period has no weighings', () => {
    const w = run([{ date: '2026-08-01', weightKg: 80 }], lose(0.5));
    expect(w).toMatchObject({ few: true, startKg: null, startDate: null });
  });

  it('is few when the old base is dropped and the period has 2 weighings', () => {
    const w = run(
      [
        { date: '2026-08-01', weightKg: 80 },
        { date: '2026-09-01', weightKg: 80 },
        { date: '2026-11-05', weightKg: 79 },
        { date: '2026-11-20', weightKg: 79 },
      ],
      lose(0.5),
    );
    expect(w.few).toBe(true);
  });
});

describe('weightOf: few weighings (E-2.2)', () => {
  it('is null without a weighing up to the last day', () => {
    expect(run([{ date: '2026-11-29', weightKg: 80 }], null)).toBeNull();
  });

  it('is few with 2 weighings', () => {
    const w = run(
      [
        { date: '2026-11-02', weightKg: 80 },
        { date: '2026-11-20', weightKg: 79 },
      ],
      lose(0.5),
    );
    expect(w).toMatchObject({
      few: true,
      change: null,
      perWeek: null,
      verdict: null,
      diary: null,
      startKg: null,
      endKg: null,
      count: 2,
      planKgPerWeek: -0.5,
      goal: 'lose',
    });
  });

  /** Weighings on these days after FROM (negative: before it). */
  const on = (...offsets: number[]) =>
    offsets.map((d, i) => ({ date: addDays(FROM, d), weightKg: 80 - i / 10 }));

  // Offsets of the weighings, state.
  it.each([
    [[1, 2, 3, 5], 'few'], // 4 days
    [[1, 3, 6], 'few'], // 5 days, 3 weighings
    [[1, 3, 4, 6], 'preliminary'], // 5 days, 4 weighings
    [[1, 7], 'few'], // 6 days, 2 weighings
    [[1, 3, 7], 'full'], // 6 days, 3 weighings
    [[1, 3, 8], 'full'], // 7 days
    [[0, 1, 2, 3, 4, 5, 6], 'full'], // every day from Monday to Sunday
    [[0, 1, 2, 5], 'preliminary'], // starts on `from`
    [[-7, 1, 2], 'full'], // 7 days before: the start
    [[-8, 1, 2, 3], 'few'], // 8 days before: dropped
    [[-1, 2, 3], 'few'], // 3 counted over 4 days, 2 of them in the period
  ] as const)('%j → %s (ADR-0085)', (offsets, state) => {
    const w = run(on(...offsets), lose(0.5));
    expect(w.few).toBe(state !== 'full');
    expect(w.preliminary).toBe(state === 'preliminary' ? true : undefined);
    expect(w.change === null).toBe(state === 'few');
    expect(w.perWeek === null).toBe(state !== 'full');
    expect(w.verdict === null).toBe(state !== 'full');
  });

  it('preliminary: the change by trend and its span, no pace, plan or diary check', () => {
    const all = on(-8, 1, 2, 3, 4, 5, 6);
    const trend = weightTrend(all)!;
    expect(run(all, lose(0.5))).toMatchObject({
      few: true,
      preliminary: true,
      span: { from: '2026-11-02', to: '2026-11-07', count: 6 },
      count: 6,
      change: trend.at(-1)! - trend[1]!,
      perWeek: null,
      verdict: null,
      fastWarn: false,
      diary: null,
      startKg: null,
      endKg: null,
    });
  });

  it('the span counts the start before the period, `count` does not', () => {
    expect(run(on(-1, 2, 3), null)).toMatchObject({
      span: { from: '2026-10-31', to: '2026-11-04', count: 3 },
      count: 2,
    });
    expect(run(on(-30), null).span).toBeNull();
  });

  it('counts the last weighing before the period', () => {
    const w = run(
      [
        { date: '2026-10-27', weightKg: 81 },
        { date: '2026-11-10', weightKg: 80 },
        { date: '2026-11-20', weightKg: 79 },
      ],
      null,
    );
    expect(w.few).toBe(false);
    expect(w.perWeek).toBeCloseTo((w.change! / 24) * 7);
  });

  it('ignores weighings after the last day and sorts the rest', () => {
    const w = run(
      [
        { date: '2026-11-20', weightKg: 79 },
        { date: '2026-11-01', weightKg: 80 },
        { date: '2026-11-10', weightKg: 80 },
        { date: '2026-11-30', weightKg: 70 },
      ],
      null,
    );
    expect(w.perWeek).toBeCloseTo((w.change! / 19) * 7);
    expect(w.change).toBeGreaterThan(-1);
  });
});

describe('weightOf: weight against the diary (AC-2.12, E-2.3)', () => {
  const flat = series(0);

  it('expects the plan pace when eating the norm; losing: kgPerWeek down', () => {
    const w = run(flat, lose(0.5));
    expect(w.change).toBe(0);
    expect(w.diary!.expectedKg).toBeCloseTo((-0.5 * 27) / 7);
    expect(w.diary!.missedKcalPerDay).toBeCloseTo(
      (((0.5 * 27) / 7) * 7700) / 28,
    );
  });

  it('gaining: kgPerWeek up, weight below expected is not a miss', () => {
    const w = run(flat, { goal: 'gain', kgPerWeek: 0.5 });
    expect(w.diary).toEqual({
      expectedKg: (0.5 * 27) / 7,
      missedKcalPerDay: null,
    });
  });

  it('adds the logged kcal over the norm; no plan means kgPerWeek 0', () => {
    const w = run(flat, null, days(1500));
    expect(w.diary!.expectedKg).toBeCloseTo((-500 * 28) / 7700);
    expect(w.diary!.missedKcalPerDay).toBeCloseTo(500);
    expect(run(flat, null, days(2500)).diary!.missedKcalPerDay).toBeNull();
  });

  it('needs a 0.5 kg gap', () => {
    // −0.45 kg expected, weight flat.
    const kcal = 2000 - (0.45 * 7700) / 28;
    expect(run(flat, null, days(kcal)).diary!.missedKcalPerDay).toBeNull();
  });

  it('divides the missed kcal by the logged days', () => {
    const w = run(flat, null, days(1500, 14));
    expect(w.diary!.missedKcalPerDay).toBeCloseTo(500);
  });

  it('needs logs on at least half of the days (E-2.3)', () => {
    expect(run(flat, null, days(1500, 13)).diary).toBeNull();
  });

  it('needs a norm', () => {
    expect(run(flat, lose(0.5), days(1500), null).diary).toBeNull();
  });
});

describe('weightJumps', () => {
  it('finds > 1 kg between weighings 1–3 days apart', () => {
    expect(
      weightJumps([
        { date: '2026-11-01', weightKg: 80 },
        { date: '2026-11-02', weightKg: 81 },
        { date: '2026-11-05', weightKg: 79.9 },
        { date: '2026-11-09', weightKg: 82 },
      ]),
    ).toEqual([{ from: '2026-11-02', to: '2026-11-05', diffKg: 79.9 - 81 }]);
  });

  it('reports jumps inside the period with the trend move', () => {
    const points = [
      { date: '2026-10-30', weightKg: 78 },
      { date: '2026-10-31', weightKg: 80 },
      { date: '2026-11-03', weightKg: 80 },
      { date: '2026-11-04', weightKg: 81.5 },
    ];
    const trend = weightTrend(points)!;
    expect(run(points, null).jumps).toEqual([
      {
        from: '2026-11-03',
        to: '2026-11-04',
        diffKg: 1.5,
        trendKg: trend[3]! - trend[2]!,
      },
    ]);
  });
});

describe('buildReport: weight', () => {
  it('fills the weight block', () => {
    const r = buildReport({
      from: FROM,
      to: '2026-11-30',
      today: LAST,
      meals: [],
      drinks: [],
      weighings: series(-0.5 / 7),
      norm: NORM,
      plan: lose(0.5),
      profileUpdatedOn: null,
    });
    expect(r.weight).toMatchObject({ few: false, verdict: 'on_plan' });
    expect(r.weight!.diary).toBeNull();
  });
});
