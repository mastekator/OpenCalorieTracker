import { describe, expect, it } from 'vitest';
import { addDays } from '../dates.js';
import type { EnergyDay } from '../energy.js';
import type { Goal, Profile } from '../norm/schemas.js';
import { toldByWeight, type WeightReason } from './findings.js';
import {
  buildReport,
  withoutActivity,
  type ReportData,
  type ReportDataV2,
  type ReportInput,
  type ReportMeal,
} from './report.js';

const FROM = '2026-11-02';
const DAYS = 14;
const TO = addDays(FROM, DAYS - 1);
const TODAY = addDays(TO, 1);
const NORM = { kcal: 2000, proteinG: 100, fatG: 70, carbsG: 250 };
/** A moderate level assumes 703 kcal of movement. */
const PROFILE: Profile = {
  sex: 'male',
  birthDate: '1996-01-01',
  heightCm: 180,
  weightKg: 80,
  activity: 'moderate',
  goal: 'lose',
  targetWeightKg: null,
  deadline: null,
};

const meal = (localDate: string, kcal: number, protein = 100): ReportMeal => ({
  localDate,
  eatenAt: `${localDate}T12:00:00Z`,
  tzOffsetMin: 0,
  mealType: 'lunch',
  kcal,
  proteinG: protein,
  fatG: 70,
  carbsG: 250,
  items: [{ name: 'Dish', grams: null, kcal }],
});
/** Four meals of a type each, so no meal share is a finding. */
const day = (date: string, kcal: number, protein?: number): ReportMeal[] =>
  (['breakfast', 'lunch', 'dinner', 'snack'] as const).map((mealType) => ({
    ...meal(date, kcal / 4, (protein ?? 100) / 4),
    fatG: 70 / 4,
    carbsG: 250 / 4,
    mealType,
  }));
const eaten = (kcal: number, protein?: number, n = DAYS) =>
  Array.from({ length: n }, (_, i) =>
    day(addDays(FROM, i), kcal, protein),
  ).flat();
const energy = (now: number, before: number | null, n = DAYS): EnergyDay[] =>
  [
    ...(before === null
      ? []
      : Array.from({ length: 28 }, (_, i) => [i - 28, before] as const)),
    ...Array.from({ length: n }, (_, i) => [i, now] as const),
  ].map(([i, activeKcal]) => ({
    date: addDays(FROM, i),
    activeKcal,
    final: true,
  }));
/** Daily weighings that move by `perWeek`; an odd base, to look for it in the snapshot. */
const weighings = (perWeek: number) =>
  Array.from({ length: 44 }, (_, i) => ({
    date: addDays(FROM, i - 30),
    weightKg: 81.37 + (perWeek * (i - 30)) / 7,
  }));

const LEVELS = {
  dropped: energy(300, 500),
  above: energy(700, 500),
  usual: energy(500, 500),
  profile_low: energy(300, 310),
  no_baseline: energy(500, null),
  gap: energy(100, 500),
  few: energy(300, 500, 3),
};

type Options = Partial<ReportInput> & {
  goal?: Goal;
  /** kg a week; the plan is 0.5. */
  pace?: number;
  days?: EnergyDay[];
};
const report = ({
  goal = 'lose',
  pace,
  days = LEVELS.dropped,
  ...input
}: Options = {}) => {
  const all = pace === undefined ? [] : weighings(pace);
  return buildReport({
    from: FROM,
    to: TO,
    today: TODAY,
    meals: eaten(2000),
    drinks: [],
    weighings: input.weight === false ? [] : all,
    norm: NORM,
    plan: { goal, kgPerWeek: goal === 'maintain' ? 0 : 0.5 },
    profileUpdatedOn: null,
    activity: {
      energy: days,
      profile: { ...PROFILE, goal },
      norm: { source: 'calculated' },
      weighings: all,
    },
    ...input,
  });
};
const found = (r: ReportDataV2) =>
  r.findings.filter((f) => f.topic === 'activity').map((f) => f.id);
