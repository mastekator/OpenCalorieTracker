import {
  addDays,
  EXPENDITURE_RULES,
  weekCheckin,
  type CheckinSettings,
  type DayTotals,
  type EffectiveNorm,
  type EnergyDay,
  type NormWaitReason,
  type Profile,
  type Weighing,
} from '@oct/shared';

/** Test and story data for the weekly check-in: a Monday, the week is Nov 16–22. */
export const CHECKIN_TODAY = '2026-11-23';

/** Every day from 49 days before today to today, as the app loads them: `kcal` each; `skip` days of the week unlogged. */
export const checkinDays = (kcal: number, skip = 0): DayTotals[] =>
  Array.from({ length: EXPENDITURE_RULES.loadDays + 1 }, (_, i) => {
    const date = addDays(CHECKIN_TODAY, i - EXPENDITURE_RULES.loadDays);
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

/** Half a year at 75 kg, a gap, then only the days `from` (after the gap) on. */
export const checkinAfterGap = (from: string): Weighing[] => [
  ...checkinWeighings(180, 0, 30).map((w) => ({
    date: addDays(w.date, -30),
    weightKg: 75,
  })),
  ...checkinWeighings(60).filter((w) => w.date >= from),
];

const MONDAY = addDays(CHECKIN_TODAY, -7);
/** Finished days: `week` from Monday on, null for no data, after 28 days of `usual`. */
export const checkinEnergy = (
  week: readonly (number | null)[],
  usual: number | null,
): EnergyDay[] =>
  [...Array<number | null>(28).fill(usual), ...week].flatMap((activeKcal, i) =>
    activeKcal === null
      ? []
      : [{ date: addDays(MONDAY, i - 28), activeKcal, final: true }],
  );
/** The week at every activity level; Wednesday is the quietest (OCT-1340). */
export const CHECKIN_ENERGY = {
  dropped: checkinEnergy([340, 340, 140, 340, null, 360, 340], 400),
  profile_low: checkinEnergy([170, 180, 80, 180, null, 175, 175], 170),
  usual: checkinEnergy([400, 390, 380, 390, null, 390, 390], 400),
  above: checkinEnergy([500, 520, 480, 500, null, 500, 500], 400),
  gap: checkinEnergy([120, 130, 110, 120, null, 120, 120], 400),
  few: checkinEnergy([300, null, 310, null, null, 320, null], 400),
  no_baseline: checkinEnergy([400, 390, 380, 390, null, 390, 390], null),
};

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
export const CHECKIN_NORM: EffectiveNorm = {
  source: 'calculated',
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
    energy: [],
    profile: CHECKIN_PROFILE,
    norm: CHECKIN_NORM,
    settings: CHECKIN_SETTINGS,
    today: CHECKIN_TODAY,
    ...o,
  })!;

/** «Keeping your target for now» with this reason; the other numbers of the week stay. */
export const checkinWaits = (reason: NormWaitReason, avgKcal = 2612) => ({
  ...checkinOf({ days: checkinDays(avgKcal) }),
  conclusion: { kind: 'wait', reason, avgKcal } as const,
});

/** Story text of the AI explanation (OCT-923), in the toolbar's language. */
export const explainText = (locale: string) =>
  locale === 'ru'
    ? {
        happened:
          'Вы ели в среднем 1 920 ккал — чуть выше нормы, а вес всё равно снижался почти по плану: −0,3 кг за неделю. Выше всего выходили ужины: дважды паста карбонара, по 820 ккал.',
        toTry:
          'Попробуйте держать ужин около 600 ккал — тогда неделя ляжет ровно в норму.',
      }
    : {
        happened:
          'You ate 1,920 kcal a day on average, a bit above your target, and your weight still went down almost on plan: −0.3 kg this week. Dinners ran highest: pasta carbonara twice, 820 kcal each.',
        toTry:
          'Try keeping dinner around 600 kcal so the week lands right on target.',
      };

/** An 80-character dish name and a 40-character word without spaces (OCT-1128 AC-1). */
export const EXPLAIN_LONG = {
  happened:
    'Чаще всего был «Бефстроганов по-домашнему с картофельным пюре, солёными огурцами и сметаной (XL)»: 4 раза по 780 ккал.',
  toTry:
    'Попробуйте заменить ночной перекус: Сверхкалорийныйпротеиновыйбатончикшокола — 520 ккал.',
};

/** The text of a model that got the activity: with its step (OCT-1378). */
export const explainMove = (locale: string) => ({
  ...explainText(locale),
  move:
    locale === 'ru'
      ? 'В среду движения было меньше всего, около 140 ккал: добавьте в этот день прогулку на 20–30 минут или другое движение, которое вам подходит.'
      : 'Wednesday was your quietest day, about 140 kcal: add a 20–30 minute walk that day, or any movement that suits you.',
});
/** 200 characters with a 40-character word. */
export const EXPLAIN_MOVE_LONG =
  'Самый спокойный день — среда, около 12 345 ккал: добавьте прогулку на 20–30 минут, например Достопримечательностинабережнойгородаабв, или любое другое движение, которое вам подходит и удобно в этот день'.slice(
    0,
    200,
  );
