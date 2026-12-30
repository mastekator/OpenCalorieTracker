import { z } from 'zod';
import {
  illustrationIdSchema,
  type IllustrationId,
} from './illustrations/dictionary.js';
import { normalizeGtin } from './barcodes/barcodes.js';
import { unitSchema, type DishUnit } from './units.js';
import { mayContainSchema, type MayContain } from './norm/may-contain.js';
import {
  checkMicrosGrams,
  microsSchema,
  type Micros,
} from './micros/micros.js';
import type { AnsweredSource } from './ai-consent.js';

/** Key for matching dishes by name (ADR-0009): history lookups and remembered illustrations. */
export const nameKey = (name: string) =>
  name.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');

export const mealTypeSchema = z.enum(['breakfast', 'lunch', 'dinner', 'snack']);
export type MealType = z.infer<typeof mealTypeSchema>;

/** Where a recipe ingredient's values came from; a recipe can't contain another recipe. */
export const ingredientSourceSchema = z.enum([
  'ai',
  'manual',
  'history',
  /** Values from a product found by its barcode (ADR-0034 §6, ADR-0040 §2). */
  'barcode',
  /** Values from the built-in food database, by `foodId` (ADR-0042 §5). */
  'food',
]);
export type IngredientSource = z.infer<typeof ingredientSourceSchema>;

export const dishSourceSchema = z.enum([
  ...ingredientSourceSchema.options,
  'recipe',
  /** Values typed from the package label. */
  'label',
  /** Only kcal (and maybe macros) without grams (ADR-0044 §1). */
  'quick',
]);
export type DishSource = z.infer<typeof dishSourceSchema>;

// Grams carry at most one decimal so 10 oz = 283.5 g is stored as is (AC-3.15).
export const oneDecimal = (g: number) =>
  Math.abs(g * 10 - Math.round(g * 10)) < 1e-9;
const grams = z.number().min(0.1).max(5000).refine(oneDecimal);
export const kcalSchema = z.number().min(0).max(10000);
export const macroSchema = z.number().min(0).max(1000);
const macro = macroSchema;

/** The package weight, pieces and amount the user chose for a barcode (ADR-0037 §2, E-7.6). */
export const packPrefsSchema = z.object({
  packG: z.number().min(1).max(5000).optional(),
  pieces: z.number().int().min(1).max(1000).optional(),
  amount: z
    .object({
      mode: z.enum(['pack', 'serving', 'piece', 'weight']),
      value: z.number().positive(),
    })
    .refine((a) => a.mode !== 'pack' || a.value <= 10, { path: ['value'] })
    .refine((a) => a.mode !== 'piece' || Number.isInteger(a.value), {
      path: ['value'],
    })
    .optional(),
});
export type PackPrefs = z.infer<typeof packPrefsSchema>;

/** A barcode as typed or scanned; stored normalized (ADR-0034 §3). */
export const barcodeSchema = z
  .string()
  .transform(
    (s, ctx) => normalizeGtin(s) ?? (ctx.addIssue('Invalid GTIN'), z.NEVER),
  );

/** A product of the built-in food database (ADR-0042 §5): `usda:<fdc_id>`. */
export const foodIdSchema = z
  .string()
  .max(40)
  .regex(/^usda:\d+$/);

/** A food database link only on a `food` dish or ingredient, or an imported one; null reads as omitted. */
export const foodIdOk = (i: { foodId?: string | null; source: string }) =>
  i.foodId == null || i.source === 'food' || i.source === 'import';

/** The edible share the user chose for a reference key (ADR-0039 §4). */
export const edibleChoiceSchema = z.object({
  key: z.string().trim().min(1).max(80),
  pct: z.number().int().min(10).max(100),
});
export type EdibleChoice = z.infer<typeof edibleChoiceSchema>;

/** The dish this row is a part of (ADR-0084 §1); `illustration` only when picked by hand. */
export const partOfSchema = z.object({
  id: z.string().min(1).max(36),
  name: z.string().trim().min(1).max(80),
  illustration: illustrationIdSchema.optional(),
});

