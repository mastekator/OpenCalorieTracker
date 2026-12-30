import { z } from 'zod';
import { addDays } from '../dates.js';
import { barcodeSchema, nameKey } from '../meals.js';
import { healthIdSchema } from '../weight/schemas.js';
import {
  checkMicrosGrams,
  microsSchema,
  scaleMicros,
  type Micros,
} from '../micros/micros.js';
import {
  illustrationIdSchema,
  type IllustrationId,
} from '../illustrations/dictionary.js';
import type { Macros } from '../norm/calculate.js';
import type { Sex } from '../norm/schemas.js';
import { per100, servingG } from '../recipes/recipes.js';
import { round1 } from '../units.js';

/**
 * Built-in drinks (OCT-30 AC-3.1, ADR-0028 §2): constants, not DB rows. Names
 * live in the i18n dictionaries as `drinks.<key>`; values are per 100 ml.
 */
// prettier-ignore
export const BUILTIN_DRINKS = [
  { key: 'water',       illustration: 'drinks-water', per100: { kcal: 0,  proteinG: 0,   fatG: 0,   carbsG: 0 } },
  { key: 'tea',         illustration: 'coffee-tea',   per100: { kcal: 0,  proteinG: 0,   fatG: 0,   carbsG: 0 } },
  { key: 'coffee',      illustration: 'coffee',       per100: { kcal: 0,  proteinG: 0,   fatG: 0,   carbsG: 0 } },
  { key: 'coffee_milk', illustration: 'coffee',       per100: { kcal: 30, proteinG: 1.5, fatG: 1.3, carbsG: 2.4 } },
  { key: 'juice',       illustration: 'drinks',       per100: { kcal: 45, proteinG: 0.5, fatG: 0.1, carbsG: 10.4 } },
  { key: 'milk',        illustration: 'dairy',        per100: { kcal: 52, proteinG: 2.8, fatG: 2.5, carbsG: 4.7 } },
  { key: 'soda',        illustration: 'drinks',       per100: { kcal: 42, proteinG: 0,   fatG: 0,   carbsG: 10.6 } },
  { key: 'kefir',       illustration: 'dairy-yogurt', per100: { kcal: 53, proteinG: 2.9, fatG: 2.5, carbsG: 4 } },
] as const satisfies readonly {
  key: string;
  illustration: IllustrationId;
  per100: Macros;
}[];

export type BuiltinDrinkKey = (typeof BUILTIN_DRINKS)[number]['key'];
export const builtinDrinkKeySchema = z.enum(
  BUILTIN_DRINKS.map((d) => d.key) as [BuiltinDrinkKey, ...BuiltinDrinkKey[]],
);
/** A built-in key, `custom:<id>` of the user's own drink or `recipe:<id>` of a drink recipe. */
export const drinkKeySchema = z.union([
  builtinDrinkKeySchema,
  z.string().regex(/^(custom|recipe):[1-9]\d*$/),
]);

export const DRINK_ML = { min: 10, max: 2000 } as const;
export const WATER_GOAL_ML = { min: 500, max: 6000 } as const;
/** EFSA reference minus ~20 % water from food (AC-4.2). */
export const WATER_REFERENCE_ML = { female: 1600, other: 2000 } as const;

const per100Schema = z.object({
  kcal: z.number().min(0).max(1000),
  proteinG: z.number().min(0).max(100),
  fatG: z.number().min(0).max(100),
  carbsG: z.number().min(0).max(100),
});

/** `POST /api/drinks`, `PATCH /api/drinks/:id` body: the user's own drink. */
export const drinkInputSchema = per100Schema.extend({
  name: z.string().trim().min(1).max(40),
  illustration: illustrationIdSchema,
  countsWater: z.boolean(),
  /** From `POST /api/photos`; null in `PATCH` removes the photo (ADR-0046 §3). */
  photoId: z.string().min(1).nullish(),
  /** Tap on the tile logs this much; null = 250 ml. */
  defaultMl: z.number().int().min(DRINK_ML.min).max(DRINK_ML.max).nullish(),
});
export type DrinkInput = z.infer<typeof drinkInputSchema>;

/**
 * Totals of an entry as the client saw them, not per 100 ml: a drink recognised on a photo
 * (ADR-0028 §6), or the user's own drink at the moment it was logged.
 */
