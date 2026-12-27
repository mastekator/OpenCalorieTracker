import {
  generateText,
  NoObjectGeneratedError,
  Output,
  type LanguageModelUsage,
} from 'ai';
import {
  AI_ATTEMPT_TIMEOUT_MS,
  NO_DIET,
  fromPrinted,
  labelModelSchema,
  normalizeGtin,
  packageModelDietIngredientsSchema,
  packageModelDietSchema,
  packageModelIngredientsSchema,
  packageModelSchema,
  packPrefsSchema,
  printedSchema,
  sanitizeMayContain,
  round1,
  type AiQuestion,
  type Diet,
  type DishUnit,
  type PackageDish,
  type PackageModelDish,
  type PackageModelRecognition,
  type PackageRecognition,
  type RecognizedDish,
  type WholeQuestion,
  hasDiet,
} from '@oct/shared';
import {
  callModel,
  type AiCall,
  languageName,
  noVisionError,
  quickReasoning,
} from './common.js';
import { DIET_PROMPT, dietTag } from './diet.js';
import { EDIBLE_PROMPT, edibleHints } from './edible.js';
import {
  QUESTIONS_PROMPT,
  DRINKS_PROMPT,
  drinksTag,
  RECIPES_PROMPT,
  recipesTag,
  newQuestionStats,
  questionsLog,
  type QuestionStats,
  type OwnDrink,
  type RecipeName,
} from './questions.js';
import {
  groupPlates,
  PLATE_DIET_PROMPT,
  PLATE_QUESTIONS_PROMPT,
  PLATE_RECIPES_PROMPT,
  PLATES_RULE,
  splitQuestions,
} from './plates.js';
import type { z } from 'zod';

/** Bump on every prompt change; it is logged with each call. */
export const RECOGNIZE_PROMPT_VERSION = 30;

/** Same rule in the photo and label prompts (OCT-372). */
export const PET_FOOD_RULE =
  'Food for people only; pet food is not food — omit it even if its nutrition table is readable; packaged human food with animals in its picture or name is food.';
/** Same rule in the photo and refine prompts (ADR-0038 §3). */
export const UNIT_RULE =
  'For a drink or a liquid dish in a glass, cup or bottle set "unit" to "ml" and put its volume in millilitres in "grams"; for anything else set "unit" to null.';
/** Same rule in the photo and refine prompts (ADR-0028 §6). */
export const DRINK_RULE =
  'Set "drink" to true for anything people drink rather than eat with a spoon, from any cuisine: water, coffee, tea, juice, milk, plant milk, soda, beer, coconut water, kombucha, jamu, kvass, kefir, ayran, lassi, energy drink; when in doubt about a liquid in a glass, cup or bottle with "unit" "ml" and a drink\'s name, set true. Soup, smoothie, yogurt and other liquid food are food, set "drink" to false. Set "alcohol" to true only for a drink with alcohol: beer, cider, wine, spirits, a cocktail with alcohol; non-alcoholic beer or wine, kvass, kefir and anything you are not sure about: false.';
/** Only in refine «again» until its answer has `plates` too (OCT-1428 removes it). */
export const NAMED_PLATE_RULE =
  'The only exception: a plate that is one known dish with its own name (nasi campur, bibimbap, thali) is one entry under that name, with the weight and nutrients of everything on that plate. Everything else stays separate, and so does anything next to that plate: three eggs are three entries, every pastry and every kind of sushi is its own entry, a drink, bread or a snack is its own entry, an ordinary meal is rice, a cutlet and salad. When in doubt, separate.';
/** Photo recognition from scratch, here and in refine «again» (OCT-1410): in an edited list the weights are already shown or set by the user. */
export const PLATE_WEIGHT_RULE =
  'When several entries share one plate, bowl or board, estimate their weight together first: judge the size of the plate by the cutlery, an egg or another item of known size, estimate the total grams of the edible food in these entries, then divide that total between them by the share each takes, counting food hidden under the rest, such as rice. The grams of these entries add up to that total. An entry alone on its plate, a package and a drink are estimated on their own.';
export const RECOGNIZE_TIMEOUT_MS = AI_ATTEMPT_TIMEOUT_MS;

/** A sanitized dish before the server looks up its printed code (ADR-0036 §3). */
export type SanitizedPackageDish = PackageDish & { printedBarcode?: string };

