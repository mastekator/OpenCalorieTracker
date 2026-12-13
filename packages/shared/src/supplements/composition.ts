import { z } from 'zod';
import { SUBSTANCE_KEYS, SUBSTANCES, type Substance } from './substances.js';
import {
  SUPPLEMENT_DOSE_MAX,
  supplementUnitSchema,
  type SupplementUnit,
} from './units.js';

export const COMPOSITION_MAX_ROWS = 40;

const amount = z.number().gt(0);
const substanceRowSchema = z.strictObject({
  key: z.enum(SUBSTANCE_KEYS),
  amount,
  unit: z.enum(['g', 'mg', 'mcg', 'iu']),
});
const customRowSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  amount,
  unit: z.enum(['g', 'mg', 'mcg']),
});

/** A catalog substance, kept as entered. */
export type SubstanceRow = z.infer<typeof substanceRowSchema>;
/** The user's own substance. */
export type CustomRow = z.infer<typeof customRowSchema>;
export type CompositionRow = SubstanceRow | CustomRow;

const MCG: Record<Substance['unit'], number> = { mcg: 1, mg: 1e3, g: 1e6 };
const CUSTOM_MAX_MCG = 100 * MCG.g;

/** The amount in the catalog unit; null — in IU that cannot be added up (ADR-0060 §1). */
export function toCatalogUnit(row: SubstanceRow): number | null {
  if (row.unit !== 'iu')
    return (row.amount * MCG[row.unit]) / MCG[SUBSTANCES[row.key].unit];
  if (row.key === 'vitDMcg') return row.amount / 40;
  if (row.key === 'vitAMcg') return row.amount * 0.3;
  return null;
}

const tooHigh = (row: CompositionRow) => {
  if (!('key' in row)) return row.amount * MCG[row.unit] > CUSTOM_MAX_MCG;
  const inUnit = toCatalogUnit(row);
  return inUnit === null
    ? row.amount > SUPPLEMENT_DOSE_MAX
    : inUnit > SUBSTANCES[row.key].maxPerServing;
};

const rowsSchema = z
  .array(z.union([substanceRowSchema, customRowSchema]))
  .max(COMPOSITION_MAX_ROWS)
  .superRefine((rows, ctx) => {
    const seen = new Set<string>();
    rows.forEach((row, i) => {
      if (!('key' in row)) return;
      if (seen.has(row.key))
        ctx.addIssue({
          code: 'custom',
          path: [i, 'key'],
          message: 'A substance goes in one row',
        });
      seen.add(row.key);
    });
  });

const emptyToNull = (rows: CompositionRow[] | null) =>
  rows?.length ? rows : null;

/** A supplement's composition per serving; an empty list is null ("no composition"). */
export const compositionSchema = rowsSchema
  .superRefine((rows, ctx) => {
    rows.forEach((row, i) => {
      if (tooHigh(row))
        ctx.addIssue({
          code: 'custom',
          path: [i, 'amount'],
          message: 'The amount is above the per-serving limit',
        });
    });
  })
  .nullable()
  .transform(emptyToNull);

/** A mark's composition: many servings may be above the per-serving limit (ADR-0060, amendment 1). */
export const compositionSnapshotSchema = rowsSchema
  .nullable()
  .transform(emptyToNull);

/** The composition of one mark: per serving × servings taken; one serving if the doses cannot be compared. */
export function doseComposition(
  composition: readonly CompositionRow[] | null | undefined,
  supplementDose: {
    doseAmount: number | null;
    doseUnit: SupplementUnit | null;
  },
  doseAmount: number | null,
  doseUnit: SupplementUnit | null,
): CompositionRow[] | null {
  if (!composition?.length) return null;
  const servings =
    doseAmount &&
    supplementDose.doseAmount &&
    doseUnit === supplementDose.doseUnit
      ? doseAmount / supplementDose.doseAmount
      : 1;
  return composition.map((row) => ({ ...row, amount: row.amount * servings }));
}

/** A label row the server did not take (ADR-0060 §6). */
export const labelDroppedSchema = z.object({
  name: z.string(),
  reason: z.enum(['percent_only', 'too_high', 'unit', 'duplicate']),
});
export type LabelDropped = z.infer<typeof labelDroppedSchema>;

/** The label read off a photo by the model (ADR-0025 §5), inside `POST /api/supplements/photo`: `label` — dose read from the label, `guess` — known product, check it. */
export interface SupplementLabel {
  result: 'label' | 'guess' | 'not_found';
  name: string | null;
  doseAmount: number | null;
  doseUnit: SupplementUnit | null;
  /** Per serving, as printed; empty when nothing was read (ADR-0060 §6). */
  composition: CompositionRow[];
  /** Rows the server did not take, with the reason, for the check screen. */
  dropped: LabelDropped[];
  /** More than `COMPOSITION_MAX_ROWS` rows were read; the first ones are kept. */
  truncated: boolean;
}

/** Where a photo draft's composition came from (ADR-0060 §7). */
export type CompositionSource = 'label' | 'base' | 'both';

/**
 * The label wins; the base adds only catalog substances the label lacks, custom rows come only
 * from the label. `source` is null when neither has a row.
 */
export function mergeComposition(
  label: readonly CompositionRow[],
  base: readonly SubstanceRow[],
): { composition: CompositionRow[]; source: CompositionSource | null } {
  const have = new Set(label.map((r) => ('key' in r ? r.key : null)));
  const added = base
    .filter((r) => !have.has(r.key))
    .slice(0, COMPOSITION_MAX_ROWS - label.length);
  return {
    composition: [...label, ...added],
    source: label.length
      ? added.length
        ? 'both'
        : 'label'
      : added.length
        ? 'base'
        : null,
  };
}

/**
 * `POST /api/supplements/photo` answer (OCT-930): one photo read for a barcode and, with AI, the label.
 * `source` — where the name came from: `base` (a product by the barcode), `label`, or `none` (nothing read).
 * `barcode.status`: `found`, `missing` (not in the base), `unread` (no barcode on the photo),
 * `down` (the base did not answer), `off` (the outside base is turned off and nothing was found here).
 * `label` — the model's verdict, null without AI.
 * `draft.composition` — the label's merged with the base's (ADR-0060 §6–7), `compositionSource` says
 * whose, null without one; `dropped`, `truncated` — from the label, only when it gave them.
 */
export const supplementPhotoSchema = z.object({
  draft: z.object({
    name: z.string().nullable(),
    doseAmount: z.number().nullable(),
    doseUnit: supplementUnitSchema.nullable(),
    composition: rowsSchema.optional(),
  }),
  source: z.enum(['base', 'label', 'none']),
  compositionSource: z.enum(['label', 'base', 'both']).nullish(),
  barcode: z.object({
    code: z.string().nullable(),
    status: z.enum(['found', 'missing', 'unread', 'down', 'off']),
  }),
  label: z.enum(['label', 'guess', 'not_found']).nullable(),
  dropped: z.array(labelDroppedSchema).optional(),
  truncated: z.literal(true).optional(),
});
export type SupplementPhoto = z.infer<typeof supplementPhotoSchema>;
