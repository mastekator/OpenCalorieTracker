import { z } from 'zod';
import {
  barcodeSchema,
  foodIdOk,
  foodIdSchema,
  ingredientSourceSchema,
  nameKey,
} from '../meals.js';
import { whoSchema } from '../people.js';
import type { Recipe } from '../recipes/recipes.js';
import { round1 } from '../units.js';

/** A fridge item is counted in grams, millilitres or pieces (ADR-0055 §1). */
export const fridgeUnitSchema = z.enum(['g', 'ml', 'pcs']);
export type FridgeUnit = z.infer<typeof fridgeUnitSchema>;

const per100Schema = z.object({
  kcal: z.number().min(0).max(900),
  proteinG: z.number().min(0).max(100),
  fatG: z.number().min(0).max(100),
  carbsG: z.number().min(0).max(100),
});

/** Live (not deleted) fridge items per user; the server answers 409 limit_reached past it.
 * shortcut: ready dishes and cooks have no limit, they are never deleted (eaten dishes stay live) and grow only with real cooking; revisit if they ever get a cleanup. */
export const FRIDGE_ITEMS_LIMIT = 1000;

const fridgeItemBase = z.object({
  name: z.string().trim().min(1).max(120),
  /** 0 = "ran out", the row stays. */
  qty: z.number().min(0).max(100000),
  unit: fridgeUnitSchema,
  /** Grams in one piece; only for `pcs`. */
  pieceG: z.number().positive().max(5000).nullish(),
  per100: per100Schema.nullish(),
  source: ingredientSourceSchema,
  foodId: foodIdSchema.nullish(),
  barcode: barcodeSchema.nullish(),
});
const fridgeItemUpdateBase = fridgeItemBase.extend({
  qty: fridgeItemBase.shape.qty.optional(),
});

/**
 * Made by the client for one request and the same in its retry: the server then does nothing and
 * answers for the first one (ADR-0075 §4).
 */
export const clientIdSchema = z.uuid();

/** `POST` of a fridge item (ADR-0055 §2): `per100` is all four values or none. */
export const fridgeItemInputSchema = fridgeItemBase
  .refine((i) => i.pieceG == null || i.unit === 'pcs', { path: ['pieceG'] })
  .refine(foodIdOk, { path: ['foodId'] });
export type FridgeItemInput = z.infer<typeof fridgeItemInputSchema>;
/** `PUT` of a fridge item: without `qty` the server keeps its current amount, so a cook elsewhere isn't overwritten (OCT-885). */
export const fridgeItemUpdateSchema = fridgeItemUpdateBase
  .extend({
    /** `fridgeRev` the edit started from: 409 `fridge_conflict` with the current item if it differs. */
    baseRev: z.number().int().min(0).optional(),
  })
  .refine((i) => i.pieceG == null || i.unit === 'pcs', { path: ['pieceG'] })
  .refine(foodIdOk, { path: ['foodId'] });
export type FridgeItemUpdate = z.infer<typeof fridgeItemUpdateSchema>;

/** `POST /fridge/items/:id/add` (OCT-876): an amount in the item's unit, added on the server. */
export const fridgeAddSchema = z.object({
  qty: z.number().positive().max(100000),
  clientId: clientIdSchema.optional(),
});

/** `POST /fridge/items`: all or none. */
export const fridgeCreateSchema = z.object({
  items: z.array(fridgeItemInputSchema).min(1).max(50),
  clientId: clientIdSchema.optional(),
});

/** `POST /fridge/transfer` and `/fridge/transfer/undo`: the undo sends the `clientId` of the transfer. */
export const fridgeTransferSchema = z.object({ clientId: clientIdSchema });

/** How many were moved or brought back; the undo repeated answers zeros. */
export interface FridgeTransferResult {
  items: number;
  dishes: number;
}

/** A fridge item in API responses and sync; deleted ones come with `deletedAt`. */
export const fridgeItemSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  qty: z.number().min(0),
  unit: fridgeUnitSchema,
  pieceG: z.number().positive().nullable(),
  per100: per100Schema.nullable(),
  source: ingredientSourceSchema,
  foodId: z.string().nullable(),
  barcode: z.string().nullable(),
  createdAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().nullable(),
  /** Grows with every change of the item. Absent = 0: an item stored on the device before there was one. */
  fridgeRev: z.number().int().min(0).optional(),
  /** Absent only on an item stored on the device before there was one. */
  addedBy: whoSchema.optional(),
});
export type FridgeItem = z.infer<typeof fridgeItemSchema>;

/**
 * An ingredient amount in the item's unit: 1 ml counts as 1 g (ADR-0038 §5), pieces through `pieceG`.
 * Null: pieces without `pieceG`, the user types the amount.
 */