/** Recognition before the server looks up the printed codes (ADR-0036 §3). */
export interface ModelRecognition {
  dishes: SanitizedPackageDish[];
  questions: AiQuestion[];
  /** «What is it?» about dishes with parts, only when there are any (ADR-0084 §4). */
  wholeQuestions?: WholeQuestion[];
}

/** Tokens of one recognition, every attempt summed. */
export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

/** ADR-0053 §3: fiber as an estimate like carbs, for every dish (OCT-1225). */
export const FIBER_RULE =
  'Set "fiberG" to your estimate of dietary fiber in grams for the same weight, as you estimate carbohydrates; a rough estimate is fine, 0 for food without fiber (meat, fish, eggs, milk, oil, water).';

/** ADR-0056 §1: the words matchFood compares with the built-in database, so English and a closed list of states. */
export const FOOD_RULE =
  'Set "food" only when the dish is one plain food, not a mix or a recipe: its common English name in the singular, a comma and its state, one of raw, boiled, fried, baked, grilled, dried, dry — "buckwheat, boiled", "banana, raw", "rice, dry". For a composite or home-made dish, a packaged product, or when unsure: null.';

/** FOOD_RULE for one ingredient of a recipe (ADR-0063 §2); salt and water have no state of their own, so raw. */
export const INGREDIENT_FOOD_RULE =
  'Set "food" only when the ingredient is one plain food, not a mix, a sauce or a packaged product: its common English name in the singular, a comma and its state, one of raw, boiled, fried, baked, grilled, dried, dry, as it goes into the recipe — "cabbage, raw", "chicken breast, raw", "rice, dry", "salt, raw", "water, raw". For mayonnaise, ketchup, a spice mix, a packaged product or when unsure: null.';

/** ADR-0074 §1: what a composite dish is made of, asked only with the micronutrients module on. */
export const INGREDIENTS_RULE = `
Set "ingredients" for every dish whose "food" is null and that is not a package; otherwise an empty list. The ingredients are what is in the ready dish, as eaten, up to 10, the heaviest first, including what is usually there but not seen: frying oil, butter, dressing, sauce, sugar. The grams of all of them add up to the grams of the dish. "name": short, in the language of the dish name. "grams" and "kcal": for that ingredient in this dish. "food": its common English name in the singular, a comma and its state, one of raw, boiled, fried, baked, grilled, dried, dry — "ground beef, grilled", "white bread, raw", "olive oil, raw", "mayonnaise, raw", "pasta, boiled", "water, raw"; name the usual kind: "white rice", "sunflower oil", not "rice", "vegetable oil"; null when it has no common name. Break a sauce, dough or batter without a common name into its own ingredients.`;

export function recognizePrompt(
  locale: string,
  hasRecipes = false,
  withDiet = false,
  hasDrinks = false,
  withIngredients = false,
) {
  return `You estimate nutrition from a meal photo.
List every separate dish or food item visible. Identical items on different plates are separate entries.
${PLATES_RULE}
For each item estimate the weight of the edible part in grams and the kcal, protein, fat and carbohydrates in grams for that weight (the whole portion, not per 100 g).
${PLATE_WEIGHT_RULE}
${FIBER_RULE}
${UNIT_RULE}
${DRINK_RULE}
${EDIBLE_PROMPT}
${FOOD_RULE}
Write dish names in ${languageName(locale)}.
Confidence is 0..1:
- 0.95 or higher only for countable, unambiguous single items (eggs, a banana, a slice of bread);
- mixed dishes, sauces and oil: at most 0.9;
- a package whose kcal you did not read from its nutrition table: at most 0.9;
- blurry, dark or partial photos: below 0.5.
${PET_FOOD_RULE}
If there is no food on the photo, return an empty list.
The message may have a <barcodes> tag with retail barcodes read from packages on the photo.
For a dish that is one of these packages set barcode to its number exactly as listed, otherwise null.
For a package also set printedBarcode to the digits printed under its barcode lines exactly as you read them on the photo — do not copy them from the <barcodes> tag; null if the digits are not legible.
Set label to true only when you read the dish's kcal and nutrients from its package's nutrition table on the photo, otherwise null.
For a package set packG to the net weight of the whole package printed on it, in grams or ml as in unit, and pieces to the number of pieces when printed ("3 x 160 g" gives packG 480 and pieces 3); null for anything not printed on the package.
${QUESTIONS_PROMPT}${PLATE_QUESTIONS_PROMPT}${hasRecipes ? RECIPES_PROMPT + PLATE_RECIPES_PROMPT : ''}${hasDrinks ? DRINKS_PROMPT : ''}${withDiet ? DIET_PROMPT + PLATE_DIET_PROMPT : ''}${withIngredients ? INGREDIENTS_RULE : ''}`;
}

