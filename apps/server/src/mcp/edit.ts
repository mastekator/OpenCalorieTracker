import { z } from 'zod';
import {
  DRINK_ML,
  dishItemInputSchema,
  drinkEntryPatchSchema,
  flOzToMl,
  mealPatchSchema,
  mealTypeSchema,
  mlToFlOz,
  quickItemInputSchema,
  scaleItem,
  type DishSource,
  type MealItem,
  type MealItemInput,
  weightFromKg,
} from '@oct/shared';
import { readSettings } from '../account/routes.js';
import type { AppDeps } from '../app.js';
import { drinkStore } from '../drinks/routes.js';
import { ApiError } from '../http/errors.js';
import { readMeal, type MealRow } from '../meals/read.js';
import { deleteMeals } from '../meals/remove.js';
import { mealStore } from '../meals/routes.js';
import { mealWhen } from '../public-api/routes.js';
import { supplementStore } from '../supplements/routes.js';
import { deleteWeighing, syncProfileWeight } from '../weight/store.js';
import { isOwnEntry, markMcpEdit, type McpKind } from './mark.js';
import { mcpMeal, type Tool, type ToolCtx } from './read.js';
import {
  CHANGE,
  doseOut,
  drinkOut,
  invalid,
  mealDishArg,
  notFound,
  toItem,
  when,
  withPart,
  zodInvalid,
} from './write.js';

const notOwn = () =>
  new ApiError(403, 'not_own_entry', { hint: 'Delete it in the app' });

const rev = z
  .number()
  .int()
  .nonnegative()
  .describe('`rev` of the entry as last read; another one answers `conflict`');
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:MM')
  .optional()
  .describe('Local time HH:MM');

const editMealArgs = z.object({
  id: z.string().describe('clientId of the meal'),
  rev,
  date: z.iso.date().optional(),
  time,
  mealType: mealTypeSchema.optional(),
  dishes: z
    .array(
      mealDishArg.extend({
        index: z
          .number()
          .int()
          .nonnegative()
          .optional()
          .describe(
            "Keep the meal's dish at this 0-based position with the given changes",
          ),
      }),
    )
    .min(1)
    .optional(),
});
type EditMealArgs = z.infer<typeof editMealArgs>;
type EditDish = NonNullable<EditMealArgs['dishes']>[number];

const editDrinkArgs = z.object({
  id: z.string().describe('id of the drink in get_day water'),
  rev,
  volume: z.number().positive().optional(),
  drinkKey: z.string().optional(),
  time,
});
type EditDrinkArgs = z.infer<typeof editDrinkArgs>;

/** `kind` of delete_entry as `mcp_writes` stores it. */
const ENTRY_KINDS = {
  meal: 'meal',
  drink: 'drink',
  supplement: 'dose',
  weight: 'weight',
} as const satisfies Record<string, McpKind>;

const deleteArgs = z.object({
  kind: z.enum(['meal', 'drink', 'supplement', 'weight']),
  id: z
    .string()
    .describe(
      'clientId of the meal, id of the drink or supplement mark, YYYY-MM-DD of the weighing',
    ),
});
type DeleteArgs = z.infer<typeof deleteArgs>;

/** A saved dish back as input, with the changes of `d`; grams alone scale kcal and macros. */
const changedDish = (old: MealItem, d: EditDish, i: number): MealItemInput => {
  const fail = (error: z.ZodError) => zodInvalid(error, ['dishes', i]);
  if (old.source === 'quick') {
    const r = quickItemInputSchema.safeParse({
      source: 'quick',
      name: d.name ?? old.name,
      kcal: d.kcal ?? old.kcal,
      proteinG: d.proteinG ?? old.proteinG,
      fatG: d.fatG ?? old.fatG,
      carbsG: d.carbsG ?? old.carbsG,
    });
    if (!r.success) throw fail(r.error);
    return r.data;
  }
  const base = {
    name: old.name,
    grams: old.grams!,
    unit: old.unit ?? undefined,
    kcal: old.kcal,
    proteinG: old.proteinG,
    fatG: old.fatG,
    carbsG: old.carbsG,
    micros: old.micros ?? undefined,
  };
  const scaled = d.grams === undefined ? base : scaleItem(base, d.grams);
  const r = dishItemInputSchema.safeParse({
    ...scaled,
    name: d.name ?? scaled.name,
    kcal: d.kcal ?? scaled.kcal,
    proteinG: d.proteinG ?? scaled.proteinG,
    fatG: d.fatG ?? scaled.fatG,
    carbsG: d.carbsG ?? scaled.carbsG,
    // 'api' is the server's own source: checked as manual, saved as it was.
    source: (old.source as string) === 'api' ? 'manual' : old.source,
    ...(old.source === 'ai' && {
      confidence: old.confidence ?? undefined,
      aiGrams: old.aiGrams ?? undefined,
      mayContain: old.mayContain ?? undefined,
    }),
    recipeId: old.recipeId ?? undefined,
    readyDishId: old.readyDishId ?? undefined,
    givenG: old.givenG ?? undefined,
    barcode: old.barcode ?? undefined,
    foodId: old.foodId,
    ...(old.illustrationManual &&
      old.illustration !== 'quick' && { illustration: old.illustration }),
  });
  if (!r.success) throw fail(r.error);
  return { ...r.data, source: old.source as DishSource };
};

