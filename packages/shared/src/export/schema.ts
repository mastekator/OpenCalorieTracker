import { z } from 'zod';
import {
  dishSourceSchema,
  foodIdSchema,
  kcalSchema,
  macroSchema,
  mealTypeSchema,
  partOfSchema,
} from '../meals.js';
import { energyDaySchema } from '../energy.js';
import { fridgeItemSchema } from '../fridge/fridge.js';
import { illustrationIdSchema } from '../illustrations/dictionary.js';
import { microOverGrams, microsSchema } from '../micros/micros.js';
import {
  builtinDrinkKeySchema,
  favoriteDrinksSchema,
  drinkInputSchema,
  drinkKeySchema,
  waterGoalSchema,
} from '../drinks/drinks.js';
import {
  dietSchema,
  manualNormSchema,
  profileSchema,
} from '../norm/schemas.js';
import { readyDishSchema } from '../recipes/ready.js';
import { localeSchema, themeSchema } from '../settings.js';
import {
  compositionSchema,
  compositionSnapshotSchema,
} from '../supplements/composition.js';
import { supplementUnitSchema } from '../supplements/supplements.js';
import { unitSchema, unitsSchema } from '../units.js';
import { weighingSchema } from '../weight/schemas.js';

/**
 * Raised only on an incompatible change; new optional keys keep it (ADR-0026 §1).
 * Import accepts `version <= OCT_EXPORT_VERSION`.
 */
export const OCT_EXPORT_VERSION = 1;

// Objects are not strict: unknown keys (modules added later, newer files) are dropped, not rejected.

/** Numbers as stored: no rounding rule, and 0 g for a "meal total" dish (AC-2.3). */
export const octExportDishSchema = z
  .object({
    /** May be empty only for a `quick` dish. */
    name: z.string(),
    /** Null only for a `quick` dish (ADR-0044 §1). */
    grams: z.number().min(0).max(5000).nullable(),
    unit: unitSchema.nullable(),
    kcal: kcalSchema,
    proteinG: macroSchema,
    fatG: macroSchema,
    carbsG: macroSchema,
    /** `import` for dishes that came from an earlier import. */
    source: z.enum([...dishSourceSchema.options, 'import']),
    illustration: illustrationIdSchema.optional(),
    /** Food database product of a `food` dish, kept by an import (ADR-0042 §5). */
    foodId: foodIdSchema.optional().catch(undefined),
    /** Fiber and micronutrients of the dish (ADR-0053 §2); a broken snapshot is dropped. */
    micros: microsSchema.optional().catch(undefined),
    /** The dish this row is a part of (ADR-0084 §10); a broken mark or picture is dropped alone. */
    partOf: partOfSchema
      .extend({
        illustration: illustrationIdSchema.optional().catch(undefined),
      })
      .optional()
      .catch(undefined),
  })
  .refine((d) =>
    d.source === 'quick'
      ? d.grams === null && d.unit === null
      : d.grams !== null && d.unit !== null && d.name !== '',
  )
  // A bad link or one on another source (an older or foreign file) is dropped, not the file;
  // so are micros above what the dish's amount can hold (OCT-856).
  .transform(({ foodId, micros, ...d }) => ({
    ...d,
    ...(micros && !microOverGrams(micros, d.grams ?? 0) && { micros }),
    ...(foodId && (d.source === 'food' || d.source === 'import') && { foodId }),
  }));
export type OctExportDish = z.infer<typeof octExportDishSchema>;

export const octExportMealSchema = z.object({
  /** Not a uuid: imported meals use `import:<importId>:<n>`. */
  clientId: z.string().min(1),
  localDate: z.iso.date(),
  eatenAt: z.iso.datetime({ offset: true }),
  tzOffsetMin: z.number().int().min(-840).max(840),
  mealType: mealTypeSchema,
  /** Path inside the ZIP, when photos were exported: the full JPEG, or the WebP preview once the full one expired. */
  photo: z
    .string()
    .regex(/^photos\/[\w-]+\.(jpg|webp)$/)
    .optional(),
  dishes: z.array(octExportDishSchema).min(1),
});
export type OctExportMeal = z.infer<typeof octExportMealSchema>;