/** `?mode=label` (ADR-0034 §2, ADR-0064 §1): only the nutrition table of one package; `code` names it when known. */
export function labelPrompt(locale: string, code: string | null) {
  return `You read the nutrition table of ${code ? `the package with barcode ${code}` : 'the package'} on the photo.
Return one dish: the product name in ${languageName(locale)}; grams is one serving if the table states it, otherwise 100;
kcal, protein, fat and carbohydrates in grams for that weight, computed from the table; confidence 1.
Set packG to the net weight of the whole package printed on it, in grams or ml, and pieces to the number of pieces when printed ("3 x 160 g" gives packG 480 and pieces 3); null for anything not printed.
Set printed to the vitamins and minerals the table prints with an amount, one row each: key is one of fiberG, sodiumMg, potassiumMg, calciumMg, ironMg, magnesiumMg, vitCMg, vitDMcg, or salt when the table prints salt; value and unit (g, mg, mcg or iu) as printed.
The values must be for the same weight as kcal: when the table is per 100 g or 100 ml and grams is a serving, scale them to grams.
Leave out a row that has only a % of the daily value and no amount, and anything you cannot read; null when there are none.
${PET_FOOD_RULE}
If the photo has no readable nutrition table or the package is pet food, return an empty list.
Do not ask questions: return an empty questions list.`;
}

/**
 * Recognizes the dishes on a JPEG photo (ADR-0007). One silent retry on a schema mismatch,
 * 60 s for the whole operation. Provider failures become ApiError; aborting `signal`
 * rethrows the abort error as is. `onUsage` gets the tokens of all attempts, failed ones included.
 * `barcodes` read from the photo go to the model in a `<barcodes>` tag (ADR-0034 §2),
 * the user's recipe names in a `<recipes>` tag (ADR-0035 §4), drink names in `<drinks>` (ADR-0062 §3),
 * restrictions in `<user_diet>` (ADR-0029 §3).
 */
export function recognizeMeal(
  ai: AiCall,
  jpeg: Uint8Array,
  locale: string,
  signal?: AbortSignal,
  onUsage?: (usage: TokenUsage) => void,
  barcodes: string[] = [],
  recipes: RecipeName[] = [],
  diet: Diet = NO_DIET,
  drinks: OwnDrink[] = [],
  /** Filled with the model's question count and drop reasons; also logged (OCT-1198). */
  stats: QuestionStats = newQuestionStats(),
  /** The micronutrients module is on: ask what composite dishes are made of (ADR-0074 §1). */
  withIngredients = false,
): Promise<ModelRecognition> {
  const withDiet = hasDiet(diet);
  const text = [
    barcodes.length ? `<barcodes>${barcodes.join(' ')}</barcodes>` : '',
    recipes.length ? recipesTag(recipes) : '',
    drinks.length ? drinksTag(drinks) : '',
    withDiet ? dietTag(diet) : '',
  ]
    .filter(Boolean)
    .join('\n');
  return askVision(
    ai,
    jpeg,
    {
      op: 'recognize',
      system: recognizePrompt(
        locale,
        recipes.length > 0,
        withDiet,
        drinks.length > 0,
        withIngredients,
      ),
      text: text || undefined,
      // Without restrictions and the micronutrients module the schema stays as before (ADR-0049 §1,
      // ADR-0074 §1); the output type is the widest one.
      schema: (withIngredients
        ? withDiet
          ? packageModelDietIngredientsSchema
          : packageModelIngredientsSchema
        : withDiet
          ? packageModelDietSchema
          : packageModelSchema) as typeof packageModelDietIngredientsSchema,
      recipes: recipes.length,
      diet: withDiet,
      questions: stats,
      signal,
      onUsage,
    },
    (output) => {
      // The hints stay on the dishes until the route applies the user's shares (ADR-0039 §3).
      const rows = output.dishes.map(({ mayContain: raw, ...d }) => {
        const mayContain = sanitizeMayContain(raw, diet);
        const dish = sanitizePackageDish(d, barcodes);
        // A package, read by its label or code, is never matched with the food database (ADR-0056 §2).
        const pack = !!d.barcode || !!d.printedBarcode || d.label === true;
        return {
          ...dish,
          ...edibleHints(d),
          ...(d.food && !pack && { food: d.food }),
          ...(d.ingredients?.length &&
            !pack &&
            !dish.packG && { ingredients: d.ingredients }),
          ...(mayContain && { mayContain }),
        };
      });
      const { dishes, ids } = groupPlates(output, rows);
      return {
        dishes,
        ...splitQuestions(output, dishes, ids, recipes, drinks, locale, stats),
      };
    },
  );
}

