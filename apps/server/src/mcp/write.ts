import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  dishItemInputSchema,
  fromPer100,
  mealInputSchema,
  mealTypeSchema,
  normalizeGtin,
  quickItemInputSchema,
  recipePortion,
  type DishSource,
  type MealItemInput,
  type MealType,
} from '@oct/shared';
import type { AppDeps } from '../app.js';
import { localProduct } from '../barcodes/lookup.js';
import { findFood } from '../foods/routes.js';
import { ApiError } from '../http/errors.js';
import { readMeal } from '../meals/read.js';
import { mealStore } from '../meals/routes.js';
import { userTimeZone, userToday } from '../profile/routes.js';
import { mealWhen, offsetMin } from '../public-api/routes.js';
import { selectRecipes } from '../recipes/read.js';
import { toDish, type ReadyDishRow } from '../recipes/ready.js';
import { mcpMeal, type Tool, type ToolCtx } from './read.js';

/** Adds an entry; a repeat with the same key is safe (ADR-0062 §1). */
const ADD = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

/** A field error the model can fix by itself (AC-2.11), worded like `z.prettifyError`. */
const invalid = (path: string, message: string) =>
  new ApiError(400, 'validation_failed', `✖ ${message}\n  → at ${path}`);

const notFound = (path: string, hint?: string) =>
  new ApiError(404, 'not_found', { field: path, ...(hint && { hint }) });

/** Zod issues of the meal input, with paths named as the tool's arguments. */
const zodInvalid = (error: z.ZodError, prefix: PropertyKey[] = []) =>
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

const dishArg = z.object({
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

const logMealArgs = z.object({
  key: z
    .string()
    .min(8)
    .max(64)
    .describe(
      'Your id of this request, 8–64 chars; a repeat with the same key logs nothing new',
    ),
  date: z.iso.date().optional().describe('YYYY-MM-DD; default today'),
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:MM')
    .optional()
    .describe('Local time HH:MM; default now (today) or 12:00'),
  mealType: mealTypeSchema.optional(),
  dishes: z.array(dishArg).min(1),
});
type LogMealArgs = z.infer<typeof logMealArgs>;

/** Write tools, visible only with write access (ADR-0062 §2, AC-2.1). */
export const writeTools = (deps: AppDeps): Record<string, Tool> => {
  const { db } = deps;
  const { createMeal } = mealStore(deps);
  const canWrite = (ctx: ToolCtx) => ctx.canWrite;

  /** Unix ms of `date` and `time` in the user's zone; never in the future (E-5). */
  const when = (userId: number, date?: string, time?: string) => {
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

  /** One dish as the app would save it: kcal and macros of a reference come from the server. */
  const toItem = (
    userId: number,
    locale: ToolCtx['settings']['locale'],
    d: DishArg,
    i: number,
  ): MealItemInput => {
    const at = `dishes[${i}]`;
    const refs = (
      ['recipeId', 'readyDishId', 'foodId', 'productCode'] as const
    ).filter((k) => d[k] !== undefined);
    if (refs.length > 1)
      throw invalid(at, `Give only one of ${refs.join(', ')}`);
    const check = (
      item: unknown,
      schema: z.ZodType<MealItemInput> = dishItemInputSchema,
    ) => {
      const r = schema.safeParse(item);
      if (!r.success) throw zodInvalid(r.error, ['dishes', i]);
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
    if (grams === undefined)
      throw invalid(`${at}.grams`, `Required with ${ref}`);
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
      const row = db
        .prepare('SELECT * FROM ready_dishes WHERE id = ? AND user_id = ?')
        .get(d.readyDishId, userId) as ReadyDishRow | undefined;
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

  return {
    log_meal: {
      description:
        'Log a meal. Each dish is one of: {name, grams, kcal, proteinG?, fatG?, carbsG?}; only kcal {kcal, name?}; or {recipeId | readyDishId | foodId | productCode, grams} — the server counts kcal and macros. All dishes are saved or none. Answers the meal and `created`; `deleted: true` — the user deleted it in the app.',
      args: logMealArgs,
      annotations: ADD,
      visible: canWrite,
      run: async (userId, a: LogMealArgs, ctx: ToolCtx) => {
        const done = db
          .prepare(
            'SELECT kind, ref FROM mcp_writes WHERE user_id = ? AND key = ?',
          )
          .get(userId, a.key) as { kind: string; ref: string } | undefined;
        if (done && done.kind !== 'meal')
          throw invalid('key', 'Already used for another entry');
        const micros = ctx.settings.microsEnabled === true;
        if (done) {
          const id = db
            .prepare('SELECT id FROM meals WHERE user_id = ? AND client_id = ?')
            .pluck()
            .get(userId, done.ref) as number | undefined;
          // Deleted in the app: a repeat must not bring it back (E-7).
          return id === undefined
            ? { deleted: true }
            : { created: false, meal: mcpMeal(readMeal(db, id), micros) };
        }
        const items = a.dishes.map((d, i) =>
          toItem(userId, ctx.settings.locale, d, i),
        );
        const input = mealInputSchema.safeParse({
          clientId: randomUUID(),
          ...mealWhen(
            db,
            userId,
            when(userId, a.date, a.time),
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
  };
};
