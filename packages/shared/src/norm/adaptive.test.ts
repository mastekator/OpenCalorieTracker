import { describe, expect, it } from 'vitest';
import { addDays, nextCheckinDay } from '../dates.js';
import type { DayTotals } from '../diary/summarize.js';
import type { Weighing } from '../weight/schemas.js';
import { weightTrend } from '../weight/trend.js';
import {
  actualExpenditure,
  offerVisible,
  suggestNorm,
  weightWindow,
  type Expenditure,
} from './adaptive.js';
import { calculateNorm, macrosFor } from './calculate.js';
import type { Profile } from './schemas.js';

const today = '2026-03-01';

/** Days `from`..`today − 1` back from today, e.g. `range(21)` is the window. */
const range = (n: number) =>
  Array.from({ length: n }, (_, i) => addDays(today, i - n));

const meals = (kcal: number, n = 21): DayTotals[] =>
  range(n).map((date) => ({
    date,
    meals: 2,
    kcal,
    proteinG: 0,
    fatG: 0,
    carbsG: 0,
  }));

/** Daily weighings over `n` days ending yesterday, changing by `perDay`. */
const weighings = (n: number, perDay = 0, start = 80): Weighing[] =>
  range(n).map((date, i) => ({ date, weightKg: start + perDay * i }));

const ok = (e: Expenditure) => {
  if (e.status !== 'ok') throw new Error(`expected ok, got ${e.status}`);
  return e;
};

describe('actualExpenditure', () => {
  it('AC-1.1: 2000 kcal a day and a −0.6 kg trend → 2220', () => {
    // 0.6 kg over 21 days is 0.2 kg a week.
    const e = ok(
      actualExpenditure(meals(2000), weighings(120, -0.6 / 21), today),
    );
    expect(e.kgPerWeek).toBeCloseTo(-0.2, 10);
    expect(e.kcal).toBe(2220);
    // 21 days with meals are 80 % of 26.
    expect([e.mealDays, e.days]).toEqual([21, 26]);
    expect(e.from).toBe(addDays(today, -26));
    expect(e.to).toBe(addDays(today, -1));
  });

  it('E-1: flat trend → the average intake', () => {
    expect(ok(actualExpenditure(meals(2300), weighings(30), today)).kcal).toBe(
      2300,
    );
  });

  it('counts only the window and averages days with meals', () => {
    const days = [
      ...meals(9000, 40).slice(0, 19), // before the window
      ...meals(2000).map((d, i) => (i < 3 ? { ...d, meals: 0, kcal: 0 } : d)),
      { ...meals(9000, 1)[0]!, date: today }, // today is outside the window
    ];
    expect(ok(actualExpenditure(days, weighings(21), today)).kcal).toBe(2000);
  });

  it('sorts weighings and ignores today', () => {
    const w = [...weighings(30)].reverse();
    w.push({ date: today, weightKg: 50 });
    expect(ok(actualExpenditure(meals(2000), w, today)).kcal).toBe(2000);
  });

  it('insufficient: fewer than 17 days with meals', () => {
    const days = meals(2000).slice(5);
    expect(actualExpenditure(days, weighings(30), today)).toEqual({
      status: 'insufficient',
      mealDays: 16,
      mealDaysNeeded: 1,
      weighings: 21,
      weighingsNeeded: 0,
      tooClose: false,
      readyOn: addDays(today, 1),
    });
  });

  it('readyOn is a lower bound: old meal days leave the window', () => {
    const days = meals(2000).slice(0, 16);
    expect(actualExpenditure(days, weighings(30), today)).toMatchObject({
      mealDaysNeeded: 1,
      readyOn: addDays(today, 17),
    });
  });

  it('insufficient: fewer than 4 weighings in the window', () => {
    const w = weighings(21).filter((_, i) => i === 0 || i === 15 || i === 20);
    const e = actualExpenditure(meals(2000), w, today);
    expect(e).toMatchObject({
      status: 'insufficient',
      mealDaysNeeded: 0,
      weighingsNeeded: 1,
      // Needs 10 days between the first and the last weighing in the window.
      readyOn: addDays(today, 5),
    });
  });

  it('insufficient: weighings closer than 10 days', () => {
    const w = [{ date: addDays(today, -30), weightKg: 80 }, ...weighings(9)];
    const e = actualExpenditure(meals(2000), w, today);
    expect(e).toMatchObject({
      status: 'insufficient',
      mealDaysNeeded: 0,
      weighingsNeeded: 0,
      tooClose: true,
      readyOn: addDays(today, 2),
    });
  });

  it('insufficient: history shorter than 14 days', () => {
    const e = actualExpenditure(meals(2000), weighings(13), today);
    expect(e).toMatchObject({
      status: 'insufficient',
      mealDaysNeeded: 0,
      weighingsNeeded: 0,
      tooClose: false,
      readyOn: addDays(today, 1),
    });
  });

  it('insufficient without any data: ready after a full window', () => {
    expect(actualExpenditure([], [], today)).toEqual({
      status: 'insufficient',
      mealDays: 0,
      mealDaysNeeded: 17,
      weighings: 0,
      weighingsNeeded: 4,
      tooClose: false,
      readyOn: addDays(today, 17),
    });
  });

  it('implausible below 1000 and above 5000', () => {
    expect(actualExpenditure(meals(900), weighings(30), today)).toEqual({
      status: 'implausible',
      kcal: 900,
      days: 26,
    });
    expect(actualExpenditure(meals(5100), weighings(30), today)).toEqual({
      status: 'implausible',
      kcal: 5100,
      days: 26,
    });
    expect(actualExpenditure(meals(1000), weighings(30), today).status).toBe(
      'ok',
    );
  });
});