/**
 * `?mode=label`: one dish with `label: true` from the package's table, or none (ADR-0034 §2).
 * The printed rows become `micros` (ADR-0064 §1); the raw rows never leave the server.
 */
export function readLabel(
  ai: AiCall,
  jpeg: Uint8Array,
  locale: string,
  code: string | null,
  signal?: AbortSignal,
  onUsage?: (usage: TokenUsage) => void,
): Promise<PackageRecognition & { questions: AiQuestion[] }> {
  return askVision(
    ai,
    jpeg,
    {
      op: 'label',
      system: labelPrompt(locale, code),
      text: code ? `<barcodes>${code}</barcodes>` : undefined,
      schema: labelModelSchema,
      signal,
      onUsage,
    },
    (output) => ({
      dishes: output.dishes.slice(0, 1).map(({ printed, ...d }) => {
        // Only packG and pieces are taken from the package hints (OCT-914).
        const dish = sanitizePackageDish(
          { ...d, printedBarcode: null, label: true },
          [],
        );
        const rows = (printed ?? []).flatMap(
          (p) => printedSchema.safeParse(p).data ?? [],
        );
        const micros =
          dish.confidence > 0 ? fromPrinted(rows, dish.grams) : undefined;
        return {
          ...dish,
          ...(code && { barcode: code }),
          label: true,
          ...(micros && { micros }),
        };
      }),
      questions: [],
    }),
  );
}

/** The log part: how many dishes came with fiber, 0 included (OCT-1225). */
export const fiberLog = (dishes: RecognizedDish[] = []) =>
  `fiber=${dishes.filter((d) => typeof d.fiberG === 'number').length}`;

/** One photo to the model with `schema` (default: the meal recognition schema); the shared call path of every photo mode. */
export async function askVision<T extends object, O = PackageModelRecognition>(
  ai: AiCall,
  jpeg: Uint8Array,
  opts: {
    op: string;
    system: string;
    schema?: z.ZodType<O>;
    promptVersion?: number;
    /** What is logged after the call; counts only, never content. */
    logExtra?: (r: T | undefined) => string;
    text?: string;
    /** Only the count is logged, never the names (ADR-0035 §4). */
    recipes?: number;
    /** Only whether there are restrictions, never them (ADR-0029 §3). */
    diet?: boolean;
    /** Questions before and after `sanitizeQuestions`, with drop codes (OCT-1198). */
    questions?: QuestionStats;
    signal?: AbortSignal;
    onUsage?: (usage: TokenUsage) => void;
  },
  finish: (output: O) => T,
): Promise<T> {
  const total: TokenUsage = { inputTokens: 0, outputTokens: 0 };
  const add = (u: LanguageModelUsage | undefined) => {
    total.inputTokens += u?.inputTokens ?? 0;
    total.outputTokens += u?.outputTokens ?? 0;
  };
  try {
    return await callModel(
      ai,
      {
        op: opts.op,
        promptVersion: opts.promptVersion ?? RECOGNIZE_PROMPT_VERSION,
        timeoutMs: RECOGNIZE_TIMEOUT_MS,
        signal: opts.signal,
        mapError: noVisionError,
        logExtra:
          opts.logExtra ??
          ((r) => {
            const m = r as ModelRecognition | undefined;
            const kept =
              (m?.questions.length ?? 0) + (m?.wholeQuestions?.length ?? 0);
            return `dishes=${m?.dishes.length ?? 0} ${opts.op === 'recognize' ? `${fiberLog(m?.dishes)} ` : ''}${opts.questions ? questionsLog(opts.questions, kept) : `questions=${kept}`} recipes=${opts.recipes ?? 0} diet=${opts.diet ? 1 : 0}`;
          }),
      },
      async (abortSignal, model) => {
        const result = await generateText({
          model,
          system: opts.system,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'file', data: jpeg, mediaType: 'image/jpeg' },
                ...(opts.text
                  ? [{ type: 'text' as const, text: opts.text }]
                  : []),
              ],
            },
          ],
          output: Output.object({
            schema: (opts.schema ??
              packageModelSchema) as unknown as z.ZodType<O>,
          }),
          maxRetries: 0,
          reasoning: quickReasoning(model),
          abortSignal,
        }).catch((err: unknown) => {
          // A schema mismatch still spent tokens.
          if (NoObjectGeneratedError.isInstance(err)) add(err.usage);
          throw err;
        });
        add(result.usage);
        return finish(result.output);
      },
    );
  } finally {
    opts.onUsage?.(total);
  }
}

