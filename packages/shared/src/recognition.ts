import { z } from 'zod';

/** One model attempt of recognition and refinement on the server (ADR-0007). */
export const AI_ATTEMPT_TIMEOUT_MS = 60_000;
/** The client waits for both attempts, primary and fallback (ADR-0052 §2), plus a margin. */
export const AI_CLIENT_TIMEOUT_MS = 2 * AI_ATTEMPT_TIMEOUT_MS + 5_000;
import { answeredBySchema } from './ai-consent.js';
import { barcodeLookupSchema } from './barcodes/barcodes.js';
import { mayContainSchema } from './norm/may-contain.js';
import { microsSchema } from './micros/micros.js';
import { packPrefsSchema, partOfSchema } from './meals.js';

/** Gross weight → edible share the server applied, and where the share came from (ADR-0039 §3). */
export const edibleSchema = z.object({
  grossG: z.number(),
  pct: z.number(),
  source: z.enum(['user', 'ref', 'ai']),
  /** Reference key, or `nameKey(name)` outside the reference; the key to remember a chosen share by. */
  key: z.string(),
});
export type Edible = z.infer<typeof edibleSchema>;

/**
 * One dish as the AI returns it (ADR-0007): numbers are for the whole portion on the photo.
 * Numbers are not range-checked here so one odd dish cannot fail the whole recognition;
 * the server sanitizes them after the schema.
 */
/** A built-in food matched to a recognized dish, values per 100 g or ml (ADR-0056 §3). Only in recognition answers, never saved. */
export const baseHintSchema = z.object({
  foodId: z.string(),
  /** In the user's language. */
  name: z.string(),
  kcal100: z.number(),
  protein100: z.number(),
  fat100: z.number(),
  carbs100: z.number(),
  micros100: microsSchema.optional(),
  /** The food's kcal per 100 is within BASE_MAX_DIFF of the model's estimate. */
  auto: z.boolean(),
});
export type BaseHint = z.infer<typeof baseHintSchema>;

export const recognizedDishSchema = z.object({
  name: z.string().min(1).max(80),
  grams: z.number(),
  kcal: z.number(),
  proteinG: z.number(),
  fatG: z.number(),
  carbsG: z.number(),
  confidence: z.number(),
  /** Refine mode only: id of the input dish this one replaces, null for a new dish (ADR-0020 §3). */
  ref: z.string().nullable().optional(),
  /** Refine mode only: the user's note says what this dish is, so «What is it?» is not asked (ADR-0062 §4). */
  named: z.boolean().nullable().optional(),
  /** 'ml' for drinks (ADR-0038 §3); loose so one odd value cannot fail the answer, the server narrows it. */
  unit: z.string().nullable().optional(),
  /** Something drunk, `grams` are millilitres (ADR-0028 §6); none: food, as in older answers. */
  drink: z.boolean().nullable().optional(),
  /** A drink with alcohol: it does not count toward water (ADR-0051 §6); none: not alcoholic. */
  alcohol: z.boolean().nullable().optional(),
  /** From the model (ADR-0039 §2): a read gross weight, a reference key, its own edible share. Loose; the server narrows them. */
  grossG: z.number().nullable().optional(),
  edibleRef: z.string().nullable().optional(),
  ediblePct: z.number().nullable().optional(),
  /** Fiber in grams for the whole portion (ADR-0053 §3); none: not estimated. */
  fiberG: z.number().nullable().optional(),
  /** From the model (ADR-0056 §1): a plain food in English with its state, "buckwheat, boiled". Never leaves the server. */
  food: z.string().nullable().optional(),
  /** From the model (ADR-0074 §1): what a composite dish is made of. Never leaves the server. */
  ingredients: z.array(z.custom<DishIngredient>()).optional(),
  /** From the server: the gross weight and the edible share `grams` was computed from. */
  edible: edibleSchema.optional(),
  /** From the server (ADR-0056 §3): the built-in food this dish matches; the dish's own numbers stay the model's. */
  base: baseHintSchema.optional(),
  /** From the server, only for a user with restrictions (ADR-0049 §2): what of them the dish may contain. */
  mayContain: mayContainSchema.optional(),
  /**
   * From the server, for `grams`: a plain food's estimate with `photo` (ADR-0074 §3), or in
   * `?mode=label` the printed values, every key in `label` (ADR-0064 §1).
   */
  micros: microsSchema.optional(),
  /** From the server (ADR-0084 §3): the dish on one plate this row is a part of; null: a dish of its own. */
  partOf: partOfSchema.pick({ id: true, name: true }).nullish(),
});
export type RecognizedDish = z.infer<typeof recognizedDishSchema>;

