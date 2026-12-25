import { describe, expect, it } from 'vitest';
import { addDays } from '../dates.js';
import type { DayTotals } from '../diary/summarize.js';
import type { EffectiveNorm } from '../norm/calculate.js';
import type { Profile } from '../norm/schemas.js';
import type { ReportMeal } from '../report/report.js';
import type { Weighing } from '../weight/schemas.js';
import { weekCheckin, type CheckinSettings } from './checkin.js';
import {
  checkinFingerprint,
  checkinInput,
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

  it('E-2: an insufficient conclusion sends the food alone', () => {
    const c = run({ weighings: WEIGHINGS.slice(0, 5) });
    expect(c.conclusion?.kind).toBe('insufficient');
    const i = input(true, c);
    expect(i.weight).toBeNull();
    expect(i.expenditure).toBeNull();
    expect(i.days).toHaveLength(7);
  });

  it('never name, email, birth date, photos or the time of a meal', () => {
    const json = JSON.stringify(input(true));
    for (const bad of ['email', 'name', 'photo', 'birth', 'eatenAt', '1990'])
      expect(json).not.toContain(bad);
    expect(json).not.toMatch(/\d{2}:\d{2}/);
  });
});

describe('activity', () => {
  it('is neither sent nor a change of the week (OCT-1342 sends it with consent)', () => {
    const energy = Array.from({ length: 35 }, (_, i) => ({
      date: addDays(MONDAY, i - 28),
      activeKcal: i < 28 ? 477 : 311,
      final: true,
    }));
    const c = run({ energy });
    expect(c.activity?.level).toBe('dropped');
    expect(input(true, c)).toEqual(input(true));
    expect(JSON.stringify(input(true, c))).not.toMatch(/activ|477|311/i);
    expect(checkinFingerprint(c)).toBe(checkinFingerprint(run()));
  });
});

describe('checkinFingerprint (ADR-0058 §4)', () => {
  const base = checkinFingerprint(run());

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
});
