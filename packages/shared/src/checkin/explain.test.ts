import { describe, expect, it } from 'vitest';
import { addDays } from '../dates.js';
import { periodDays, type DayTotals } from '../diary/summarize.js';
import type { NormWaitReason } from '../norm/adaptive.js';
import type { EffectiveNorm } from '../norm/calculate.js';
import type { Profile } from '../norm/schemas.js';
import type { ReportMeal } from '../report/report.js';
import type { Weighing } from '../weight/schemas.js';
import {
  weekCheckin,
  type CheckinSettings,
  type WeekCheckin,
} from './checkin.js';
import {
  checkinActivity,
  checkinFingerprint,
  checkinInput,
  checkinSendsWeight,
  checkinMoveTextSchema,
  checkinStoredTextSchema,
  checkinTextSchema,
} from './explain.js';

// A Wednesday: the past week is Mon 2026-02-23 … Sun 2026-03-01.
const today = '2026-03-04';
const MONDAY = '2026-02-23';

const days = (kcal: number, meals = 2, on = today): DayTotals[] =>
  Array.from({ length: 25 }, (_, i) => ({
    date: addDays(on, i - 24),
    meals,
    kcal: meals ? kcal : 0,
    proteinG: 100,
    fatG: 70,
    carbsG: 200,
  }));
/** Daily weighings over the 60 days before 2026-03-04, −0.05 kg a day. */
const WEIGHINGS: Weighing[] = Array.from({ length: 60 }, (_, i) => ({
  date: addDays(today, i - 60),
  weightKg: 90 - 0.05 * i,
}));
const PROFILE: Profile = {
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
    weighings: WEIGHINGS,
    energy: [],
    profile: PROFILE,
    norm: NORM,
    settings: SETTINGS,
    today,
    ...o,
  })!;

const meal = (
  localDate: string,
  mealType: ReportMeal['mealType'],
  name: string,
  kcal: number,
): ReportMeal => ({
  localDate,
  eatenAt: `${localDate}T07:45:00.000Z`,
  tzOffsetMin: 60,
  mealType,
  kcal,
  proteinG: 10,
  fatG: 5,
  carbsG: 30,
  items: [{ name, grams: 200, kcal }],
});
const MEALS: ReportMeal[] = [
  meal(MONDAY, 'breakfast', 'Oatmeal', 400),
  meal(addDays(MONDAY, 1), 'breakfast', 'oatmeal ', 420),
  meal(addDays(MONDAY, 1), 'dinner', 'Pasta', 900),
  meal(addDays(MONDAY, -1), 'lunch', 'Last week soup', 500),
];
const input = (useProfile: boolean, c = run()) =>
  checkinInput(c, { meals: MEALS, profile: PROFILE, locale: 'en', useProfile });

