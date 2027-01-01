import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import { z } from 'zod';
import {
  BUILTIN_DRINKS,
  builtinDrinkKeySchema,
  DEFAULT_MANUAL_PCT,
  DRINK_ML,
  dishItemInputSchema,
  drinkEntryInputSchema,
  doseInputSchema,
  fridgeItemInputSchema,
  fridgeUnitSchema,
  ingredientSourceSchema,
  recipeInputSchema,
  type DishItemInput,
  flOzToMl,
  goalSchema,
  mlToFlOz,
  profileRequestSchema,
  unitRanges,
  weighingDateError,
  weightFromKg,
  weightToKg,
  fromPer100,
  mealInputSchema,
  mealTypeSchema,
  normalizeGtin,
  partOfSchema,
  quickItemInputSchema,
  recipePortion,
  round1,
  type DishSource,
  type MealItemInput,
  type MealType,
} from '@oct/shared';
import type { AppDeps } from '../app.js';
import { readSettings } from '../account/routes.js';
import { localProduct } from '../barcodes/lookup.js';
import { drinkStore, toDrinkEntry, type EntryRow } from '../drinks/routes.js';
import { findFood } from '../foods/routes.js';
import {
  fridgeStore,
  toItem as toFridgeItem,
  type FridgeRow,
} from '../fridge/routes.js';
import { ApiError } from '../http/errors.js';
import { readMeal } from '../meals/read.js';
import { mealStore } from '../meals/routes.js';
import { getDailyNorm, readProfile } from '../profile/norm.js';
import { putProfile, userTimeZone, userToday } from '../profile/routes.js';
import { mealWhen, offsetMin } from '../public-api/routes.js';
import { selectRecipes } from '../recipes/read.js';
import { recipeStore } from '../recipes/routes.js';
import { toDish, readyRows } from '../recipes/ready.js';
import {
  supplementStore,
  toDose,
  type DoseRow,
} from '../supplements/routes.js';
import { putWeighing, syncProfileWeight } from '../weight/store.js';
import { isOwnEntry, markMcpEdit, markMcpWrite, type McpKind } from './mark.js';
import {
  mcpMeal,
  mcpRecipe,
  nutrients,
  type Tool,
  type ToolCtx,
} from './read.js';
import { removePhoto } from '../photos/store.js';

/** Adds an entry; a repeat with the same key is safe (ADR-0062 §1). */
const ADD = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

/** A field error the model can fix by itself (AC-2.11), worded like `z.prettifyError`. */
/** Changes what is there: the client asks the user first (ADR-0062 §1, §7). */
export const CHANGE = { ...ADD, destructiveHint: true };

export const invalid = (path: string, message: string) =>
  new ApiError(400, 'validation_failed', `✖ ${message}\n  → at ${path}`);

export const notFound = (path: string, hint?: string) =>
  new ApiError(404, 'not_found', { field: path, ...(hint && { hint }) });

/** Zod issues of the meal input, with paths named as the tool's arguments. */
export const zodInvalid = (error: z.ZodError, prefix: PropertyKey[] = []) =>
  new ApiError(
    400,
    'validation_failed',
    z.prettifyError({
      issues: error.issues.map((i) => ({
        ...i,
        path: [
          ...prefix,
          ...(i.path[0] === 'items' ? ['dishes', ...i.path.slice(1)] : i.path),
        ],
      })),
    } as z.ZodError),
  );

export const dishArg = z.object({
  name: z.string().optional(),
  grams: z.number().optional(),
  kcal: z.number().optional(),
  proteinG: z.number().optional(),
  fatG: z.number().optional(),
  carbsG: z.number().optional(),
  recipeId: z.number().int().positive().optional(),
  readyDishId: z.number().int().positive().optional(),
  foodId: z.string().optional(),
  productCode: z.string().optional(),
});
type DishArg = z.infer<typeof dishArg>;

/** A dish of a meal; a recipe's ingredient has no `partOf`. */
export const mealDishArg = dishArg.extend({
  partOf: partOfSchema
    .omit({ illustration: true })
    .nullable()
    .optional()
    .describe(
      'The dish this row is a part of: rows with the same `id` (your own, up to 36 chars) are one dish named `name`, from two rows on; null — a dish of its own. Needs grams',
    ),
});
type MealDishArg = z.infer<typeof mealDishArg>;