/** A drink entry as stored (ADR-0028 §1): kcal and macros of the whole entry. */
export const octExportDrinkEntrySchema = z.object({
  clientId: z.string().min(1),
  date: z.iso.date(),
  takenAt: z.iso.datetime({ offset: true }),
  /** Null for a drink from a photo. */
  drinkKey: drinkKeySchema.nullable(),
  /** Snapshot name; absent for a built-in drink, which is named by its key. */
  name: z.string().min(1).optional(),
  illustration: illustrationIdSchema,
  ml: z.number().int(),
  countsWater: z.boolean(),
  // A photo drink may hold up to 20000 kcal, more than a dish.
  kcal: z.number().min(0),
  proteinG: z.number().min(0),
  fatG: z.number().min(0),
  carbsG: z.number().min(0),
  // A broken value drops only the micros, not the entry (as for dishes).
  micros: microsSchema.optional().catch(undefined),
  barcode: z.string().min(1).optional(),
  /** Path inside the ZIP, only when photos were exported; entries logged from one shot share it. */
  photo: z.string().min(1).optional(),
});
export type OctExportDrinkEntry = z.infer<typeof octExportDrinkEntrySchema>;

/** A supplement as stored (ADR-0025 §1), stopped ones too; `id` is what `supplementDoses[].supplementId` holds. */
export const octExportSupplementSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  doseAmount: z.number().nullable(),
  doseUnit: supplementUnitSchema.nullable(),
  timesPerDay: z.number().int().nullable(),
  note: z.string().nullable(),
  /** Older exports have none. */
  barcode: z.string().nullish(),
  /** Older exports have none: no composition. */
  composition: compositionSchema.nullish(),
  position: z.number().int(),
  activeFrom: z.iso.date(),
  stoppedOn: z.iso.date().nullable(),
});

/** A "taken" mark with the dose at the moment it was taken. */
export const octExportSupplementDoseSchema = z.object({
  supplementId: z.number().int().positive(),
  date: z.iso.date(),
  takenAt: z.iso.datetime({ offset: true }),
  doseAmount: z.number().nullable(),
  doseUnit: supplementUnitSchema.nullable(),
  /** The mark's snapshot, taken as is; many servings may be above the per-serving limit. */
  composition: compositionSnapshotSchema.nullish(),
});