/**
 * A question about one dish with ready answers (ADR-0020 §4). `dish` and `guess` are indexes into
 * the answer's dishes and `options`. No length or count limits here, as with dishes: the server drops
 * bad questions after the schema.
 */
export const aiQuestionSchema = z.object({
  dish: z.number(),
  text: z.string(),
  guess: z.number(),
  /** «What is it?»: options are different dishes, asked without the kcal threshold (ADR-0062 §1). */
  what: z.boolean().nullable().optional(),
  /** From the server: «Is this your drink?», made by the app and not the model (ADR-0062 §3). */
  app: z.literal(true).optional(),
  options: z.array(
    z.object({
      label: z.string(),
      name: z.string(),
      grams: z.number(),
      kcal: z.number(),
      proteinG: z.number(),
      fatG: z.number(),
      carbsG: z.number(),
      /** Fiber in grams for the option's weight (ADR-0053 §3); none for a recipe, an own drink and in older answers. */
      fiberG: z.number().optional(),
      /** From the model: the name of one of the user's recipes this option is (ADR-0035 §5). */
      recipe: z.string().nullable().optional(),
      /** From the server: the matched recipe; the option's numbers are then unused. */
      recipeId: z.number().optional(),
      /** From the server: the cooked dish this option is, its numbers are for `grams` (ADR-0096 §5). */
      readyDishId: z.number().optional(),
      /** From the model: the name of one of the user's drinks this option is (ADR-0062 §3); never sent to the client. */
      ownDrink: z.string().nullable().optional(),
      /** From the server: the id of the user's own drink this option is (ADR-0062 §3). */
      drinkId: z.number().optional(),
      /** From the server: the share this option of «How much is edible?» applies. */
      edible: edibleSchema.optional(),
    }),
  ),
});
export type AiQuestion = z.infer<typeof aiQuestionSchema>;

/**
 * «What is it?» about a dish with parts (ADR-0084 §4), apart from `questions`: an older app would
 * show it under the first part and write the whole plate's numbers there. An option renames the
 * dish; one with `recipeId` or `readyDishId` replaces it with a portion of that recipe or cooked dish.
 */
export const wholeQuestionSchema = z.object({
  partOfId: z.string(),
  guess: z.number(),
  options: z.array(
    z.object({
      label: z.string(),
      name: z.string(),
      recipeId: z.number().optional(),
      readyDishId: z.number().optional(),
    }),
  ),
});
export type WholeQuestion = z.infer<typeof wholeQuestionSchema>;

/** An empty `dishes` list is a valid "no food on the photo" answer. The server always sends `questions`. */
export const recognitionSchema = z.object({
  dishes: z.array(recognizedDishSchema).max(20),
  questions: z.array(aiQuestionSchema).optional(),
  wholeQuestions: z.array(wholeQuestionSchema).optional(),
  /** Always set by the server; absent in the demo (ADR-0052 §5). */
  answeredBy: answeredBySchema.optional(),
});
export type Recognition = z.infer<typeof recognitionSchema>;

const packageHints = {
  /** The code from the `<barcodes>` tag this dish is the package of; the server nulls any other. */
  barcode: z.string().nullable().optional(),
  /** The numbers were read from the package's nutrition table. */
  label: z.boolean().optional(),
  /** Net weight of the whole package printed on it, in `unit` (ADR-0050 §1). */
  packG: packPrefsSchema.shape.packG,
  /** Pieces in the package, when printed: "3 x 160 g" (ADR-0050 §1). */
  pieces: packPrefsSchema.shape.pieces,
};

