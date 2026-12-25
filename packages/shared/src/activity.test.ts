import { describe, expect, it } from 'vitest';
import {
  activityAdvice,
  activityForAi,
  activityOf,
  type ActivityContext,
  type ActivityInput,
} from './activity.js';
import { addDays } from './dates.js';
import type { EnergyDay } from './energy.js';
import { effectiveNorm } from './norm/calculate.js';
import type { Profile } from './norm/schemas.js';

// Monday–Sunday, finished: `today` is the next Monday.
const from = '2026-11-09';
const to = '2026-11-15';
const today = '2026-11-16';

/** BMR 1780, so a moderate level assumes 0.9 × 2759 − 1780 = 703.1 kcal of movement. */
const profile: Profile = {
  sex: 'male',
  birthDate: '1996-01-01',
  heightCm: 180,
  weightKg: 80,
  activity: 'moderate',
  goal: 'lose',
  targetWeightKg: null,
  deadline: null,
};
const manual = { source: 'manual' } as const;
const calculated = { source: 'calculated' } as const;

/** Finished days in a row from `start`; null is a day without data. */
const run = (start: string, kcals: readonly (number | null)[]): EnergyDay[] =>
  kcals.flatMap((activeKcal, i) =>
    activeKcal === null
      ? []
      : [{ date: addDays(start, i), activeKcal, final: true }],
  );
const flat = (n: number, kcal: number) => Array<number>(n).fill(kcal);
const usual = (kcal: number, n = 28, start = from) =>
  run(addDays(start, -28), flat(n, kcal));

const calc = (
  week: readonly (number | null)[],
  before: readonly EnergyDay[] = [],
  over: Partial<ActivityInput> = {},
) =>
  activityOf({
    energy: [...before, ...run(over.from ?? from, week)],
    from,
    to,
    today,
    profile,
    norm: manual,
    lowIntake: false,
    weight: null,
    ...over,
  });

const slower = { verdict: 'slower', perWeek: -0.1 } as const;
const against = { verdict: 'against', perWeek: 0.3 } as const;

describe('activityOf: counted days (section 1)', () => {
  it('leaves out today, unfinished days and days without data', () => {
    const energy: EnergyDay[] = [
      ...run(from, [300, 300, null, 300, 300]),
      { date: '2026-11-14', activeKcal: 9000, final: false },
      { date: '2026-11-15', activeKcal: 9000 },
      { date: '2026-11-16', activeKcal: 9000, final: true },
    ];
    expect(calc([], energy)).toMatchObject({
      averageKcal: 300,
      days: 4,
      of: 7,
    });
    expect(
      calc([], energy, { to: '2026-11-22', today: '2026-11-16' }),
    ).toMatchObject({ averageKcal: 300, days: 4, of: 7 });
  });

  it('is null without a counted day', () => {
    expect(calc([], usual(300))).toBeNull();
    expect(
      calc([], [{ date: from, activeKcal: 300, final: false }]),
    ).toBeNull();
  });

  it('counts a real zero', () => {
    expect(calc([0, 400, 400, 400])).toMatchObject({ averageKcal: 300 });
  });

  it('needs 4 days', () => {
    expect(calc(flat(3, 200), usual(400))).toEqual({
      level: 'few',
      days: 3,
      of: 7,
      averageKcal: null,
      usualKcal: 400,
      usualDays: 28,
      profileKcal: null,
      step: null,
    });
    expect(calc(flat(4, 200), usual(400))?.level).toBe('dropped');
  });

  it('needs half of the days that have passed', () => {
    const month = { from: '2026-10-01', to: '2026-10-30' };
    expect(calc(flat(14, 300), [], month)).toMatchObject({
      level: 'few',
      of: 30,
    });
    expect(calc(flat(15, 300), [], month)?.level).toBe('no_baseline');
    expect(
      calc(flat(5, 300), [], { from: '2026-11-06', to: '2026-11-30' }),
    ).toMatchObject({ level: 'no_baseline', days: 5, of: 10 });
  });

  it('takes the usual level from 14 days of the 28 before the period', () => {
    expect(calc(flat(7, 300), usual(300, 13))).toMatchObject({
      level: 'no_baseline',
      usualKcal: null,
      usualDays: 13,
    });
    expect(calc(flat(7, 300), usual(300, 14))).toMatchObject({
      level: 'usual',
      usualKcal: 300,
    });
    const older = run(addDays(from, -29), [9000]);
    expect(calc(flat(7, 300), [...older, ...usual(300)])?.usualKcal).toBe(300);
  });
});