const reasons = (r: ReportDataV2) =>
  ('reasons' in r.weightBlock ? (r.weightBlock.reasons ?? []) : []).filter(
    (x) => x.id.startsWith('activity_'),
  );
const reasonIds = (r: ReportDataV2) => reasons(r).map((x) => x.id);

describe('activity findings (AC-4.2, AC-5.1)', () => {
  it('a breakfast alone today takes away neither the item nor its step (OCT-1494)', () => {
    const today = addDays(FROM, 6);
    const r = report({
      to: today,
      today,
      days: energy(300, 500, 6),
      meals: [...eaten(1650, 100, 6), meal(today, 200)],
    });
    expect(Math.round(r.summary.average!.kcal)).toBe(1443);
    expect(r.lowIntake).toBe(false);
    expect(found(r)).toEqual(['activity.dropped']);
    expect(r.activity?.step).toBeTruthy();
  });

  it.each([
    ['dropped', 'lose', ['activity.dropped']],
    ['dropped', 'maintain', ['activity.dropped']],
    ['dropped', 'gain', []],
    ['profile_low', 'lose', ['activity.profile_low']],
    ['profile_low', 'maintain', ['activity.profile_low']],
    ['profile_low', 'gain', []],
    ['above', 'lose', ['activity.above']],
    ['above', 'maintain', ['activity.above']],
    ['above', 'gain', ['activity.above']],
    ['usual', 'lose', []],
    ['no_baseline', 'lose', []],
    ['gap', 'lose', []],
    ['few', 'lose', []],
  ] as const)('%s, %s: %j', (level, goal, ids) => {
    const r = report({ goal, days: LEVELS[level] });
    expect(r.activity?.level).toBe(level);
    expect(found(r)).toEqual(ids);
  });

  it('has only the average and the usual level in values', () => {
    const r = report({ days: LEVELS.profile_low });
    expect(r.activity?.profileKcal).toBe(700);
    expect(r.findings.find((f) => f.topic === 'activity')).toMatchObject({
      kind: 'improve',
      values: { average: 300, usual: 310 },
      details: 'activity',
    });
    const { values } = report({
      days: energy(300, null),
    }).findings.find((f) => f.topic === 'activity')!;
    expect(values).toEqual({ average: 300 });
  });

  it('more movement is no success when the weight is ahead, or behind for a gain', () => {
    const above = { days: LEVELS.above };
    expect(found(report({ ...above, pace: -0.5 }))).toEqual(['activity.above']);
    expect(found(report({ ...above, pace: -1 }))).toEqual([]);
    expect(found(report({ ...above, goal: 'gain', pace: 0.1 }))).toEqual([]);
    expect(found(report({ ...above, goal: 'gain', pace: 0.5 }))).toEqual([
      'activity.above',
    ]);
  });

  it('low intake: the numbers stay, no findings, reasons or step', () => {
    for (const [days, goal, pace] of [
      [LEVELS.dropped, 'lose', -0.1],
      [LEVELS.above, 'gain', 0.1],
    ] as const) {
      const r = report({ meals: eaten(1400), days, goal, pace });
      expect(r.activity).toMatchObject({ days: DAYS, step: null });
      expect(found(r)).toEqual([]);
      expect(reasonIds(r)).toEqual([]);
    }
  });

  it('is null without counted days or with the switch off', () => {
    expect(report({ days: [] }).activity).toBeNull();
    expect(report({ activity: null }).activity).toBeNull();
  });
});