/*
 * What the model is asked to return (OCT-437). Every field is required, "none" is null:
 * Gemini rejects a response schema with many optional and nullable fields with a 400.
 * The server turns nulls into absent fields; the API schemas above and below stay as they are.
 */
/** Required and nullable in the JSON schema; a field the model still leaves out parses as null. */
export const orNull = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => v ?? null, schema.nullable());

/** A length bound checked after parsing, left out of the JSON schema: Gemini turns length limits into too many states (OCT-525). */
export const lengthIn = (min: number, max: number) => (v: { length: number }) =>
  v.length >= min && v.length <= max;

/** A finite number, anything else (a missing field too) null: one odd value must not fail the answer. */
export const looseNumber = z.preprocess(
  (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null),
  z.number().nullable(),
);

/**
 * Fiber the model must estimate (OCT-1225): a plain required number in the JSON schema, as `null` let it skip fiber.
 * Anything but a number parses as -1, which `sanitizeDish` drops, so it cannot fail the answer.
 */
const requiredFiber = z.preprocess(
  (v) => (typeof v === 'number' && Number.isFinite(v) ? v : -1),
  z.number(),
);

/** ADR-0056 §1 `food`: garbage becomes null, i.e. no match with the food database. */
export const looseFood = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() ? v.trim() : null),
  z.string().nullable(),
);

/** Required; a non-string reads as "", so it cannot fail the answer. */
const looseString = z.preprocess(
  (v) => (typeof v === 'string' ? v : ''),
  z.string(),
);

/**
 * The similar dish this one is easily confused with, "" when none (ADR-0062 §1a): makes the model decide on
 * «What is it?» for every dish. Never leaves the server, never logged.
 */
const confusedWith = looseString;

/**
 * Dishes of several foods on one plate, listed before the foods (ADR-0084 §3). No `null` here,
 * Claude's schema has no room for it; garbage reads as no plates and never fails the answer.
 */
const platesOf = <T extends z.ZodType>(plate: T) =>
  z.preprocess(
    // Spread, so an entry that is not an object keeps its index as a plate without a name.
    (v) => (Array.isArray(v) ? v.map((p) => ({ ...p })) : []),
    z.array(plate),
  );
const modelPlate = z.object({ name: looseString, confusedWith });
/** An index in `plates`; -1: not about a plate. */
const plate = z.preprocess(
  (v) => (typeof v === 'number' && Number.isInteger(v) ? v : -1),
  z.number(),
);

const modelDish = {
  name: z.string().refine(lengthIn(1, 80)),
  grams: z.number(),
  kcal: z.number(),
  proteinG: z.number(),
  fatG: z.number(),
  carbsG: z.number(),
  confidence: z.number(),
  /** 'ml' for drinks (ADR-0038 §3). */
  // An odd unit becomes null rather than failing the whole answer.
  unit: z.preprocess(
    (v) =>
      typeof v === 'string' && /^(g|ml)$/i.test(v.trim())
        ? v.trim().toLowerCase()
        : null,
    z.enum(['g', 'ml']).nullable(),
  ),
  /** Something drunk (ADR-0028 §6); anything but a boolean becomes null, i.e. food. */
  drink: z.preprocess(
    (v) => (typeof v === 'boolean' ? v : null),
    z.boolean().nullable(),
  ),
  /** A drink with alcohol (ADR-0051 §6); anything but a boolean becomes null, i.e. not alcoholic. */
  alcohol: z.preprocess(
    (v) => (typeof v === 'boolean' ? v : null),
    z.boolean().nullable(),
  ),
  // ADR-0039 §2: garbage becomes null rather than failing the whole answer.
  grossG: looseNumber,
  edibleRef: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() ? v.trim() : null),
    z.string().nullable(),
  ),
  ediblePct: looseNumber,
  /** ADR-0053 §3: the server bounds it. */
  fiberG: requiredFiber,
  food: looseFood,
  confusedWith,
};

