import { z } from 'zod';
import { SUBSTANCE_KEYS, SUBSTANCES, type Substance } from './substances.js';
import { SUPPLEMENT_DOSE_MAX, type SupplementUnit } from './supplements.js';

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