/**
 * `sanitizeDish` plus the package hints, set only when present: a barcode not from the tag is dropped;
 * printed digits are kept only when they differ from every tag code (ADR-0036 §2).
 */
export function sanitizePackageDish(
  d: PackageModelDish,
  barcodes: string[],
): SanitizedPackageDish {
  const code = d.barcode ? normalizeGtin(d.barcode) : null;
  const printed = d.printedBarcode ? normalizeGtin(d.printedBarcode) : null;
  const packG = packPrefsSchema.shape.packG.safeParse(
    d.packG ?? undefined,
  ).data;
  const pieces = packPrefsSchema.shape.pieces.safeParse(
    d.pieces ?? undefined,
  ).data;
  const dish = sanitizeDish(d);
  // A package without its nutrition table read is never "exact" (ADR-0050 §4).
  if ((packG || d.barcode || d.printedBarcode) && d.label !== true)
    dish.confidence = Math.min(dish.confidence, 0.9);
  return {
    ...dish,
    ...(packG && { packG }),
    ...(pieces && { pieces }),
    ...(code && barcodes.includes(code) && { barcode: code }),
    ...(d.label === true && { label: true }),
    ...(printed && !barcodes.includes(printed) && { printedBarcode: printed }),
  };
}

/** The model's unit, or null when it sent none or garbage. */
export const modelUnit = (u: string | null | undefined): DishUnit | null => {
  const v = u?.trim().toLowerCase();
  return v === 'ml' || v === 'g' ? v : null;
};

/**
 * Clamps numbers into the ranges `mealItemInputSchema` accepts; a dish with impossible numbers
 * keeps confidence 0 (AC-2.6, E-7.4). Cutting grams scales the nutrients too, keeping the density.
 */
export function sanitizeDish(d: RecognizedDish): RecognizedDish & {
  unit: DishUnit;
} {
  const numbers = [d.grams, d.kcal, d.proteinG, d.fatG, d.carbsG, d.confidence];
  const finite = numbers.every(Number.isFinite);
  const suspicious =
    !finite || d.grams <= 0 || d.grams > 5000 || d.kcal < 0 || d.kcal > 10_000;
  const scale = Number.isFinite(d.grams) && d.grams > 5000 ? 5000 / d.grams : 1;
  const safe = (n: number) => (Number.isFinite(n) ? n : 0);
  const amount = (n: number, max: number) =>
    Math.min(max, Math.max(0, round1(safe(n * scale))));
  const grams = Math.min(5000, Math.max(1, Math.round(safe(d.grams))));
  return {
    name: d.name,
    grams,
    kcal: amount(d.kcal, 10_000),
    proteinG: amount(d.proteinG, 1000),
    fatG: amount(d.fatG, 1000),
    carbsG: amount(d.carbsG, 1000),
    confidence: suspicious ? 0 : Math.min(1, Math.max(0, d.confidence)),
    unit: modelUnit(d.unit) ?? 'g',
    ...(d.drink === true && { drink: true }),
    ...(d.drink === true && d.alcohol === true && { alcohol: true }),
    ...fiberOf(d.fiberG, scale, grams),
  };
}

/** Fiber can't outweigh the dish (the per-100 cap is 100 g, ADR-0053); out of range: dropped, the dish stays. */
function fiberOf(f: number | null | undefined, scale: number, grams: number) {
  if (typeof f !== 'number' || !Number.isFinite(f) || f < 0) return {};
  const v = round1(f * scale);
  return v <= grams ? { fiberG: v } : {};
}