const profile: Profile = {
  sex: 'male',
  birthDate: '1996-01-01',
  heightCm: 180,
  weightKg: 80,
  activity: 'moderate',
  goal: 'maintain',
  targetWeightKg: null,
  deadline: null,
};
const exp = (kcal: number): Expenditure => ({
  status: 'ok',
  kcal,
  avgKcal: kcal,
  mealDays: 21,
  kgPerWeek: 0,
  days: 21,
  from: addDays(today, -21),
  to: addDays(today, -1),
});

describe('weightWindow', () => {
  const at = (...back: number[]): Weighing[] =>
    back.map((n) => ({ date: addDays(today, -n), weightKg: 80 }));

  it('counts the weighings of the 21 days when no longer window fits', () => {
    expect(weightWindow(at(21, 15, 8, 1), today)).toMatchObject({ days: 21 });
    // 42 to 22 days: the last weighing is too old; 21 days: only three are left.
    expect(weightWindow(at(40, 33, 30, 21, 18, 15), today)).toMatchObject({
      status: 'insufficient',
      weighings: 3,
      weighingsNeeded: 1,
      tooClose: true,
    });
  });

  it('weighings too close: readyOn once daily weighings spread them 10 days', () => {
    // From today − 3, daily weighings span 10 days by today + 7, counted the day after.
    expect(weightWindow(at(3, 2, 1), today)).toEqual({
      status: 'insufficient',
      weighings: 3,
      weighingsNeeded: 1,
      tooClose: true,
      readyOn: addDays(today, 8),
    });
  });

  it('trendKg is the smoothed trend of the whole history', () => {
    const w = weighings(60, -0.05);
    expect(weightWindow(w, today)).toMatchObject({
      trendKg: weightTrend(w)!.at(-1),
    });
  });
});

describe('the window: the longest of 42 to 21 days that fits (ADR-0087 §1)', () => {
  /** Length of the expenditure's window; null: not enough data. */
  const length = (days: DayTotals[], w: Weighing[]) => {
    const e = actualExpenditure(days, w, today);
    return e.status === 'insufficient' ? null : e.days;
  };
  /** Weighings the given days ago. */
  const at = (...back: number[]): Weighing[] =>
    back.map((n) => ({ date: addDays(today, -n), weightKg: 80 }));

  it.each([
    [21, 21],
    [22, 22],
    [35, 35],
    [41, 41],
    [42, 42],
    [90, 42],
  ])('%i days of history: %i', (history, days) => {
    const e = ok(
      actualExpenditure(meals(2000, history), weighings(history), today),
    );
    expect(e).toMatchObject({
      days,
      mealDays: days,
      from: addDays(today, -days),
      to: addDays(today, -1),
    });
  });

  it('80 % of the days have meals: 17 of 21, not 16', () => {
    expect(length(meals(2000, 17), weighings(21))).toBe(21);
    expect(length(meals(2000, 16), weighings(21))).toBeNull();
  });

  it('80 % of the days have meals: 34 of 42; 33 are enough for 41', () => {
    expect(length(meals(2000, 34), weighings(60))).toBe(42);
    expect(length(meals(2000, 33), weighings(60))).toBe(41);
  });

  it('starts no earlier than the first weighing', () => {
    expect(length(meals(2000, 42), weighings(30))).toBe(30);
  });

  it('4 weighings, the first and the last half of the window apart', () => {
    const food = meals(2000, 42);
    expect(length(food, at(42, 30, 20, 10))).toBe(42);
    expect(length(food, at(60, 30, 20, 10))).toBeNull();
    // 20 days apart are half of 40.
    expect(length(food, at(60, 21, 14, 7, 1))).toBe(40);
  });

  it('a weighing 14 days ago is recent enough for a long window, 15 is not', () => {
    const food = meals(2000, 42);
    const until = (n: number) =>
      weighings(60).filter((w) => w.date <= addDays(today, -n));
    expect(length(food, until(14))).toBe(42);
    expect(length(food, until(15))).toBeNull();
    expect(weightWindow(until(14), today)).toMatchObject({ days: 42 });
    expect(weightWindow(until(15), today).status).toBe('insufficient');
    // Weekly, the last one missed.
    expect(length(food, at(49, 42, 35, 28, 21, 14))).toBe(42);
  });

  it('without food the weight alone picks the window', () => {
    expect(weightWindow(weighings(60), today)).toMatchObject({ days: 42 });
    expect(weightWindow(weighings(30), today)).toMatchObject({ days: 30 });
    expect(weightWindow(weighings(60), today, 25)).toMatchObject({
      days: 25,
      from: addDays(today, -25),
    });
  });
});

