import { z } from 'zod';
import { barcodeSchema } from '../meals.js';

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

/** Active (not stopped) supplements per user; the server enforces it. */
export const SUPPLEMENTS_LIMIT = 30;
export const SUPPLEMENT_DOSE_MAX = 999_999;

const supplementFields = {
  name: z.string().trim().min(1).max(80),
  doseAmount: z.number().gt(0).max(SUPPLEMENT_DOSE_MAX).nullable(),
  doseUnit: supplementUnitSchema.nullable(),
  /** null — "as needed": not counted in the day total. */
  timesPerDay: z.number().int().min(1).max(4).nullable(),
  note: z.string().max(200).nullable(),
  /** Read from the label photo or typed; stored normalized. Omitted reads as null. */
  barcode: barcodeSchema.nullish(),
};

/** Dose amount and unit are both set or both null. */
export const dosePaired = (s: {
  doseAmount: number | null;
  doseUnit: SupplementUnit | null;
}) => (s.doseAmount === null) === (s.doseUnit === null);
const pairedError = {
  path: ['doseUnit'],
  message: 'doseAmount and doseUnit go together',
};

/** The supplement form. */
export const supplementInputSchema = z
  .strictObject(supplementFields)
  .refine(dosePaired, pairedError);
export type SupplementInput = z.infer<typeof supplementInputSchema>;

/** `POST /api/supplements` body; `date` is the device day it shows from. */
export const supplementCreateSchema = z
  .strictObject({ ...supplementFields, date: z.iso.date() })
  .refine(dosePaired, pairedError);
export type SupplementCreate = z.infer<typeof supplementCreateSchema>;

/**
 * `PATCH /api/supplements/:id` body: changed fields only. `stopped: true` stops it on `date`,
 * `false` takes it again from `date`. The server checks the dose pair on the merged row.
 */
export const supplementPatchSchema = z.strictObject({
  ...z.strictObject(supplementFields).partial().shape,
  stopped: z.boolean().optional(),
  date: z.iso.date(),
});
export type SupplementPatch = z.infer<typeof supplementPatchSchema>;

/** `PUT /api/supplements/order` body: every active supplement's id, in order. */
export const supplementOrderSchema = z.strictObject({
  ids: z.array(z.number().int().positive()).max(SUPPLEMENTS_LIMIT),
});

/**
 * `POST /api/supplement-doses` body: one "taken" mark. The dose is the supplement's at the
 * mark time; without it (older clients) the server takes the current one.
 */
export const doseInputSchema = z
  .strictObject({
    clientId: z.uuid(),
    supplementId: z.number().int().positive(),
    date: z.iso.date(),
    takenAt: z.iso.datetime({ offset: true }),
    doseAmount: supplementFields.doseAmount.optional(),
    doseUnit: supplementFields.doseUnit.optional(),
  })
  .refine(
    (d) =>
      'doseAmount' in d === 'doseUnit' in d &&
      (!('doseAmount' in d) ||
        dosePaired({ doseAmount: d.doseAmount!, doseUnit: d.doseUnit! })),
    pairedError,
  );
export type DoseInput = z.infer<typeof doseInputSchema>;

/** A supplement as the server returns it. */
export interface Supplement extends SupplementInput {
  id: number;
  position: number;
  /** YYYY-MM-DD: first day the supplement shows in the diary. */
  activeFrom: string;
  /** YYYY-MM-DD: first day it no longer shows; null — taken now. */
  stoppedOn: string | null;
  barcode: string | null;
  rev: number;
}

/** A "taken" mark as the server returns it, with the dose at the moment it was taken. */
export interface Dose extends DoseInput {
  doseAmount: number | null;
  doseUnit: SupplementUnit | null;
  deleted: boolean;
}

const takenOf = (id: number, doses: readonly Dose[], date: string) =>
  doses.filter((d) => d.supplementId === id && d.date === date && !d.deleted)
    .length;

/** ADR-0025 §1: active in its period, or on any day it has a mark. Dates are YYYY-MM-DD, so strings compare. */
export const activeOn = (
  s: Pick<Supplement, 'id' | 'activeFrom' | 'stoppedOn'>,
  date: string,
  doses: readonly Dose[],
): boolean =>
  (s.activeFrom <= date && (s.stoppedOn === null || date < s.stoppedOn)) ||
  takenOf(s.id, doses, date) > 0;

