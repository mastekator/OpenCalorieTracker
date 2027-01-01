import type { Database } from 'better-sqlite3';
import { z } from 'zod';
import {
  addDays,
  CM_PER_INCH,
  dayFacts,
  dayMicros,
  dayMicrosTotal,
  dayProgress,
  daySupplementTotals,
  daysBetween,
  fromPer100,
  isEstimate,
  MICRO_KEYS,
  microReference,
  mlToFlOz,
  per100,
  readyLeftG,
  readyServings,
  readyVisible,
  round1,
  searchKey,
  servingG,
  streakState,
  streaksOn,
  waterGoalOn,
  waterOfDay,
  weightFromKg,
  type AccountSettings,
  type ApiTokenScope,
  type Meal,
  type Micros,
  type Nutrients,
  type ReadyDish,
  type WaterGoal,
  withoutActivity,
} from '@oct/shared';
import type { AppDeps } from '../app.js';
import { readSettings } from '../account/routes.js';
import { hitOf } from '../foods/routes.js';
import { foodIndex, searchFoods } from '../foods/search.js';
import { toItem, type FridgeRow } from '../fridge/routes.js';
import { readDrinkEntries } from '../drinks/routes.js';
import { ApiError } from '../http/errors.js';
import { readMeals, selectMeals } from '../meals/read.js';
import { readProfile } from '../profile/norm.js';
import { userToday } from '../profile/routes.js';
import {
  checkLength,
  MAX_DAYS,
  MAX_MEAL_DAYS,
  readDay,
  readDays,
  publicMeal,
  readPublicProfile,
} from '../public-api/routes.js';
import { selectRecipes } from '../recipes/read.js';
import { toDish, readyRows } from '../recipes/ready.js';
import { listReports, readReport } from '../reports/routes.js';
import {
  toDose,
  toSupplement,
  type DoseRow,
  type SupplementRow,
} from '../supplements/routes.js';

/** list_meals cuts a longer answer and says so with `truncated: true`. */
export const MAX_MCP_MEALS = 200;
/** Lists of recipes, fridge items and reports are cut at this length. */
export const MAX_MCP_LIST = 100;
/** search_foods answers at most this many products. */
export const MAX_MCP_FOODS = 10;

/** What decides which tools a request sees (ADR-0062 §1), read once per request. */
export type ToolCtx = {
  settings: AccountSettings;
  /** The account allows writes and the token has the write scope (ADR-0062 §1, AC-2.1). */
  canWrite: boolean;
  diet: boolean;
};

export const toolCtx = (
  db: Database,
  userId: number,
  scope: ApiTokenScope | undefined,
): ToolCtx => {
  const settings = readSettings(db, userId);
  return {
    settings,
    canWrite: settings.mcpWrite === true && scope === 'write',
    diet: settings.mcpDiet === true,
  };
};

export type Tool = {
  description: string;
  args: z.ZodType;
  annotations: Record<string, boolean | string>;
  /** Absent = always visible. */
  visible?: (ctx: ToolCtx) => boolean;
  run: (userId: number, args: never, ctx: ToolCtx) => unknown;
};

/** The tools of one request: a hidden one is as unknown as a missing one (AC-1.4). */
export const visibleTools = (tools: Record<string, Tool>, ctx: ToolCtx) =>
  Object.fromEntries(
    Object.entries(tools).filter(([, t]) => t.visible?.(ctx) ?? true),
  );

const READ = { readOnlyHint: true, openWorldHint: false };
const CUT_HINT = 'The answer was cut; ask more narrowly to see the rest.';

const date = z.iso.date().describe('A day as YYYY-MM-DD');
const period = z
  .object({
    from: date.describe('First day, YYYY-MM-DD'),
    to: date.describe('Last day, YYYY-MM-DD, inclusive'),
  })
  .refine((p) => p.from <= p.to, { message: 'to is before from' });
const id = z.number().int().positive();

/** kcal whole, macros to 0.1 g; micros left out to keep answers short. */
export const nutrients = (n: Nutrients) => ({
  kcal: Math.round(n.kcal),
  proteinG: round1(n.proteinG),
  fatG: round1(n.fatG),
  carbsG: round1(n.carbsG),
});

/** Known micros to 0.1; null when nothing is known (AC-1.3). The partial-coverage marks stay out. */
const microsOut = (m: Micros | null | undefined, source: string) =>
  m
    ? {
        ...Object.fromEntries(
          MICRO_KEYS.filter((k) => m[k] !== undefined).map((k) => [
            k,
            round1(m[k]!),
          ]),
        ),
        ...(MICRO_KEYS.some((k) => isEstimate(m, k, source)) && {
          estimated: true,
        }),
      }
    : null;

