import type { Dose, Meal, Micros, Supplement } from '@oct/shared';

const dish = (
  name: string,
  kcal: number,
  grams: number,
  micros: Micros | null,
  source = 'food',
) =>
  ({ name, kcal, grams, unit: 'g', micros, source }) as Meal['items'][number];

const meal = (
  clientId: string,
  mealType: Meal['mealType'],
  items: Meal['items'],
): Meal =>
  ({
    id: 1,
    clientId,
    eatenAt: '2026-12-03T09:00:00.000Z',
    tzOffsetMin: 0,
    localDate: '2026-12-03',
    mealType,
    photo: null,
    recalcOffer: false,
    items,
    kcal: items.reduce((s, i) => s + i.kcal, 0),
    proteinG: 0,
    fatG: 0,
    carbsG: 0,
  }) as Meal;

/** 82 % of the kcal know every micronutrient but vitamin D; fiber is known everywhere (OCT-786 D). */
export const FULL_DAY: Meal[] = [
  meal('b', 'breakfast', [
    dish('Oatmeal with banana', 410, 300, {
      fiberG: 8.1,
      sodiumMg: 300,
      potassiumMg: 610,
      calciumMg: 180,
      ironMg: 3.2,
      magnesiumMg: 96,
      vitCMg: 12,
    }),
  ]),
  meal('l', 'lunch', [
    dish('Buckwheat with chicken', 450, 250, {
      fiberG: 6.1,
      sodiumMg: 410,
      potassiumMg: 820,
      calciumMg: 48,
      ironMg: 3.1,
      magnesiumMg: 98,
      vitCMg: 0,
    }),
    dish('Cucumber salad', 170, 180, { fiberG: 4 }),
  ]),
  meal('s', 'snack', [
    dish('Yogurt 2.5%', 100, 150, {
      fiberG: 0.2,
      sodiumMg: 710,
      potassiumMg: 380,
      calciumMg: 312,
      ironMg: 3.5,
      magnesiumMg: 42,
      vitCMg: 36,
    }),
  ]),
];

/** A recipe portion where part of the ingredients lack data: its values are lower bounds (ADR-0063 §1);
 * the name has 80 characters with a 40-character word. */
export const PARTIAL_DAY: Meal[] = [
  ...FULL_DAY,
  meal('d', 'dinner', [
    dish(
      "Grandma's slow beefstew with sour cream Rindfleischgemüseeintopfmitkräuternundkn",
      520,
      350,
      {
        fiberG: 5.2,
        potassiumMg: 1240,
        ironMg: 4.1,
        known: { fiberG: 0.8, potassiumMg: 0.8, ironMg: 0.8 },
      },
    ),
  ]),
];

/** Mostly photo dishes: fiber only (OCT-786 E). */
export const LOW_DAY: Meal[] = [
  meal('l', 'lunch', [
    dish('Buckwheat with chicken', 250, 250, {
      fiberG: 6.1,
      sodiumMg: 380,
      potassiumMg: 610,
      calciumMg: 190,
      ironMg: 2.1,
      magnesiumMg: 64,
      vitCMg: 12,
    }),
    dish('Photo dish', 560, 300, { fiberG: 8.1 }),
  ]),
];

/** A regular day by photo (ADR-0074): estimates, a scanned yogurt with exact data. */
export const PHOTO_DAY: Meal[] = [
  meal('b', 'breakfast', [
    dish(
      'Banana',
      107,
      120,
      {
        fiberG: 3.1,
        sodiumMg: 1.2,
        potassiumMg: 429.6,
        calciumMg: 6,
        ironMg: 0.3,
        magnesiumMg: 32.4,
        vitCMg: 10.4,
        vitDMcg: 0,
        photo: {},
      },
      'ai',
    ),
    dish(
      'Yogurt 2.5%',
      100,
      150,
      { sodiumMg: 70, potassiumMg: 210, calciumMg: 180, magnesiumMg: 18 },
      'barcode',
    ),
  ]),
  // The name has 80 characters with a 40-character word.
  meal('l', 'lunch', [
    dish(
      "Grandma's soft boiled chicken egg with Rindfleischgemüseeintopfmitkräuternundknq",
      155,
      110,
      {
        fiberG: 0,
        sodiumMg: 73,
        potassiumMg: 137.5,
        calciumMg: 55,
        ironMg: 1.3,
        magnesiumMg: 11,
        vitCMg: 0,
        vitDMcg: 2.4,
        photo: {},
      },
      'history',
    ),
  ]),
];