const key = z
  .string()
  .min(8)
  .max(64)
  .describe(
    'Your id of this request, 8–64 chars; a repeat with the same key logs nothing new',
  );
const date = z.iso.date().optional().describe('YYYY-MM-DD; default today');
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:MM')
  .optional()
  .describe('Local time HH:MM; default now (today) or 12:00');

const logMealArgs = z.object({
  key,
  date,
  time,
  mealType: mealTypeSchema.optional(),
  dishes: z.array(mealDishArg).min(1),
});
type LogMealArgs = z.infer<typeof logMealArgs>;

const logDrinkArgs = z.object({
  key,
  drinkKey: z
    .union([builtinDrinkKeySchema, z.string().regex(/^custom:[1-9]\d*$/)])
    .optional(),
  volume: z.number().positive(),
  date,
  time,
});
type LogDrinkArgs = z.infer<typeof logDrinkArgs>;

const logWeightArgs = z.object({
  key,
  date,
  weight: z.number().positive(),
  // Any precision: run() rounds it to 0.1 as the CSV import does.
  bodyFatPct: z
    .number()
    .min(3)
    .max(60)
    .nullable()
    .optional()
    .describe(
      'Body fat %, 3–60, rounded to 0.1; omit to keep the stored one, null clears it',
    ),
  replace: z.boolean().optional(),
});
type LogWeightArgs = z.infer<typeof logWeightArgs>;

const logSupplementArgs = z.object({
  key,
  supplementId: z.number().int().positive(),
  date,
  time,
});
type LogSupplementArgs = z.infer<typeof logSupplementArgs>;

const setGoalArgs = z.object({
  normKcal: z.number().int().optional(),
  goal: goalSchema.optional(),
  targetWeight: z.number().positive().optional(),
  targetFatPct: z.number().nullable().optional(),
  weight: z.number().positive().optional(),
});
type SetGoalArgs = z.infer<typeof setGoalArgs>;

const saveRecipeArgs = z.object({
  key: key.optional(),
  id: z
    .number()
    .int()
    .positive()
    .optional()
    .describe('Edit this recipe of find_recipes instead of saving a new one'),
  rev: z.number().int().nonnegative().optional().describe('`rev` with `id`'),
  name: z.string(),
  ingredients: z.array(dishArg).min(1),
  steps: z.array(z.string()).optional(),
  servings: z.number().int().optional(),
  cookedG: z.number().optional().describe('Weight when cooked, g'),
  note: z.string().optional(),
});
type SaveRecipeArgs = z.infer<typeof saveRecipeArgs>;

const updateFridgeArgs = z.object({
  key,
  add: z
    .array(
      z.object({
        name: z.string(),
        qty: z.number(),
        unit: fridgeUnitSchema,
        pieceG: z.number().optional().describe('Grams in one piece, pcs only'),
        per100: z
          .object({
            kcal: z.number(),
            proteinG: z.number(),
            fatG: z.number(),
            carbsG: z.number(),
          })
          .optional(),
      }),
    )
    .optional(),
  set: z
    .array(z.object({ id: z.number().int().positive(), qty: z.number() }))
    .optional(),
});
type UpdateFridgeArgs = z.infer<typeof updateFridgeArgs>;

/** Field names of the profile request as `set_goal` calls them. */
const GOAL_FIELDS: Record<string, string> = {
  'manual.kcal': 'normKcal',
  'profile.goal': 'goal',
  'profile.targetWeightKg': 'targetWeight',
  'profile.targetFatPct': 'targetFatPct',
  'profile.weightKg': 'weight',
};