describe('checkinInput (ADR-0058 §3)', () => {
  it('with the profile: the week, food, dishes, conclusion, weight and profile', () => {
    const c = run();
    const i = input(true, c);
    expect(i.week).toEqual({ from: MONDAY, to: '2026-03-01' });
    expect(i.days).toHaveLength(7);
    expect(i.days[0]).toEqual([MONDAY, 'Mon', 2000]);
    expect({ source: NORM.source, ...i.norm }).toEqual(NORM);
    expect(i.average).toEqual({
      kcal: 2000,
      proteinG: 100,
      fatG: 70,
      carbsG: 200,
    });
    expect(i.daysWithMeals).toBe(7);
    expect(i.mealKcal).toEqual({
      breakfast: 410,
      lunch: null,
      dinner: 450,
      snack: null,
    });
    expect(i.dishes).toEqual([
      ['Oatmeal', 2, 410],
      ['Pasta', 1, 900],
    ]);
    expect(i.goal).toBe('lose');
    expect(i.locale).toBe('en');
    expect(i.conclusion).toBe(c.conclusion!.kind);
    expect(i.expenditure).toEqual(expect.any(Number));
    expect(i.weight).toEqual({
      changeKg: expect.any(Number),
      kgPerWeek: expect.any(Number),
      planKgPerWeek: expect.any(Number),
      verdict: expect.any(String),
      toGoalKg: expect.any(Number),
    });
    expect(i.weight!.changeKg).toBeLessThan(0);
    expect(i.profile).toEqual({ age: 36, sex: 'male', heightCm: 180 });
  });

  it('the pace and the plan keep two decimals, as on the screen', () => {
    const c = run();
    if (c.pace.status !== 'ok') throw new Error('pace');
    c.pace = { ...c.pace, kgPerWeek: -0.3512, planKgPerWeek: -0.4488 };
    expect(input(true, c).weight).toMatchObject({
      kgPerWeek: -0.35,
      planKgPerWeek: -0.45,
    });
  });

  describe('drinks (ADR-0086)', () => {
    const latte = { kcal: 151, proteinG: 8, fatG: 8, carbsG: 11 };
    const withDrinks = (drinks: Parameters<typeof periodDays>[3]) =>
      input(
        true,
        run({ days: periodDays(MEALS, addDays(today, -24), today, drinks) }),
      );
    const plain = withDrinks([]);

    it('go as one number that makes the meals add up to the average', () => {
      const i = withDrinks([
        { date: MONDAY, ...latte },
        { date: addDays(MONDAY, 1), ...latte, kcal: 90 },
        // A day with drinks only: in no average, so not in the number.
        { date: addDays(MONDAY, 3), ...latte, kcal: 700 },
        { date: addDays(MONDAY, -1), ...latte, kcal: 700 },
      ]);
      expect(i.daysWithMeals).toBe(2);
      expect(i.drinksKcal).toBe(121);
      expect(i.days[3]).toEqual([addDays(MONDAY, 3), 'Thu', null]);
      const meals = Object.values(i.mealKcal).reduce<number>(
        (s, v) => s + (v ?? 0),
        0,
      );
      expect(
        Math.abs(meals + i.drinksKcal! - i.average!.kcal),
      ).toBeLessThanOrEqual(3);
    });

    it('without kcal change nothing, in a week without meals too', () => {
      expect(plain).not.toHaveProperty('drinksKcal');
      const water = { date: MONDAY, kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 };
      expect(withDrinks([water])).toEqual(plain);
      expect(withDrinks([{ ...water, kcal: 0.6 }])).not.toHaveProperty(
        'drinksKcal',
      );
      const c = run({
        days: periodDays([], addDays(today, -24), today, [
          { date: MONDAY, ...latte },
        ]),
      });
      expect(
        checkinInput(c, {
          meals: [],
          profile: PROFILE,
          locale: 'en',
          useProfile: true,
        }),
      ).not.toHaveProperty('drinksKcal');
    });
  });

  it('a day without meals goes as null', () => {
    const d = days(2000).map((x) =>
      x.date === MONDAY ? { ...x, meals: 0, kcal: 0 } : x,
    );
    expect(input(false, run({ days: d })).days[0]).toEqual([
      MONDAY,
      'Mon',
      null,
    ]);
  });

  it('without the profile: no weight, goal, age, sex or height', () => {
    const i = input(false);
    expect(i.weight).toBeNull();
    expect(i.profile).toBeNull();
    expect(i.goal).toBeNull();
    const json = JSON.stringify(i);
    for (const bad of ['toGoalKg', '"age"', '"sex"', 'heightCm'])
      expect(json).not.toContain(bad);
  });

  it('with the profile: goal, age, sex and height', () => {
    const i = input(true);
    expect(i.goal).toBe('lose');
    expect(i.profile).toEqual({
      age: expect.any(Number),
      sex: PROFILE.sex,
      heightCm: PROFILE.heightCm,
    });
  });

  it('without weighings: no weight', () => {
    expect(input(true, run({ weighings: [] })).weight).toBeNull();
  });

  it('no weight change in the week: no weight, the goal and profile stay (OCT-1408)', () => {
    // Every 7 days on Mondays, and Tue–Wed after the week: the pace is ready, the week is not.
    const c = run({
      weighings: WEIGHINGS.filter(
        (w) =>
          w.date > '2026-03-01' ||
          (w.date <= MONDAY && new Date(w.date).getUTCDay() === 1),
      ),
    });
    expect(c.pace.status).toBe('ok');
    expect(c.conclusion?.kind).not.toBe('insufficient');
    expect(c.weight).toEqual({ status: 'insufficient', count: 1 });
    expect(checkinSendsWeight(c, true)).toBe(false);
    const i = input(true, c);
    expect(i.weight).toBeNull();
    expect(i.goal).toBe('lose');
    expect(i.profile).not.toBeNull();
  });

  it('a goal reached before the pace is ready: no weight and no trend (OCT-1417)', () => {
    const c = run({
      weighings: WEIGHINGS.slice(-3).map((w) => ({ ...w, weightKg: 75 })),
    });
    expect(c.pace.status).toBe('insufficient');
    const i = input(true, c);
    expect(i.conclusion).toBe('goal_reached');
    expect(i.weight).toBeNull();
    expect(JSON.stringify(i)).not.toContain('trendKg');
  });

  it('E-2: an insufficient conclusion sends the food alone', () => {
    const c = run({ weighings: WEIGHINGS.slice(0, 5) });
    expect(c.conclusion?.kind).toBe('insufficient');
    const i = input(true, c);
    expect(i.weight).toBeNull();
    expect(i.expenditure).toBeNull();
    expect(i.days).toHaveLength(7);
  });

  describe('«wait» (ADR-0087 §4)', () => {
    const waiting = (reason: NormWaitReason, o = {}): WeekCheckin => ({
      ...run(o),
      conclusion: { kind: 'wait', reason, avgKcal: 2345 },
    });
    const sent = (c: WeekCheckin, useProfile: boolean) => {
      const { conclusion, suggestedKcal, waitReason } = input(useProfile, c);
      expect(conclusion).toBe('wait');
      expect(suggestedKcal).toBeNull();
      return waitReason;
    };

    it('food goes always: the reason and the average it is about', () => {
      for (const useProfile of [true, false])
        expect(input(useProfile, waiting('not_tried'))).toMatchObject({
          waitReason: 'not_tried',
          threeWeekAverageKcal: 2345,
        });
    });

    it.each(['spike_up', 'spike_down', 'not_repeated'] as const)(
      '%s goes only with the weight, else null',
      (reason) => {
        const c = waiting(reason);
        expect(sent(c, true)).toBe(reason);
        expect(sent(c, false)).toBeNull();
        // The profile is allowed, but the week has no weight change to send.
        const noChange = {
          ...c,
          weight: { status: 'insufficient', count: 1 },
        } as const;
        expect(sent(noChange, true)).toBeNull();
        expect(input(true, c)).not.toHaveProperty('threeWeekAverageKcal');
        expect(JSON.stringify(input(false, c))).not.toMatch(
          /spike|repeated|2345/,
        );
      },
    );

    it('the other conclusions get no new keys', () => {
      expect(input(true)).not.toHaveProperty('waitReason');
      expect(input(true)).not.toHaveProperty('threeWeekAverageKcal');
    });

    it('the fingerprint takes the reason, not its average', () => {
      const of = (reason: NormWaitReason) =>
        checkinFingerprint(waiting(reason));
      expect(
        new Set(
          (
            ['spike_up', 'spike_down', 'not_tried', 'not_repeated'] as const
          ).map(of),
        ).size,
      ).toBe(4);
      const c = waiting('not_tried');
      expect(
        checkinFingerprint({
          ...c,
          conclusion: { kind: 'wait', reason: 'not_tried', avgKcal: 1 },
        }),
      ).toBe(checkinFingerprint(c));
    });
  });

  it('never name, email, birth date, photos or the time of a meal', () => {
    const json = JSON.stringify(input(true));
    for (const bad of ['email', 'name', 'photo', 'birth', 'eatenAt', '1990'])
      expect(json).not.toContain(bad);
    expect(json).not.toMatch(/\d{2}:\d{2}/);
  });
});