/** A dish with an amount: every source but 'quick'. */
export const dishItemInputSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    /** Amount in `unit`; the field keeps its name for ml too (ADR-0038 §1). */
    grams,
    /** Omitted = 'g', as older clients send. */
    unit: unitSchema.optional(),
    kcal: kcalSchema,
    proteinG: macro,
    fatG: macro,
    carbsG: macro,
    /** `import` comes back from a dish an import wrote (ADR-0026); it is not a dish source of its own. */
    source: z.enum([...dishSourceSchema.exclude(['quick']).options, 'import']),
    confidence: z.number().min(0).max(1).optional(),
    /** Grams as recognition returned them (ADR-0032 §2); AI dishes only. */
    aiGrams: grams.optional(),
    /** The model's "may contain" mark, a snapshot not rechecked against the diet (ADR-0049 §3); AI dishes only. */
    mayContain: mayContainSchema.optional(),
    /** Fiber and micronutrients of this amount, a snapshot from the source (ADR-0053 §2). */
    micros: microsSchema.nullish(),
    /** The recipe this portion was logged from (ADR-0023 §5); the dish stays a snapshot. */
    recipeId: z.number().int().positive().optional(),
    /** The ready dish this portion was logged from (ADR-0047 §4); recipe portions only. */
    readyDishId: z.number().int().positive().optional(),
    /** Grams of this dish given away by splits, on top of `grams` (ADR-0073 §2); adds up, so no dish cap. */
    givenG: z.number().positive().refine(oneDecimal).optional(),
    /** The product's barcode; stored normalized (ADR-0034 §3). */
    barcode: barcodeSchema.optional(),
    /** The food database product (ADR-0042 §5); the dish stays a snapshot. */
    foodId: foodIdSchema.nullish(),
    /** Manual choice on this dish; omitted = automatic. */
    illustration: illustrationIdSchema.optional(),
    /** Remembered for `barcode` (ADR-0037 §2); omitted fields keep their stored value. */
    pack: packPrefsSchema.optional(),
    /** The edible share the user chose for a reference key, remembered per user (ADR-0039 §4). */
    edible: edibleChoiceSchema.optional(),
    /** Rows with the same `id` are one dish; null or omitted — a dish of its own. */
    partOf: partOfSchema.nullish(),
  })
  .refine((i) => i.confidence === undefined || i.source === 'ai', {
    path: ['confidence'],
  })
  .refine((i) => i.aiGrams === undefined || i.source === 'ai', {
    path: ['aiGrams'],
  })
  .refine((i) => i.mayContain === undefined || i.source === 'ai', {
    path: ['mayContain'],
  })
  .refine((i) => i.recipeId === undefined || i.source === 'recipe', {
    path: ['recipeId'],
  })
  .refine((i) => i.readyDishId === undefined || i.source === 'recipe', {
    path: ['readyDishId'],
  })
  .refine((i) => i.pack === undefined || i.barcode !== undefined, {
    path: ['pack'],
  })
  .refine(foodIdOk, { path: ['foodId'] })
  .superRefine(checkMicrosGrams);
export type DishItemInput = z.infer<typeof dishItemInputSchema>;

/** Only kcal, macros default to 0, no amount, barcode, recipe or AI fields (ADR-0044 §1). */
export const quickItemInputSchema = z.strictObject({
  source: z.literal('quick'),
  name: z.string().trim().max(60).default(''),
  kcal: z.number().int().min(1).max(10000),
  proteinG: macro.default(0),
  fatG: macro.default(0),
  carbsG: macro.default(0),
});
export type QuickItemInput = z.infer<typeof quickItemInputSchema>;

export const mealItemInputSchema = z.union([
  dishItemInputSchema,
  quickItemInputSchema,
]);
export type MealItemInput = z.infer<typeof mealItemInputSchema>;

/** Kcal differ from 4/9/4 of the macros by more than 20 % (ADR-0044 §1); no macros → no warning. */
export const macrosDiverge = (
  kcal: number,
  proteinG: number,
  fatG: number,
  carbsG: number,
) => {
  const fromMacros = 4 * proteinG + 9 * fatG + 4 * carbsG;
  return fromMacros > 0 && Math.abs(kcal - fromMacros) > 0.2 * kcal;
};

