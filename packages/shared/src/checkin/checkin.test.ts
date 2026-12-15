import { describe, expect, it } from 'vitest';
import { addDays } from '../dates.js';
import { summarize, type DayTotals } from '../diary/summarize.js';
import {
  actualExpenditure,
  suggestNorm,
  type Expenditure,
} from '../norm/adaptive.js';
import type { Macros } from '../norm/calculate.js';
import type { Profile } from '../norm/schemas.js';
import { reportPlan, weightOf } from '../report/weight.js';
import type { Weighing } from '../weight/schemas.js';
import { weightTrend } from '../weight/trend.js';
import { goalProgress, weekCheckin, type CheckinSettings } from './checkin.js';

// A Wednesday: the past week is Mon 2026-02-23 … Sun 2026-03-01.
const today = '2026-03-04';
const MONDAY = '2026-02-23';
const SUNDAY = '2026-03-01';

/** Every day from 21 days before today to today, as `periodDays` builds them. */
const days = (kcal: number, meals = 2, on = today): DayTotals[] =>
  Array.from({ length: 22 }, (_, i) => ({
    date: addDays(on, i - 21),
    meals,
    kcal: meals ? kcal : 0,
    proteinG: 0,
    fatG: 0,
    carbsG: 0,
  }));

/** Daily weighings over `n` days ending yesterday, changing by `perDay`. */
const weighings = (n: number, perDay = 0, start = 90, on = today): Weighing[] =>
  Array.from({ length: n }, (_, i) => ({
    date: addDays(on, i - n),
    weightKg: start + perDay * i,
  }));

const LOSE: Profile = {
  sex: 'male',
  birthDate: '1990-01-01',
  heightCm: 180,
  weightKg: 90,
  activity: 'moderate',
  goal: 'lose',
  targetWeightKg: 80,
  deadline: null,
};
const NORM: Macros = { kcal: 2400, proteinG: 150, fatG: 80, carbsG: 270 };
const SETTINGS: CheckinSettings = {
  normSuggestEnabled: null,
  normSnoozedUntil: null,
  adaptiveAt: null,
  checkinSeenWeek: null,
  goalKeptAtKg: null,
};

const run = (o: Partial<Parameters<typeof weekCheckin>[0]> = {}) =>
  weekCheckin({
    days: days(2000),
    weighings: weighings(60, -0.05),
    profile: LOSE,
    norm: NORM,
    settings: SETTINGS,
    today,
    ...o,
  })!;

const ok = (e: Expenditure) => {
  if (e.status !== 'ok') throw new Error(`expected ok, got ${e.status}`);
  return e;
};