/** Unix ms of `date` and `time` in the user's zone; never in the future (E-5). */
export const when = (
  db: Database,
  userId: number,
  date?: string,
  time?: string,
) => {
  const today = userToday(db, userId);
  const day = date ?? today;
  if (day > today) throw invalid('date', `In the future; today is ${today}`);
  if (time === undefined && day === today) return Date.now();
  const tz = userTimeZone(db, userId);
  const guess = Date.parse(`${day}T${time ?? '12:00'}:00Z`);
  // Twice: the offset at the guess may differ from the one at the result across a DST change.
  const ms = guess - offsetMin(guess, tz) * 60_000;
  const at = guess - offsetMin(ms, tz) * 60_000;
  if (at > Date.now()) throw invalid('time', 'In the future');
  return at;
};

/** The row as a part of `partOf`; one without grams cannot be a part (ADR-0084 §1). */
export const withPart = (
  item: MealItemInput,
  partOf: z.infer<typeof partOfSchema> | null | undefined,
  i: number,
): MealItemInput => {
  if (!partOf) return item;
  if (item.source === 'quick')
    throw invalid(
      `dishes[${i}].partOf`,
      'A dish without grams cannot be a part; give null',
    );
  return { ...item, partOf };
};

/** One dish as the app would save it: kcal and macros of a reference come from the server. */
export const toItem = (
  db: Database,
  userId: number,
  locale: ToolCtx['settings']['locale'],
  d: DishArg,
  i: number,
  field = 'dishes',
): MealItemInput => {
  const at = `${field}[${i}]`;
  const refs = (
    ['recipeId', 'readyDishId', 'foodId', 'productCode'] as const
  ).filter((k) => d[k] !== undefined);
  if (refs.length > 1) throw invalid(at, `Give only one of ${refs.join(', ')}`);
  const check = (
    item: unknown,
    schema: z.ZodType<MealItemInput> = dishItemInputSchema,
  ) => {
    const r = schema.safeParse(item);
    if (!r.success) throw zodInvalid(r.error, [field, i]);
    return r.data;
  };
  const ref = refs[0];
  if (ref === undefined) {
    if (d.grams === undefined)
      return check(
        {
          source: 'quick',
          name: d.name,
          kcal: d.kcal,
          proteinG: d.proteinG,
          fatG: d.fatG,
          carbsG: d.carbsG,
        },
        quickItemInputSchema,
      );
    // Checked as a manual dish; saved as 'api' below, a source clients may not send.
    return check({
      name: d.name,
      grams: d.grams,
      kcal: d.kcal,
      proteinG: d.proteinG ?? 0,
      fatG: d.fatG ?? 0,
      carbsG: d.carbsG ?? 0,
      source: 'manual',
    });
  }
  const grams = d.grams;
  if (grams === undefined) throw invalid(`${at}.grams`, `Required with ${ref}`);
  if (ref === 'recipeId') {
    const r = selectRecipes(
      db,
      'r.id = ? AND r.user_id = ?',
      d.recipeId,
      userId,
    )[0];
    if (!r) throw notFound(`${at}.recipeId`, 'See find_recipes for the ids.');
    return check(recipePortion(r, grams));
  }
  if (ref === 'readyDishId') {
    const row = readyRows(
      db,
      userId,
      'd.id = ? AND d.user_id = ?',
      d.readyDishId,
      userId,
    )[0];
    if (!row)
      throw notFound(`${at}.readyDishId`, 'See get_kitchen for the ids.');
    const dish = toDish(row);
    // As the app logs a portion: the snapshot as cooked, past the remainder too (E-4).
    return check({
      name: dish.name,
      grams,
      ...fromPer100(dish.per100, grams),
      source: 'recipe',
      recipeId: dish.recipeId ?? undefined,
      readyDishId: dish.id,
    });
  }
  if (ref === 'foodId') {
    const f = findFood(d.foodId!);
    if (!f) throw notFound(`${at}.foodId`, 'See search_foods for the ids.');
    return check({
      name: f.names[locale],
      grams,
      unit: f.per,
      ...fromPer100(
        {
          kcal: f.kcal,
          proteinG: f.protein,
          fatG: f.fat,
          carbsG: f.carbs,
          ...(f.micros && { micros: f.micros }),
        },
        grams,
      ),
      source: 'food',
      foodId: f.id,
    });
  }
  const code = normalizeGtin(d.productCode!);
  if (!code) throw invalid(`${at}.productCode`, 'Not a barcode');
  const p = localProduct(db, { id: userId, locale }, code);
  if (!p || p.kcal100 === null)
    throw notFound(
      `${at}.productCode`,
      'Unknown here; find the product with search_foods or log the dish with its kcal.',
    );
  return check({
    name: (p.name ?? p.brand ?? code).slice(0, 80),
    grams,
    unit: p.per,
    ...fromPer100(
      {
        kcal: p.kcal100,
        proteinG: p.protein100 ?? 0,
        fatG: p.fat100 ?? 0,
        carbsG: p.carbs100 ?? 0,
        ...(p.micros && { micros: p.micros }),
      },
      grams,
    ),
    source: 'barcode',
    barcode: code,
  });
};

