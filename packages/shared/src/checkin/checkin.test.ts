import { describe, expect, it } from 'vitest';
import { activityOf } from '../activity.js';
import { addDays } from '../dates.js';
import { summarize, type DayTotals } from '../diary/summarize.js';
import type { EnergyDay } from '../energy.js';
import {
  actualExpenditure,
  suggestNorm,
  type Expenditure,
} from '../norm/adaptive.js';
import type { EffectiveNorm } from '../norm/calculate.js';
import type { Profile } from '../norm/schemas.js';
import { buildReport, type ReportMeal } from '../report/report.js';
import { reportPlan, weightOf } from '../report/weight.js';
import type { Weighing } from '../weight/schemas.js';
import { weightTrend } from '../weight/trend.js';
import { goalProgress, weekCheckin, type CheckinSettings } from './checkin.js';

// A Wednesday: the past week is Mon 2026-02-23 … Sun 2026-03-01.
const today = '2026-03-04';
const MONDAY = '2026-02-23';
const SUNDAY = '2026-03-01';

/** Every day from 28 days before today to today, as `periodDays` builds them. */
const days = (kcal: number, meals = 2, on = today): DayTotals[] =>
  Array.from({ length: 29 }, (_, i) => ({
    date: addDays(on, i - 28),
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
const NORM: EffectiveNorm = {
  source: 'calculated',
  kcal: 2400,
  proteinG: 150,
  fatG: 80,
  carbsG: 270,
};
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
    energy: [],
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
    expect(c.pace).toMatchObject({
      kgPerWeek: e.kgPerWeek,
      days: e.days,
      from: e.from,
      to: e.to,
    });

    // The report goes by the smoothed trend: about the same pace, the same plan and verdict.
    const plan = reportPlan(LOSE, today);
    const report = weightOf(
      w,
      addDays(today, -21),
      addDays(today, -1),
      d,
      NORM,
      plan,
    )!;
    expect(c.pace.kgPerWeek).toBeCloseTo(report.perWeek!, 1);
    expect(c.pace.verdict).toBe(report.verdict);
    expect(c.pace.planKgPerWeek).toBe(report.planKgPerWeek);
    expect(c.pace.toGoalKg).toBeCloseTo(80 - weightTrend(w)!.at(-1)!, 10);
  });

  it('the pace takes the window of the expenditure, which food may shorten (ADR-0087 §1)', () => {
    const w = weighings(60, -0.05);
    const food = Array.from({ length: 25 }, (_, i) => ({
      ...days(2000)[0]!,
      date: addDays(today, i - 25),
    }));
    const c = run({ days: food, weighings: w });
    // 25 days with meals are 80 % of 31; the weight alone would take 42.
    expect(c.expenditure).toMatchObject({ status: 'ok', days: 31 });
    expect(c.pace).toMatchObject({ days: 31, from: addDays(today, -31) });
    const odd = run({ days: food.map((d) => ({ ...d, kcal: 300 })) });
    expect(odd.expenditure).toMatchObject({ status: 'implausible', days: 31 });
    expect(odd.pace).toMatchObject({ days: 31 });
    // Without food the pace is still there.
    const none = run({ days: days(0, 0), weighings: w });
    expect(none.expenditure.status).toBe('insufficient');
    expect(none.pace).toMatchObject({ status: 'ok', days: 42 });
  });

  describe('the start of the week (OCT-1408)', () => {
    /** Old weighings every other day up to `gap` days before Monday, then the week's own. */
    const week = (gap: number, ...own: [date: string, kg: number][]) => [
      ...Array.from({ length: 5 }, (_, i) => ({
        date: addDays(MONDAY, -gap - 2 * (4 - i)),
        weightKg: 75,
      })),
      ...own.map(([date, weightKg]) => ({ date, weightKg })),
    ];
    const TUESDAY = addDays(MONDAY, 1);

    it('a gap of half a year: counted from the first weighing inside', () => {
      const w = week(
        180,
        [TUESDAY, 78],
        [addDays(MONDAY, 3), 77],
        [SUNDAY, 75.5],
      );
      const { weight } = run({ weighings: w });
      const trend = weightTrend(w)!;
      expect(weight).toEqual({
        status: 'ok',
        startKg: trend[5],
        endKg: trend.at(-1),
        changeKg: trend.at(-1)! - trend[5]!,
        startedOn: TUESDAY,
        count: 3,
      });
    });

    it('a weighing 7 days before Monday is the start, 8 days is not', () => {
      const own: [string, number][] = [
        [TUESDAY, 78],
        [SUNDAY, 77],
      ];
      const near = run({ weighings: week(7, ...own) }).weight;
      expect(near).toMatchObject({ status: 'ok', startKg: 75, count: 2 });
      expect(near).not.toHaveProperty('startedOn');
      expect(run({ weighings: week(8, ...own) }).weight).toMatchObject({
        status: 'ok',
        startedOn: TUESDAY,
      });
    });

    it('one weighing in the week needs a recent one before it: no change, not 0.0', () => {
      const own: [string, number] = [SUNDAY, 78];
      expect(run({ weighings: week(8, own) }).weight).toEqual({
        status: 'insufficient',
        count: 1,
      });
      expect(run({ weighings: week(7, own) }).weight).toMatchObject({
        status: 'ok',
        count: 1,
      });
    });

    it('weekly weighings: a change on any day but Monday, the start itself', () => {
      const weekly = (day: string) =>
        Array.from({ length: 9 }, (_, i) => ({
          date: addDays(day, 7 * (i - 8)),
          weightKg: 80 - 0.5 * i,
        }));
      const c = run({ weighings: weekly(TUESDAY) }).weight;
      if (c.status !== 'ok') throw new Error('weight');
      expect(c.changeKg).toBeLessThan(0);
      expect(run({ weighings: weekly(MONDAY) }).weight).toEqual({
        status: 'insufficient',
        count: 1,
      });
    });

    it('only recent weighings before Monday: no change and none in the week', () => {
      expect(run({ weighings: week(3) }).weight).toEqual({
        status: 'insufficient',
        count: 0,
      });
    });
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
    if (c.pace.status !== 'ok') throw new Error(c.pace.status);
    // The pace is ready: the same trend its distance to the goal is counted from.
    expect(c.conclusion).toEqual({
      kind: 'goal_reached',
      targetKg: 80,
      trendKg: expect.closeTo(80 - c.pace.toGoalKg!, 10),
    });
    expect(c.card.state).toBe('goal_reached');
  });

  it.each([
    ['lose', 75],
    ['gain', 85],
  ] as const)(
    'OCT-1417: %s, the pace is not ready → the trend, not the target',
    (goal, kg) => {
      const c = run({
        weighings: weighings(3, 0, kg),
        profile: { ...LOSE, goal },
      });
      expect(c.pace.status).toBe('insufficient');
      expect(c.conclusion).toEqual({
        kind: 'goal_reached',
        targetKg: 80,
        trendKg: expect.closeTo(kg, 10),
      });
    },
  );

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

  it('takes «wait» from normAdvice, after «Goal reached» (ADR-0087 §3)', () => {
    const o = { days: days(2600), weighings: weighings(60) };
    const c = run(o);
    expect(c.conclusion).toEqual({
      kind: 'wait',
      reason: 'not_tried',
      avgKcal: 2600,
    });
    expect(c.card).toEqual({ show: true, state: 'wait' });
    expect(
      run({ ...o, profile: { ...LOSE, targetWeightKg: 91 } }).conclusion?.kind,
    ).toBe('goal_reached');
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
        energy: [],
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

/** Finished days from 28 days before the week: `before` each, then the week itself. */
const energy = (
  week: number | (number | null)[],
  before: number | null = 400,
): EnergyDay[] =>
  [
    ...Array<number | null>(28).fill(before),
    ...(typeof week === 'number' ? Array<number>(7).fill(week) : week),
  ].flatMap((activeKcal, i) =>
    activeKcal === null
      ? []
      : [{ date: addDays(MONDAY, i - 28), activeKcal, final: true }],
  );

describe('weekCheckin: activity (ADR-0079 §4)', () => {
  const LEVELS = {
    dropped: energy([300, 300, 140, 300, 300, 300, null]),
    above: energy(600),
    usual: energy(400),
    profile_low: energy(300, 310),
    gap: energy(100),
    few: energy([300, 300, 300, null, null, null, null]),
    no_baseline: energy(500, null),
  };
  const SLOW = weighings(60, -0.01);
  const ON_PLAN = weighings(60, -0.07);
  const level = (o: Parameters<typeof run>[0]) => run(o).activity;

  it('is activityOf for the past week with the pace of the window', () => {
    const c = run({ energy: LEVELS.dropped });
    if (c.pace.status !== 'ok') throw new Error('pace');
    expect(c.activity).toEqual(
      activityOf({
        energy: LEVELS.dropped,
        from: MONDAY,
        to: SUNDAY,
        today,
        profile: LOSE,
        norm: NORM,
        lowIntake: false,
        weight: { verdict: c.pace.verdict, perWeek: c.pace.kgPerWeek },
      }),
    );
    expect(c.activity).toMatchObject({
      level: 'dropped',
      days: 6,
      of: 7,
      step: { kind: 'day', weekday: 3, kcal: 140 },
    });
  });

  it.each(Object.entries(LEVELS))(
    'AC-2.1: %s: the report for the same week says the same',
    (name, e) => {
      const w = SLOW;
      const meals: ReportMeal[] = days(2000)
        .filter((d) => d.date >= MONDAY && d.date <= SUNDAY)
        .map((d) => ({
          localDate: d.date,
          eatenAt: `${d.date}T12:00:00Z`,
          tzOffsetMin: 0,
          mealType: 'lunch',
          kcal: d.kcal,
          proteinG: 0,
          fatG: 0,
          carbsG: 0,
          items: [{ name: 'Dish', grams: null, kcal: d.kcal }],
        }));
      const report = buildReport({
        from: MONDAY,
        to: SUNDAY,
        today,
        meals,
        drinks: [],
        weighings: w,
        norm: NORM,
        plan: reportPlan(LOSE, today),
        profileUpdatedOn: null,
        activity: { energy: e, profile: LOSE, norm: NORM, weighings: w },
      });
      const c = run({ energy: e, weighings: w });
      expect(c.activity?.level).toBe(name);
      // The step may differ: a week alone has no pace for the report, the check-in takes 21 days or more.
      expect({ ...c.activity, step: null }).toEqual({
        ...report.activity,
        step: null,
      });
    },
  );

  it('no counted days or no profile: null (AC-4.11)', () => {
    expect(level({})).toBeNull();
    const unfinished = energy(300).map((d) => ({ ...d, final: false }));
    expect(level({ energy: unfinished })).toBeNull();
    expect(level({ energy: LEVELS.dropped, profile: null })).toBeNull();
  });

  it('compares with the profile only for a calculated norm', () => {
    const e = LEVELS.profile_low;
    expect(
      level({ energy: e, norm: { ...NORM, source: 'manual' } })?.level,
    ).toBe('usual');
    expect(level({ energy: e, norm: null })?.level).toBe('usual');
  });

  it('AC-3.2: no step below the intake floor or ahead of the plan', () => {
    const e = LEVELS.dropped;
    expect(level({ energy: e, days: days(1499) })).toMatchObject({
      level: 'dropped',
      step: null,
    });
    expect(level({ energy: e, days: days(1500) })?.step).not.toBeNull();
    expect(level({ energy: e, weighings: weighings(60, -0.3) })?.step).toBe(
      null,
    );
  });

  it('AC-3.2: goal "maintain": a falling weight forbids the step, a rising one does not', () => {
    const profile = {
      ...LOSE,
      goal: 'maintain' as const,
      targetWeightKg: null,
    };
    const e = LEVELS.dropped;
    const step = (perDay: number) =>
      level({ energy: e, profile, weighings: weighings(60, perDay) })?.step;
    expect(step(-0.1)).toBeNull();
    expect(step(0.1)).toMatchObject({ kind: 'day' });
  });

  it('AC-3.1: as usual: a step without a day only behind the plan', () => {
    const e = LEVELS.usual;
    expect(level({ energy: e, weighings: SLOW })?.step).toEqual({
      kind: 'any',
    });
    expect(level({ energy: e, weighings: ON_PLAN })?.step).toBeNull();
    // Too few weighings: the pace is unknown.
    expect(level({ energy: e, weighings: [] })?.step).toBeNull();
  });

  it('AC-5.2: goal "gain" behind the plan and above usual: the step is about food', () => {
    const profile = { ...LOSE, goal: 'gain' as const, targetWeightKg: 100 };
    const w = weighings(60, 0.005);
    expect(
      level({ energy: LEVELS.above, profile, weighings: w })?.step,
    ).toEqual({ kind: 'food' });
    expect(
      level({ energy: LEVELS.dropped, profile, weighings: w })?.step,
    ).toBeNull();
  });

  it('AC-6.1, AC-4.10: changes nothing else in the check-in', () => {
    const { activity: none, ...plain } = run();
    expect(none).toBeNull();
    for (const e of Object.values(LEVELS)) {
      const { activity, ...rest } = run({ energy: e });
      expect(activity).not.toBeNull();
      expect(rest).toEqual(plain);
    }
  });
});