describe('activityOf: levels (section 2)', () => {
  it.each([
    ['just under 40 %', 159, 400, 'gap'],
    ['40 %', 160, 400, 'dropped'],
    ['20 % less', 320, 400, 'dropped'],
    ['under 20 % less', 321, 400, 'usual'],
    ['20 % more', 480, 400, 'above'],
    ['under 20 % more', 479, 400, 'usual'],
    ['50 kcal less', 150, 200, 'dropped'],
    ['over 20 % but 49 kcal less', 151, 200, 'usual'],
    ['50 kcal more', 250, 200, 'above'],
    ['over 20 % but 49 kcal more', 249, 200, 'usual'],
  ])('%s', (_, kcal, before, level) => {
    expect(calc(flat(7, kcal), usual(before))?.level).toBe(level);
  });

  it('compares unrounded averages', () => {
    // 320.14 a day rounds to 320, which would be a drop.
    expect(calc([...flat(6, 320), 321], usual(400))).toMatchObject({
      averageKcal: 320,
      level: 'usual',
    });
  });

  it('compares with the profile, also without the usual level (E-1)', () => {
    const norm = calculated;
    expect(calc(flat(7, 351), [], { norm })).toMatchObject({
      level: 'profile_low',
      profileKcal: 700,
    });
    expect(calc(flat(7, 352), [], { norm })).toMatchObject({
      level: 'no_baseline',
      profileKcal: null,
    });
    expect(calc(flat(7, 300), usual(300), { norm })?.level).toBe('profile_low');
  });

  it('skips the profile for a manual, adaptive or missing norm (AC-6.3)', () => {
    for (const norm of [manual, null])
      expect(calc(flat(7, 100), usual(100), { norm })).toMatchObject({
        level: 'usual',
        profileKcal: null,
      });
  });

  it('puts the change against the usual level first', () => {
    const norm = calculated;
    expect(calc(flat(7, 200), usual(300), { norm })).toMatchObject({
      level: 'dropped',
      profileKcal: null,
    });
    expect(calc(flat(7, 300), usual(200), { norm })).toMatchObject({
      level: 'above',
      profileKcal: null,
      step: null,
    });
  });
});