describe('the pace: the median slope (ADR-0087 §2)', () => {
  const pace = (w: Weighing[]) => {
    const r = weightWindow(w, today);
    if (r.status !== 'ok') throw new Error('window');
    return r.kgPerWeek;
  };
  /** +1.5 kg `ago` days ago, back to the line a week later. */
  const spike = (w: Weighing[], ago: number) =>
    w.map((p, i) => {
      const since = i - (w.length - ago);
      return since >= 0 && since < 7
        ? { ...p, weightKg: p.weightKg + 1.5 * (1 - since / 7) }
        : p;
    });

  it.each([7, 10, 14, 20])(
    'a spike of 1.5 kg %i days ago that went back: the pace of the plan',
    (ago) => {
      const w = spike(weighings(60, -0.4 / 7), ago);
      expect(pace(w)).toBeCloseTo(-0.4, 10);
      // The same after 9 days without a weighing.
      const gap = w.filter((_, i) => {
        const before = w.length - ago - i;
        return before < 1 || before > 9;
      });
      expect(gap).toHaveLength(51);
      expect(pace(gap)).toBeCloseTo(-0.4, 10);
      const e = ok(actualExpenditure(meals(2000, 42), gap, today));
      expect(e.kgPerWeek).toBe(pace(gap));
      expect(e.kcal).toBe(2440);
    },
  );

  it.each([
    ['a plateau', 0],
    ['a fast loss', -1.5],
    ['a slow gain', 0.1],
    ['a loss by plan', -0.4],
  ])('%s, daily with noise and weekly', (_, perWeek) => {
    const noise = [0.4, -0.3, 0.1, -0.45, 0.25, 0, -0.1, 0.3, -0.2];
    const line = weighings(60, perWeek / 7);
    const noisy = line.map((p, i) => ({
      ...p,
      weightKg: p.weightKg + noise[i % noise.length]!,
    }));
    expect(Math.abs(pace(noisy) - perWeek)).toBeLessThan(0.05);
    expect(pace(line.filter((_, i) => i % 7 === 0))).toBeCloseTo(perWeek, 10);
  });

  it('one old weighing does not decide the pace after a long gap (OCT-1408)', () => {
    // 75 kg half a year ago, then 78.0 → 77.25 every 3 days up to yesterday.
    const w = [
      { date: addDays(today, -180), weightKg: 75 },
      ...Array.from({ length: 6 }, (_, i) => ({
        date: addDays(today, 3 * i - 16),
        weightKg: 78 - 0.15 * i,
      })),
    ];
    expect(pace(w)).toBeCloseTo(-0.35, 10);
  });
});