/** Estimated sums of five digits: the longest amounts of the day sheet. */
export const PHOTO_BIG_DAY: Meal[] = [
  meal('d', 'dinner', [
    dish(
      'Sunflower seeds',
      9900,
      1700,
      {
        fiberG: 146.2,
        sodiumMg: 12450,
        potassiumMg: 12429.6,
        calciumMg: 11326,
        ironMg: 189.3,
        magnesiumMg: 15525,
        vitCMg: 1023.8,
        vitDMcg: 0,
        photo: {},
      },
      'ai',
    ),
  ]),
];

const supp = (id: number, name: string): Supplement => ({
  id,
  name,
  doseAmount: 1,
  doseUnit: 'capsule',
  timesPerDay: 1,
  note: null,
  barcode: null,
  position: id,
  activeFrom: '2026-11-01',
  stoppedOn: null,
  rev: 1,
});
const mark = (
  supplementId: number,
  composition: Dose['composition'],
): Dose => ({
  clientId: `00000000-0000-4000-8000-00000000000${supplementId}`,
  supplementId,
  date: '2026-12-03',
  takenAt: '2026-12-03T08:10:00.000Z',
  doseAmount: 1,
  doseUnit: 'capsule',
  composition,
  deleted: false,
});

/** OCT-946 K: vitamin D above the UL from two supplements, C, magnesium, more substances, own ones. */
export const SUPPS_DAY = {
  list: [supp(1, 'Vitamin D3'), supp(2, 'Multivitamin Daily')],
  doses: [
    mark(1, [{ key: 'vitDMcg', amount: 75, unit: 'mcg' }]),
    mark(2, [
      { key: 'vitDMcg', amount: 50, unit: 'mcg' },
      { key: 'vitCMg', amount: 500, unit: 'mg' },
      { key: 'magnesiumMg', amount: 100, unit: 'mg' },
      { key: 'zincMg', amount: 15, unit: 'mg' },
      { key: 'vitB12Mcg', amount: 250, unit: 'mcg' },
      { key: 'vitEMg', amount: 30, unit: 'iu' },
      { name: 'Lutein', amount: 10, unit: 'mg' },
      { name: 'Omega-3', amount: 2000, unit: 'mg' },
    ]),
  ],
};

const LONG_80 =
  'Vitamin complex with an extra long name for testing a very narrow screen width';
const WORD_40 = 'Superlongingredientnamewithoutanyspaces1';

/** OCT-946 R: an 80-character name, a 40-character word, 5-digit amounts. */
export const SUPPS_EDGE = {
  list: [supp(1, LONG_80), supp(2, WORD_40)],
  doses: [
    mark(1, [
      { key: 'vitCMg', amount: 10000, unit: 'mg' },
      { key: 'vitDMcg', amount: 250, unit: 'mcg' },
      { key: 'zincMg', amount: 40, unit: 'mg' },
      { name: LONG_80, amount: 120, unit: 'mg' },
    ]),
    mark(2, [
      { key: 'magnesiumMg', amount: 350, unit: 'mg' },
      { key: 'zincMg', amount: 25, unit: 'mg' },
      { name: WORD_40, amount: 12500, unit: 'mg' },
    ]),
  ],
};

/** OCT-1079: a psyllium mark, 5 g of fiber — counted by the line as by the sheet. */
export const PSYLLIUM = [mark(1, [{ key: 'fiberG', amount: 5, unit: 'g' }])];