/** A meal as MCP shows it: the public one plus its revision and the assistant's mark. */
export const mcpMeal = (m: Meal, withMicros: boolean) => {
  const p = publicMeal(m);
  return {
    ...p,
    rev: m.editRev,
    byAssistant: m.byAssistant === true,
    ...(withMicros && {
      dishes: p.dishes.map((d, i) => ({
        ...d,
        micros: microsOut(m.items[i]!.micros, m.items[i]!.source),
      })),
    }),
  };
};

/** At most `max` items, with `truncated` and `hint` when more were there (AC-1.6). */
const cut = <T>(items: T[], max = MAX_MCP_LIST) =>
  items.length > max
    ? { items: items.slice(0, max), truncated: true, hint: CUT_HINT }
    : { items };

const readSupplements = (db: Database, userId: number) =>
  (
    db
      .prepare(
        'SELECT * FROM supplements WHERE user_id = ? ORDER BY position, id',
      )
      .all(userId) as SupplementRow[]
  ).map(toSupplement);

/**
 * The module blocks of `get_day` (ADR-0062 §2): each only with its module on, computed by the
 * same shared functions as the client. Drinks stay in `eaten` whatever the water switch (AC-1.4).
 */
const dayModules = (
  db: Database,
  userId: number,
  date: string,
  { settings, diet }: ToolCtx,
) => {
  const { profile } = readProfile(db, userId);
  const drinks = readDrinkEntries(db, userId, date, date);
  const doses = (
    db
      .prepare(
        'SELECT * FROM supplement_doses WHERE user_id = ? AND date = ? AND deleted = 0',
      )
      .all(userId, date) as DoseRow[]
  ).map(toDose);
  const us = settings.units === 'us';
  const volume = (ml: number) => (us ? mlToFlOz(ml) : Math.round(ml));
  const today = userToday(db, userId);
  const res: Record<string, unknown> = {};

  if (settings.waterEnabled) {
    const revs = new Map(
      db
        .prepare(
          'SELECT client_id, rev FROM drink_entries WHERE user_id = ? AND date = ? AND deleted = 0',
        )
        .raw()
        .all(userId, date) as [string, number][],
    );
    const goals = db
      .prepare(
        'SELECT from_date AS fromDate, goal_ml AS goalMl FROM water_goals WHERE user_id = ?',
      )
      .all(userId) as WaterGoal[];
    res.water = {
      unit: us ? 'fl oz' : 'ml',
      drunk: volume(waterOfDay(drinks)),
      goal: volume(waterGoalOn(goals, date, profile.sex)),
      drinks: drinks.map((e) => ({
        id: e.clientId,
        rev: revs.get(e.clientId),
        takenAt: e.takenAt,
        name: e.name ?? e.drinkKey,
        volume: volume(e.ml),
        countsWater: e.countsWater,
        ...nutrients(e),
      })),
    };
  }

  if (settings.supplementsEnabled) {
    const list = readSupplements(db, userId);
    const { items } = dayProgress(list, doses, date);
    res.supplements = list
      .filter((s) => items.has(s.id))
      .map((s) => ({
        id: s.id,
        name: s.name,
        taken: items.get(s.id)!.done,
        timesPerDay: s.timesPerDay,
        doseIds: doses
          .filter((d) => d.supplementId === s.id)
          .map((d) => d.clientId),
      }));
  }

  if (settings.microsEnabled) {
    // Drinks count with their micros, as on the client's day sheet (ADR-0064 §4).
    const items = [
      ...readMeals(db, userId, date, date).flatMap((m) => m.items),
      ...drinks,
    ];
    const food = dayMicros(items);
    const totals = dayMicrosTotal(food, daySupplementTotals(doses));
    res.micros = {
      coverage:
        food.minCoverage === undefined ? null : round1(food.minCoverage),
      ...Object.fromEntries(
        MICRO_KEYS.map((k) => [
          k,
          {
            total: totals[k] ? round1(totals[k].total) : null,
            reference: microReference(k, profile.sex, profile.birthDate, date),
            ...(food.estimated.includes(k) && { estimated: true }),
          },
        ]),
      ),
    };
  }

  if (streaksOn(settings, profile, today)) {
    const days = dayFacts(
      selectMeals(db, 'm.user_id = ?', 'm.eaten_at, m.id', userId),
    );
    const s = streakState(days, {
      today,
      firstDay: days.find((d) => d.meals > 0)?.date ?? null,
    });
    res.streak = {
      unit: 'weeks',
      current: s.current,
      best: s.best,
      thisWeekDays: s.week.days,
      thisWeekTarget: s.week.target,
    };
  }

  // Shown only, never taken off the remainder (ADR-0048).
  if (diet)
    res.activeKcal =
      (db
        .prepare(
          'SELECT active_kcal FROM energy_days WHERE user_id = ? AND date = ?',
        )
        .pluck()
        .get(userId, date) as number | null | undefined) ?? null;
  return res;
};