describe('suggestNorm', () => {
  it('maintain: the expenditure itself', () => {
    expect(suggestNorm(exp(2400), profile, 2500, today)).toMatchObject({
      kcal: 2400,
      floorHit: false,
      capped: false,
    });
  });

  it('adds the pace delta of the goal', () => {
    const p = { ...profile, goal: 'lose' as const };
    const norm = calculateNorm(p, today);
    if (norm.status !== 'ok') throw new Error();
    // 0.5 % of 80 kg a week → −440 kcal a day.
    expect(norm.steps.deltaKcal).toBe(-440);
    expect(suggestNorm(exp(2400), p, null, today)?.kcal).toBe(1960);
  });

  it('limits the step to ±250 from the current norm', () => {
    expect(suggestNorm(exp(3000), profile, 2500, today)).toMatchObject({
      kcal: 2750,
      capped: true,
    });
    expect(suggestNorm(exp(2000), profile, 2500, today)?.kcal).toBe(2250);
    expect(suggestNorm(exp(2750), profile, 2500, today)?.capped).toBe(false);
  });

  it('no limit with capStep: false or without a current norm', () => {
    expect(
      suggestNorm(exp(3000), profile, 2500, today, { capStep: false }),
    ).toMatchObject({ kcal: 3000, capped: false });
    expect(suggestNorm(exp(3000), profile, null, today)?.kcal).toBe(3000);
  });

  it('the sex floor wins over the step limit', () => {
    const lose = { ...profile, goal: 'lose' as const };
    expect(suggestNorm(exp(1700), lose, null, today)).toMatchObject({
      kcal: 1500,
      floorHit: true,
    });
    const woman = { ...lose, sex: 'female' as const };
    expect(suggestNorm(exp(1500), woman, 1500, today)).toMatchObject({
      kcal: 1250,
      capped: true,
      floorHit: false,
    });
    expect(suggestNorm(exp(1500), woman, null, today)).toMatchObject({
      kcal: 1200,
      floorHit: true,
    });
  });

  it('null for a minor, an incomplete profile or no ok expenditure', () => {
    expect(
      suggestNorm(
        exp(2400),
        { ...profile, birthDate: '2010-01-01' },
        null,
        today,
      ),
    ).toBeNull();
    expect(
      suggestNorm(exp(2400), { ...profile, activity: null }, null, today),
    ).toBeNull();
    expect(
      suggestNorm(
        { status: 'implausible', kcal: 900, days: 21 },
        profile,
        null,
        today,
      ),
    ).toBeNull();
  });

  it('percentages add up to 100 and follow macrosFor', () => {
    for (const kcal of [1200, 1830, 2410, 4000]) {
      const s = suggestNorm(exp(kcal), profile, null, today)!;
      expect(s.proteinPct + s.fatPct + s.carbsPct).toBe(100);
      expect(s.fatPct).toBe(30);
      expect(s.proteinPct).toBe(
        Math.round(
          ((macrosFor(s.kcal, { ...profile, weightKg: 80 }).proteinG * 4) /
            s.kcal) *
            100,
        ),
      );
    }
  });
});

describe('suggestNorm with a body fat goal (ADR-0070 §6)', () => {
  it('gives the protein calculateNorm gives for the same kcal', () => {
    const p: Profile = {
      ...profile,
      goal: 'lose',
      weightKg: 82,
      targetWeightKg: 76,
      targetFatPct: 15,
    };
    const norm = calculateNorm(p, today);
    if (norm.status !== 'ok') throw new Error(norm.status);
    const s = suggestNorm(
      exp(norm.kcal - norm.steps.deltaKcal),
      p,
      null,
      today,
    )!;
    expect(s.kcal).toBe(norm.kcal);
    expect(norm.proteinG).toBe(149);
    expect(s.proteinPct).toBe(Math.round((149 * 400) / norm.kcal));
  });
});

describe('offerVisible', () => {
  const s = {
    kcal: 2000,
    proteinPct: 25,
    fatPct: 30,
    carbsPct: 45,
    floorHit: false,
    capped: false,
  };
  const on = { enabled: null, snoozedUntil: null, adaptiveAt: null };
  const day = '2026-12-10';

  it('offers a difference of exactly 100 kcal, not 90', () => {
    expect(offerVisible(s, 1900, on, day)).toBe(true);
    expect(offerVisible(s, 2100, on, day)).toBe(true);
    expect(offerVisible(s, 1910, on, day)).toBe(false);
  });

  it('hides without a suggestion, a current norm or with suggestions off', () => {
    expect(offerVisible(null, 1500, on, day)).toBe(false);
    expect(offerVisible(s, null, on, day)).toBe(false);
    expect(offerVisible(s, 1500, { ...on, enabled: false }, day)).toBe(false);
    expect(offerVisible(s, 1500, { ...on, enabled: true }, day)).toBe(true);
  });

  it('«Not now» hides it until the snooze day, inclusive of exactly 7 days', () => {
    const snoozedUntil = addDays('2026-12-03', 7);
    expect(offerVisible(s, 1500, { ...on, snoozedUntil }, '2026-12-09')).toBe(
      false,
    );
    expect(offerVisible(s, 1500, { ...on, snoozedUntil }, day)).toBe(true);
  });

  it('«Not now» on a Tuesday hides it until Monday (ADR-0057 §3)', () => {
    const snoozedUntil = nextCheckinDay('2026-12-08');
    const visible = (today: string) =>
      offerVisible(s, 1500, { ...on, snoozedUntil }, today);
    expect(visible('2026-12-08')).toBe(false);
    expect(visible('2026-12-13')).toBe(false);
    expect(visible('2026-12-14')).toBe(true);
  });

  it('waits a week after an applied suggestion', () => {
    const adaptiveAt = '2026-12-03';
    expect(offerVisible(s, 1500, { ...on, adaptiveAt }, '2026-12-09')).toBe(
      false,
    );
    expect(offerVisible(s, 1500, { ...on, adaptiveAt }, day)).toBe(true);
  });
});
