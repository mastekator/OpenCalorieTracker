import type { Dose, Supplement } from '@oct/shared';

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