describe('activityAdvice (section 3)', () => {
  const advice = (
    level: Parameters<typeof activityAdvice>[0],
    over: Partial<Omit<ActivityContext, 'profile'>> = {},
    who: Partial<Profile> = {},
  ) =>
    activityAdvice(level, {
      today,
      lowIntake: false,
      weight: null,
      ...over,
      profile: { ...profile, ...who },
    });

  it('advises on a drop and on a level below the profile', () => {
    expect(advice('dropped')).toBe('move');
    expect(advice('profile_low')).toBe('move');
    expect(advice('dropped', { weight: slower })).toBe('move');
  });

  it('advises at the usual level only when losing weight lags', () => {
    expect(advice('usual', { weight: slower })).toBe('move');
    expect(advice('usual', { weight: against })).toBe('move');
    expect(advice('usual')).toBeNull();
    expect(
      advice('usual', { weight: { verdict: 'on_plan', perWeek: -0.4 } }),
    ).toBeNull();
    expect(
      advice('usual', { weight: against }, { goal: 'maintain' }),
    ).toBeNull();
  });

  it.each(['few', 'gap', 'no_baseline', 'above'] as const)(
    'never advises to move at %s',
    (level) => expect(advice(level, { weight: slower })).toBeNull(),
  );

  it('stays silent on low intake, for gain included', () => {
    expect(advice('dropped', { lowIntake: true })).toBeNull();
    expect(
      advice('above', { lowIntake: true, weight: slower }, { goal: 'gain' }),
    ).toBeNull();
  });

  it('stays silent until 18', () => {
    expect(advice('dropped', {}, { birthDate: '2008-11-17' })).toBeNull();
    expect(advice('dropped', {}, { birthDate: '2008-11-16' })).toBe('move');
    expect(
      advice(
        'above',
        { weight: slower },
        { goal: 'gain', birthDate: '2008-11-17' },
      ),
    ).toBeNull();
  });

  it('stays silent below BMI 18.5', () => {
    // 18.5 at 200 cm is 74 kg.
    expect(advice('dropped', {}, { heightCm: 200, weightKg: 73.9 })).toBeNull();
    expect(advice('dropped', {}, { heightCm: 200, weightKg: 74 })).toBe('move');
  });

  it('stays silent when the weight goes down too fast or while maintaining', () => {
    expect(
      advice('dropped', { weight: { verdict: 'faster', perWeek: -1 } }),
    ).toBeNull();
    const maintain = { goal: 'maintain' } as const;
    const falling = { verdict: 'against', perWeek: -0.3 } as const;
    expect(advice('dropped', { weight: falling }, maintain)).toBeNull();
    expect(advice('dropped', { weight: against }, maintain)).toBe('move');
  });

  it('advises on a drop without a goal, age or height (E-13)', () => {
    const unknown = { goal: null, birthDate: null, heightCm: null };
    expect(advice('dropped', {}, unknown)).toBe('move');
    expect(advice('usual', { weight: against }, unknown)).toBeNull();
  });

  it('when gaining, only suggests food, and only if gaining lags', () => {
    const gain = { goal: 'gain' } as const;
    const falling = { verdict: 'against', perWeek: -0.3 } as const;
    expect(advice('dropped', { weight: slower }, gain)).toBeNull();
    expect(advice('profile_low', {}, gain)).toBeNull();
    expect(advice('usual', { weight: slower }, gain)).toBeNull();
    expect(advice('above', {}, gain)).toBeNull();
    expect(advice('above', { weight: slower }, gain)).toBe('food');
    expect(
      advice('above', { weight: falling }, { ...gain, weightKg: 55 }),
    ).toBe('food');
  });
});

describe('activityOf: step', () => {
  it('names the quietest day of a week', () => {
    expect(calc([300, 320, 140, 310, 300, 330, 300], usual(400))?.step).toEqual(
      { kind: 'day', weekday: 3, kcal: 140 },
    );
  });

  it('takes the earlier of equal days in any row order', () => {
    const week = run(from, [300, 140, 300, 300, 140, 300, 300]);
    const step = { kind: 'day', weekday: 2, kcal: 140 };
    expect(calc([], [...usual(400), ...week])?.step).toEqual(step);
    expect(calc([], [...usual(400), ...week.toReversed()])?.step).toEqual(step);
  });

  it('names no day when they differ by less than 50 kcal', () => {
    expect(calc([...flat(6, 249), 200], usual(400))?.step).toEqual({
      kind: 'any',
    });
    expect(calc([...flat(6, 250), 200], usual(400))?.step).toEqual({
      kind: 'day',
      weekday: 7,
      kcal: 200,
    });
  });

  it('names no day at the usual level', () => {
    expect(
      calc([100, 300, 300, 300, 300, 300, 300], usual(300), { weight: slower }),
    ).toMatchObject({ level: 'usual', step: { kind: 'any' } });
  });

  it('suggests food when gaining', () => {
    expect(
      calc(flat(7, 500), usual(300), {
        profile: { ...profile, goal: 'gain' },
        weight: slower,
      }),
    ).toMatchObject({ level: 'above', step: { kind: 'food' } });
  });

  it('goes by the weekday average from 21 days on', () => {
    // Wednesdays 130, 140, 150; the single quietest day is a Friday.
    const weeks = [130, 140, 150].flatMap((wed, i) => [
      300,
      300,
      wed,
      300,
      i ? 300 : 100,
      300,
      300,
    ]);
    const start = '2026-10-26';
    const before = usual(400, 28, start);
    expect(calc(weeks, before, { from: start })).toMatchObject({
      of: 21,
      step: { kind: 'day', weekday: 3, kcal: 140 },
    });
    // 20 days: the quietest single day.
    expect(
      calc(weeks.slice(0, 20), before, { from: start, to: '2026-11-14' }),
    ).toMatchObject({ of: 20, step: { weekday: 5, kcal: 100 } });
    // Only 2 Wednesdays counted: the next one is Friday.
    expect(
      calc(
        weeks.map((kcal, i) => (i === 2 ? null : kcal)),
        before,
        { from: start },
      )?.step,
    ).toEqual({ kind: 'day', weekday: 5, kcal: 233 });
  });
});