/**
 * The dish each edited row is a part of. No `partOf` keeps the row's own; the id of a dish of the
 * meal joins it and keeps its picture. The first new name renames the whole dish.
 */
const editedParts = (before: MealItem[], dishes: EditDish[]) => {
  const known = new Map(
    before.flatMap(({ partOf: p }) =>
      p
        ? [
            [
              p.id,
              {
                id: p.id,
                name: p.name,
                ...(p.illustrationManual && { illustration: p.illustration }),
              },
            ],
          ]
        : [],
    ),
  );
  const renamed = new Map<string, string>();
  for (const { partOf: p } of dishes)
    if (p && !renamed.has(p.id) && p.name !== known.get(p.id)?.name)
      renamed.set(p.id, p.name);
  return dishes.map((d) => {
    const p =
      d.partOf === undefined && d.index !== undefined
        ? before[d.index]?.partOf
        : d.partOf;
    if (!p) return null;
    const dish = known.get(p.id) ?? { id: p.id, name: p.name };
    return { ...dish, name: renamed.get(p.id) ?? dish.name };
  });
};

/**
 * Edit and delete tools (ADR-0062 §2, §4, §6), visible only with write access. An edit needs the
 * entry's `rev`; deletion — an entry the assistant logged that nobody changed since.
 */