export interface DayProgress {
  /** Per supplement active on the day; planned null — "as needed". */
  items: Map<number, { done: number; planned: number | null }>;
  /** Over supplements with a plan only; done above plan counts as is ("3 of 2"). */
  done: number;
  planned: number;
}

export const dayProgress = (
  supplements: readonly Supplement[],
  doses: readonly Dose[],
  date: string,
): DayProgress => {
  const res: DayProgress = { items: new Map(), done: 0, planned: 0 };
  for (const s of supplements) {
    if (!activeOn(s, date, doses)) continue;
    const done = takenOf(s.id, doses, date);
    res.items.set(s.id, { done, planned: s.timesPerDay });
    if (s.timesPerDay === null) continue;
    res.done += done;
    res.planned += s.timesPerDay;
  }
  return res;
};

const SERVING_UNITS: Record<string, SupplementUnit> = {
  tablet: 'tablet',
  tablets: 'tablet',
  tab: 'tablet',
  tabs: 'tablet',
  capsule: 'capsule',
  capsules: 'capsule',
  caps: 'capsule',
  cap: 'capsule',
  softgel: 'capsule',
  softgels: 'capsule',
  drop: 'drop',
  drops: 'drop',
  scoop: 'scoop',
  scoops: 'scoop',
  g: 'g',
  mg: 'mg',
  mcg: 'mcg',
  µg: 'mcg',
  μg: 'mcg',
  ug: 'mcg',
  iu: 'iu',
  ме: 'iu',
  ml: 'ml',
  г: 'g',
  мг: 'mg',
  мкг: 'mcg',
  мл: 'ml',
  // no bare «кап»: capsule or drop is unclear
  капсула: 'capsule',
  капсулы: 'capsule',
  капсул: 'capsule',
  капс: 'capsule',
  таблетка: 'tablet',
  таблетки: 'tablet',
  таблеток: 'tablet',
  таб: 'tablet',
};

/** A unit word ("softgel", "IU", "µg") → a dose unit; null if not one. */
export const unitOf = (word: string): SupplementUnit | null =>
  SERVING_UNITS[word.toLowerCase()] ?? null;

/** The label read off a photo by the model (ADR-0025 §5), inside `POST /api/supplements/photo`: `label` — dose read from the label, `guess` — known product, check it. */
export interface SupplementLabel {
  result: 'label' | 'guess' | 'not_found';
  name: string | null;
  doseAmount: number | null;
  doseUnit: SupplementUnit | null;
}

/**
 * `POST /api/supplements/photo` answer (OCT-930): one photo read for a barcode and, with AI, the label.
 * `source` — where the name came from: `base` (a product by the barcode), `label`, or `none` (nothing read).
 * `barcode.status`: `found`, `missing` (not in the base), `unread` (no barcode on the photo),
 * `down` (the base did not answer), `off` (the outside base is turned off and nothing was found here).
 * `label` — the model's verdict, null without AI.
 */
export const supplementPhotoSchema = z.object({
  draft: z.object({
    name: z.string().nullable(),
    doseAmount: z.number().nullable(),
    doseUnit: supplementUnitSchema.nullable(),
  }),
  source: z.enum(['base', 'label', 'none']),
  barcode: z.object({
    code: z.string().nullable(),
    status: z.enum(['found', 'missing', 'unread', 'down', 'off']),
  }),
  label: z.enum(['label', 'guess', 'not_found']).nullable(),
});
export type SupplementPhoto = z.infer<typeof supplementPhotoSchema>;

/** Serving text from a barcode database ("1 softgel", "2000 IU") → a dose; null if not understood. */
export const parseServing = (
  text: string,
): { amount: number; unit: SupplementUnit } | null => {
  // "1,000" — a comma before exactly 3 digits groups thousands; otherwise it is decimal ("1,5")
  const m =
    /^\s*(?:(\d{1,3}(?:,\d{3})+)(?![\d.,])|(\d+(?:[.,]\d+)?))\s*([^\s\d.,()]+)/u.exec(
      text,
    );
  if (!m) return null;
  const amount = Number(
    m[1] ? m[1].replaceAll(',', '') : m[2]!.replace(',', '.'),
  );
  const unit = unitOf(m[3]!);
  if (!unit || !(amount > 0) || amount > SUPPLEMENT_DOSE_MAX) return null;
  return { amount, unit };
};