describe('activity (ADR-0079 §5–7)', () => {
  const energyOf = (week: number, usual = 477) =>
    Array.from({ length: 35 }, (_, i) => ({
      date: addDays(MONDAY, i - 28),
      activeKcal: i < 28 ? usual : week,
      final: true,
    }));
  const activityOf = (energy = energyOf(311), useProfile = true, o = {}) => {
    const c = run({ energy, ...o });
    return checkinActivity(c, { energy, profile: PROFILE, today, useProfile });
  };

  it('is in the request only when given', () => {
    const energy = energyOf(311);
    const c = run({ energy });
    expect(input(true, c)).toEqual(input(true));
    expect(JSON.stringify(input(true, c))).not.toMatch(/activ|477|311/i);
    const activity = activityOf()!;
    expect(activity).toMatchObject({
      level: 'dropped',
      averageKcal: 311,
      usualKcal: 477,
      days: 7,
      step: { kind: 'any' },
    });
    expect(activity.byDay[0]).toEqual([MONDAY, 311]);
    expect(
      checkinInput(c, {
        meals: MEALS,
        profile: PROFILE,
        locale: 'en',
        useProfile: true,
        activity,
      }),
    ).toEqual({ ...input(true), activity });
  });

  it('never the movement of the profile', () => {
    const energy = energyOf(100, 100);
    const c = run({ energy });
    expect(c.activity).toMatchObject({
      level: 'profile_low',
      profileKcal: expect.any(Number),
    });
    expect(activityOf(energy)).not.toHaveProperty('profileKcal');
  });

  it('nothing for a gap, few days or a low intake', () => {
    expect(activityOf(energyOf(47))).toBeNull();
    expect(activityOf(energyOf(311).slice(0, 30))).toBeNull();
    expect(activityOf(energyOf(311), true, { days: days(1000) })).toBeNull();
  });

  it('without the weight in the request: no steps `any` of «usual» and `food` (E-12)', () => {
    const slow = {
      weighings: WEIGHINGS.map((w) => ({ ...w, weightKg: 90 })),
    };
    const usual = energyOf(477);
    expect(activityOf(usual, true, slow)?.step).toEqual({ kind: 'any' });
    expect(activityOf(usual, false, slow)).toMatchObject({
      level: 'usual',
      step: null,
    });
    // The switch is on, but this conclusion keeps the weight back.
    const c = run({ energy: usual, ...slow });
    const insufficient = {
      ...c,
      conclusion: { kind: 'insufficient' },
    } as const;
    expect(
      checkinActivity(insufficient, {
        energy: usual,
        profile: PROFILE,
        today,
        useProfile: true,
      })?.step,
    ).toBeNull();
    const gain = {
      ...slow,
      profile: { ...PROFILE, goal: 'gain', targetWeightKg: 100 },
    };
    expect(activityOf(energyOf(700), true, gain)?.step).toEqual({
      kind: 'food',
    });
    expect(activityOf(energyOf(700), false, gain)?.step).toBeNull();
  });

  it('the fingerprint takes the level only of a text written with it', () => {
    const plain = checkinFingerprint(run());
    // Written by the version before the activity: stored rows must not turn stale.
    expect(plain).toBe('b08842db');
    const at = (week: number) => run({ energy: energyOf(week) });
    expect(checkinFingerprint(at(311))).toBe(plain);
    const dropped = checkinFingerprint(at(311), true);
    expect(dropped).not.toBe(plain);
    // Another number at the same level is not a change; a gap or no data is.
    expect(checkinFingerprint(at(320), true)).toBe(dropped);
    expect(checkinFingerprint(at(47), true)).not.toBe(dropped);
    expect(checkinFingerprint(run(), true)).not.toBe(dropped);
  });
});

