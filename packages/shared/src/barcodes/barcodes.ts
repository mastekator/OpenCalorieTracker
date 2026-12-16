import { z } from 'zod';
import { microsSchema } from '../micros/micros.js';

const GTIN_LENGTHS = [8, 12, 13, 14];

/** A GTIN as stored and looked up (ADR-0034 §3): digits only, valid check digit, UPC-A padded to 13; null if invalid. */
export function normalizeGtin(raw: string): string | null {
  const digits = raw.replace(/[\s-]/g, '');
  if (!/^\d+$/.test(digits) || !GTIN_LENGTHS.includes(digits.length))
    return null;
  // Weights 3, 1, 3, … from the digit left of the check digit.
  let sum = 0;
  for (let i = digits.length - 2, w = 3; i >= 0; i--, w = 4 - w)
    sum += Number(digits[i]) * w;
  if ((10 - (sum % 10)) % 10 !== Number(digits.at(-1))) return null;
  return digits.length === 12 ? `0${digits}` : digits;
}

const per100 = z.number().nonnegative().nullable();

/** A packaged product: from Open Food Facts or the user's own (ADR-0034 §3). */
export const productSchema = z.object({
  code: z.string(),
  name: z.string().nullable(),
  brand: z.string().nullable(),
  kcal100: per100,
  protein100: per100,
  fat100: per100,
  carbs100: per100,
  per: z.enum(['g', 'ml']),
  servingG: z.number().positive().nullable(),
  servingText: z.string().nullable(),
  /** Own products only: when it was last saved (ISO). */
  savedAt: z.string().optional(),
  // Optional so products stored on the device before ADR-0037 still parse.
  /** Package weight, g or ml as `per` (ADR-0037 §1). */
  packG: z.number().positive().nullable().optional(),
  /** Open Food Facts: a drink with alcohol (ADR-0051 §6); none, as in the old cache: not alcoholic. */
  alcohol: z.boolean().optional(),
  /** Micros per 100 g/ml: Open Food Facts (ADR-0053 §3), the user's label keys over them, listed in `label` (ADR-0064 §3). */
  micros: microsSchema.optional(),
  /** Pieces in the package, set by the user (ADR-0037 §4). */
  pieces: z.number().int().positive().nullable().optional(),
  /** The amount the user picked last time for this code. */
  last: z
    .object({
      mode: z.enum(['pack', 'serving', 'piece', 'weight']),
      value: z.number().positive(),
    })
    .nullable()
    .optional(),
});
export type Product = z.infer<typeof productSchema>;

/** What Open Food Facts said, or why it was not asked. */
export const offStatusSchema = z.enum([
  'found',
  'missing',
  'down',
  'disabled',
  'blocked',
  'skipped',
]);
export type OffStatus = z.infer<typeof offStatusSchema>;

/** GET /barcodes/:code. */
export const barcodeLookupSchema = z.object({
  product: productSchema.nullable(),
  from: z.enum(['mine', 'off']).nullable(),
  off: offStatusSchema,
});
export type BarcodeLookup = z.infer<typeof barcodeLookupSchema>;

/** GET /foods/off: Open Food Facts products by name, at most 5 (ADR-0042 §6). */
export const offSearchSchema = z.object({
  products: z.array(productSchema),
  off: offStatusSchema,
});
export type OffSearchResponse = z.infer<typeof offSearchSchema>;

/** POST /photos/:id/barcodes: the codes read from the photo, each looked up. */
export const photoBarcodesSchema = z.object({
  codes: z.array(z.object({ code: z.string(), result: barcodeLookupSchema })),
});
export type PhotoBarcodesResponse = z.infer<typeof photoBarcodesSchema>;

/** GET /products/mine. */
export const myProductsSchema = z.object({
  products: z.array(productSchema),
});
export type MyProducts = z.infer<typeof myProductsSchema>;