it('does not change the norm or its input (AC-6.1)', () => {
  const norm = effectiveNorm(profile, null, today);
  const input: ActivityInput = {
    energy: [...usual(400), ...run(from, flat(7, 100))],
    from,
    to,
    today,
    profile,
    norm,
    lowIntake: false,
    weight: null,
  };
  const copy = structuredClone(input);
  activityOf(input);
  expect(input).toEqual(copy);
  expect(effectiveNorm(profile, null, today)).toEqual(norm);
});

describe('activityForAi (ADR-0079 §5)', () => {
  const send = (
    week: readonly (number | null)[],
    before: readonly EnergyDay[] = [],
    over: Partial<ActivityInput> & { withWeight?: boolean } = {},
  ) => {
    const { withWeight = true, ...input } = over;
    return activityForAi(calc(week, before, input), {
      energy: [
        ...before,
        ...run(from, week),
        // Unfinished: not counted, so not sent.
        { date: addDays(to, -1), activeKcal: 9000 },
      ],
      from,
      to,
      today,
      lowIntake: input.lowIntake ?? false,
      withWeight,
    });
  };

  it('gives an explicit list of fields, never the movement of the profile', () => {
    const week = [200, 210.4, 200, 200, 200];
    const result = calc(week, [], { norm: calculated })!;
    expect(result).toMatchObject({ level: 'profile_low', profileKcal: 700 });
    expect(send(week, [], { norm: calculated })).toEqual({
      level: 'profile_low',
      averageKcal: 202,
      usualKcal: null,
      days: 5,
      byDay: [
        ['2026-11-09', 200],
        ['2026-11-10', 210],
        ['2026-11-11', 200],
        ['2026-11-12', 200],
        ['2026-11-13', 200],
      ],
      step: { kind: 'any' },
    });
  });

  it('gives nothing without data, on few days, a gap and a low intake', () => {
    expect(send([])).toBeNull();
    expect(send([300, 300, 300], usual(500))).toBeNull();
    expect(send(flat(5, 100), usual(500))).toBeNull();
    expect(send(flat(5, 300), usual(500), { lowIntake: true })).toBeNull();
    expect(send(flat(5, 300), usual(500))).toMatchObject({ level: 'dropped' });
  });

  it('without the weight drops only the steps that rest on it (E-12)', () => {
    const gain = { profile: { ...profile, goal: 'gain' as const } };
    for (const [week, over, step] of [
      [flat(5, 500), {}, 'any'],
      [flat(5, 700), gain, 'food'],
    ] as const) {
      const input = { ...over, weight: slower };
      expect(send(week, usual(500), input)!.step).toEqual({ kind: step });
      expect(
        send(week, usual(500), { ...input, withWeight: false })!.step,
      ).toBeNull();
    }
    expect(send(flat(5, 300), usual(500), { withWeight: false })!.step).toEqual(
      { kind: 'any' },
    );
  });
});