/** Ready dishes still in leftovers with grams left, counted from the diary (ADR-0047). */
const leftovers = (db: Database, userId: number) => {
  const dishes = readyRows(
    db,
    userId,
    'd.user_id = ? AND d.discarded_at IS NULL ORDER BY d.cooked_at DESC, d.id DESC',
    userId,
  ).map(toDish);
  const items = db
    .prepare(
      `SELECT mi.ready_dish_id AS readyDishId, mi.grams, mi.given_g AS givenG FROM meal_items mi
       JOIN meals m ON m.id = mi.meal_id
       WHERE m.user_id = ? AND mi.ready_dish_id IS NOT NULL`,
    )
    .all(userId) as {
    readyDishId: number;
    grams: number | null;
    givenG: number | null;
  }[];
  return dishes
    .map((d) => ({ d, leftG: readyLeftG(d, items) }))
    .filter(({ d, leftG }) => readyVisible(d, leftG))
    .map(({ d, leftG }: { d: ReadyDish; leftG: number }) => ({
      id: d.id,
      name: d.name,
      recipeId: d.recipeId,
      cookedAt: d.cookedAt,
      leftG: Math.round(leftG),
      servingsLeft: readyServings(leftG, d.servingG),
      per100: nutrients(d.per100),
    }));
};

/** The whole recipe as `find_recipes` with `id` answers it; undefined when not the user's. */
export const mcpRecipe = (db: Database, userId: number, id: number) => {
  const r = selectRecipes(db, 'r.id = ? AND r.user_id = ?', id, userId)[0];
  if (!r) return undefined;
  const rev = db
    .prepare('SELECT rev FROM recipes WHERE id = ?')
    .pluck()
    .get(id) as number;
  const p = per100(r);
  const serving = servingG(r);
  return {
    id: r.id,
    name: r.name,
    isDrink: r.isDrink,
    servings: r.servings,
    servingG: serving === null ? null : Math.round(serving),
    cookedG: r.cookedG,
    note: r.note,
    ingredients: r.ingredients.map((i) => ({
      name: i.name,
      grams: i.grams,
      unit: i.unit,
      ...nutrients(i),
    })),
    steps: r.steps.map((s) => s.text),
    per100: nutrients(p),
    perServing: serving === null ? null : nutrients(fromPer100(p, serving)),
    rev,
  };
};

