import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays } from '../dates.js';
import type { BodyChange } from '../weight/body.js';
import type { Weighing } from '../weight/schemas.js';
import type { WeightReason } from './findings.js';
import { buildReport, type ReportInput } from './report.js';
import type { ReportPlan } from './weight.js';

// The real bodyChange unless a test sets its result: the thresholds are tested on exact numbers.
const mock = vi.hoisted(() => ({ next: null as BodyChange | null }));
vi.mock('../weight/body.js', async (importOriginal) => {
  const m = await importOriginal<typeof import('../weight/body.js')>();
  return {
    ...m,
    bodyChange: (...a: Parameters<typeof m.bodyChange>) =>
      mock.next ?? m.bodyChange(...a),
  };
});
beforeEach(() => {
  mock.next = null;
});

const NORM = { kcal: 2000, proteinG: 100, fatG: 70, carbsG: 250 };
const FROM = '2026-11-02';
const TO = '2026-11-29';
const LOSE: ReportPlan = { goal: 'lose', kgPerWeek: 0.5 };
const GAIN: ReportPlan = { goal: 'gain', kgPerWeek: 0.5 };

/** A weighing every 2 days from a week before FROM; `kg` and `fat` by the day from FROM. */
const weighings = (
  kg: (day: number) => number,
  fat: (day: number) => number | null = () => null,
): Weighing[] =>
  Array.from({ length: 18 }, (_, i) => {
    const day = i * 2 - 6;
    const pct = fat(day);
    return {
      date: addDays(FROM, day),
      weightKg: kg(day),
      ...(pct !== null && { bodyFatPct: pct }),
    };
  });

const report = (input: Partial<ReportInput>) =>
  buildReport({
    from: FROM,
    to: TO,
    today: TO,
    // On the norm every day: the weight standing still is "missed" kcal.
    meals: Array.from({ length: 28 }, (_, i) => ({
      localDate: addDays(FROM, i),
      eatenAt: `${addDays(FROM, i)}T12:00:00Z`,
      tzOffsetMin: 0,
      mealType: 'lunch' as const,
      kcal: 2000,
      proteinG: 100,
      fatG: 70,
      carbsG: 250,
      items: [{ name: 'Dish', grams: null, kcal: 2000 }],
    })),
    drinks: [],
    weighings: [],
    norm: NORM,
    plan: LOSE,
    profileUpdatedOn: null,
    ...input,
  });

const change = (o: Partial<BodyChange>): BodyChange => ({
  fatPp: -1.2,
  fatMassKg: -1,
  leanMassKg: 0,
  from: FROM,
  to: TO,
  ...o,
});
/** The next reports see this body change. */
const given = (o: Partial<BodyChange>) => {
  mock.next = change(o);
};

const steady = () => 85;
const losing = (day: number) => 85 - (0.5 * day) / 7;
const gaining = (day: number) => 70 + (0.5 * day) / 7;
const allFat = () => 25;
const reasons = (r: ReturnType<typeof report>): WeightReason[] =>
  ('reasons' in r.weightBlock && r.weightBlock.reasons) || [];