export const editTools = (deps: AppDeps): Record<string, Tool> => {
  const { db, config } = deps;
  const { patchMeal } = mealStore(deps);
  const drinks = drinkStore(deps);
  const supplements = supplementStore(db);
  const canWrite = (ctx: ToolCtx) => ctx.canWrite;
  const mealRow = (userId: number, clientId: string) =>
    db
      .prepare('SELECT * FROM meals WHERE user_id = ? AND client_id = ?')
      .get(userId, clientId) as MealRow | undefined;

  return {
    edit_meal: {
      description:
        "Edit a meal by its clientId and `rev` of list_meals. `dishes` replaces the list: {index, …changes} keeps the meal's dish (grams alone rescale kcal and macros), any other is a new dish as in log_meal. `partOf` groups dishes into one with parts, null takes a part out, omitted keeps it as is; a new name renames the whole dish. Removing a dish works only on a meal the assistant logged. The photo stays. Answers `before` and `after`; `conflict` — the meal changed since, nothing saved.",
      args: editMealArgs,
      annotations: CHANGE,
      visible: canWrite,
      run: async (userId, a: EditMealArgs, ctx: ToolCtx) => {
        const micros = ctx.settings.microsEnabled === true;
        const row = mealRow(userId, a.id);
        if (!row) throw notFound('id', 'See list_meals for the ids.');
        const before = readMeal(db, row.id);
        if (a.rev !== row.edit_rev)
          return { conflict: mcpMeal(before, micros) };
        const own = isOwnEntry(db, userId, 'meal', a.id, row.edit_rev);
        let items: MealItemInput[] | undefined;
        if (a.dishes) {
          const kept = new Set<number>();
          const parts = editedParts(before.items, a.dishes);
          items = a.dishes.map((d, i) => {
            if (d.index === undefined) {
              const it = toItem(db, userId, ctx.settings.locale, d, i);
              // As log_meal saves it: a dish typed by the assistant is 'api'.
              return withPart(
                it.source === 'manual'
                  ? { ...it, source: 'api' as DishSource }
                  : it,
                parts[i],
                i,
              );
            }
            const old = before.items[d.index];
            if (!old)
              throw invalid(
                `dishes[${i}].index`,
                `Expected 0–${before.items.length - 1}`,
              );
            kept.add(d.index);
            return withPart(changedDish(old, d, i), parts[i], i);
          });
          if (!own && before.items.some((_, i) => !kept.has(i))) throw notOwn();
        }
        let at = {};
        if (a.date !== undefined || a.time !== undefined) {
          // The meal's own day and local time fill in the one not given.
          const local = new Date(
            Date.parse(before.eatenAt) + before.tzOffsetMin * 60_000,
          ).toISOString();
          const ms = when(
            db,
            userId,
            a.date ?? before.localDate,
            a.time ?? local.slice(11, 16),
          );
          const w = mealWhen(db, userId, ms);
          at = {
            eatenAt: w.eatenAt,
            tzOffsetMin: w.tzOffsetMin,
            localDate: w.localDate,
          };
        }
        // 'api' is the server's own source: checked as manual, saved as it is.
        const patch = mealPatchSchema.safeParse({
          baseRev: a.rev,
          ...at,
          ...(a.mealType && { mealType: a.mealType }),
          ...(items && {
            items: items.map((it) =>
              (it.source as string) === 'api'
                ? { ...it, source: 'manual' }
                : it,
            ),
          }),
        });
        if (!patch.success) throw zodInvalid(patch.error);
        const after = await patchMeal(
          userId,
          row,
          { ...patch.data, ...(items && { items }) },
          (next) => {
            if (own) markMcpEdit(db, userId, 'meal', a.id, next);
          },
        );
        return {
          before: mcpMeal(before, micros),
          after: mcpMeal(after, micros),
        };
      },
    },
    edit_drink: {
      description:
        "Edit a drink by its id and `rev` of get_day water: volume in the user's unit, drinkKey as in log_drink, local time HH:MM on its day. Answers `before` and `after`; `conflict` — it changed since, nothing saved.",
      args: editDrinkArgs,
      annotations: CHANGE,
      visible: (ctx) => ctx.canWrite && ctx.settings.waterEnabled === true,
      run: (userId, a: EditDrinkArgs, ctx: ToolCtx) => {
        const us = ctx.settings.units === 'us';
        const row = drinks.findEntry(userId, a.id);
        if (!row || row.deleted)
          throw notFound('id', 'See get_day water for the ids.');
        const before = drinkOut(row, us);
        if (a.rev !== row.rev) return { conflict: before };
        let ml: number | undefined;
        if (a.volume !== undefined) {
          ml = Math.round(us ? flOzToMl(a.volume) : a.volume);
          if (ml < DRINK_ML.min || ml > DRINK_ML.max)
            throw invalid(
              'volume',
              us
                ? `Expected ${mlToFlOz(DRINK_ML.min)}–${mlToFlOz(DRINK_ML.max)} fl oz`
                : `Expected ${DRINK_ML.min}–${DRINK_ML.max} ml`,
            );
        }
        const patch = drinkEntryPatchSchema.safeParse({
          ml,
          drinkKey: a.drinkKey,
          takenAt:
            a.time === undefined
              ? undefined
              : new Date(when(db, userId, row.date, a.time)).toISOString(),
        });
        if (!patch.success)
          throw invalid(
            'volume',
            'Give at least one of volume, drinkKey, time',
          );
        const own = isOwnEntry(db, userId, 'drink', a.id, row.rev);
        const next = db.transaction(() => {
          drinks.editDrinkEntry(userId, row, patch.data);
          const next = drinks.findEntry(userId, a.id)!;
          if (own) markMcpEdit(db, userId, 'drink', a.id, next.rev);
          return next;
        })();
        return { before, after: drinkOut(next, us) };
      },
    },
    delete_entry: {
      description:
        'Delete a meal, drink, supplement mark or weighing the assistant logged and nobody changed since; anything else answers `not_own_entry` — the user deletes it in the app. Recipes, the fridge, supplements and reports cannot be deleted. Answers the deleted entry.',
      args: deleteArgs,
      annotations: CHANGE,
      visible: canWrite,
      run: async (userId, a: DeleteArgs, ctx: ToolCtx) => {
        const kind = ENTRY_KINDS[a.kind];
        const gone = () => notFound('id');
        if (kind === 'meal') {
          const row = mealRow(userId, a.id);
          if (!row) throw gone();
          if (!isOwnEntry(db, userId, kind, a.id, row.edit_rev)) throw notOwn();
          const entry = mcpMeal(
            readMeal(db, row.id),
            ctx.settings.microsEnabled === true,
          );
          // No await between the check and the delete's transaction: nothing can change the meal.
          await deleteMeals(db, config.dataDir, userId, [row], config);
          return { deleted: true, entry };
        }
        let photo: string | null = null;
        const result = db.transaction(() => {
          if (kind === 'drink') {
            const row = drinks.findEntry(userId, a.id);
            if (!row || row.deleted) throw gone();
            if (!isOwnEntry(db, userId, kind, a.id, row.rev)) throw notOwn();
            photo = drinks.deleteDrinkEntry(userId, row);
            return {
              deleted: true,
              entry: drinkOut(row, ctx.settings.units === 'us'),
            };
          }
          if (kind === 'dose') {
            const row = supplements.findDose(userId, a.id);
            if (!row || row.deleted) throw gone();
            if (!isOwnEntry(db, userId, kind, a.id, row.rev)) throw notOwn();
            supplements.deleteDose(userId, a.id);
            return {
              deleted: true,
              entry: doseOut(
                row,
                supplements.find(userId, row.supplement_id)?.name,
              ),
            };
          }
          const w = db
            .prepare(
              'SELECT weight_kg AS kg, rev FROM weighings WHERE user_id = ? AND date = ? AND weight_kg IS NOT NULL',
            )
            .get(userId, a.id) as { kg: number; rev: number } | undefined;
          if (!w) throw gone();
          if (!isOwnEntry(db, userId, kind, a.id, w.rev)) throw notOwn();
          deleteWeighing(db, userId, a.id);
          syncProfileWeight(db, userId);
          return {
            deleted: true,
            entry: {
              date: a.id,
              weight: weightFromKg(w.kg, readSettings(db, userId).units),
            },
          };
        })();
        await drinks.removeEntryPhoto(userId, photo);
        return result;
      },
    },
  };
};