/** When the meal was eaten; the server only checks that `localDate` fits (ADR-0009 "День записи"). */
const when = {
  eatenAt: z.iso.datetime({ offset: true }),
  /** Minutes east of UTC: local time = eatenAt + tzOffsetMin. */
  tzOffsetMin: z.number().int().min(-840).max(840),
  localDate: z.iso.date(),
};
export const MEAL_ITEMS_MAX = 50;
const items = z.array(mealItemInputSchema).min(1).max(MEAL_ITEMS_MAX);

export const mealInputSchema = z.object({
  clientId: z.uuid(),
  ...when,
  mealType: mealTypeSchema,
  photoId: z.string().optional(),
  recalcOffer: z.boolean().optional(),
  /** The «Refine» session whose answer the dishes hold; the server records the model that answered it. */
  refineSessionId: z.uuid().optional(),
  /** When "Save" was pressed on the device; the server keeps it, never later than its now (ADR-0032 §2). */
  loggedAt: z.iso.datetime({ offset: true }).optional(),
  /** The meal is a part of what is on the photo (ADR-0073 §2). */
  split: z.boolean().optional(),
  items,
});
export type MealInput = z.infer<typeof mealInputSchema>;

const patch = {
  mealType: mealTypeSchema.optional(),
  recalcOffer: z.boolean().optional(),
  refineSessionId: z.uuid().optional(),
  /** Omitted keeps the stored mark; a recount from the photo sends false (ADR-0073 §2). */
  split: z.boolean().optional(),
  items: items.optional(),
  /** Attach a photo to a saved meal that has none (ADR-0009); online only. */
  photoId: z.string().optional(),
  /** Unix ms of the edit on the device; an older one than the stored edit is ignored (last edit wins). */
  editedAt: z.number().int().nonnegative().optional(),
  /** `editRev` of the meal this edit was made on; a stale one is a conflict unless the result matches (ADR-0022 §2). */
  baseRev: z.number().int().nonnegative().optional(),
};

/** Date and time change together or not at all. */
export const mealPatchSchema = z.union([
  z.object({ ...when, ...patch }),
  z.strictObject(patch),
]);
export type MealPatch = z.infer<typeof mealPatchSchema>;

export interface MealItem {
  name: string;
  /** Null only for a 'quick' dish. */
  grams: number | null;
  unit: DishUnit | null;
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  /** `import` on a dish an import wrote. */
  source: DishSource | 'import';
  aiProvider: string | null;
  aiModel: string | null;
  confidence: number | null;
  /** Grams as recognition returned them; null for other dishes. Absent on meals cached before v0.5. */
  aiGrams?: number | null;
  /** The model's "may contain" mark on an AI dish; null otherwise. Absent on meals cached before v0.7. */
  mayContain?: MayContain | null;
  /** Fiber and micronutrients of this amount; null when unknown. Absent on meals cached before v0.7. */
  micros?: Micros | null;
  /** Recipe the portion was logged from; null once that recipe is deleted (the dish stays). */
  recipeId: number | null;
  /** Ready dish the portion was logged from; null otherwise. Absent on meals cached before v0.7. */
  readyDishId?: number | null;
  /** Grams of the dish given away by splits; null — none. Absent on meals cached before v0.9.1. */
  givenG?: number | null;
  /** Normalized GTIN of the packaged product, if the dish has one. */
  barcode: string | null;
  /** Food database product of a `food` dish. Absent on meals cached before v0.6. */
  foodId?: string | null;
  /** Resolved: choice on this dish → choice for its name → matched by name (ADR-0009). Fixed
   * `quick` for a quick dish: not pickable, never matched by name (ADR-0044 §1). */
  illustration: IllustrationId | 'quick';
  /** True when `illustration` was picked on this dish: send it back in `PATCH` only then, or it freezes. */
  illustrationManual: boolean;
  /** The dish this row is a part of, its picture resolved; null — a dish of its own. Absent on
   * meals cached before v0.9.1 (ADR-0084 §1). */
  partOf?: {
    id: string;
    name: string;
    illustration: IllustrationId;
    illustrationManual: boolean;
  } | null;
}