const entrySnapshotSchema = z.object({
  name: z.string().trim().min(1).max(80),
  illustration: illustrationIdSchema,
  kcal: z.number().min(0).max(20000),
  proteinG: z.number().min(0).max(2000),
  fatG: z.number().min(0).max(2000),
  carbsG: z.number().min(0).max(2000),
  countsWater: z.boolean(),
});

const entryBase = {
  /** A uuid, or the `healthId` of a drink from Health (ADR-0066 §1): a replay keeps the first one. */
  clientId: z.union([z.uuid(), healthIdSchema]),
  /** The Health sample the entry came from; equals `clientId`. */
  healthId: healthIdSchema.optional(),
  /** A Health entry edited while its create was still queued (ADR-0066 §1). */
  healthEdited: z.literal(true).optional(),
  date: z.iso.date(),
  takenAt: z.iso.datetime({ offset: true }),
  ml: z.number().int().min(DRINK_ML.min).max(DRINK_ML.max),
  /** Overrides the snapshot's flag: an unsent entry edited in the queue keeps the user's choice (ADR-0051 §2). */
  countsWater: z.boolean().optional(),
  /** Micros of the whole entry, a snapshot as kcal (ADR-0064 §4). */
  micros: microsSchema.optional(),
  /** The package the drink was scanned from. */
  barcode: barcodeSchema.optional(),
  /** From `POST /api/photos`: the shot the drink was logged from, shared by its entries (ADR-0091 §2). */
  photoId: z.string().min(1).optional(),
};
/**
 * `POST /api/drink-entries` body: exactly one of `drinkKey` or a `photo` snapshot. An own
 * drink's `snapshot` keeps the entry as logged if the drink is edited or deleted before the send.
 */
export const drinkEntryInputSchema = z
  .union([
    z.strictObject({
      ...entryBase,
      drinkKey: drinkKeySchema,
      snapshot: entrySnapshotSchema.optional(),
    }),
    z.strictObject({ ...entryBase, photo: entrySnapshotSchema }),
  ])
  .superRefine((e, ctx) => {
    checkMicrosGrams({ ...e, grams: e.ml }, ctx);
    // A Health clientId comes with its healthId, a uuid without one; healthEdited only with it.
    if (
      (e.healthId ?? e.clientId) !== e.clientId ||
      (!e.healthId &&
        (e.healthEdited || !z.uuid().safeParse(e.clientId).success))
    )
      ctx.addIssue({
        code: 'custom',
        path: ['healthId'],
        message: 'clientId must be the healthId',
      });
    if (e.healthId && e.photoId)
      ctx.addIssue({
        code: 'custom',
        path: ['photoId'],
        message: 'a drink from Health has no photo',
      });
  });
export type DrinkEntryInput = z.infer<typeof drinkEntryInputSchema>;

/**
 * `PATCH /api/drink-entries/:clientId` body (ADR-0051 §2): at least one edited field; a
 * `snapshot` only with the `drinkKey` of an own drink or recipe. The date never changes.
 */
export const drinkEntryPatchSchema = z
  .strictObject({
    ml: entryBase.ml.optional(),
    takenAt: entryBase.takenAt.optional(),
    drinkKey: drinkKeySchema.optional(),
    countsWater: z.boolean().optional(),
    snapshot: entrySnapshotSchema.optional(),
    /** Replaces the entry's micros at its new volume; null drops them. */
    micros: microsSchema.nullish(),
    barcode: barcodeSchema.nullish(),
  })
  .refine(
    (p) =>
      p.ml !== undefined ||
      p.takenAt !== undefined ||
      p.drinkKey !== undefined ||
      p.countsWater !== undefined ||
      p.micros !== undefined ||
      p.barcode !== undefined,
  )
  .refine((p) => !p.snapshot || p.drinkKey !== undefined, {
    path: ['snapshot'],
  })
  // Without `ml` the route checks against the stored volume.
  .superRefine((p, ctx) => {
    if (p.ml !== undefined) checkMicrosGrams({ ...p, grams: p.ml }, ctx);
  });
export type DrinkEntryPatch = z.infer<typeof drinkEntryPatchSchema>;