export const toItemQty = (
  grams: number,
  item: Pick<FridgeItem, 'unit' | 'pieceG'>,
): number | null =>
  item.unit !== 'pcs' ? grams : item.pieceG ? grams / item.pieceG : null;

export type MatchBy = 'link' | 'db' | 'name';

/** What matching reads from an ingredient; `barcode` is there only on a just-picked one (ADR-0040 §2). */
export interface FridgeMatchable {
  name: string;
  grams: number;
  foodId?: string | null;
  barcode?: string | null;
  fridgeItemId?: number | null;
}

/**
 * The fridge item for an ingredient (AC-8.5): its linked item → same `foodId` → same barcode → same name.
 * Within a step the first item in list order wins. 0 g, empty (unless `empty`) and deleted items don't match.
 */
export const matchIngredient = (
  ing: FridgeMatchable,
  items: readonly FridgeItem[],
  empty = false,
  /** `nameKeys(items)` computed once by a caller matching many ingredients. */
  keys?: ReadonlyMap<FridgeItem, string>,
): { item: FridgeItem; by: MatchBy } | null => {
  if (ing.grams <= 0) return null;
  const live = items.filter(
    (i) => i.deletedAt === null && (empty || i.qty > 0),
  );
  const key = nameKey(ing.name);
  const steps: [MatchBy, (i: FridgeItem) => boolean][] = [
    ['link', (i) => ing.fridgeItemId != null && i.id === ing.fridgeItemId],
    ['db', (i) => ing.foodId != null && i.foodId === ing.foodId],
    ['db', (i) => ing.barcode != null && i.barcode === ing.barcode],
    ['name', (i) => (keys?.get(i) ?? nameKey(i.name)) === key],
  ];
  for (const [by, ok] of steps) {
    const item = live.find(ok);
    if (item) return { item, by };
  }
  return null;
};

export const nameKeys = (items: readonly FridgeItem[]) =>
  new Map(items.map((i) => [i, nameKey(i.name)]));

/** A row of «Photograph the groceries» (OCT-791 G) on its way into the fridge. */
export interface PhotoFridgeRow {
  name: string;
  /** g or ml: recognized or typed. */
  grams: number;
  unit: 'g' | 'ml';
  per100: { kcal: number; proteinG: number; fatG: number; carbsG: number };
  source: 'ai' | 'barcode';
  barcode?: string;
  /** Typed for a match counted in pieces without `pieceG` (ADR-0055 §2). */
  pieces?: number | null;
  /** «Not adding». */
  skip?: boolean;
}

/** The item at home a photo row adds up with; `pcs`: the user types pieces, grams don't convert. */
export const photoMatch = (
  row: Pick<PhotoFridgeRow, 'name' | 'barcode'>,
  items: readonly FridgeItem[],
) => {
  // The amount takes no part in matching a photo row: any positive grams; a run-out item restocks.
  const m = matchIngredient(
    { name: row.name, barcode: row.barcode, grams: 1 },
    items,
    true,
  );
  return m && { item: m.item, pcs: m.item.unit === 'pcs' && !m.item.pieceG };
};

/** The amount a matched row adds, in the item's unit. */
export const photoAdd = (
  row: Pick<PhotoFridgeRow, 'grams' | 'pieces'>,
  match: NonNullable<ReturnType<typeof photoMatch>>,
) => (match.pcs ? (row.pieces ?? 0) : toItemQty(row.grams, match.item)!);

/**
 * «Add N items» (OCT-829): new rows go in one `POST`, matches go as amounts to add on the server
 * (`POST /fridge/items/:id/add`, two rows on one item add up); skipped rows go nowhere.
 */
export const photoToFridge = (
  rows: readonly PhotoFridgeRow[],
  items: readonly FridgeItem[],
) => {
  const news: { item: FridgeItemInput; key: string; grams: number }[] = [];
  const merged = new Map<number, number>();
  for (const r of rows) {
    if (r.skip) continue;
    const m = photoMatch(r, items);
    if (!m) {
      // Two new rows of one product make one item, matched like the fridge: barcode, then name.
      const key = nameKey(r.name);
      const same = news.filter((n) => n.item.unit === r.unit);
      const prev =
        (r.barcode != null && same.find((n) => n.item.barcode === r.barcode)) ||
        same.find((n) => n.key === key);
      if (prev) {
        prev.grams += r.grams;
        prev.item.barcode ??= r.barcode ?? null;
        continue;
      }
      news.push({
        key,
        grams: r.grams,
        item: {
          name: r.name,
          qty: 0,
          unit: r.unit,
          // An AI value out of the item's range is left unset rather than refused.
          per100: per100Schema.safeParse(r.per100).data ?? null,
          source: r.source,
          barcode: r.barcode ?? null,
        },
      });
      continue;
    }
    merged.set(
      m.item.id,
      round1((merged.get(m.item.id) ?? 0) + photoAdd(r, m)),
    );
  }
  // A typed 0 adds nothing; the server takes only positive amounts.
  const adds = [...merged]
    .filter(([, qty]) => qty > 0)
    .map(([id, qty]) => ({ id, qty }));
  const creates = news.map((n) => ({ ...n.item, qty: round1(n.grams) }));
  return { creates, adds };
};

