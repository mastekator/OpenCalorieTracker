import {
  addDays,
  weekCheckin,
  type CheckinSettings,
  type DayTotals,
  type Macros,
  type Profile,
  type Weighing,
} from '@oct/shared';

/** Test and story data for the weekly check-in: a Monday, the week is Nov 16–22. */
export const CHECKIN_TODAY = '2026-11-23';

/** Every day from 21 days before today to today, `kcal` each; `skip` days of the week unlogged. */
export const checkinDays = (kcal: number, skip = 0): DayTotals[] =>
  Array.from({ length: 22 }, (_, i) => {
    const date = addDays(CHECKIN_TODAY, i - 21);
    const meals = date >= addDays(CHECKIN_TODAY, -skip) ? 0 : 2;
    return {
      date,
      meals,
      kcal: meals ? kcal : 0,
      proteinG: 0,
      fatG: 0,
      carbsG: 0,
    };
  });

/** A weighing every `every` days over `n` days ending yesterday, changing by `perDay`. */
export const checkinWeighings = (
  n: number,
  perDay = -0.05,
  every = 1,
): Weighing[] =>
  Array.from({ length: Math.ceil(n / every) }, (_, i) => ({
    date: addDays(CHECKIN_TODAY, i * every - n),
    weightKg: Math.round((90 + perDay * i * every) * 100) / 100,
  }));

export const CHECKIN_PROFILE: Profile = {
  sex: 'male',
  birthDate: '1990-01-01',
  heightCm: 180,
  weightKg: 90,
  activity: 'moderate',
  goal: 'lose',
  targetWeightKg: 80,
  deadline: null,
};
export const CHECKIN_NORM: Macros = {
  kcal: 2400,
  proteinG: 150,
  fatG: 80,
  carbsG: 270,
};
export const CHECKIN_SETTINGS: CheckinSettings = {
  normSuggestEnabled: null,
  normSnoozedUntil: null,
  adaptiveAt: null,
  checkinSeenWeek: null,
  goalKeptAtKg: null,
};

/** `weekCheckin` on the fixtures; defaults give a target suggestion. */
export const checkinOf = (o: Partial<Parameters<typeof weekCheckin>[0]> = {}) =>
  weekCheckin({
    days: checkinDays(2000),
    weighings: checkinWeighings(60),
    profile: CHECKIN_PROFILE,
    norm: CHECKIN_NORM,
    settings: CHECKIN_SETTINGS,
    today: CHECKIN_TODAY,
    ...o,
  })!;
