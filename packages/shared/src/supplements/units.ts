import { z } from 'zod';

/** Dose units of a supplement (ADR-0025 §2); names live in the i18n dictionaries. */
export const SUPPLEMENT_UNITS = [
  'tablet',
  'capsule',
  'drop',
  'scoop',
  'g',
  'mg',
  'mcg',
  'iu',
  'ml',
] as const;
export type SupplementUnit = (typeof SUPPLEMENT_UNITS)[number];
export const supplementUnitSchema = z.enum(SUPPLEMENT_UNITS);

export const SUPPLEMENT_DOSE_MAX = 999_999;