describe('checkinFingerprint (ADR-0058 §4)', () => {
  const base = checkinFingerprint(run());

  // Stored explanations are compared with it: another value marks all of them "data changed".
  it('keeps its value between versions', () => {
    expect(base).toBe('b08842db');
  });

  it('stays when today moves inside the same week', () => {
    const thursday = addDays(today, 1);
    expect(
      checkinFingerprint(
        run({ today: thursday, days: days(2000, 2, thursday) }),
      ),
    ).toBe(base);
  });

  it("changes with a day's kcal", () => {
    const d = days(2000).map((x) =>
      x.date === MONDAY ? { ...x, kcal: 2300 } : x,
    );
    expect(checkinFingerprint(run({ days: d }))).not.toBe(base);
  });

  it('changes with a weighing of the week', () => {
    const w = WEIGHINGS.map((x) =>
      x.date === MONDAY ? { ...x, weightKg: x.weightKg + 1 } : x,
    );
    expect(checkinFingerprint(run({ weighings: w }))).not.toBe(base);
  });

  it('changes with the conclusion', () => {
    const c = run();
    expect(
      checkinFingerprint({ ...c, conclusion: { kind: 'norm_fits' } }),
    ).not.toBe(
      checkinFingerprint({ ...c, conclusion: { kind: 'insufficient' } }),
    );
  });
});

describe('checkinTextSchema', () => {
  const ok = { happened: 'a'.repeat(300), toTry: 'b'.repeat(200) };
  it('takes 500 characters', () => {
    expect(checkinTextSchema.safeParse(ok).success).toBe(true);
  });
  it('refuses long fields, a sum over 500 and empty text', () => {
    for (const t of [
      { ...ok, happened: 'a'.repeat(301) },
      { happened: 'a', toTry: 'b'.repeat(251) },
      { ...ok, toTry: 'b'.repeat(201) },
      { ...ok, happened: ' ' },
    ])
      expect(checkinTextSchema.safeParse(t).success).toBe(false);
  });

  it('`move`: asked for only with activity, up to 200 characters, kept in storage', () => {
    const text = { happened: 'a', toTry: 'b' };
    const move = 'x'.repeat(200);
    expect(checkinTextSchema.parse({ ...text, move })).toEqual(text);
    expect(checkinMoveTextSchema.safeParse(text).success).toBe(false);
    expect(
      checkinMoveTextSchema.safeParse({ ...text, move: `${move}x` }).success,
    ).toBe(false);
    for (const stored of [text, { ...text, move }, { ...text, move: null }])
      expect(checkinStoredTextSchema.parse(stored)).toEqual(stored);
  });
});