/** `PUT /api/water/goal` value: ml, or null to reset to the reference (AC-4.3). */
export const waterGoalSchema = z
  .number()
  .int()
  .min(WATER_GOAL_ML.min)
  .max(WATER_GOAL_ML.max)
  .nullable();

/** A drink to snapshot: a built-in one has no name here (the UI translates its key). */
export interface DrinkSource {
  name?: string;
  illustration: IllustrationId;
  per100: Macros;
  countsWater?: boolean;
}

/** What an entry stores at the moment it is logged (AC-3.10). */
export interface DrinkSnapshot extends Macros {
  name?: string;
  illustration: IllustrationId;
  ml: number;
  countsWater: boolean;
}

/** Entry fields the day sums read; `deleted` entries count nowhere. */
export interface DrinkEntryLike extends Macros {
  drinkKey: string | null;
  date: string;
  ml: number;
  countsWater: boolean;
  deleted?: boolean;
}

/** Snapshot of `ml` of a drink: kcal and macros are `ml × per 100 ml / 100`, to 0.1. */
export const entryFrom = (drink: DrinkSource, ml: number): DrinkSnapshot => ({
  ...(drink.name === undefined ? {} : { name: drink.name }),
  illustration: drink.illustration,
  ml,
  countsWater: drink.countsWater ?? true,
  kcal: round1((ml * drink.per100.kcal) / 100),
  proteinG: round1((ml * drink.per100.proteinG) / 100),
  fatG: round1((ml * drink.per100.fatG) / 100),
  carbsG: round1((ml * drink.per100.carbsG) / 100),
});

/** Millilitres of water drunk: live entries that count as water (AC-3.3). */
export const waterOfDay = (entries: readonly DrinkEntryLike[]) =>
  entries.reduce((s, e) => (e.deleted || !e.countsWater ? s : s + e.ml), 0);

export interface WaterGoal {
  fromDate: string;
  goalMl: number | null;
}

/** Goal of `date`: the latest row from that day or before; none or null → reference by sex (AC-4.2, 4.5). */
export const waterGoalOn = (
  goals: readonly WaterGoal[],
  date: string,
  sex: Sex | null,
) => {
  const row = goals.reduce<WaterGoal | null>(
    (best, g) =>
      g.fromDate <= date && (best === null || g.fromDate > best.fromDate)
        ? g
        : best,
    null,
  );
  return (
    row?.goalMl ??
    (sex === 'female' ? WATER_REFERENCE_ML.female : WATER_REFERENCE_ML.other)
  );
};

/**
 * Keys of the drink row (AC-3.7, ADR-0046 §2): water, then live favourites in their
 * order, then the rest by how many live entries fall in `today-29…today`. Ties: built-ins
 * in their order, own drinks by id, drink recipes by id. Hidden built-ins, deleted own
 * drinks and recipes are left out.
 */
export const drinkRowOrder = ({
  entries,
  customDrinks,
  recipeDrinks,
  hidden,
  favorites,
  today,
}: {
  entries: readonly DrinkEntryLike[];
  customDrinks: readonly { id: number; deleted?: boolean }[];
  recipeDrinks: readonly { id: number; deleted?: boolean }[];
  hidden: readonly string[];
  favorites: readonly string[];
  today: string;
}): string[] => {
  const from = addDays(today, -29);
  const count = new Map<string, number>();
  for (const e of entries)
    if (!e.deleted && e.drinkKey !== null && e.date >= from && e.date <= today)
      count.set(e.drinkKey, (count.get(e.drinkKey) ?? 0) + 1);
  const live = (list: typeof customDrinks, prefix: string) =>
    list
      .filter((d) => !d.deleted)
      .sort((a, b) => a.id - b.id)
      .map((d) => `${prefix}:${d.id}`);
  const all = [
    ...BUILTIN_DRINKS.map((d) => d.key as string).filter(
      (k) => k !== 'water' && !hidden.includes(k),
    ),
    ...live(customDrinks, 'custom'),
    ...live(recipeDrinks, 'recipe'),
  ];
  const favs = [...new Set(favorites)].filter((k) => all.includes(k));
  const rest = all.filter((k) => !favs.includes(k));
  // Array.prototype.sort is stable, so ties keep the order above.
  rest.sort((a, b) => (count.get(b) ?? 0) - (count.get(a) ?? 0));
  return ['water', ...favs, ...rest];
};