export const readTools = ({ db }: AppDeps): Record<string, Tool> => ({
  get_day: {
    description:
      "One day's eaten calories, protein, fat and carbs (drinks included), the daily norm and what remains. Without a date: today in the user's time zone. Grams and kcal. With the modules on, also: `water` (drinks with `id`, `rev`, kcal and macros, drunk and goal in `unit`), `supplements` (taken today of `timesPerDay`; null — as needed; `doseIds` — the day's marks), `micros` (total and daily reference per key, the unit in the key; null — no data; `estimated` — from a photo; `coverage` — kcal share with data), `streak` (logged weeks), `activeKcal` (burned, never taken off `remaining`).",
    args: z.object({ date: date.optional() }),
    annotations: READ,
    run: (userId, { date }: { date?: string }, ctx: ToolCtx) => {
      const day = readDay(db, userId, date);
      return { ...day, ...dayModules(db, userId, day.date, ctx) };
    },
  },
  get_days: {
    description:
      'Totals per day for a period of up to 366 days, with the number of meals per day and the current daily norm. Grams and kcal.',
    args: period,
    annotations: READ,
    run: (userId, { from, to }: { from: string; to: string }) =>
      readDays(db, userId, from, to),
  },
  list_meals: {
    description: `Meals of a period with their dishes, grams, kcal, protein, fat and carbs, and, with its module on, micros (null — no data; \`estimated\` — from a photo); a dish with \`source: "quick"\` has only kcal and macros, no grams or unit. Rows with the same \`partOf.id\` are parts of one dish. \`rev\` changes with every edit of the meal. \`byAssistant: true\` — logged by the assistant. At most ${MAX_MEAL_DAYS} days from \`from\` and ${MAX_MCP_MEALS} meals; a longer answer is cut (\`truncated: true\`).`,
    args: period,
    annotations: READ,
    run: (userId, { from, to }: { from: string; to: string }, ctx: ToolCtx) => {
      const end =
        daysBetween(from, to) < MAX_MEAL_DAYS
          ? to
          : addDays(from, MAX_MEAL_DAYS - 1);
      const withMicros = ctx.settings.microsEnabled === true;
      const res = {
        from,
        to: end,
        meals: readMeals(db, userId, from, end).map((m) =>
          mcpMeal(m, withMicros),
        ),
      };
      if (end === to && res.meals.length <= MAX_MCP_MEALS) return res;
      return {
        ...res,
        meals: res.meals.slice(0, MAX_MCP_MEALS),
        truncated: true,
        hint: 'The answer was cut; ask for a shorter period to see the rest.',
      };
    },
  },
  get_profile: {
    description:
      "The user's profile (sex, birth date, height, weight, activity, goal), units, language and today's norm, and `diet` (type, foods to avoid, own note) when the user shares it. Height and weight are in the user's units: cm and kg, or inches and lb when units is 'us'.",
    args: z.object({}),
    annotations: READ,
    run: (userId, _: object, ctx: ToolCtx) => {
      const { profile, units, ...rest } = readPublicProfile(db, userId);
      const { heightCm, weightKg, targetWeightKg, ...other } = profile;
      const us = units === 'us';
      const weight = (kg: number | null) =>
        kg === null ? null : weightFromKg(kg, units);
      return {
        ...rest,
        units,
        profile: {
          ...other,
          height:
            heightCm === null
              ? null
              : us
                ? Math.round(heightCm / CM_PER_INCH)
                : round1(heightCm),
          heightUnit: us ? 'in' : 'cm',
          weight: weight(weightKg),
          targetWeight: weight(targetWeightKg),
          weightUnit: us ? 'lb' : 'kg',
        },
        ...(ctx.diet && { diet: readProfile(db, userId).diet }),
      };
    },
  },
  get_supplements: {
    description:
      "The user's supplements: dose and its unit, times a day (null — as needed), what one dose contains, note, and the period taken (`stoppedOn` null — still taking).",
    args: z.object({}),
    annotations: READ,
    visible: (ctx) => ctx.settings.supplementsEnabled === true,
    run: (userId) => ({
      supplements: readSupplements(db, userId).map((s) => ({
        id: s.id,
        name: s.name,
        doseAmount: s.doseAmount,
        doseUnit: s.doseUnit,
        timesPerDay: s.timesPerDay,
        composition: s.composition ?? null,
        note: s.note,
        activeFrom: s.activeFrom,
        stoppedOn: s.stoppedOn,
      })),
    }),
  },
  find_recipes: {
    description:
      "The user's recipes. Without `id`: a short list (optionally matching `query`) with kcal per serving and ready dishes left. With `id`: the whole recipe — ingredients in grams, steps, servings, note, kcal and macros per 100 g and per serving. Several matches come as a list: pick one or ask the user.",
    args: z.object({
      query: z.string().max(100).optional(),
      id: id.optional(),
    }),
    annotations: READ,
    run: (userId, { query, id }: { query?: string; id?: number }) => {
      if (id !== undefined) {
        const r = mcpRecipe(db, userId, id);
        if (!r) throw new ApiError(404, 'not_found');
        return r;
      }
      const key = searchKey(query ?? '');
      const ready = leftovers(db, userId);
      const found = selectRecipes(db, 'r.user_id = ?', userId)
        .filter((r) => searchKey(r.name).includes(key))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((r) => {
          const serving = servingG(r);
          return {
            id: r.id,
            name: r.name,
            servings: r.servings,
            kcalPerServing:
              serving === null
                ? null
                : Math.round(fromPer100(per100(r), serving).kcal),
            ready: ready
              .filter((d) => d.recipeId === r.id)
              .map(({ id, leftG, servingsLeft }) => ({
                id,
                leftG,
                servingsLeft,
              })),
          };
        });
      const { items, ...rest } = cut(found);
      return { recipes: items, ...rest };
    },
  },
  get_kitchen: {
    description:
      'What is at home: fridge items (quantity in g, ml or pieces, kcal and macros per 100 g when known, `finished` at 0) and ready dishes in leftovers (grams and servings left, the recipe).',
    args: z.object({}),
    annotations: READ,
    run: (userId) => {
      const fridge = (
        db
          .prepare(
            'SELECT * FROM fridge_items WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at DESC, id DESC',
          )
          .all(userId) as FridgeRow[]
      )
        .map(toItem)
        .map((i) => ({
          id: i.id,
          name: i.name,
          qty: i.qty,
          unit: i.unit,
          per100: i.per100 && nutrients(i.per100),
          finished: i.qty === 0,
        }));
      const f = cut(fridge);
      const r = cut(leftovers(db, userId));
      return {
        fridge: f.items,
        readyDishes: r.items,
        ...((f.truncated || r.truncated) && {
          truncated: true,
          hint: CUT_HINT,
        }),
      };
    },
  },
  get_weight: {
    description: `Weighings of a period of up to ${MAX_DAYS} days in the user's units (kg, or lb when units is 'us'), with body fat % or null.`,
    args: period,
    annotations: READ,
    run: (userId, { from, to }: { from: string; to: string }) => {
      checkLength(from, to, MAX_DAYS);
      const { units } = readSettings(db, userId);
      const rows = db
        .prepare(
          'SELECT date, weight_kg AS kg, body_fat_pct AS fat FROM weighings WHERE user_id = ? AND weight_kg IS NOT NULL AND date BETWEEN ? AND ? ORDER BY date',
        )
        .all(userId, from, to) as {
        date: string;
        kg: number;
        fat: number | null;
      }[];
      return {
        unit: units === 'us' ? 'lb' : 'kg',
        weighings: rows.map((w) => ({
          date: w.date,
          weight: weightFromKg(w.kg, units),
          bodyFatPct: w.fat,
        })),
      };
    },
  },
  get_reports: {
    description:
      "The user's period reports. Without `id`: a short list, newest first. With `id`: the whole report — its numbers and text.",
    args: z.object({ id: id.optional() }),
    annotations: READ,
    run: (userId, { id }: { id?: number }, ctx: ToolCtx) => {
      if (id !== undefined) {
        const report = readReport(db, userId, id);
        if (ctx.diet) return report;
        const told = db
          .prepare('SELECT use_activity FROM reports WHERE id = ?')
          .pluck()
          .get(id);
        return {
          ...report,
          data: withoutActivity(report.data),
          // The AI text may tell the activity it was given (ADR-0079 §5).
          text: told ? null : report.text,
        };
      }
      const { items, ...rest } = cut(listReports(db, userId));
      return { reports: items, ...rest };
    },
  },
  search_foods: {
    description: `Products by name: the user's own products first (\`own: true\`), then the built-in base. kcal and macros per 100 g or ml, portions. At most ${MAX_MCP_FOODS}; several matches — pick one or ask the user.`,
    args: z.object({ query: z.string().min(1).max(100) }),
    annotations: READ,
    run: (userId, { query }: { query: string }) => {
      const key = searchKey(query);
      if ((key.match(/\p{L}/gu)?.length ?? 0) < 2)
        return { foods: [], hint: 'Use at least two letters.' };
      const own = (
        db
          .prepare(
            `SELECT code, name, brand, kcal_100, protein_100, fat_100, carbs_100, per, serving_g
             FROM user_products WHERE user_id = ? ORDER BY updated_at DESC`,
          )
          .all(userId) as {
          code: string;
          name: string;
          brand: string | null;
          kcal_100: number;
          protein_100: number | null;
          fat_100: number | null;
          carbs_100: number | null;
          per: 'g' | 'ml';
          serving_g: number | null;
        }[]
      )
        .filter((p) => searchKey(p.name).includes(key))
        .slice(0, MAX_MCP_FOODS)
        .map((p) => ({
          own: true,
          code: p.code,
          name: p.name,
          brand: p.brand,
          kcal100: p.kcal_100,
          protein100: p.protein_100,
          fat100: p.fat_100,
          carbs100: p.carbs_100,
          per: p.per,
          servingG: p.serving_g,
        }));
      const base = searchFoods(
        foodIndex(),
        key,
        readSettings(db, userId).locale,
      )
        .slice(0, MAX_MCP_FOODS - own.length)
        .map(({ food, name }) => {
          const hit = hitOf(food, name, null);
          return {
            own: false,
            id: hit.id,
            name: hit.name,
            kcal100: hit.kcal100,
            protein100: hit.protein100,
            fat100: hit.fat100,
            carbs100: hit.carbs100,
            per: hit.per,
            portions: hit.portions,
          };
        });
      const foods = [...own, ...base];
      return foods.length
        ? { foods }
        : {
            foods,
            hint: 'Nothing found; try another name, or log the dish with its kcal.',
          };
    },
  },
});