describe('the place of an activity finding', () => {
  const improve = (r: ReportDataV2) =>
    r.findings.filter((f) => f.kind === 'improve').map((f) => f.id);

  it('is the main finding only without another "improve" (AC-4.3)', () => {
    const alone = report();
    expect(improve(alone)).toEqual(['activity.dropped']);
    expect(alone.takeaway).toBe('activity.dropped');
    // A smaller deviation, still ahead of the activity.
    const two = report({ meals: eaten(2000, 85) });
    expect(improve(two)).toEqual(['macro.protein', 'activity.dropped']);
    expect(two.takeaway).toBe('macro.protein');
  });

  it('is never below the third place', () => {
    const r = report({ meals: eaten(2600, 10) });
    expect(improve(r).length).toBeGreaterThan(3);
    expect(improve(r)[2]).toBe('activity.dropped');
    const scores = r.findings
      .filter((f) => f.topic !== 'activity')
      .map((f) => f.score);
    expect(scores).toEqual(scores.toSorted((a, b) => b - a));
  });

  it('is in "What helped" with the weight on plan (AC-4.5)', () => {
    const r = report({ days: LEVELS.above, pace: -0.5 });
    expect(r.weightBlock.verdict).toBe('on_plan');
    expect(
      'helped' in r.weightBlock &&
        r.weightBlock.helped.slice(0, 3).map((f) => f.id),
    ).toContain('activity.above');
  });
});

describe('activity reasons (AC-4.4, AC-5.2)', () => {
  it.each([
    ['dropped', 'lose', -0.1, ['activity_drop']],
    ['dropped', 'lose', 0.5, ['activity_drop']],
    ['dropped', 'maintain', 0.5, ['activity_drop']],
    ['dropped', 'maintain', -0.5, []],
    ['dropped', 'gain', 0.1, []],
    ['profile_low', 'lose', -0.1, ['activity_profile_low']],
    ['profile_low', 'maintain', 0.5, ['activity_profile_low']],
    ['above', 'gain', 0.1, ['activity_gain']],
    ['above', 'lose', -0.1, []],
    ['usual', 'lose', -0.1, []],
    ['dropped', 'lose', -0.5, []],
    ['dropped', 'lose', -1, []],
  ] as const)('%s, %s, %f kg a week: %j', (level, goal, pace, ids) => {
    expect(reasonIds(report({ days: LEVELS[level], goal, pace }))).toEqual(ids);
  });

  it('is medium, low under 80 % of the days', () => {
    const at = (n: number) =>
      reasons(
        report({
          to: addDays(FROM, 9),
          today: addDays(FROM, 10),
          days: energy(300, 500, n),
          pace: -0.1,
        }),
      )[0]?.likelihood;
    expect(at(8)).toBe('medium');
    expect(at(7)).toBe('low');
  });

  it('is not told twice (AC-4.6)', () => {
    const r = report({ pace: -0.1 });
    expect(toldByWeight(r.weightBlock)).toContain('activity.dropped');
    const gain = report({ days: LEVELS.above, goal: 'gain', pace: 0.1 });
    expect(toldByWeight(gain.weightBlock)).toContain('activity.above');
  });

  it('is ordered by deviation and stays out as the fourth', () => {
    const weekend = (kcal: number) =>
      Array.from({ length: DAYS }, (_, i) =>
        day(addDays(FROM, i), i % 7 === 5 ? kcal : 1900),
      ).flat();
    const all = (r: ReportDataV2) =>
      (r.weightBlock as { reasons: WeightReason[] }).reasons.map((x) => x.id);
    // Saturdays above the norm: medium with a share of 1, ahead of a drop of 0.4.
    const base = { meals: weekend(2600), pace: -0.1 };
    const three = all(report(base));
    expect(three.indexOf('weekdays')).toBeLessThan(
      three.indexOf('activity_drop'),
    );
    // An outdated profile weight is a smaller deviation than the drop.
    const person = {
      sex: null,
      age: null,
      heightCm: null,
      weightKg: 90,
      activity: null,
    };
    const ordered = all(report({ pace: -0.1, person }));
    expect(ordered.indexOf('activity_drop')).toBeLessThan(
      ordered.indexOf('stale_norm'),
    );
    // Three stronger reasons: gaps, few weighings and weekdays.
    const sparse = weighings(-0.1).filter((_, i) => i % 7 === 0);
    const full = report({
      meals: weekend(2600).filter(
        (m) => ![1, 2, 3, 8, 9].some((i) => m.localDate === addDays(FROM, i)),
      ),
      weighings: sparse,
    });
    expect(all(full)).toHaveLength(3);
    expect(all(full)).not.toContain('activity_drop');
    // Not told above, so it stays in "What to improve".
    expect(toldByWeight(full.weightBlock)).not.toContain('activity.dropped');
    expect(found(full)).toEqual(['activity.dropped']);
  });
});