describe('weekCheckin', () => {
  it('AC-1.7: the numbers are the ones of the week, weight, expenditure and report', () => {
    const d = days(2000);
    const w = weighings(60, -0.05);
    const c = run({ days: d, weighings: w });
    expect([c.from, c.to]).toEqual([MONDAY, SUNDAY]);
    const week = d.filter((x) => x.date >= MONDAY && x.date <= SUNDAY);
    expect(c.week).toEqual(summarize(week, NORM, today));
    expect(c.week.average!.kcal).toBe(2000);

    const upToSunday = w.filter((x) => x.date <= SUNDAY);
    const trend = weightTrend(upToSunday)!;
    expect(c.weight).toEqual({
      status: 'ok',
      startKg: trend[upToSunday.findIndex((x) => x.date === MONDAY)],
      endKg: trend.at(-1),
      changeKg:
        trend.at(-1)! - trend[upToSunday.findIndex((x) => x.date === MONDAY)]!,
      count: 7,
    });

    const e = ok(actualExpenditure(d, w, today));
    expect(c.expenditure).toEqual(e);
    if (c.pace.status !== 'ok') throw new Error('pace');
    expect(c.pace.kgPerWeek).toBeCloseTo(e.trendChangeKg / 3, 10);

    // The report over the same 21 days compares the same pace with the same plan.
    const plan = reportPlan(LOSE, today);
    const report = weightOf(
      w,
      addDays(today, -21),
      addDays(today, -1),
      d,
      NORM,
      plan,
    )!;
    expect(c.pace.kgPerWeek).toBeCloseTo(report.perWeek!, 10);
    expect(c.pace.verdict).toBe(report.verdict);
    expect(c.pace.planKgPerWeek).toBe(report.planKgPerWeek);
    expect(c.pace.toGoalKg).toBeCloseTo(80 - e.trendKg, 10);
  });

  it('AC-2.5: the pace without meals; the expenditure is short of data', () => {
    const c = run({ days: days(0, 0) });
    expect(c.pace.status).toBe('ok');
    expect(c.expenditure.status).toBe('insufficient');
    expect(c.conclusion).toEqual({ kind: 'insufficient' });
  });

  it('E-2.1: without a goal only the actual pace', () => {
    const c = run({ profile: { ...LOSE, goal: null, targetWeightKg: null } });
    expect(c.pace).toMatchObject({
      status: 'ok',
      planKgPerWeek: null,
      verdict: null,
      toGoalKg: null,
    });
  });

  it('E-5: few weighings → the pace is ready by the weight rules only', () => {
    const w = [
      { date: addDays(today, -3), weightKg: 90 },
      { date: addDays(today, -2), weightKg: 90 },
    ];
    const c = run({ weighings: w });
    expect(c.pace).toEqual({
      status: 'insufficient',
      weighings: 2,
      weighingsNeeded: 2,
      tooClose: true,
      readyOn: addDays(today, 8),
    });
    // The week and its weight stay independent (E-1, E-3).
    expect(c.week.daysWithMeals).toBe(7);
    // Sunday's weighing counts in the week, but two give no trend.
    expect(c.weight).toEqual({ status: 'insufficient', count: 1 });
  });

  it('AC-3.5: the trend at the target → goal reached, before any suggestion', () => {
    const c = run({ weighings: weighings(60, -0.05, 82) });
    expect(c.conclusion).toEqual({ kind: 'goal_reached', targetKg: 80 });
    expect(c.card.state).toBe('goal_reached');
  });

  it('E-11: «Keep going» with this target → no goal reached', () => {
    const c = run({
      weighings: weighings(60, -0.05, 82),
      settings: { ...SETTINGS, goalKeptAtKg: 80 },
    });
    expect(c.conclusion?.kind).not.toBe('goal_reached');
    // A new target asks again.
    expect(
      run({
        weighings: weighings(60, -0.05, 82),
        settings: { ...SETTINGS, goalKeptAtKg: 81 },
      }).conclusion?.kind,
    ).toBe('goal_reached');
  });

  it('AC-3.1–3.3: a suggestion 100 kcal off or more; else the norm fits', () => {
    const c = run();
    const e = ok(c.expenditure);
    const s = suggestNorm(e, LOSE, NORM.kcal, today)!;
    expect(c.conclusion).toEqual({
      kind: 'suggestion',
      suggestion: s,
      answered: false,
    });
    const uncapped = suggestNorm(e, LOSE, null, today)!;
    expect(
      run({ norm: { ...NORM, kcal: uncapped.kcal + 90 } }).conclusion,
    ).toEqual({
      kind: 'norm_fits',
    });
  });

  it('an answered suggestion stays a suggestion; the switch does not answer it', () => {
    const snoozed = { ...SETTINGS, normSnoozedUntil: addDays(today, 5) };
    expect(run({ settings: snoozed }).conclusion).toMatchObject({
      kind: 'suggestion',
      answered: true,
    });
    const applied = { ...SETTINGS, adaptiveAt: addDays(today, -2) };
    expect(run({ settings: applied }).conclusion).toMatchObject({
      answered: true,
    });
    const off = run({ settings: { ...SETTINGS, normSuggestEnabled: false } });
    expect(off.conclusion).toMatchObject({
      kind: 'suggestion',
      answered: false,
    });
    expect(off.card.show).toBe(false);
  });

  it('E-6: without a norm or a profile no conclusion about the norm', () => {
    expect(run({ norm: null }).conclusion).toBeNull();
    const c = run({ profile: null });
    expect(c.conclusion).toBeNull();
    expect(c.pace).toMatchObject({ planKgPerWeek: null, toGoalKg: null });
    expect(c.card).toEqual({ show: true, state: null });
  });

  it('E-7: under 18 → no check-in; an unknown age has one', () => {
    expect(
      weekCheckin({
        days: days(2000),
        weighings: [],
        profile: { ...LOSE, birthDate: '2010-01-01' },
        norm: NORM,
        settings: SETTINGS,
        today,
      }),
    ).toBeNull();
    expect(run({ profile: { ...LOSE, birthDate: null } })).not.toBeNull();
  });

  it('E-2, AC-1.3: the card is hidden for an empty or seen week', () => {
    expect(run().card).toEqual({ show: true, state: 'suggestion' });
    const before = weighings(60, -0.05).filter((w) => w.date < MONDAY);
    const empty = days(2000).map((d) =>
      d.date >= MONDAY && d.date <= SUNDAY ? { ...d, meals: 0, kcal: 0 } : d,
    );
    expect(run({ days: empty, weighings: before }).card.show).toBe(false);
    // A drink alone makes the week not empty.
    const drink = empty.map((d) =>
      d.date === MONDAY ? { ...d, kcal: 120 } : d,
    );
    expect(run({ days: drink, weighings: before }).card.show).toBe(true);
    // A weighing alone too.
    expect(run({ days: empty }).card.show).toBe(true);
    expect(
      run({ settings: { ...SETTINGS, checkinSeenWeek: MONDAY } }).card.show,
    ).toBe(false);
    expect(
      run({ settings: { ...SETTINGS, checkinSeenWeek: addDays(MONDAY, -7) } })
        .card.show,
    ).toBe(true);
  });

  /** The check-in as seen on `on`, with the data up to that day. */
  const runOn = (on: string, checkinSeenWeek: string | null = null) =>
    run({
      days: days(2000, 2, on),
      weighings: weighings(60, -0.05, 90, on),
      settings: { ...SETTINGS, checkinSeenWeek },
      today: on,
    });

  it.each([
    ['Monday', '2026-03-02'],
    ['Sunday', '2026-03-08'],
  ])(
    'today is %s: the week that ended before it, shown until seen',
    (_, on) => {
      const c = runOn(on);
      expect([c.from, c.to]).toEqual([MONDAY, SUNDAY]);
      expect(c.card.show).toBe(true);
      // Seen on Monday stays seen through Sunday.
      expect(runOn(on, MONDAY).card.show).toBe(false);
    },
  );

  it('the next Monday: a new week, shown again', () => {
    const c = runOn('2026-03-09', MONDAY);
    expect([c.from, c.to]).toEqual(['2026-03-02', '2026-03-08']);
    expect(c.card.show).toBe(true);
  });
});