/** A saved meal with server-computed totals (sum of its dishes, unrounded). */
export interface Meal {
  id: number;
  clientId: string;
  eatenAt: string;
  tzOffsetMin: number;
  localDate: string;
  mealType: MealType;
  photo: { id: string; full: boolean } | null;
  recalcOffer: boolean;
  items: MealItem[];
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  /** Revision of the last user edit (create or applied PATCH); service changes leave it (ADR-0022 §1). */
  editRev?: number;
  /** Unix ms of the last user edit. Both are absent on meals not yet synced or cached before v0.4. */
  editedAt?: number;
  /** Sticky: an AI dish was ever saved in the meal. Absent on meals cached before v0.5 (ADR-0032 §2). */
  recognized?: boolean;
  /** Which AI recognized its dishes; null without AI dishes. Absent on meals cached before v0.7 (ADR-0052 §5). */
  aiSource?: AnsweredSource | null;
  /** When the meal was saved on the device (ISO). Absent on meals cached before v0.5. */
  loggedAt?: string;
  /** Logged through MCP `log_meal` (ADR-0062 §4); an edit keeps it. Absent on meals cached before v0.8. */
  byAssistant?: boolean;
  /** A part of what is on the photo (ADR-0073 §2). Absent on meals cached before v0.9.1. */
  split?: boolean;
  /**
   * Who an accepted meal came from (ADR-0094 §3); null for one's own, absent on meals cached before v0.9.2.
   * `name` is as it was when accepted, null once their account is deleted; `personId` is the user's own
   * link (`Person.id`), null without one.
   */
  from?: { name: string | null; personId: number | null } | null;
}

/** `POST /api/dishes/previous`: the dishes on the edit screen, to look up in the user's history. */
export const previousDishesSchema = z.object({
  dishes: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        kcalPer100: z.number().min(0).max(10000).optional(),
      }),
    )
    .min(1)
    .max(20),
});
export type PreviousDishesInput = z.infer<typeof previousDishesSchema>;

/** The latest similar dish eaten in the last 90 days (ADR-0009 "Похожие блюда"). */
export interface PreviousDish {
  mealId: number;
  eatenAt: string;
  grams: number;
  unit: DishUnit;
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  /** At `grams`; absent when unknown (OCT-819). */
  micros?: Micros;
  illustration: IllustrationId;
}

/** One entry per requested dish, in request order; null when nothing was found. */
export type PreviousDishesResponse = (PreviousDish | null)[];

/** `POST /api/dishes/previous-whole`: names of dishes with parts (ADR-0084 §7). */
export const previousWholeSchema = z.object({
  names: z.array(partOfSchema.shape.name).min(1).max(20),
});

/** The latest dish with parts of that name in the last 90 days, its rows as in the meal. */
export interface PreviousWhole {
  mealId: number;
  eatenAt: string;
  items: MealItem[];
}

/** One entry per requested name, in request order; null when nothing was found. */
export type PreviousWholeResponse = (PreviousWhole | null)[];

/** `PUT /api/illustrations/choices`: remember an illustration for a dish name, or null to forget it. */
export const illustrationChoiceInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  illustration: illustrationIdSchema.nullable(),
  /** Unix ms of the user's choice; an older one than the stored choice is ignored. */
  editedAt: z.number().int().nonnegative().optional(),
});
export type IllustrationChoiceInput = z.infer<
  typeof illustrationChoiceInputSchema
>;

/** `GET /api/illustrations/choices`: all the user's remembered illustrations. */
export type IllustrationChoice = {
  nameKey: string;
  illustration: IllustrationId;
};

/**
 * UUID v4 for idempotency keys. `crypto.randomUUID` exists only in secure contexts, and a
 * self-hosted install is often opened over plain http on a LAN IP; getRandomValues works everywhere.
 */
export function uuid(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