/** A drink entry as MCP shows it, in the user's units; `id` and `rev` are for edit_drink. */
export const drinkOut = (row: EntryRow, us: boolean) => {
  const e = toDrinkEntry(row);
  return {
    id: e.clientId,
    rev: row.rev,
    date: e.date,
    takenAt: e.takenAt,
    name: e.name ?? e.drinkKey,
    volume: us ? mlToFlOz(e.ml) : e.ml,
    unit: us ? 'fl oz' : 'ml',
    countsWater: e.countsWater,
    ...nutrients(e),
  };
};

/** A supplement mark as MCP shows it; `id` is for delete_entry. */
export const doseOut = (row: DoseRow, name: string | undefined) => {
  const d = toDose(row);
  return {
    id: d.clientId,
    supplementId: d.supplementId,
    name,
    date: d.date,
    takenAt: d.takenAt,
  };
};

/** Write tools, visible only with write access (ADR-0062 §2, AC-2.1). */
export const writeTools = (deps: AppDeps): Record<string, Tool> => {
  const { db } = deps;
  const { createMeal } = mealStore(deps);
  const drinks = drinkStore(deps);
  const supplements = supplementStore(db);
  const { createRecipe, updateRecipe } = recipeStore(deps);
  const { addFridgeItems, setFridgeQty } = fridgeStore(db);
  const fridgeItems = (userId: number, ids: number[]) =>
    (
      db
        .prepare(
          `SELECT * FROM fridge_items WHERE user_id = ? AND deleted_at IS NULL AND id IN (${ids.map(() => '?').join(',')})`,
        )
        .all(userId, ...ids) as FridgeRow[]
    ).map(toFridgeItem);
  const canWrite = (ctx: ToolCtx) => ctx.canWrite;

  /**
   * A repeat of `key` (ADR-0062 §4): undefined — a new request; else the answer to give. `read`
   * finds the live entry by the stored ref; gone means deleted in the app, never brought back (E-7).
   */
  const repeat = (
    userId: number,
    key: string,
    kind: McpKind,
    read: (ref: string) => object | undefined,
  ) => {
    const done = db
      .prepare('SELECT kind, ref FROM mcp_writes WHERE user_id = ? AND key = ?')
      .get(userId, key) as { kind: string; ref: string } | undefined;
    if (!done) return undefined;
    if (done.kind !== kind)
      throw invalid('key', 'Already used for another entry');
    const entry = read(done.ref);
    return entry ? { created: false, ...entry } : { deleted: true };
  };

  /** The weight in the user's units within the app's bounds (E-10), as kg. */
  const toKg = (userId: number, path: string, value: number) => {
    const { units } = readSettings(db, userId);
    const { min, max } = unitRanges(units).weight;
    if (value < min || value > max)
      throw invalid(
        path,
        `Expected ${min}–${max} ${units === 'us' ? 'lb' : 'kg'}`,
      );
    return weightToKg(value, units);
  };
  const fromKg = (userId: number, kg: number | null) =>
    kg === null ? null : weightFromKg(kg, readSettings(db, userId).units);

  /** Norm, goal and weight as `set_goal` answers them (AC-2.9). */
  const goalState = (userId: number, today: string) => {
    const { profile } = readProfile(db, userId);
    const norm = getDailyNorm(db, userId, today);
    return {
      normKcal: norm?.kcal ?? null,
      normSource: norm?.source ?? null,
      goal: profile.goal,
      targetWeight: fromKg(userId, profile.targetWeightKg),
      targetFatPct: profile.targetFatPct ?? null,
      weight: fromKg(userId, profile.weightKg),
    };
  };

  return {
    log_meal: {
      description:
        'Log a meal. Each dish is one of: {name, grams, kcal, proteinG?, fatG?, carbsG?}; only kcal {kcal, name?}; or {recipeId | readyDishId | foodId | productCode, grams} — the server counts kcal and macros. Food from leftovers: readyDishId, not recipeId. All dishes are saved or none. Answers the meal and `created`; `deleted: true` — the user deleted it in the app.',
      args: logMealArgs,
      annotations: ADD,
      visible: canWrite,
      run: async (userId, a: LogMealArgs, ctx: ToolCtx) => {
        const micros = ctx.settings.microsEnabled === true;
        const again = repeat(userId, a.key, 'meal', (ref) => {
          const id = db
            .prepare('SELECT id FROM meals WHERE user_id = ? AND client_id = ?')
            .pluck()
            .get(userId, ref) as number | undefined;
          return id === undefined
            ? undefined
            : { meal: mcpMeal(readMeal(db, id), micros) };
        });
        if (again) return again;
        const items = a.dishes.map((d: MealDishArg, i) =>
          withPart(toItem(db, userId, ctx.settings.locale, d, i), d.partOf, i),
        );
        const input = mealInputSchema.safeParse({
          clientId: randomUUID(),
          ...mealWhen(
            db,
            userId,
            when(db, userId, a.date, a.time),
            a.mealType as MealType | undefined,
          ),
          items,
        });
        if (!input.success) throw zodInvalid(input.error);
        const { meal } = await createMeal(
          userId,
          {
            ...input.data,
            items: input.data.items.map((it) =>
              it.source === 'manual'
                ? { ...it, source: 'api' as DishSource }
                : it,
            ),
          },
          a.key,
        );
        return { created: true, meal: mcpMeal(meal, micros) };
      },
    },
    log_drink: {
      description:
        "Log water or a drink: no drinkKey — water; a built-in key (tea, coffee…) or the user's own drink `custom:<id>` (a wrong id answers the list). Volume in `unit` of get_day water (ml, or fl oz when units is 'us'). Answers the entry and `created`; `deleted: true` — the user deleted it in the app.",
      args: logDrinkArgs,
      annotations: ADD,
      visible: (ctx) => ctx.canWrite && ctx.settings.waterEnabled === true,
      run: (userId, a: LogDrinkArgs, ctx: ToolCtx) => {
        const us = ctx.settings.units === 'us';
        const shown = (row: EntryRow) => ({ entry: drinkOut(row, us) });
        const again = repeat(userId, a.key, 'drink', (ref) => {
          const row = drinks.findEntry(userId, ref);
          return row && !row.deleted ? shown(row) : undefined;
        });
        if (again) return again;
        const ml = Math.round(us ? flOzToMl(a.volume) : a.volume);
        if (ml < DRINK_ML.min || ml > DRINK_ML.max)
          throw invalid(
            'volume',
            us
              ? `Expected ${mlToFlOz(DRINK_ML.min)}–${mlToFlOz(DRINK_ML.max)} fl oz`
              : `Expected ${DRINK_ML.min}–${DRINK_ML.max} ml`,
          );
        const drinkKey = a.drinkKey ?? BUILTIN_DRINKS[0].key;
        if (drinkKey.startsWith('custom:')) {
          const own = drinks.findDrink(
            userId,
            drinkKey.slice('custom:'.length),
          );
          if (!own || own.deleted) {
            const list = db
              .prepare(
                "SELECT 'custom:' || id || ' ' || name FROM drinks WHERE user_id = ? AND deleted = 0 ORDER BY updated_at DESC LIMIT 50",
              )
              .pluck()
              .all(userId) as string[];
            throw notFound(
              'drinkKey',
              list.length
                ? `Own drinks: ${list.join('; ')}`
                : 'The user has no own drinks.',
            );
          }
        }
        const at = when(db, userId, a.date, a.time);
        const input = drinkEntryInputSchema.parse({
          clientId: randomUUID(),
          date: a.date ?? userToday(db, userId),
          takenAt: new Date(at).toISOString(),
          ml,
          drinkKey,
        });
        drinks.addDrinkEntry(userId, input, a.key);
        return {
          created: true,
          ...shown(drinks.findEntry(userId, input.clientId)!),
        };
      },
    },
    log_weight: {
      description:
        "Log the day's weighing in the user's units (kg, or lb when units is 'us'); one per day. A weighing already there answers `exists` with it and saves nothing; `replace: true` changes a different value. The profile weight follows the latest weighing.",
      args: logWeightArgs,
      annotations: CHANGE,
      visible: canWrite,
      run: (userId, a: LogWeightArgs) => {
        const weighing = (day: string) =>
          db
            .prepare(
              'SELECT weight_kg AS kg, body_fat_pct AS fat, rev FROM weighings WHERE user_id = ? AND date = ? AND weight_kg IS NOT NULL',
            )
            .get(userId, day) as
            { kg: number; fat: number | null; rev: number } | undefined;
        const shown = (day: string, w: { kg: number; fat: number | null }) => ({
          weighing: {
            date: day,
            weight: fromKg(userId, w.kg),
            bodyFatPct: w.fat,
          },
        });
        const again = repeat(userId, a.key, 'weight', (ref) => {
          const w = weighing(ref);
          return w && shown(ref, w);
        });
        if (again) return again;
        const today = userToday(db, userId);
        const day = a.date ?? today;
        const code = weighingDateError(
          day,
          today,
          readProfile(db, userId).profile.birthDate,
        );
        if (code) throw invalid('date', code);
        const kg = toKg(userId, 'weight', a.weight);
        const fat = a.bodyFatPct == null ? a.bodyFatPct : round1(a.bodyFatPct);
        const old = weighing(day);
        // One weighing a day: a different one is changed only on request (AC-2.5).
        const same = old?.kg === kg && (fat === undefined || fat === old.fat);
        if (old && (same || !a.replace))
          return { exists: shown(day, old).weighing };
        // A replaced weighing of the user stays the user's: the assistant may not delete it.
        const own = !old || isOwnEntry(db, userId, 'weight', day, old.rev);
        db.transaction(() => {
          putWeighing(db, userId, day, kg, fat);
          syncProfileWeight(db, userId);
          if (own)
            markMcpWrite(db, userId, a.key, 'weight', day, weighing(day)!.rev);
        })();
        return { created: true, ...shown(day, weighing(day)!) };
      },
    },
    log_supplement: {
      description:
        'Mark a supplement as taken: only a supplementId of get_supplements; a new supplement cannot be added. Answers the mark and `created`; `deleted: true` — the user deleted it in the app.',
      args: logSupplementArgs,
      annotations: ADD,
      visible: (ctx) =>
        ctx.canWrite && ctx.settings.supplementsEnabled === true,
      run: (userId, a: LogSupplementArgs) => {
        const shown = (row: DoseRow) => ({
          dose: doseOut(row, supplements.find(userId, row.supplement_id)?.name),
        });
        const again = repeat(userId, a.key, 'dose', (ref) => {
          const row = supplements.findDose(userId, ref);
          return row && !row.deleted ? shown(row) : undefined;
        });
        if (again) return again;
        if (!supplements.find(userId, a.supplementId))
          throw notFound('supplementId', 'See get_supplements for the ids.');
        const at = when(db, userId, a.date, a.time);
        const input = doseInputSchema.parse({
          clientId: randomUUID(),
          supplementId: a.supplementId,
          date: a.date ?? userToday(db, userId),
          takenAt: new Date(at).toISOString(),
        });
        supplements.addDose(userId, input, a.key);
        return {
          created: true,
          ...shown(supplements.findDose(userId, input.clientId)!),
        };
      },
    },
    save_recipe: {
      description:
        'Save a new recipe (`key`), or edit one by `id` and `rev` of find_recipes: the given fields replace, steps keep their photos, `conflict` — it changed since, nothing saved; an edit answers `before` and `after`. Each ingredient is a dish of log_meal with grams. Bones for broth, a bay leaf: full grams, kcal and macros only of what passes into the dish. Steps are texts in order. All is saved or nothing. Answers the recipe id and `created`; `deleted: true` — the user deleted it in the app.',
      args: saveRecipeArgs,
      annotations: CHANGE,
      visible: canWrite,
      run: async (userId, a: SaveRecipeArgs, ctx: ToolCtx) => {
        const shown = (id: number) => {
          const r = db
            .prepare(
              'SELECT id, name FROM recipes WHERE id = ? AND user_id = ?',
            )
            .get(id, userId) as { id: number; name: string } | undefined;
          return r && { recipe: r };
        };
        const old =
          a.id === undefined
            ? undefined
            : selectRecipes(db, 'r.id = ? AND r.user_id = ?', a.id, userId)[0];
        if (a.id !== undefined) {
          if (!old) throw notFound('id', 'See find_recipes for the ids.');
          if (a.rev === undefined) throw invalid('rev', 'Required with id');
        } else {
          if (a.key === undefined) throw invalid('key', 'Required');
          const again = repeat(userId, a.key!, 'recipe', (ref) =>
            shown(Number(ref)),
          );
          if (again) return again;
        }
        const ingredients = a.ingredients.map((d, i) => {
          if (d.grams === undefined)
            throw invalid(`ingredients[${i}].grams`, 'Required');
          const it = toItem(
            db,
            userId,
            ctx.settings.locale,
            d,
            i,
            'ingredients',
          ) as DishItemInput;
          return {
            name: it.name,
            grams: it.grams,
            unit: it.unit,
            kcal: it.kcal,
            proteinG: it.proteinG,
            fatG: it.fatG,
            carbsG: it.carbsG,
            micros: it.micros,
            // A recipe or ready dish inside a recipe keeps only its numbers.
            source:
              ingredientSourceSchema.safeParse(it.source).data ?? 'manual',
            foodId: it.foodId,
            barcode: it.barcode,
          };
        });
        const input = recipeInputSchema.safeParse({
          name: a.name,
          cookedG: a.cookedG ?? old?.cookedG ?? null,
          servings: a.servings ?? old?.servings ?? null,
          note: a.note ?? old?.note ?? null,
          // An edit keeps the photos: the recipe's and each step's by position.
          photoId: old?.photoId ?? null,
          ingredients,
          steps: a.steps
            ? a.steps.map((text, i) => ({
                text,
                photoId: old?.steps[i]?.photoId ?? null,
              }))
            : (old?.steps ?? []),
          per100: null,
          servingG: null,
        });
        if (!input.success) throw zodInvalid(input.error);
        if (old) {
          const id = old.id;
          const before = mcpRecipe(db, userId, id)!;
          const dropped = db.transaction(() => {
            const cur = db
              .prepare('SELECT rev, updated_at FROM recipes WHERE id = ?')
              .get(id) as { rev: number; updated_at: number };
            if (cur.rev !== a.rev) return undefined;
            const own = isOwnEntry(db, userId, 'recipe', String(id), cur.rev);
            const dropped = updateRecipe(
              userId,
              id,
              input.data,
              cur.updated_at,
            );
            const next = db
              .prepare('SELECT rev FROM recipes WHERE id = ?')
              .pluck()
              .get(id) as number;
            if (own) markMcpEdit(db, userId, 'recipe', String(id), next);
            return dropped;
          })();
          if (!dropped) return { conflict: before };
          await Promise.all(
            dropped.map((p) => removePhoto(deps.config.dataDir, userId, p)),
          );
          return { before, after: mcpRecipe(db, userId, id) };
        }
        const id = createRecipe(userId, input.data, { mcpKey: a.key });
        return { created: true, ...shown(id) };
      },
    },
    update_fridge: {
      description:
        'Change the fridge: `add` new items (qty in g, ml or pieces; kcal and macros per 100 g when known), `set` the quantity of items by get_kitchen id (0 — ran out). Nothing is deleted. All changes are saved or none. Answers the touched items and `created`; a repeat of the key changes nothing and answers them as they are now.',
      args: updateFridgeArgs,
      annotations: CHANGE,
      visible: canWrite,
      run: (userId, a: UpdateFridgeArgs) => {
        const again = repeat(userId, a.key, 'fridge', (ref) => {
          const items = fridgeItems(userId, ref.split(',').map(Number));
          return items.length ? { items } : undefined;
        });
        if (again) return again;
        const add = (a.add ?? []).map((item, i) => {
          const r = fridgeItemInputSchema.safeParse({
            ...item,
            source: 'manual',
          });
          if (!r.success) throw zodInvalid(r.error, ['add', i]);
          return r.data;
        });
        const set = a.set ?? [];
        if (!add.length && !set.length)
          throw invalid('add', 'Give at least one of add, set');
        const ids = db.transaction(() => {
          const ids = addFridgeItems(userId, add);
          set.forEach(({ id, qty }, i) => {
            if (!(qty >= 0 && qty <= 100000))
              throw invalid(`set[${i}].qty`, 'Expected 0–100000');
            if (!setFridgeQty(userId, id, qty))
              throw notFound(`set[${i}].id`, 'See get_kitchen for the ids.');
            ids.push(id);
          });
          const rev = db
            .prepare('SELECT sync_rev FROM users WHERE id = ?')
            .pluck()
            .get(userId) as number;
          markMcpWrite(db, userId, a.key, 'fridge', ids.join(','), rev);
          return ids;
        })();
        return { created: true, items: fridgeItems(userId, ids) };
      },
    },
    set_goal: {
      description:
        "Change the daily kcal norm (sets a manual norm, keeps the macro split), the goal, the target weight, the body fat goal (%, null clears) or today's weight, in the user's units. Ask the user first. Answers `before` and `after`; to undo, send the `before` values. A calculated norm follows the goal and weight; a manual one stays.",
      args: setGoalArgs,
      annotations: CHANGE,
      visible: canWrite,
      run: (userId, a: SetGoalArgs) => {
        if (Object.values(a).every((v) => v === undefined))
          throw invalid(
            'normKcal',
            'Give at least one of normKcal, goal, targetWeight, targetFatPct, weight',
          );
        const today = userToday(db, userId);
        const before = goalState(userId, today);
        const { profile, manual, diet } = readProfile(db, userId);
        const p = { ...profile };
        if (a.goal !== undefined) {
          p.goal = a.goal;
          // A target and its deadline belong to lose or gain only.
          if (a.goal === 'maintain') p.targetWeightKg = p.deadline = null;
        }
        if (a.targetWeight !== undefined)
          p.targetWeightKg = toKg(userId, 'targetWeight', a.targetWeight);
        if (a.targetFatPct !== undefined) p.targetFatPct = a.targetFatPct;
        if (a.weight !== undefined)
          p.weightKg = toKg(userId, 'weight', a.weight);
        let m = manual;
        if (a.normKcal !== undefined) {
          const norm = getDailyNorm(db, userId, today);
          // The split of the current norm, manual or calculated (ADR-0062 §7).
          const proteinPct =
            manual?.proteinPct ??
            (norm
              ? Math.round((norm.proteinG * 400) / norm.kcal)
              : DEFAULT_MANUAL_PCT.protein);
          const fatPct =
            manual?.fatPct ??
            (norm
              ? Math.round((norm.fatG * 900) / norm.kcal)
              : DEFAULT_MANUAL_PCT.fat);
          m = {
            kcal: a.normKcal,
            proteinPct,
            fatPct,
            carbsPct: 100 - proteinPct - fatPct,
            adaptiveAt: null,
          };
        }
        const req = profileRequestSchema.safeParse({
          profile: p,
          manual: m,
          diet,
        });
        if (!req.success)
          throw zodInvalid({
            issues: req.error.issues.map((i) => ({
              ...i,
              path: [GOAL_FIELDS[i.path.join('.')] ?? i.path.join('.')],
            })),
          } as z.ZodError);
        putProfile(db, userId, req.data, today);
        return { before, after: goalState(userId, today) };
      },
    },
  };
};