export const octExportSchema = z.object({
  format: z.literal('oct-export'),
  version: z.number().int().min(1).max(OCT_EXPORT_VERSION),
  exportedAt: z.iso.datetime({ offset: true }),
  /** App version that wrote the file. */
  app: z.string(),
  /** Null when the whole diary was exported. */
  period: z.object({ from: z.iso.date(), to: z.iso.date() }).nullable(),
  /** No email, as in the API. */
  profile: profileSchema,
  /** Dietary restrictions; absent in files from before them. Import does not restore them. */
  diet: dietSchema.optional(),
  /** The manual norm; a calculated one follows from the profile. */
  norm: manualNormSchema.nullable(),
  settings: z.object({
    locale: localeSchema,
    theme: themeSchema,
    units: unitsSchema,
    offEnabled: z.boolean(),
    waterEnabled: z.boolean().optional(),
    /** Built-in drinks the user hid. */
    hiddenDrinks: z.array(builtinDrinkKeySchema).optional(),
    microsEnabled: z.boolean().optional(),
    reportWeight: z.boolean().optional(),
    reportBody: z.boolean().optional(),
    reportActivity: z.boolean().optional(),
    reportProfile: z.boolean().optional(),
    supplementsEnabled: z.boolean().optional(),
    favoriteDrinks: favoriteDrinksSchema.optional(),
    /** null = on; absent in files from before ADR-0058. */
    checkinExplainEnabled: z.boolean().nullable().optional(),
  }),
  meals: z.array(octExportMealSchema),
  weighings: z.array(weighingSchema),
  /** Active energy burned per day, kcal; absent in files from before it. Import restores the days the user does not have. */
  energyDays: z.array(energyDaySchema).optional(),
  drinkEntries: z.array(octExportDrinkEntrySchema).optional(),
  /** The user's own drinks, whole; `key` is what `drinkEntries[].drinkKey` holds. `recipe:<id>` keys point nowhere: recipes are not exported. */
  drinks: z
    .array(
      drinkInputSchema.extend({
        key: z.string().regex(/^custom:[1-9]\d*$/),
        /** Path in the ZIP, like a meal's; only with photos (ADR-0046 §6). */
        photo: z.string().min(1).optional(),
      }),
    )
    .optional(),
  /** Goal history, whole: the goal of day D is the latest `fromDate <= D`. */
  waterGoals: z
    .array(z.object({ fromDate: z.iso.date(), goalMl: waterGoalSchema }))
    .optional(),
  /** The whole list, stopped ones too. Import does not restore supplements. */
  supplements: z.array(octExportSupplementSchema).optional(),
  /** Marks of the period. */
  supplementDoses: z.array(octExportSupplementDoseSchema).optional(),
  /** Live fridge items. Import does not restore the fridge. */
  fridgeItems: z.array(fridgeItemSchema.omit({ deletedAt: true })).optional(),
  /** Ready dishes, discarded ones too. Import does not restore them. */
  readyDishes: z
    .array(
      readyDishSchema
        .omit({ poolG: true })
        .extend({ initialG: z.number(), adjustG: z.number() }),
    )
    .optional(),
});
export type OctExport = z.infer<typeof octExportSchema>;

/** `meals.csv`: one row per dish (ADR-0026 §2); stable English headers. */
export const MEALS_CSV_HEADER = [
  'date',
  'time',
  'meal',
  'name',
  'grams',
  'unit',
  'kcal',
  'protein_g',
  'fat_g',
  'carbs_g',
  'source',
  'photo',
  'part_of',
] as const;

export const WEIGHINGS_CSV_HEADER = [
  'date',
  'weight_kg',
  'body_fat_pct',
] as const;

export const ENERGY_CSV_HEADER = ['date', 'active_kcal'] as const;

/** `drinks.csv`: one row per drink entry; `drink` is the name, or the key of a built-in drink. */
export const DRINKS_CSV_HEADER = [
  'date',
  'time',
  'drink',
  'ml',
  'kcal',
  'protein_g',
  'fat_g',
  'carbs_g',
  'photo',
] as const;

/** `supplements.csv`: the whole list; `dose` is the amount per intake. */
export const SUPPLEMENTS_CSV_HEADER = [
  'name',
  'dose',
  'unit',
  'times_per_day',
  'active_from',
  'stopped_on',
  'note',
] as const;

/** `supplement_doses.csv`: one row per "taken" mark; `supplement` is the name. */
export const SUPPLEMENT_DOSES_CSV_HEADER = [
  'date',
  'time',
  'supplement',
  'dose_amount',
  'unit',
] as const;

export const exportFormatSchema = z.enum(['json', 'csv']);
export type ExportFormat = z.infer<typeof exportFormatSchema>;

/** Query of GET /export and GET /export/summary (ADR-0026 §3): no period is the whole diary. */
export const exportQuerySchema = z
  .object({
    format: exportFormatSchema.default('json'),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    photos: z.enum(['0', '1']).default('0'),
  })
  .refine((q) => !q.from === !q.to && (!q.from || q.from <= q.to!), {
    path: ['to'],
  });
export type ExportQuery = z.infer<typeof exportQuerySchema>;

/** GET /export/summary: what the export will hold; `bytes` is its exact size. */
export const exportSummarySchema = z.object({
  days: z.number().int(),
  dishes: z.number().int(),
  /** Photos in the period, counted even with photos=0 so the screen can warn first. */
  photos: z.number().int(),
  bytes: z.number().int(),
});
export type ExportSummary = z.infer<typeof exportSummarySchema>;