/** The user's own drink as the server returns it; `deleted` ones stay for sync. */
export interface Drink extends Omit<DrinkInput, 'photoId' | 'defaultMl'> {
  id: number;
  photoId: string | null;
  defaultMl: number | null;
  deleted: boolean;
  /** Last change, ms; absent in a copy synced before it was sent (ADR-0062 §3). */
  updatedAt?: number;
}

/** `favoriteDrinks` of the account settings: row keys in order, water is always first anyway. */
export const favoriteDrinksSchema = z
  .array(drinkKeySchema.refine((k) => k !== 'water'))
  .max(20)
  .refine((keys) => new Set(keys).size === keys.length);

/**
 * Draft of an own drink from a recognised item (ADR-0046 §2, AC-1.2): totals of `ml`
 * become per 100 ml. No volume → null, the UI asks for it (E-2).
 */
export const drinkFromRecognized = ({
  name,
  ml,
  illustration = 'drinks',
  countsWater = true,
  ...totals
}: Macros & {
  name: string;
  ml: number | null | undefined;
  illustration?: IllustrationId;
  /** False for alcohol (ADR-0051 §6), or as the entry it is made from had it. */
  countsWater?: boolean;
}): DrinkInput | null => {
  if (!ml || ml <= 0) return null;
  const to100 = (v: number) => round1((v / ml) * 100);
  return {
    name: name.trim().slice(0, 40),
    illustration,
    countsWater,
    kcal: to100(totals.kcal),
    proteinG: to100(totals.proteinG),
    fatG: to100(totals.fatG),
    carbsG: to100(totals.carbsG),
    defaultMl: Math.min(Math.max(Math.round(ml), DRINK_ML.min), DRINK_ML.max),
  };
};

/**
 * Entry of one serving of a drink recipe (ADR-0046 §2, AC-2.2, 2.4): the serving weight
 * in ml (1 ml = 1 g), else `lastMl`, else 250; capped at 2000, under 10 → null.
 */
export const recipeDrinkEntry = (
  recipe: Parameters<typeof per100>[0] & { id: number; name: string },
  lastMl: number | null,
): (DrinkSnapshot & { drinkKey: string }) | null => {
  const serving = servingG(recipe);
  const ml = Math.min(Math.round(serving ?? lastMl ?? 250), DRINK_ML.max);
  if (ml < DRINK_ML.min) return null;
  return {
    drinkKey: `recipe:${recipe.id}`,
    ...entryFrom(
      { name: recipe.name, illustration: 'drinks', per100: per100(recipe) },
      ml,
    ),
  };
};

/** Ingredients in ml make at least half the raw weight: offer «It's a drink» (AC-2.6). */
export const looksLikeDrink = (
  ingredients: readonly { grams: number; unit?: string }[],
) => {
  const total = ingredients.reduce((s, i) => s + i.grams, 0);
  const ml = ingredients.reduce(
    (s, i) => (i.unit === 'ml' ? s + i.grams : s),
    0,
  );
  return total > 0 && ml * 2 >= total;
};

/**
 * The own drink with this name (ADR-0062 §3), by `nameKey` of the first 40 characters, the most an
 * own drink's name holds. Deleted ones do not count. Of several the last changed wins; one without
 * `updatedAt` is older, a tie goes to the larger `id`.
 */
export const findOwnDrink = <
  D extends {
    name: string;
    id?: number;
    updatedAt?: number;
    deleted?: boolean;
  },
>(
  name: string,
  drinks: readonly D[],
): D | undefined => {
  const key = (n: string) => nameKey(n.trim().slice(0, 40));
  const wanted = key(name);
  return drinks
    .filter((d) => !d.deleted && key(d.name) === wanted)
    .sort(
      (a, b) =>
        (b.updatedAt ?? 0) - (a.updatedAt ?? 0) || (b.id ?? 0) - (a.id ?? 0),
    )[0];
};

/**
 * The own drink that holds `name` against a new drink, or against `self` being renamed (ADR-0062 §3a).
 * `self` keeping its name is never refused: duplicates made before the rule stay editable.
 */
export const drinkNameTaken = <
  D extends { name: string; id: number; updatedAt?: number; deleted?: boolean },