const modelQuestionSchema = z.object({
  dish: z.number(),
  text: z.string(),
  guess: z.number(),
  /** The question is which dish this is (ADR-0062 §1). */
  what: orNull(z.boolean()),
  options: z.array(
    z.object({
      label: z.string(),
      name: z.string(),
      grams: z.number(),
      kcal: z.number(),
      proteinG: z.number(),
      fatG: z.number(),
      carbsG: z.number(),
      fiberG: requiredFiber,
      /** The name of one of the user's recipes this option is (ADR-0035 §5). */
      recipe: orNull(z.string()),
      /** The name of one of the user's drinks this option is (ADR-0062 §3). */
      ownDrink: orNull(z.string()),
    }),
  ),
});

// A missing list is an empty one.
const modelQuestions = z.preprocess(
  (v) => v ?? [],
  z.array(modelQuestionSchema),
);

const plateQuestions = z.preprocess(
  (v) => v ?? [],
  z.array(modelQuestionSchema.extend({ plate })),
);

/** What the model returns in refine (ADR-0020 §3): `ref` is the id of the input dish, null for a new one. */
export const refineModelSchema = z.object({
  plates: platesOf(
    modelPlate.extend({
      /** The weight of the whole dish when the user named it, else 0 (ADR-0084 §6). */
      grams: z.preprocess(
        (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0),
        z.number(),
      ),
    }),
  ),
  dishes: z
    .array(
      z.object({
        ...modelDish,
        ref: orNull(z.string()),
        named: orNull(z.boolean()),
        plate,
      }),
    )
    .refine(lengthIn(0, 20)),
  questions: plateQuestions,
});

/** A dish as the model returns it in recognition and label reading (ADR-0034 §2, ADR-0036 §1). */
export const packageModelDishSchema = z.object({
  ...modelDish,
  /** The code from the `<barcodes>` tag this dish is the package of. */
  barcode: orNull(z.string()),
  /** The numbers were read from the package's nutrition table. */
  label: orNull(z.boolean()),
  /** The digits printed under the barcode lines, read off the photo; the server keeps them only when they differ from every tag code. */
  printedBarcode: orNull(z.string()),
  /** Net weight of the whole package as printed on it; the server drops it outside `packPrefsSchema`. */
  packG: orNull(z.number()),
  /** Pieces in the package as printed on it. */
  pieces: orNull(z.number()),
});
/** A dish of a meal photo; a label has no plates. */
const photoModelDishSchema = packageModelDishSchema.extend({ plate });
/** `fiberG` is null only in a label answer, which has no `confusedWith`. */
export type PackageModelDish = Omit<
  z.infer<typeof packageModelDishSchema>,
  'fiberG' | 'confusedWith'
> & { fiberG: number | null };

/** What the model returns in recognition. */
export const packageModelSchema = z.object({
  plates: platesOf(modelPlate),
  dishes: z.array(photoModelDishSchema).refine(lengthIn(0, 20)),
  questions: plateQuestions,
});
export type PackageModelRecognition = z.infer<typeof packageModelSchema>;

/**
 * `?mode=label` (ADR-0064 §1): each dish may carry the printed micronutrient rows for `grams`.
 * Loose rows, so one odd key or unit cannot fail the answer; the server keeps only `printedSchema` rows.
 */
export const labelModelSchema = z.object({
  dishes: z
    .array(
      packageModelDishSchema.omit({ confusedWith: true }).extend({
        // Only what the table prints counts here, so no forced estimate.
        fiberG: looseNumber,
        printed: orNull(
          z.array(
            z.object({ key: z.string(), value: z.number(), unit: z.string() }),
          ),
        ),
      }),
    )
    .refine(lengthIn(0, 20)),
  questions: modelQuestions,
});

/**
 * The model's `mayContain`, only in the schemas sent for a user with restrictions (ADR-0049 §1).
 * Anything but an array becomes null and non-strings are dropped; `sanitizeMayContain` checks the rest.
 */
const mayContainField = {
  mayContain: z.preprocess(
    (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : null),
    z.array(z.string()).nullable(),
  ),
};

/** `packageModelSchema` with `mayContain` on each dish; the schema without it stays byte for byte (AC-1). */
export const packageModelDietSchema = packageModelSchema.extend({
  dishes: z
    .array(photoModelDishSchema.extend(mayContainField))
    .refine(lengthIn(0, 20)),
});

