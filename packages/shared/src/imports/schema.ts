import { z } from 'zod';
import { mealTypeSchema } from '../meals.js';

const column = z.number().int().min(0);
/** Column indexes of the file; date, name and kcal are required (design: no kcal, no record). */
export const mappingSchema = z.object({
  columns: z.object({
    date: column,
    time: column.optional(),
    meal: column.optional(),
    name: column,
    grams: column.optional(),
    kcal: column,
    protein: column.optional(),
    fat: column.optional(),
    carbs: column.optional(),
  }),
  /** Unset: guessed from the file, `ambiguousDates` when it cannot be. */
  dateOrder: z.enum(['dmy', 'mdy', 'ymd']).optional(),
  /** Unset: a comma is decimal when the number has no dot. */
  decimal: z.enum(['.', ',']).optional(),
});
export type Mapping = z.infer<typeof mappingSchema>;
export type DateOrder = NonNullable<Mapping['dateOrder']>;
export type Columns = Mapping['columns'];

/** One dish of the preview and of the commit. */
export const importRecordSchema = z.object({
  localDate: z.string(),
  /** `HH:MM`, null when the file has none. */
  time: z.string().nullable(),
  mealType: mealTypeSchema,
  name: z.string(),
  /** Null only for a quick dish (ADR-0044 §1). */
  grams: z.number().nullable(),
  /** A quick dish (kcal only): from our own export, or a row without grams the meals API takes. */
  quick: z.literal(true).optional(),
  kcal: z.number(),
  proteinG: z.number(),
  fatG: z.number(),
  carbsG: z.number(),
});
export type ImportRecord = z.infer<typeof importRecordSchema>;

export const rowReasonSchema = z.enum([
  'no_date',
  'bad_date',
  'no_name',
  'no_kcal',
  'kcal_out_of_range',
]);
export type RowReason = z.infer<typeof rowReasonSchema>;

/** The draft's preview (ADR-0026 §5). */
export const previewSchema = z.object({
  period: z.object({ from: z.string(), to: z.string() }).nullable(),
  days: z.number(),
  records: z.number(),
  skippedDays: z.number(),
  skippedRecords: z.number(),
  first: z.array(importRecordSchema),
  unrecognized: z.object({
    count: z.number(),
    rows: z.array(z.object({ line: z.number(), reason: rowReasonSchema })),
  }),
  ambiguousDates: z.boolean(),
});
export type Preview = z.infer<typeof previewSchema>;

/** «Weighings» CSV (ADR-0065 §4): date and weight are required; the unit is the file's. */
export const weighingMappingSchema = z.object({
  columns: z.object({
    date: column,
    time: column.optional(),
    weight: column,
    fat: column.optional(),
  }),
  unit: z.enum(['kg', 'lb']),
  dateOrder: z.enum(['dmy', 'mdy', 'ymd']).optional(),
  decimal: z.enum(['.', ',']).optional(),
});
export type WeighingMapping = z.infer<typeof weighingMappingSchema>;

export const weighingRowReasonSchema = z.enum([
  'no_date',
  'bad_date',
  'future_date',
  'no_weight',
  'weight_out_of_range',
]);
export type WeighingRowReason = z.infer<typeof weighingRowReasonSchema>;

/** The preview of a weighings draft: the days it writes; days with a weighing are never overwritten. */
export const weighingPreviewSchema = z.object({
  period: z.object({ from: z.string(), to: z.string() }).nullable(),
  /** Days the import writes, and how many of them carry body fat. */
  weighings: z.number(),
  withFat: z.number(),
  /** Days that already have a weighing: skipped. */
  existingDays: z.number(),
  first: z.array(
    z.object({
      date: z.string(),
      weightKg: z.number(),
      bodyFatPct: z.number().nullable(),
    }),
  ),
  /** Rows whose fat was outside 3–60 %: their weight is written alone. */
  fatOutOfRange: z.object({
    count: z.number(),
    rows: z.array(z.object({ line: z.number() })),
  }),
  unrecognized: z.object({
    count: z.number(),
    rows: z.array(
      z.object({ line: z.number(), reason: weighingRowReasonSchema }),
    ),
  }),
  ambiguousDates: z.boolean(),
  /** Days with several weighings in the file: the earliest is taken. */
  sameDay: z.number().optional(),
});
export type WeighingPreview = z.infer<typeof weighingPreviewSchema>;