describe('goalProgress', () => {
  // Down from 90 to 75 over 10 days, then a single weighing today.
  const fall = weighings(10, -1.5);

  it('judges by the trend up to yesterday, not the last weighing (ADR-0057 §5)', () => {
    const g = goalProgress(
      { ...LOSE, targetWeightKg: 79 },
      [...fall, { date: today, weightKg: 70 }],
      today,
    )!;
    // The last weighing is below the target; the lagging trend is not.
    expect(fall.at(-1)!.weightKg).toBeLessThan(79);
    expect(g.trendKg).toBeCloseTo(weightTrend(fall)!.at(-1)!);
    expect(g.trendKg!).toBeGreaterThan(79);
    expect(g.reached).toBe(false);
    expect(
      goalProgress({ ...LOSE, targetWeightKg: 85 }, fall, today)!.reached,
    ).toBe(true);
  });

  it('gain: the trend below the target with the last weighing above → not reached', () => {
    const rise = weighings(10, 1.5, 60);
    const gain: Profile = { ...LOSE, goal: 'gain', targetWeightKg: 72 };
    expect(rise.at(-1)!.weightKg).toBeGreaterThan(72);
    expect(goalProgress(gain, rise, today)!.reached).toBe(false);
    expect(
      goalProgress({ ...gain, targetWeightKg: 65 }, rise, today)!.reached,
    ).toBe(true);
  });

  it('no trend below 3 weighings; none without a lose / gain target', () => {
    expect(goalProgress(LOSE, weighings(2), today)).toEqual({
      targetKg: 80,
      trendKg: null,
      reached: false,
    });
    expect(goalProgress({ ...LOSE, goal: 'maintain' }, fall, today)).toBeNull();
    expect(
      goalProgress({ ...LOSE, targetWeightKg: null }, fall, today),
    ).toBeNull();
  });
});