/** `refineModelSchema` with `mayContain` on each dish. */
export const refineModelDietSchema = refineModelSchema.extend({
  dishes: z
    .array(refineModelSchema.shape.dishes.element.extend(mayContainField))
    .refine(lengthIn(0, 20)),
});

/** One ingredient of a composite dish, for its grams in the dish (ADR-0074 §1). */
const dishIngredientSchema = z.object({
  name: z.string().refine((s) => s.trim() !== ''),
  food: looseFood,
  grams: z.number().refine((g) => g > 0),
  kcal: z.number().refine((k) => k >= 0),
});
export type DishIngredient = z.infer<typeof dishIngredientSchema>;
const MAX_INGREDIENTS = 10;

/** Bad rows are dropped and anything but an array is an empty list, so it never fails the answer. */
export const ingredientsField = {
  ingredients: z.preprocess(
    (v) =>
      Array.isArray(v)
        ? v
            .filter((r) => dishIngredientSchema.safeParse(r).success)
            .slice(0, MAX_INGREDIENTS)
        : [],
    z.array(dishIngredientSchema),
  ),
};

/** The four schemas with `ingredients` on each dish, sent only with the micronutrients module on; without it they stay byte for byte. */
export const packageModelIngredientsSchema = packageModelSchema.extend({
  dishes: z
    .array(photoModelDishSchema.extend(ingredientsField))
    .refine(lengthIn(0, 20)),
});
export const packageModelDietIngredientsSchema = packageModelSchema.extend({
  dishes: z
    .array(
      photoModelDishSchema.extend({
        ...mayContainField,
        ...ingredientsField,
      }),
    )
    .refine(lengthIn(0, 20)),
});
export const refineModelIngredientsSchema = refineModelSchema.extend({
  dishes: z
    .array(refineModelSchema.shape.dishes.element.extend(ingredientsField))
    .refine(lengthIn(0, 20)),
});
export const refineModelDietIngredientsSchema = refineModelSchema.extend({
  dishes: z
    .array(refineModelDietSchema.shape.dishes.element.extend(ingredientsField))
    .refine(lengthIn(0, 20)),
});

/** A recognized dish in the response, with the package hints (ADR-0034 §2). */
export const packageDishSchema = recognizedDishSchema.extend({
  ...packageHints,
  /** The printed digits that differ from the decoder's code, looked up by the server (ADR-0036 §3). */
  printed: z
    .object({ code: z.string(), result: barcodeLookupSchema })
    .optional(),
});
export type PackageDish = z.infer<typeof packageDishSchema>;

/** POST /api/photos/:id/recognize: dishes may carry the package hints. */
export const packageRecognitionSchema = recognitionSchema.extend({
  dishes: z.array(packageDishSchema).max(20),
});
export type PackageRecognition = z.infer<typeof packageRecognitionSchema>;

/** GET /api/ai/status for every user: what AI features can be used and where data goes; never the model, state or key. */
export const aiStatusSchema = z.object({
  recognition: z.enum(['ready', 'not_configured', 'no_vision']),
  interview: z.enum(['ready', 'not_configured', 'unavailable']),
  providerName: z.string().nullable(),
  /** Set for an OpenAI-compatible server only (ADR-0013). */
  baseUrlHost: z.string().nullable(),
  /** Refinements per meal per edit session; null without a limit (ADR-0020 §6). */
  refineLimit: z.number().int().nullable(),
  /** The admin deleted this user's own key; true until the AI settings are opened (ADR-0031 §2). Default: a status cached before it. */
  userKeysDisabledNotice: z.boolean().default(false),
  /** The server AI is the admin's ChatGPT subscription: manual mode for this user (ADR-0031 §4). */
  serverAdminOnly: z.boolean().default(false),
});
export type AiStatus = z.infer<typeof aiStatusSchema>;
export type RecognitionStatus = AiStatus['recognition'];

export type ConfidenceLevel = 'exact' | 'high' | 'medium' | 'low';

/** Display level of a 0..1 confidence (AC-2.8). */
export function confidenceLevel(confidence: number): ConfidenceLevel {
  if (confidence >= 0.95) return 'exact';
  if (confidence >= 0.8) return 'high';
  if (confidence >= 0.5) return 'medium';
  return 'low';
}