describe('body composition in the report (ADR-0065 §5)', () => {
  it('the weight stands, the fat −1.4 pts: fatDown, the weight block is the main finding', () => {
    const r = report({
      weighings: weighings(steady, (d) => 27 - (d + 6) * 0.064),
    });
    const body = r.weightBlock.body!;
    expect(body.fatPp).toBeCloseTo(-1.4, 1);
    expect(body.significant).toBe(true);
    expect(r.weightBlock).toMatchObject({ verdict: 'slower', fatDown: true });
    expect(r.takeaway).toBe('weight');
    // Without the fat the missed kcal would be a likely reason.
    expect(
      reasons(report({ weighings: weighings(steady) })).find(
        (x) => x.id === 'undercount',
      )?.likelihood,
    ).toBe('high');
    expect(reasons(r).find((x) => x.id === 'undercount')?.likelihood).toBe(
      'medium',
    );
  });

  it('no fatDown without a goal to lose or with an insignificant change', () => {
    given({ fatPp: -0.99 });
    expect(
      report({ weighings: weighings(steady, allFat) }).weightBlock.fatDown,
    ).toBeUndefined();
    given({ fatPp: -1.4 });
    const maintain = report({
      weighings: weighings(steady, allFat),
      plan: { goal: 'maintain', kgPerWeek: 0 },
    });
    expect(maintain.weightBlock.body).toBeDefined();
    expect(maintain.weightBlock.fatDown).toBeUndefined();
  });

  it('|fatPp| ≥ 1 is significant', () => {
    given({ fatPp: -0.9 });
    expect(
      report({ weighings: weighings(steady, allFat) }).weightBlock.body
        ?.significant,
    ).toBe(false);
    given({ fatPp: 1 });
    expect(
      report({ weighings: weighings(steady, allFat) }).weightBlock.body
        ?.significant,
    ).toBe(true);
  });

  it('needs 4 weighings with fat in the period, 14 days apart', () => {
    // Fat days of the period: 0, 4, 8 and the given last one.
    const fatOn = (days: number[]) => (d: number) =>
      days.includes(d) ? 25 : null;
    const body = (days: number[]) => {
      given({});
      return report({ weighings: weighings(steady, fatOn(days)) }).weightBlock
        .body;
    };
    expect(body([0, 4, 14])).toBeUndefined();
    expect(body([0, 4, 8, 14])).toBeDefined();
    expect(body([0, 4, 8, 12])).toBeUndefined();
    // 13 days apart: a weighing off the 2-day grid.
    given({});
    const day13 = { date: addDays(FROM, 13), weightKg: 85, bodyFatPct: 25 };
    expect(
      report({ weighings: [...weighings(steady, fatOn([0, 4, 8])), day13] })
        .weightBlock.body,
    ).toBeUndefined();
    // Fat before the period feeds the trend, not the count.
    expect(body([-6, -4, 0, 4, 14])).toBeUndefined();
  });

  it('lean_loss above half of the loss, first and medium', () => {
    given({ fatMassKg: -1, leanMassKg: -1 });
    const half = report({ weighings: weighings(losing, allFat) });
    expect(half.weightBlock.verdict).toBe('on_plan');
    expect(reasons(half)).toEqual([]);
    given({ fatMassKg: -0.98, leanMassKg: -1.02 });
    const more = report({ weighings: weighings(losing, allFat) });
    expect(reasons(more)).toEqual([
      {
        id: 'lean_loss',
        likelihood: 'medium',
        values: { fatPp: -1.2, fatKg: -1, leanKg: -1, totalKg: -2 },
      },
    ]);
    // On plan, what helped stays.
    expect(more.weightBlock).toHaveProperty('helped');
  });

  it('lean_gain: the weight up, the fat mass not; a reason first while losing', () => {
    given({ fatMassKg: -0.2, leanMassKg: 1 });
    const r = report({ weighings: weighings(gaining, allFat) });
    expect(r.weightBlock.verdict).toBe('against');
    expect(reasons(r)[0]).toMatchObject({
      id: 'lean_gain',
      likelihood: 'medium',
    });
    expect(reasons(r).length).toBeLessThanOrEqual(3);
    given({ fatMassKg: 0.1, leanMassKg: 1 });
    expect(
      reasons(report({ weighings: weighings(gaining, allFat) })).map(
        (x) => x.id,
      ),
    ).not.toContain('lean_gain');
  });

  it('lean_gain on a gain plan: a good finding about the body in what helped', () => {
    given({ fatMassKg: 0, leanMassKg: 1.2 });
    const r = report({ weighings: weighings(gaining, allFat), plan: GAIN });
    expect(r.weightBlock.verdict).toBe('on_plan');
    expect(reasons(r)).toEqual([]);
    const good = r.findings.find((f) => f.id === 'body.lean_gain');
    expect(good).toMatchObject({ kind: 'good', topic: 'body' });
    expect(
      'helped' in r.weightBlock && r.weightBlock.helped.map((f) => f.id),
    ).toContain('body.lean_gain');
  });

  it('nothing about the body with "Body composition" or "Weight" off', () => {
    const fat = weighings(steady, (d) => 27 - (d + 6) * 0.075);
    for (const off of [
      report({ weighings: fat, body: false }),
      report({ weighings: fat, weight: false, body: true }),
    ]) {
      expect(off.weightBlock.body).toBeUndefined();
      expect(off.weightBlock.fatDown).toBeUndefined();
      expect(off.findings.filter((f) => f.topic === 'body')).toEqual([]);
      expect(JSON.stringify(off)).not.toMatch(/fatPp|bodyFatPct|lean/);
    }
  });
});
