import type { CompositionRow, Dose, Supplement } from '@oct/shared';

/** Story and test data for the supplement screens. */
export const supp = (
  id: number,
  name: string,
  p: Partial<Supplement> = {},
): Supplement => ({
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
  ...p,
});

export const dose = (
  n: number,
  s: Supplement,
  day: string,
  hhmm: string,
): Dose => ({
  clientId: `d${n}`,
  supplementId: s.id,
  date: day,
  takenAt: `${day}T${hhmm}:00`,
  doseAmount: s.doseAmount,
  doseUnit: s.doseUnit,
  deleted: false,
});

export const D3 = supp(1, 'Vitamin D3', { doseAmount: 2000, doseUnit: 'iu' });
export const OMEGA = supp(2, 'Omega-3 Solgar', { timesPerDay: 2 });
export const MG = supp(3, 'Magnesium B6', {
  doseAmount: 2,
  doseUnit: 'tablet',
});
export const MELATONIN = supp(4, 'Melatonin', {
  doseAmount: 3,
  doseUnit: 'mg',
  timesPerDay: null,
});
export const SUPPS = [D3, OMEGA, MG, MELATONIN];

/** 80 characters, the name limit: with spaces and in one word (OCT-932). */
export const LONG_NAME =
  "Doctor's Best High Absorption Magnesium Glycinate Lysinate Chelated 100mg Tablet";
export const LONG_WORD = 'MagnesiumGlycinate'.padEnd(80, 'e');
export const LONG = [
  supp(5, LONG_NAME, { doseAmount: 2, doseUnit: 'tablet' }),
  supp(6, LONG_WORD, { timesPerDay: 2 }),
];

/** OCT-946 J: a 25-line multivitamin with one custom ingredient. */
export const MULTI: CompositionRow[] = [
  { key: 'vitAMcg', amount: 900, unit: 'mcg' },
  { key: 'vitCMg', amount: 500, unit: 'mg' },
  { key: 'vitDMcg', amount: 2000, unit: 'iu' },
  { key: 'vitEMg', amount: 30, unit: 'iu' },
  { key: 'vitKMcg', amount: 120, unit: 'mcg' },
  { key: 'vitB1Mg', amount: 1.2, unit: 'mg' },
  { key: 'vitB2Mg', amount: 1.3, unit: 'mg' },
  { key: 'vitB3Mg', amount: 16, unit: 'mg' },
  { key: 'vitB5Mg', amount: 5, unit: 'mg' },
  { key: 'vitB6Mg', amount: 1.7, unit: 'mg' },
  { key: 'vitB7Mcg', amount: 30, unit: 'mcg' },
  { key: 'folateMcg', amount: 400, unit: 'mcg' },
  { key: 'vitB12Mcg', amount: 250, unit: 'mcg' },
  { key: 'calciumMg', amount: 200, unit: 'mg' },
  { key: 'ironMg', amount: 8, unit: 'mg' },
  { key: 'magnesiumMg', amount: 100, unit: 'mg' },
  { key: 'zincMg', amount: 15, unit: 'mg' },
  { key: 'seleniumMcg', amount: 55, unit: 'mcg' },
  { key: 'iodineMcg', amount: 150, unit: 'mcg' },
  { key: 'copperMg', amount: 900, unit: 'mcg' },
  { key: 'manganeseMg', amount: 2.3, unit: 'mg' },
  { key: 'chromiumMcg', amount: 35, unit: 'mcg' },
  { key: 'molybdenumMcg', amount: 45, unit: 'mcg' },
  { key: 'potassiumMg', amount: 80, unit: 'mg' },
  { name: 'Lutein', amount: 10, unit: 'mg' },
];

/** OCT-946 Q: an 80-char name, a 40-char word, five digits. */
export const EDGE: CompositionRow[] = [
  {
    name: 'Ginkgo biloba leaf extract standardized to 24% flavone glycosides and 6% terpenes',
    amount: 12500,
    unit: 'mg',
  },
  { name: 'Pyrroloquinolinequinonedisodiumsaltblend', amount: 1250, unit: 'g' },
  { key: 'vitB1Mg', amount: 12500, unit: 'mcg' },
];