describe('case 3 and "Weight" off (AC-4.7, E-12)', () => {
  it('with "Weight" off a breakfast today changes no activity advice (OCT-1498)', () => {
    const today = addDays(FROM, 6);
    const run = (now: ReportMeal[]) =>
      report({
        to: today,
        today,
        days: energy(500, 500, 6),
        pace: -0.1,
        weight: false,
        meals: [...eaten(1900, 100, 6), ...now],
      });
    const before = run([]);
    const after = run([meal(today, 200)]);
    expect(before.activity).toBeTruthy();
    expect(after.activity).toEqual(before.activity);
    expect(found(after)).toEqual(found(before));
  });

  it('usual activity with the weight behind: a step, not a reason', () => {
    const r = report({ days: LEVELS.usual, pace: -0.1 });
    expect(r.activity?.step).toEqual({ kind: 'any' });
    expect(found(r)).toEqual(['activity.usual']);
    expect(reasonIds(r)).toEqual([]);
  });

  it('"Weight" off: no step that rests on the weight, no finding', () => {
    const usual = report({ days: LEVELS.usual, pace: -0.1, weight: false });
    expect(usual.activity).toMatchObject({ level: 'usual', step: null });
    expect(found(usual)).toEqual([]);

    const gain = { days: LEVELS.above, goal: 'gain', pace: 0.1 } as const;
    expect(report(gain).activity?.step).toEqual({ kind: 'food' });
    const off = report({ ...gain, weight: false });
    expect(off.activity).toMatchObject({ level: 'above', step: null });
    expect(found(off)).toEqual([]);
  });

  it('"Weight" off: the real pace still forbids advice and is not in the snapshot', () => {
    const step = (pace: number) =>
      report({ pace, weight: false }).activity?.step;
    expect(step(-0.5)).not.toBeNull();
    expect(step(-1)).toBeNull();
    const r = report({ pace: -1, weight: false });
    expect(r.weight).toBeNull();
    expect(r.weightBlock).toEqual({ verdict: 'none', why: 'off' });
    expect(r.personal).toBeNull();
    // The whole snapshot differs from one without weighings only by the step.
    const none = report({ weight: false });
    expect(JSON.stringify({ ...r, activity: null })).toBe(
      JSON.stringify({ ...none, activity: null }),
    );
    expect(JSON.stringify(r)).not.toMatch(/81\.|faster|perWeek/);
  });
});

describe('withoutActivity', () => {
  it('gives the report made with the switch off', () => {
    for (const o of [
      {},
      { pace: -0.1 },
      { days: LEVELS.above, pace: -0.5 },
      { days: LEVELS.above, goal: 'gain', pace: 0.1 },
      { days: LEVELS.usual, pace: -0.1 },
      { meals: eaten(2600, 10) },
    ] satisfies Options[])
      expect(withoutActivity(report(o))).toEqual(
        report({ ...o, activity: null }),
      );
  });

  it('returns older snapshots as they are', () => {
    const v2 = report({ activity: null });
    delete v2.activity;
    expect(withoutActivity(v2)).toBe(v2);
    const v1 = {
      ...v2,
      v: 1,
      macros: { ...v2.macros, skewed: [] },
    } as ReportData;
    expect(withoutActivity(v1)).toBe(v1);
  });
});