export interface WriteOffRow {
  /** Index in `recipe.ingredients`. */
  index: number;
  item: FridgeItem | null;
  by: MatchBy | null;
  /** In the item's unit; null when unmatched or not convertible. */
  qty: number | null;
  /** The item has less than needed: it goes to 0. */
  less: boolean;
  unmatched: boolean;
}

type Ingredients = { ingredients: readonly FridgeMatchable[] };

const words = (s: string) => new Set(s.split(' '));
/** Dry-form words: a spice that is also sold fresh, or a hot pepper, counts only with one of them. */
const DRY = words(
  'dried dry ground powder powdered flakes granulated сушеный сушеная сушеное сушеные сухой сухая сухое сухие молотый молотая молотое молотые порошок хлопья',
);
const HOT = words('red green hot chili красный зеленый острый чили');
const SEASON = words('to taste по вкусу pinch of a щепотка щепотки dash');
const AND = words('and or и или');
type Staple = 'water' | 'salt' | 'pepper' | 'spice' | 'fresh';
const BASE = new Map<string, Staple>(
  (
    [
      ['water', 'water вода воды воду ice лед льда кипяток кипятка'],
      ['salt', 'salt соль соли солью'],
      ['pepper', 'pepper peppercorn peppercorns перец перца перцу перцем'],
      [
        'spice',
        'spice spices специя специи специй специями приправа приправы приправ приправой приправами seasoning paprika паприка cinnamon корица cumin кумин зира turmeric куркума oregano орегано nutmeg мускатный clove cloves гвоздика cardamom кардамон allspice кориандр curry карри saffron шафран cayenne кайенский sumac сумах anise анис бадьян masala масала bay лавровый хмели сунели',
      ],
      [
        'fresh',
        'ginger имбирь garlic чеснок basil базилик mint мята dill укроп coriander chili чили thyme тимьян чабрец rosemary розмарин parsley петрушка onion лук',
      ],
    ] as const
  ).flatMap(([kind, list]) => list.split(' ').map((w) => [w, kind] as const)),
);
const SPICE = [
  ...DRY,
  ...SEASON,
  ...words(
    'seed seeds семена leaf leaves лист листья орех star garam mix blend смесь',
  ),
];
const ALLOWED: Record<Staple, Set<string>> = {
  water: words(
    'plain tap drinking bottled filtered hot cold warm boiling boiled cube cubes crushed простая водопроводная питьевая бутилированная фильтрованная горячая холодная теплая кипяченая кубики кубик колотый',
  ),
  salt: new Set([
    ...SEASON,
    ...DRY,
    ...words(
      'table sea iodized iodised coarse fine kosher поваренная морская йодированная крупная мелкая пищевая',
    ),
  ]),
  pepper: new Set([
    ...SEASON,
    ...DRY,
    ...HOT,
    ...words(
      'black white cracked freshly черный белый душистый горошком горошек свежемолотый',
    ),
  ]),
  spice: new Set(SPICE),
  fresh: new Set(SPICE),
};

/**
 * Water, ice, salt, pepper and dry spices are always at home (OCT-992): never missing, never written off.
 * The whole name must be known words: a staple plus qualifiers allowed for it, in any order, RU or EN.
 */
export const isStaple = (name: string) => {
  const ws = nameKey(name)
    .replace(/ё/g, 'е')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const kinds = new Set(ws.flatMap((w) => BASE.get(w) ?? []));
  if (kinds.size === 0) return false;
  const known = (w: string) =>
    BASE.has(w) || AND.has(w) || [...kinds].some((k) => ALLOWED[k].has(w));
  const dry = ws.some(
    (w) => DRY.has(w) || w === 'cayenne' || w === 'кайенский',
  );
  return (
    ws.every(known) &&
    // Garlic, basil, chili… are fresh produce unless dried or ground.
    (!kinds.has('fresh') || dry) &&
    // A red, green or hot pepper is a vegetable; flakes or powder are a spice.
    (!kinds.has('pepper') || dry || !ws.some((w) => HOT.has(w)))
  );
};