>(
  name: string,
  drinks: readonly D[],
  self?: { id: number; name: string },
): D | undefined =>
  self && nameKey(self.name) === nameKey(name)
    ? undefined
    : findOwnDrink(
        name,
        drinks.filter((d) => d.id !== self?.id),
      );

/**
 * Name of a photo drink logged 3+ times in `today-29…today` that is not an own drink yet
 * (ADR-0046 §2, AC-3.3); entry names compare trimmed and case-blind. Otherwise null.
 */
export const photoDrinkHint = (
  entries: readonly {
    drinkKey: string | null;
    date: string;
    name?: string;
    deleted?: boolean;
  }[],
  customDrinks: readonly { name: string; deleted?: boolean }[],
  today: string,
): string | null => {
  const from = addDays(today, -29);
  const norm = (n: string) => n.trim().toLowerCase();
  const count = new Map<string, number>();
  for (const e of entries) {
    if (e.deleted || e.drinkKey !== null || !e.name?.trim()) continue;
    if (e.date < from || e.date > today) continue;
    const n = (count.get(norm(e.name)) ?? 0) + 1;
    count.set(norm(e.name), n);
    if (n === 3 && !findOwnDrink(e.name, customDrinks)) return e.name.trim();
  }
  return null;
};

/** A logged entry as the server returns it: the snapshot plus where it came from. */
export interface DrinkEntry extends DrinkSnapshot {
  clientId: string;
  date: string;
  takenAt: string;
  /** NULL — a drink from a photo. */
  drinkKey: string | null;
  micros?: Micros;
  barcode?: string;
  /** The shot it was logged from; `full` is false once only the preview is left. Absent before ADR-0091. */
  photo?: { id: string; full: boolean } | null;
  /** Only on entries from Health (ADR-0066 §1); `healthEdited` once edited in OCT. */
  healthId?: string;
  healthEdited?: boolean;
  /** The server's rev, from /api/sync only: the version of the copy written to Health. */
  rev?: number;
  deleted: boolean;
}

/** `PUT /api/water/goal` body. */
export const waterGoalPutSchema = z.object({
  date: z.iso.date(),
  goalMl: waterGoalSchema,
});

/**
 * The entry after `patch` (ADR-0051 §2): a new `drinkKey` takes `drinkSnap`, the new drink's
 * snapshot of `patch.ml ?? entry.ml`; otherwise a new `ml` scales this entry's own snapshot
 * (AC-1.5), name and illustration stay. A new drink drops micros and barcode: they belong to the
 * old one. `countsWater`, `micros` and `barcode` from the patch win.
 * shortcut: every volume change rounds to 0.1, drift ≤ 0.05 kcal per edit, below snapshot precision.
 */
export const editEntry = <E extends DrinkEntry>(
  entry: E,
  patch: Omit<DrinkEntryPatch, 'snapshot'>,
  drinkSnap?: DrinkSnapshot,
): E => {
  const ml = patch.ml ?? entry.ml;
  let next: E;
  if (patch.drinkKey !== undefined && patch.drinkKey !== entry.drinkKey) {
    if (!drinkSnap) throw new Error('editEntry: drinkSnap is required');
    next = { ...entry, ...drinkSnap, ml, drinkKey: patch.drinkKey };
    // A built-in drink has no name: the old one must not stay.
    if (drinkSnap.name === undefined) delete next.name;
    delete next.micros;
    delete next.barcode;
  } else {
    const scale = (v: number) => round1((v * ml) / entry.ml);
    next = {
      ...entry,
      ml,
      kcal: scale(entry.kcal),
      proteinG: scale(entry.proteinG),
      fatG: scale(entry.fatG),
      carbsG: scale(entry.carbsG),
    };
    const micros = scaleMicros(entry.micros, (v) => (v * ml) / entry.ml);
    if (micros) next.micros = micros;
    else delete next.micros;
  }
  if (patch.takenAt !== undefined) next.takenAt = patch.takenAt;
  if (patch.countsWater !== undefined) next.countsWater = patch.countsWater;
  if (patch.micros === null) delete next.micros;
  else if (patch.micros) next.micros = patch.micros;
  if (patch.barcode === null) delete next.barcode;
  else if (patch.barcode) next.barcode = patch.barcode;
  return next;
};