/** The "Write off products" rows for cooking `recipe` × `times`; `have` of `total` are at home. */
export const writeOffPlan = (
  recipe: Ingredients,
  times: number,
  items: readonly FridgeItem[],
  keys = nameKeys(items),
) => {
  const rows: WriteOffRow[] = [];
  // Two ingredients from one item share what is left of it (OCT-878).
  const left = new Map<number, number>();
  recipe.ingredients.forEach((ing, index) => {
    if (ing.grams <= 0 || isStaple(ing.name)) return;
    const m = matchIngredient(ing, items, false, keys);
    const qty = m && toItemQty(ing.grams * times, m.item);
    const have = m ? (left.get(m.item.id) ?? m.item.qty) : 0;
    if (m && qty !== null) left.set(m.item.id, Math.max(0, have - qty));
    rows.push({
      index,
      item: m?.item ?? null,
      by: m?.by ?? null,
      qty,
      less: m !== null && qty !== null && qty > have + 1e-9,
      unmatched: m === null,
    });
  });
  return {
    rows,
    have: rows.filter((r) => !r.unmatched).length,
    total: rows.length,
  };
};

type Cookable = Pick<Recipe, 'per100'> & Ingredients;

/**
 * Recipes cookable from the fridge once (AC-8.6): `all` lack nothing, `almost` lack 1–2 ingredients
 * (no item or too little). Recipes without ingredients (ADR-0035) are skipped.
 */
export const canCook = <R extends Cookable>(
  recipes: readonly R[],
  items: readonly FridgeItem[],
) => {
  const all: R[] = [];
  const almost: { recipe: R; missing: R['ingredients'][number][] }[] = [];
  const keys = nameKeys(items);
  for (const recipe of recipes) {
    if (recipe.per100 !== null || recipe.ingredients.length === 0) continue;
    const missing = writeOffPlan(recipe, 1, items, keys)
      .rows.filter((r) => r.unmatched || r.less)
      .map((r) => recipe.ingredients[r.index]!);
    if (missing.length === 0) all.push(recipe);
    else if (missing.length <= 2) almost.push({ recipe, missing });
  }
  return { all, almost };
};

/** `POST /api/cooks` (ADR-0055 §3): the write-off plan the user confirmed; the server doesn't rebuild it. */
export const cookInputSchema = z.object({
  recipeId: z.number().int().positive(),
  /** Whose recipe it is: the user's own link id, as in `Person`; omitted = the user's (ADR-0075 §3). */
  recipePersonId: z.number().int().positive().optional(),
  /** "× 1 recipe", step ½. */
  times: z
    .number()
    .positive()
    .max(20)
    .refine((t) => Number.isInteger(t * 2)),
  writeoffs: z
    .array(
      z.object({
        fridgeItemId: z.number().int().positive(),
        /** In the item's unit; more than is left writes off to 0. */
        qty: z.number().min(0).max(100000),
        /**
         * The unit `qty` is in. With it an item that is gone or counted otherwise by now is skipped
         * and told in `items`; without it (older apps) a missing item refuses the whole cook.
         */
        unit: fridgeUnitSchema.optional(),
        /**
         * Index in `recipe.ingredients` (ingredients have no id of their own in the API):
         * the recipe then remembers this item for it. Out of range is ignored.
         */
        ingredientIndex: z.number().int().min(0).optional(),
      }),
    )
    .min(1)
    .max(50),
  clientId: clientIdSchema.optional(),
});
export type CookInput = z.infer<typeof cookInputSchema>;

/** What became of a write-off row; `gone` is also an item that was never in this fridge. */
export const cookRowSchema = z.object({
  fridgeItemId: z.number().int(),
  status: z.enum(['done', 'gone', 'unit_changed']),
  /** Actually written off, 0 unless `done`. */
  qty: z.number().min(0),
});
export type CookRow = z.infer<typeof cookRowSchema>;

/** A cook in API responses and "Cooking in the last 7 days". */
export const cookSchema = z.object({
  id: z.number().int().positive(),
  /** Null once the recipe is deleted or, another person's, no longer visible to the user. */
  recipeId: z.number().int().positive().nullable(),
  /** Null: another person's cook of a recipe the user cannot see. */
  name: z.string().nullable(),
  times: z.number().positive(),
  cookedAt: z.iso.datetime(),
  undoneAt: z.iso.datetime().nullable(),
  /** Number of written-off rows. */
  writeoffs: z.number().int().min(0),
  /** Who cooked: only they can undo it. */
  by: whoSchema,
  /** What was written off, in the order of the request. */
  products: z.array(
    z.object({
      name: z.string(),
      qty: z.number().min(0),
      unit: fridgeUnitSchema,
    }),
  ),
  /** The rows of the request in its order; only in the answer to `POST /api/cooks`. */
  items: z.array(cookRowSchema).optional(),
});
export type Cook = z.infer<typeof cookSchema>;

/** A cook can be undone this long after `cookedAt`, else 409 `cook_undo_expired`. */
export const COOK_UNDO_MS = 7 * 24 * 60 * 60 * 1000;
