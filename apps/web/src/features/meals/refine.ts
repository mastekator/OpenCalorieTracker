import { z } from 'zod';
import {
  microsSchema,
  amountGrams,
  amountModes,
  DISH_GRAMS,
  DRINK_ML,
  edibleGrams,
  findOwnDrink,
  flOzToMl,
  fromPer100,
  illustrationIdSchema,
  nameKey,
  normalizeParts,
  recipePortion,
  round1,
  scaleMicros,
  scaleItem,
  scaleDish,
  sumDay,
  unitSchema,
  uuid,
  copyItem,
  type AiQuestion,
  type Drink,
  type Amount,
  type DrinkEntryInput,
  type Edible,
  type FixedField,
  type IllustrationId,
  type MayContain,
  type Micros,
  type DishItemInput,
  type MealItemInput,
  type QuickItemInput,
  type MergedDish,
  type Nutrients,
  type Product,
  type ReadyDish,
  type Recipe,
  type RecognizedDish,
  type RefineDishIn,
  type MealItem,
  type PreviousWhole,
  type WholeQuestion,
} from '@oct/shared';
import type { ReadyLeft } from '../../data/DataContext';
import type { BarcodeResult } from '../../data/products';
import type { Pack } from '../../ui/AmountPicker/AmountPicker';
import type { ManualDish } from '../../ui/ManualDishSheet/ManualDishSheet';
import { unitOf } from '../../ui/weightUnits';

/**
 * `illustration`: picked by hand on this dish — a loaded meal passes it only with
 * `illustrationManual`, or the automatic one would freeze and stop following the name.
 */
export type Dish = ManualDish & {
  confidence?: number;
  /** Grams as recognition returned them, kept through edits and sent on an AI dish (ADR-0032 §2). */
  aiGrams?: number;
  /** `source: 'barcode'` from `mergePackages`: whose product the numbers are. */
  from?: BarcodeResult['from'];
  /** Found by barcode without kcal, no label: the AI's estimate to check (E-12). */
  check?: true;
  /** Another code the AI read on the package: the «Dish» sheet offers it (ADR-0036 §5). */
  alt?: MergedDish['alt'];
  illustration?: IllustrationId;
  /** AI only: what of the user's restrictions the dish may contain (ADR-0049 §4). */
  mayContain?: MayContain;
  /** AI only: the package weight printed on it, in `unit` (ADR-0050 §1). */
  packG?: number;
  /** AI only: pieces in the package, when printed (ADR-0050 §1). */
  pieces?: number;
};

export const previousSchema = z.array(
  z
    .object({
      mealId: z.number(),
      eatenAt: z.string(),
      grams: z.number(),
      unit: unitSchema.optional(),
      kcal: z.number(),
      proteinG: z.number(),
      fatG: z.number(),
      carbsG: z.number(),
      micros: microsSchema.optional(),
      illustration: illustrationIdSchema,
    })
    .nullable(),
);
/** The fields of `PreviousDish` the hint uses. */
export type Previous = NonNullable<z.infer<typeof previousSchema>[number]>;

/** `POST /api/dishes/previous-whole`: the rows are the user's own, as in a meal. */
export const previousWholeResponse = z.array(
  z
    .object({
      mealId: z.number(),
      eatenAt: z.string(),
      items: z.array(z.custom<MealItem>()),
    })
    .nullable(),
);

export type Row = {
  /** Stable key: rows are deleted and put back in place (4.5). */
  id: string;
  /** As recognized or entered, with the current name: every recalculation starts from here (AC-3.2). */
  original: Dish;
  /** `quick`: kcal and macros only, never any grams (ADR-0044 §1). */
  source: MealItemInput['source'];
  /** Null while the weight field is invalid (AC-3.4). */
  grams: number | null;
  /** Last valid weight: the numbers stay on it while the field is invalid. */
  shown: number;
  /**
   * `shown` was set by hand: every option keeps it, and comparing it with `original` is not enough,
   * an option may have the same weight (ADR-0062 §3a).
   */
  byHand?: true;
  /** Set by hand on an AI dish; any of it hides the confidence badge (AC-2.9, ADR-0020 §2). */
  fixed: FixedField[];
  /** A similar dish from the history: the hint under the row (4.3). */
  previous?: Previous;
  /** A recipe named like the dish: «Your recipe», shown instead of `previous` (ADR-0023 §6). */
  recipe?: Recipe;
  /** The recipe a `source: 'recipe'` dish is a portion of. */
  recipeId?: number;
  /** The ready dish a recipe portion was taken from (ADR-0047 §4): its leftovers count it. */
  readyDishId?: number;
  /** The ready dish it was switched off from: switched on again, it is the same one. */
  readyOff?: number;
  /** Grams of the dish given away by splits (ADR-0073 §2), sent back as they came. */
  givenG?: number;
  /** The food database product of a `food` dish (ADR-0042 §5). */
  foodId?: string;
  /** The AI's question about this dish (ADR-0020 §4); `chosen`: the option tapped, none yet. */
  question?: Question;
  /** A product dish: how much of it, as last picked; none yet: its default (ADR-0037 §5). */
  amount?: Amount;
  /** Package weight and pieces typed in the sheet: sent with the meal, not stored with it (AC-2.5). */
  pack?: Pack;
  /**
   * Gross weight → edible share from the server (ADR-0039 §5): `grams` follow it. `chosen`: the
   * user picked the share, it is remembered on save; `unlinked`: the grams were set by hand;
   * `whole`: «Whole», all of it is eaten, `pct` stays for «Peeled».
   */
  edible?: RowEdible;
  /** Saved as a drink entry, not a dish (ADR-0028 §6); false: a drink the user made food; none: never a drink. */
  drink?: boolean;
  /** The user's own drink it is logged as (ADR-0062 §3a): goes with a new name, not with new numbers. */
  drinkId?: number;
  /** A drink with alcohol (ADR-0051 §6): saved as not counting toward water. */
  alcohol?: true;
  /** The dish it is a part of (ADR-0084 §1); the picture only when picked by hand. */
  partOf?: DishItemInput['partOf'];
  /** The name of that dish is the user's: «Refine» keeps it (ADR-0084 §6). One marked part is enough. */
  dishNamed?: true;
  /** The question about that whole dish, the same on each of its parts (ADR-0084 §4). */
  whole?: WholeQuestion & { chosen?: number };
  /** The weight came from the weight of the whole dish: an answer about this part's weight replaces it (E-5). */
  byDish?: true;
  /** The row before «Find in database» replaced it: «Undo» puts it back until the meal is saved. */
  before?: Row;
};

export type RowEdible = Edible & {
  chosen?: true;
  unlinked?: true;
  whole?: true;
};

/** The share in effect: 100 % for «Whole». */
export const edibleShare = (e: RowEdible) => (e.whole ? 100 : e.pct);

/** «Change %» − / +: steps of 5 within 10–100; 64 goes to 65 or 60 first (OCT-420 2.3). */
export const nudgePct = (pct: number, dir: 1 | -1) =>
  Math.min(
    100,
    Math.max(
      10,
      pct % 5
        ? (dir > 0 ? Math.ceil(pct / 5) : Math.floor(pct / 5)) * 5
        : pct + 5 * dir,
    ),
  );

export type Question = Omit<AiQuestion, 'dish'> & {
  chosen?: number;
  /** The AI's own dish before the first tap: going back to the guess brings its micros back. */
  asked?: Pick<Dish, 'name' | 'grams' | 'micros'>;
  /** The recipe «Your recipe» offered before the first tap: its option comes last, so no other moves. */
  late?: number;
};

const inRange = (g: number) => g >= DISH_GRAMS.min && g <= DISH_GRAMS.max;

/** `aiGrams` of a recognized weight; one the API refuses is left out. */
const aiGramsOf = (grams: number) => {
  const g = round1(grams);
  return inRange(g) ? { aiGrams: g } : {};
};

export function toRow(original: Dish, source: Row['source'] = 'ai'): Row {
  // AI grams may carry any decimals; the API takes one (mealItemInputSchema).
  const g = round1(original.grams);
  return {
    id: uuid(),
    original,
    source,
    grams: inRange(g) ? g : null,
    shown: g,
    fixed: [],
  };
}

/** A quick dish as a row: its numbers stay as typed, it has no weight to scale by. */
export const quickRow = ({
  name,
  kcal,
  proteinG,
  fatG,
  carbsG,
}: Omit<QuickItemInput, 'source'>): Row =>
  toRow({ name, grams: 0, kcal, proteinG, fatG, carbsG }, 'quick');

/**
 * An AI or label dish without a found product, as a product made on the fly: counted in shares like a found one.
 * A package without its weight read (a code, or a label) still gets one, to type the weight in (OCT-914).
 * Stored only with a code, like a product's `pack`; without one, only the grams (ADR-0050 §2–§3).
 */
export function aiPackProduct(row: Row): Product | undefined {
  const d = row.original;
  if (row.source !== 'ai' && row.source !== 'label') return undefined;
  if (!(d.packG || d.barcode || row.source === 'label') || !(d.grams > 0))
    return undefined;
  const per100 = (v: number) => (v * 100) / d.grams;
  return {
    code: d.barcode ?? '',
    name: d.name,
    brand: null,
    kcal100: per100(d.kcal),
    protein100: per100(d.proteinG),
    fat100: per100(d.fatG),
    carbs100: per100(d.carbsG),
    per: d.unit === 'ml' ? 'ml' : 'g',
    servingG: null,
    servingText: null,
    packG: d.packG ?? null,
    pieces: d.pieces ?? null,
    ...row.pack,
  };
}

/** «1 package» or «1 piece» when its grams are the AI's, else the weight (ADR-0050 §2). */
export function aiPackAmount(p: Product, grams: number): Amount {
  const ones: Amount[] = [
    { mode: 'pack', value: 1 },
    { mode: 'piece', value: 1 },
  ];
  return (
    ones.find(
      (a) =>
        amountModes(p).includes(a.mode) && amountGrams(p, a) === round1(grams),
    ) ?? { mode: 'weight', value: grams }
  );
}

/** Neither sent to the AI nor looked up in the history: a quick dish has nothing to check by. */
export const forAi = (row: Row) => row.source !== 'quick';

export const itemOf = (row: Row): MealItemInput => {
  if (row.source === 'quick') {
    const { name, kcal, proteinG, fatG, carbsG } = row.original;
    return { source: 'quick', name, kcal, proteinG, fatG, carbsG };
  }
  const { name, kcal, proteinG, fatG, carbsG, grams, confidence, micros } =
    scaleItem(row.original, row.shown);
  return {
    name,
    grams,
    ...unitOf(row.original.unit),
    kcal,
    proteinG,
    fatG,
    carbsG,
    source: row.source,
    // The server takes a recipe link only on a recipe dish.
    ...(row.source === 'recipe' && row.recipeId && { recipeId: row.recipeId }),
    ...(row.source === 'recipe' &&
      row.readyDishId && { readyDishId: row.readyDishId }),
    ...(row.givenG && { givenG: row.givenG }),
    ...(row.source === 'food' && row.foodId && { foodId: row.foodId }),
    // A manual dish has no confidence (AC-3.9).
    ...(row.source === 'ai' && !row.fixed.length && { confidence }),
    ...(row.source === 'ai' &&
      row.original.aiGrams !== undefined && { aiGrams: row.original.aiGrams }),
    ...(row.source === 'ai' &&
      row.original.mayContain && { mayContain: row.original.mayContain }),
    ...(micros && { micros }),
    ...(row.original.barcode && { barcode: row.original.barcode }),
    // Remembered for the code by the server, and on this device by the outbox (ADR-0037 §2).
    ...(row.original.barcode &&
      (row.amount || row.pack) && {
        pack: { ...row.pack, ...(row.amount && { amount: row.amount }) },
      }),
    // Only a hand-picked one is sent; the server matches the rest (ADR-0009).
    ...(row.original.illustration && {
      illustration: row.original.illustration,
    }),
    // Only the user's own share is remembered; the gross weight is never stored (ADR-0039 §4).
    ...(row.edible?.chosen &&
      !row.edible.unlinked && {
        edible: { key: row.edible.key, pct: edibleShare(row.edible) },
      }),
    ...(row.partOf && { partOf: row.partOf }),
  };
};

/** The grams of the row's share, relinked; `pct` is the user's choice, `grossG` keeps the share. */
export function setEdible(
  row: Row,
  { pct, grossG }: { pct?: number; grossG?: number } = {},
): Row {
  if (!row.edible) return row;
  const { grossG: gross, pct: share, source, key, chosen, whole } = row.edible;
  const edible: RowEdible = {
    grossG: grossG ?? gross,
    pct: pct ?? share,
    source,
    key,
    ...((chosen || pct !== undefined) && { chosen: true }),
    // A share picked after «Whole» is «Peeled» again.
    ...(whole && pct === undefined && { whole }),
  };
  const g = edibleGrams(edible.grossG, edibleShare(edible));
  return {
    ...row,
    edible,
    grams: inRange(g) ? g : null,
    shown: g,
    byDish: undefined,
    byHand: undefined,
  };
}

/** Grams set by hand: no longer the share of the gross weight. */
export const unlink = (row: Row): Row =>
  row.edible && !row.edible.unlinked
    ? { ...row, edible: { ...row.edible, unlinked: true } }
    : row;

/** «Restore»: the grams of the share again. */
export const relink = (row: Row) => setEdible(row);

/** A dish's own weight as last set, and the parts from before that (ADR-0084 §5). */
export type DishWeight = {
  base: Row[];
  /** As typed; null: no such weight, the parts stayed as they were. */
  grams: number | null;
  /** The parts it left (`partsKey`): once any of them changes, they are the new base. */
  key: string;
};

/** What an edit of a part changes; a new name or picture is not one. */
const partsKey = (parts: Row[]) =>
  JSON.stringify(
    parts.map((r) => [
      r.id,
      r.grams,
      r.shown,
      !!r.byDish,
      r.original.barcode,
      r.amount?.mode === 'weight' ? null : r.amount,
    ]),
  );

const gramsOf = (parts: Row[]) =>
  round1(parts.reduce((s, r) => s + r.shown, 0));

/** The weight of a dish as its field shows it, and what the parts allow: each 0.1–5000 g. */
export function dishWeight(parts: Row[], set?: DishWeight) {
  const live = set?.key === partsKey(parts) ? set : undefined;
  const base = live?.base ?? parts;
  const total = gramsOf(base);
  return {
    base,
    /** Before the weight was touched. */
    total,
    grams: live ? live.grams : total,
    /** What the parts add up to, whatever the field holds. */
    now: gramsOf(parts),
    limits: {
      min: Math.ceil(base.length / 10),
      max: Math.floor(
        (total * DISH_GRAMS.max) / Math.max(...base.map((r) => r.shown)),
      ),
    },
  };
}

/** `row` at the weight its dish gives it; at its own one, everything about the weight is as it was. */
const atWeight = (row: Row, was: Row, grams: number): Row =>
  grams === was.shown
    ? {
        ...row,
        grams,
        shown: grams,
        amount: was.amount,
        byDish: was.byDish,
        byHand: was.byHand,
        edible: row.edible && {
          ...row.edible,
          unlinked: was.edible?.unlinked,
        },
        fixed: was.fixed.includes('grams')
          ? row.fixed
          : row.fixed.filter((f) => f !== 'grams'),
      }
    : {
        ...unlink(row),
        grams,
        shown: grams,
        amount: { mode: 'weight', value: grams },
        byDish: true,
        byHand: undefined,
        fixed: withFixed(row.fixed, 'grams'),
      };

/**
 * The dish `id` at a new weight: its parts change in proportion, always from the parts before the
 * weight was touched. `same`: both read the same in the field, so 212 brings 212.4 g back.
 */
export function weighDish(
  rows: Row[],
  id: string,
  grams: number | null,
  set: DishWeight | undefined,
  same: (a: number, b: number) => boolean,
): { rows: Row[]; set: DishWeight } {
  const parts = rows.filter((r) => r.partOf?.id === id);
  const { base, total } = dishWeight(parts, set);
  const weights = base.map((r) => ({
    grams: r.shown,
    // Only the weights are shared here: `itemOf` counts the numbers from `original`.
    kcal: 0,
    proteinG: 0,
    fatG: 0,
    carbsG: 0,
  }));
  const scaled =
    grams === null
      ? null
      : same(grams, total)
        ? weights
        : scaleDish(weights, grams);
  const next = scaled
    ? parts.map((r, i) => atWeight(r, base[i]!, scaled[i]!.grams))
    : parts;
  return {
    rows: rows.map((r) => next[parts.indexOf(r)] ?? r),
    set: { base, grams: scaled && grams, key: partsKey(next) },
  };
}

/** `fixed` plus `field`, once. */
export const withFixed = (fixed: FixedField[], field: FixedField) =>
  fixed.includes(field) ? fixed : [...fixed, field];

const ALL: FixedField[] = ['name', 'grams', 'nutrients'];

/** A manual or «Same as last time» dish is the user's as a whole; an AI one — what they edited. */
export const fixedOf = (row: Row): FixedField[] =>
  row.source === 'ai' ? row.fixed : ALL;

/** The numbers as they go to the AI and are compared back: one decimal. */
const valuesOf = (row: Row) => {
  const { name, kcal, proteinG, fatG, carbsG } = itemOf(row);
  return {
    name,
    grams: round1(row.shown),
    kcal: round1(kcal),
    proteinG: round1(proteinG),
    fatG: round1(fatG),
    carbsG: round1(carbsG),
  };
};

const dishNamed = (rows: Row[], id: string) =>
  rows.some((r) => r.partOf?.id === id && r.dishNamed);

/**
 * What belongs to the dish `id` and is copied on its parts, as `rows` have it now: a row put into
 * the dish takes all of it together. Not a dish of theirs: all empty.
 */
export const dishFields = (
  rows: Row[],
  id?: string,
): Pick<Row, 'partOf' | 'dishNamed' | 'whole'> => {
  const parts = id ? rows.filter((r) => r.partOf?.id === id) : [];
  return {
    partOf: parts[0]?.partOf,
    dishNamed: parts.some((r) => r.dishNamed) || undefined,
    whole: parts.find((r) => r.whole)?.whole,
  };
};

/** The list for POST /api/ai/refine: ids `d1…dN` live only for this request (ADR-0020 §3). */
export const toRequest = (rows: Row[]): RefineDishIn[] =>
  normalizeParts(rows)
    .filter(forAi)
    .map((row, i) => ({
      id: `d${i + 1}`,
      ...valuesOf(row),
      fixed: fixedOf(row),
      ...(row.partOf && {
        partOf: {
          id: row.partOf.id,
          name: row.partOf.name,
          ...(dishNamed(rows, row.partOf.id) && { fixed: true }),
        },
      }),
    }));

/** What «Recognize again» keeps: a manual or «Same as last time» dish (AC-1.5). */
const keptOnAgain = (row: Row) => row.source !== 'ai';

/** «Recognize again» sends only the dishes it keeps, or the AI's own edited ones would vanish. */
export const requestDishes = (mode: 'refine' | 'again', rows: Row[]) =>
  toRequest(mode === 'again' ? rows.filter(keptOnAgain) : rows);

/**
 * «new», or «changed, was …» with the dish's previous name, weight and kcal; `from`: the dish
 * with parts the row was taken out of.
 */
export type Mark =
  | { kind: 'new' }
  | {
      kind: 'changed';
      name: string;
      grams: number;
      kcal?: number;
      from?: string;
    };

export type Applied = {
  rows: Row[];
  /** By row id; a dish left as it was has none. */
  marks: Record<string, Mark>;
  /** By `partOf.id`: a dish with parts put together, joined or renamed (`was`: the old name). */
  dishMarks?: Record<string, { was?: string }>;
  /** Names of the dishes the AI dropped («Removed: …»). */
  removed: string[];
  /** Total kcal after minus before («+180 kcal»). */
  kcalDelta: number;
  /** A dish took the numbers of the user's own drink: «· my drink» (ADR-0062 §3a). */
  byOwn?: boolean;
};

const NUTRIENTS = ['kcal', 'proteinG', 'fatG', 'carbsG'] as const;

/** Which of the dish's parts the AI changed against the row it replaces. */
function changesOf(row: Row, dish: RecognizedDish) {
  const was = valuesOf(row);
  return {
    name: dish.name !== was.name,
    grams: round1(dish.grams) !== was.grams,
    nutrients: NUTRIENTS.some((k) => round1(dish[k]) !== was[k]),
  };
}

/**
 * The dishes with parts after «Refine» against those before; `olds`: the row each row of `next`
 * replaces. A row taken out gets its mark in `marks`, any other change is the dish's own.
 */
function dishChanges(
  before: Row[],
  next: Row[],
  olds: (Row | undefined)[],
  marks: Applied['marks'],
) {
  // One part alone is an ordinary row, as on the screen.
  const wasIn = new Map(
    normalizeParts(before).flatMap((r) =>
      r.partOf ? [[r.id, r.partOf] as const] : [],
    ),
  );
  const nowIn = normalizeParts(next).map((r) => r.partOf);
  const dishes = new Map(nowIn.flatMap((d) => (d ? [[d.id, d]] : [])));
  // The name is before the id: of a split dish the answer may give the old id to the other half.
  const left = new Map([...wasIn.values()].map((d) => [d.id, d]));
  const prev = new Map<string, NonNullable<Row['partOf']>>();
  const sameName = (a: { name: string }, b: { name: string }) =>
    nameKey(a.name) === nameKey(b.name);
  for (const same of [
    (a, b) => a.id === b.id && sameName(a, b),
    sameName,
    (a, b) => a.id === b.id,
  ] as ((a: { id: string; name: string }, b: typeof a) => boolean)[])
    for (const d of dishes.values()) {
      const was = !prev.has(d.id) && [...left.values()].find((o) => same(o, d));
      if (!was) continue;
      prev.set(d.id, was);
      left.delete(was.id);
    }

  const dishMarks: NonNullable<Applied['dishMarks']> = {};
  next.forEach((row, i) => {
    const old = olds[i];
    if (!old) return;
    const from = wasIn.get(old.id);
    const now = nowIn[i];
    if (!now) {
      if (from) marks[row.id] = { ...changedMark(old), from: from.name };
      return;
    }
    const was = prev.get(now.id);
    if (was && was.name !== now.name) dishMarks[now.id] = { was: was.name };
    else if (!was || from?.id !== was.id) dishMarks[now.id] = {};
  });
  return dishMarks;
}

const kcalOf = (rows: Row[]) => sumDay(rows.map(itemOf)).kcal;

function result(
  before: Row[],
  rows: Row[],
  marks: Applied['marks'],
  gone: Row[],
): Applied {
  return {
    rows,
    marks,
    removed: gone.map((r) => r.original.name),
    kcalDelta: kcalOf(rows) - kcalOf(before),
  };
}

const changedMark = (row: Row) => ({
  kind: 'changed' as const,
  name: row.original.name,
  grams: row.shown,
  kcal: itemOf(row).kcal,
});

/** Questions onto the rows of the AI's answer: `dish` is an index into that answer. */
function withQuestions(rows: Row[], questions: AiQuestion[] = []) {
  for (const { dish, ...question } of questions)
    if (rows[dish] && question.options[question.guess])
      rows[dish] = { ...rows[dish], question };
  return rows;
}

const withWholes = (rows: Row[], questions: WholeQuestion[] = []) =>
  rows.map((r) => {
    const whole = questions.find((q) => q.partOfId === r.partOf?.id);
    return whole?.options[whole.guess] ? { ...r, whole } : r;
  });

/** A drink row as `createDrinkEntry` takes it, without the day and time. */
export type PhotoDrink = Pick<
  Extract<DrinkEntryInput, { photo: unknown }>,
  'ml' | 'photo' | 'micros' | 'barcode'
>;

/** A row linked to the user's own drink: logged as `custom:<id>` with the numbers on the screen (ADR-0062 §3a). */
export type OwnDrink = Omit<PhotoDrink, 'photo'> & {
  drinkKey: string;
  snapshot: PhotoDrink['photo'];
};

const clamp = (n: number, max: number, min = 0) =>
  Math.min(max, Math.max(min, n));

/**
 * The photo snapshot of a drink row (ADR-0028 §6), always within `drinkEntryInputSchema`: whole ml
 * in 10–2000, a cut volume scales the numbers. A refused entry would get stuck in the queue.
 */
export function drinkOf(
  item: DishItemInput,
  illustration: IllustrationId,
  alcohol?: boolean,
): PhotoDrink {
  const ml = clamp(Math.round(item.grams), DRINK_ML.max, DRINK_ML.min);
  const k = ml === Math.round(item.grams) ? 1 : ml / item.grams;
  const part = (n: number, max: number) => clamp(round1(n * k), max);
  // Only a scanned drink (ADR-0064 §4) or a photo estimate (ADR-0074 §5) brings micros, on the entry's own ml.
  const micros =
    item.barcode || item.micros?.photo
      ? scaleMicros(item.micros, (v) => v * k)
      : undefined;
  return {
    ml,
    ...(micros && { micros }),
    ...(item.barcode && { barcode: item.barcode }),
    photo: {
      name: item.name.trim().slice(0, 80),
      illustration,
      kcal: part(item.kcal, 20_000),
      proteinG: part(item.proteinG, 2000),
      fatG: part(item.fatG, 2000),
      carbsG: part(item.carbsG, 2000),
      countsWater: !alcohol,
    },
  };
}

/** The server keeps it as the user's own product on save (ADR-0034 §6). */
export const remembers = (i: MealItemInput) =>
  (i.source === 'label' || i.source === 'manual') && !!i.barcode && i.kcal > 0;

/** A new answer brings its own questions; the old ones go (ADR-0020 §4). */
const unasked = (row: Row): Row =>
  row.question || row.whole
    ? { ...row, question: undefined, whole: undefined }
    : row;

/**
 * The grouping of an answer's row (ADR-0084 §6). No `partOf`: an older server knows nothing about
 * dishes with parts, so the row stays where it was. A dish keeps its picture until it is renamed.
 */
function regroup(
  row: Row,
  dish: RecognizedDish,
  rows: Row[] = [],
  old?: Row,
): Row {
  if (dish.partOf === undefined)
    return old?.partOf && !row.partOf
      ? { ...row, partOf: old.partOf, dishNamed: old.dishNamed }
      : row;
  if (!dish.partOf)
    return row.partOf
      ? { ...row, partOf: undefined, dishNamed: undefined }
      : row;
  const { id, name } = dish.partOf;
  const was = rows.find((r) => r.partOf?.id === id)?.partOf;
  const picture =
    was && nameKey(was.name) === nameKey(name) ? was.illustration : undefined;
  return {
    ...row,
    partOf: { id, name, ...(picture && { illustration: picture }) },
    dishNamed: dishNamed(rows, id) || undefined,
  };
}

/** A recognized dish; glued with a package (`mergePackages`) it carries its source and code. */
export type Recognized = Omit<Dish, 'barcode' | 'unit'> & {
  source?: DishItemInput['source'];
  edible?: Edible;
  barcode?: string | null;
  /** Loose as the AI's answer; anything but 'ml' is grams. */
  unit?: string | null;
  drink?: boolean | null;
  alcohol?: boolean | null;
  fiberG?: number | null;
  partOf?: Row['partOf'];
};

/**
 * The dish's micros from the answer: the AI's fiber estimate (ADR-0053 §3) only fills in what the
 * photo estimate lacks; a label's printed ones keep their fiber (OCT-1113). None: no micros.
 */
const microsOf = (
  fiberG: number | null | undefined,
  micros?: Micros | null,
): { micros?: Micros } =>
  typeof fiberG === 'number' && (!micros || micros.photo)
    ? { micros: { fiberG, photo: {}, ...micros } }
    : micros
      ? { micros }
      : {};

/** Initial rows of a recognition with its questions. */
export const toRows = (
  dishes: Recognized[],
  questions?: AiQuestion[],
  wholeQuestions?: WholeQuestion[],
) =>
  withQuestions(
    withWholes(
      dishes.map(
        ({
          source,
          barcode,
          unit,
          edible,
          drink,
          alcohol,
          mayContain,
          fiberG,
          micros,
          partOf,
          ...d
        }) => ({
          ...toRow(
            {
              ...d,
              ...microsOf(fiberG, micros),
              ...unitOf(unit),
              ...(barcode && { barcode }),
              ...((source ?? 'ai') === 'ai' && aiGramsOf(d.grams)),
              ...((source ?? 'ai') === 'ai' && mayContain && { mayContain }),
            },
            source,
          ),
          ...(edible && { edible }),
          ...(drink && { drink: true }),
          ...(drink && alcohol && { alcohol: true as const }),
          ...(partOf && { partOf }),
        }),
      ),
      wholeQuestions,
    ),
    questions,
  );

/** An answer about a whole dish: only its name changes, the parts stay (AC-B.8). */
export const answerWhole = (rows: Row[], id: string, option: number): Row[] => {
  const { whole } = dishFields(rows, id);
  const o = whole?.options[option];
  if (!o) return rows;
  return rows.map((r) =>
    r.partOf?.id === id
      ? {
          ...r,
          partOf: { ...r.partOf, name: o.name },
          dishNamed: true,
          whole: { ...whole, chosen: option },
        }
      : r,
  );
};

/** The parts of an earlier dish as new rows of the dish `partOf` (ADR-0084 §7). */
export const previousRows = (prev: PreviousWhole, partOf: Row['partOf']) =>
  prev.items.map((item): Row => {
    // Quick rows are never parts.
    const { source, grams, unit, recipeId, foodId, ...dish } = copyItem({
      ...item,
      partOf: null,
    }) as DishItemInput;
    return {
      ...toRow({ ...dish, grams, ...unitOf(unit) }, source),
      // May be under 1 g, as in a saved meal: valid until edited.
      grams,
      ...(recipeId && { recipeId }),
      ...(foodId && { foodId }),
      partOf,
      // Taken as last time, name included.
      dishNamed: true,
    };
  });

/** `row` with the numbers of `per` at its weight; the name, the weight and what was given away stay. */
const withNumbers = (
  row: Row,
  { kcal, proteinG, fatG, carbsG, micros }: Nutrients,
): Row => ({
  ...row,
  original: {
    ...row.original,
    grams: row.shown,
    kcal,
    proteinG,
    fatG,
    carbsG,
    micros,
  },
});

/** A recipe portion taken from the cooked `dish`: its numbers, as in PortionSheet (ADR-0095 §2). */
export const takeReady = (row: Row, dish: ReadyDish): Row => ({
  ...withNumbers(row, fromPer100(dish.per100, row.shown)),
  readyDishId: dish.id,
  readyOff: undefined,
});

/** The same portion not from cooked: by the recipe (ADR-0095 §3), or as it is when that is not visible (ADR-0096 §7). */
export const leaveReady = (row: Row, recipe?: Recipe): Row => ({
  ...(recipe ? withNumbers(row, recipePortion(recipe, row.shown)) : row),
  readyDishId: undefined,
  readyOff: row.readyDishId,
});

/** The user's own recipe, or one opened by `author`. */
export type KnownRecipe = Recipe & { author?: string };

/**
 * What a portion of `dish`, else of `recipe`, puts into a row. Another person's recipe is not linked,
 * or its author would learn when it is eaten (ADR-0096 §7).
 */
export function portionOf(
  grams: number,
  recipe?: KnownRecipe,
  dish?: ReadyDish,
): Pick<Row, 'original' | 'recipeId' | 'readyDishId'> {
  const from = dish
    ? { name: dish.name, ...fromPer100(dish.per100, grams) }
    : recipePortion(recipe!, grams);
  const { name, kcal, proteinG, fatG, carbsG, micros } = from;
  return {
    original: {
      name,
      grams,
      kcal,
      proteinG,
      fatG,
      carbsG,
      ...(micros && { micros }),
    },
    recipeId: recipe && recipe.author === undefined ? recipe.id : undefined,
    readyDishId: dish?.id,
  };
}

type Option = Question['options'][number];

/** Takes its numbers from a recipe or a cooked dish, not from the model. */
const isSaved = (o: Option) =>
  o.recipeId !== undefined || o.readyDishId !== undefined;

/** The AI's own dish, as it was before any option; another source's exact micros are not its estimate. */
const askedOf = (row: Row): NonNullable<Question['asked']> =>
  row.question?.asked ??
  (row.source === 'ai' ? row.original : { name: '', grams: 0 });

/**
 * The weight the row gets with option `o`; `kept`: it is the user's, whatever the option says.
 * Both the answer and the note on the option come from here (ADR-0062 §3a).
 */
function optionWeight(row: Row, o: Option): { grams: number; kept: boolean } {
  // «How much is edible?»: the option's share of the gross weight, the user's choice (ADR-0039 §5).
  if (o.edible)
    return {
      grams: edibleGrams(o.edible.grossG, o.edible.pct),
      kept: false,
    };
  // Moved off the dish's own weight: the user's, not the AI's (the guess's grams may differ).
  const set =
    !!row.byHand ||
    (row.grams !== null &&
      (!!row.byDish || row.shown !== round1(row.original.grams)));
  if (isSaved(o)) {
    // Not the weight of an option tapped before.
    const photo = round1(askedOf(row).grams);
    return { grams: set || !photo ? row.shown : photo, kept: set };
  }
  const aboutWeight =
    new Set(
      row
        .question!.options.filter((x) => !isSaved(x))
        .map((x) => round1(x.grams)),
    ).size > 1;
  const kept = set && !(row.byDish && aboutWeight);
  return { grams: kept ? row.shown : round1(o.grams), kept };
}

/**
 * A tapped option: the dish takes its name and numbers, locally, and is the user's now
 * (ADR-0020 §4). A weight set by hand stays and the option's numbers follow it; one that came
 * from the whole dish gives way when the options are about the weight (E-5).
 * A recipe option (`recipeId`, ADR-0035 §6) makes the dish a portion of `recipe` at the
 * photo's weight or the user's own; the option's own numbers are unused. `link` takes that
 * portion from a ready dish when there is one (ADR-0095 §1). An option from cooked
 * (`readyDishId`) is a portion of `dish` itself; `recipe` is then what it was cooked by, if visible.
 */
export function answer(
  rows: Row[],
  id: string,
  option: number,
  recipe?: KnownRecipe,
  link: (row: Row) => Row = (row) => row,
  dish?: ReadyDish,
): Applied {
  const marks: Applied['marks'] = {};
  const next = rows.map((row) => {
    const o = row.question?.options[option];
    if (
      row.id !== id ||
      !o ||
      o.readyDishId !== dish?.id ||
      (o.recipeId && o.recipeId !== recipe?.id)
    )
      return row;
    const q = row.question!;
    const asked = askedOf(row);
    const { grams: g, kept } = optionWeight(row, o);
    const common = {
      previous: undefined,
      recipe: undefined,
      readyOff: undefined,
      question: {
        ...q,
        chosen: option,
        late: q.late ?? row.recipe?.id,
        asked: { name: asked.name, grams: asked.grams, micros: asked.micros },
      },
    };
    marks[row.id] = changedMark(row);
    if (isSaved(o)) {
      const portion = portionOf(g, recipe, dish);
      // «was 480 kcal», not the old name: the «recipe» badge already tells what it is (OCT-352 3.2).
      marks[row.id] = { ...changedMark(row), name: portion.original.name };
      const next = {
        ...row,
        ...common,
        ...portion,
        ...(g !== row.shown && { grams: inRange(g) ? g : null, shown: g }),
        source: 'recipe' as const,
        drinkId: undefined,
        edible: undefined,
        // As «Use the recipe»: a weight edit recalculates from the recipe.
        fixed: [],
      };
      return dish ? next : link(next);
    }
    const { name, grams, kcal, proteinG, fatG, carbsG } = o;
    const e = o.edible;
    const same = nameKey(name) === nameKey(row.original.name);
    // The same food at another weight keeps the estimate, another food has only its own fiber (ADR-0074 §5).
    const estimate =
      asked.grams > 0 &&
      (option === q.guess || nameKey(name) === nameKey(asked.name))
        ? scaleMicros(asked.micros, (v) => (v * grams) / asked.grams)
        : undefined;
    return {
      ...row,
      ...common,
      original: {
        name,
        grams,
        kcal,
        proteinG,
        fatG,
        carbsG,
        ...microsOf(o.fiberG, estimate),
        ...unitOf(row.original.unit),
        // Another dish: its picture follows the new name (as a rename in the sheet).
        ...(same &&
          row.original.illustration && {
            illustration: row.original.illustration,
          }),
      },
      source: 'ai' as const,
      recipeId: undefined,
      readyDishId: undefined,
      // An answer about the volume alone keeps the link; next to an own drink it means «from the photo».
      drinkId:
        o.drinkId ??
        (same && !q.options.some((x) => x.drinkId) ? row.drinkId : undefined),
      // Another product: the gross weight was about the old one.
      edible: e
        ? { ...e, chosen: true as const }
        : same
          ? row.edible
          : undefined,
      grams: kept || inRange(g) ? g : null,
      shown: g,
      byDish: kept ? row.byDish : undefined,
      byHand: e ? undefined : row.byHand,
      fixed: ALL,
    };
  });
  return {
    ...result(rows, next, marks, []),
    byOwn: next.some((r) => marks[r.id] && r.drinkId !== undefined),
  };
}

/** A question as shown: `at` maps a shown option back to its index in `row.question`. */
export type ShownQuestion = {
  text: string;
  options: {
    label: string;
    /** With `pot`: what that dish was cooked by, if the user sees it. */
    recipe?: KnownRecipe;
    /** A dish from cooked (ADR-0096 §7). */
    pot?: ReadyLeft;
    /** The user's own drink, or the photo's guess named like one or like another option (ADR-0062 §3). */
    drink?: 'own' | 'photo';
    /** Of such an option: the volume it logs; none on the guess while the user's own one stays. */
    ml?: number;
  }[];
  at: number[];
  guess: number;
  chosen?: number;
  /** Asked by the app, not the AI. */
  app?: boolean;
};

/**
 * The options left to show: a recipe or a cooked dish has to be in the local copy, `recipes` being
 * the user's own and those opened by others (E-2.b, ADR-0096 §7). An own recipe goes when «Your
 * recipe» already offers it (AC-2.6). Fewer than two left, or the guess gone: no question. The tapped one stays, so the answer can still be seen and switched.
 */
export function shownQuestion(
  row: Row,
  recipes: readonly KnownRecipe[],
  pots: readonly ReadyLeft[] = [],
): ShownQuestion | null {
  const q = row.question;
  const shown = q && shownOptions(q, recipes, pots, row.recipe?.id);
  if (!shown) return null;
  const own = q.options.filter((o) => o.drinkId !== undefined);
  return {
    text: q.text,
    ...shown,
    options: shown.options.map((option, i) => {
      const o = q.options[shown.at[i]!]!;
      const isOwn = o.drinkId !== undefined;
      if (!isOwn && !(i === shown.guess && findOwnDrink(o.name, own)))
        return option;
      const { grams, kept } = optionWeight(row, o);
      return {
        // The whole name: `label` is cut and tells the two apart for older apps.
        label: o.name,
        drink: isOwn ? ('own' as const) : ('photo' as const),
        ...((isOwn || !kept) && { ml: grams }),
      };
    }),
    ...(q.app && { app: true }),
  };
}

/** The same rule for a question about a whole dish, whose text is ours. */
export function shownOptions(
  q: {
    options: {
      label: string;
      name: string;
      recipeId?: number;
      readyDishId?: number;
    }[];
    guess: number;
    chosen?: number;
    late?: number;
  },
  recipes: readonly KnownRecipe[],
  pots: readonly ReadyLeft[],
  offered?: number,
): Omit<ShownQuestion, 'text'> | null {
  const at: number[] = [];
  const options: ShownQuestion['options'] = [];
  const isLate = (i: number) =>
    q.late !== undefined && q.options[i]!.recipeId === q.late;
  const order = q.options
    .map((_, i) => i)
    .sort((a, b) => Number(isLate(a)) - Number(isLate(b)));
  order.forEach((i) => {
    const o = q.options[i]!;
    const pot =
      o.readyDishId === undefined
        ? undefined
        : pots.find((p) => p.dish.id === o.readyDishId && p.leftG > 0);
    const recipeId = pot ? pot.dish.recipeId : o.recipeId;
    const recipe = recipeId
      ? recipes.find((r) => r.id === recipeId)
      : undefined;
    const hidden =
      o.readyDishId !== undefined
        ? !pot
        : o.recipeId !== undefined && (!recipe || o.recipeId === offered);
    if (hidden && i !== q.chosen) return;
    at.push(i);
    // The local name: the same as the badge and after a rename.
    options.push(
      pot
        ? { label: pot.dish.name, recipe, pot }
        : recipe
          ? { label: recipe.name, recipe }
          : // The tapped one, already gone: its whole name, as on the row.
            { label: hidden ? o.name : o.label },
    );
  });
  const guess = at.indexOf(q.guess);
  if (at.length < 2 || guess < 0) return null;
  const photo = options[guess]!;
  // Two of the same name: the photo's says so.
  if (
    options.some(
      (o, i) => i !== guess && nameKey(o.label) === nameKey(photo.label),
    )
  )
    photo.drink = 'photo';
  const chosen = q.chosen === undefined ? undefined : at.indexOf(q.chosen);
  return { options, at, guess, chosen };
}

// `ref` belongs to the request only.
const aiRow = ({
  name,
  grams,
  kcal,
  proteinG,
  fatG,
  carbsG,
  confidence,
  unit,
  edible,
  drink,
  alcohol,
  mayContain,
  fiberG,
  micros,
}: RecognizedDish): Row => ({
  ...toRow({
    name,
    grams,
    kcal,
    proteinG,
    fatG,
    carbsG,
    confidence,
    ...aiGramsOf(grams),
    ...unitOf(unit),
    ...(mayContain && { mayContain }),
    ...microsOf(fiberG, micros),
  }),
  ...(edible && { edible }),
  ...(drink && { drink: true }),
  ...(drink && alcohol && { alcohol: true as const }),
});

/** The volume named in the note, by what the model answered: a number that means it in ml, l or fl oz. */
function saidMl(text: string, ml: number): number | undefined {
  const said = [...text.matchAll(/\d+(?:[.,]\d+)?/g)].map(([n]) =>
    Number(n.replace(',', '.')),
  );
  return (
    said
      .flatMap((n) => [n, round1(n * 1000)])
      .find((n) => Math.abs(n - ml) < 0.5) ??
    // The model may take an ounce for 30 ml.
    said.map(flOzToMl).find((n) => Math.abs(n - ml) <= ml * 0.02)
  );
}

/** A row the note named as the user's own drink: its numbers at `ml` (ADR-0062 §3a). */
const ownDrinkRow = (
  row: Row,
  { id, name, kcal, proteinG, fatG, carbsG }: Drink,
  ml: number,
  byHand: boolean,
): Row => ({
  ...toRow({
    ...scaleItem({ name, grams: 100, kcal, proteinG, fatG, carbsG }, ml),
    unit: 'ml',
    ...(row.original.illustration && {
      illustration: row.original.illustration,
    }),
    ...(row.original.mayContain && { mayContain: row.original.mayContain }),
  }),
  id: row.id,
  fixed: ALL,
  drink: true,
  drinkId: id,
  ...(row.alcohol && { alcohol: true as const }),
  ...(byHand && { byHand: true as const }),
  ...(row.partOf && { partOf: row.partOf, dishNamed: row.dishNamed }),
  ...(row.whole && { whole: row.whole }),
});

/**
 * «Refine»: the answer is the whole new list; `ref` points at the dish it replaces. An unknown
 * or repeated `ref` makes a new dish; a dish nobody points at is removed (ADR-0020 §3).
 * A dish the note `text` names as one of the `own` drinks becomes that drink (ADR-0062 §3a).
 */
export function applyRefine(
  rows: Row[],
  dishes: RecognizedDish[],
  questions?: AiQuestion[],
  wholeQuestions?: WholeQuestion[],
  text = '',
  own: readonly Drink[] = [],
): Applied {
  // `ref` indexes what was sent; quick dishes were not, and stay as they are.
  const sent = rows.filter(forAi);
  const used = new Set<number>();
  const marks: Applied['marks'] = {};
  /** By index in the answer: the rows its dishes replace. */
  const olds: (Row | undefined)[] = [];
  const next = dishes.map((dish, i) => {
    const at = dish.ref ? Number(/^d(\d+)$/.exec(dish.ref)?.[1]) - 1 : -1;
    const old = sent[at];
    if (!old || used.has(at)) {
      const row = regroup(aiRow(dish), dish, rows);
      marks[row.id] = { kind: 'new' };
      return row;
    }
    used.add(at);
    olds[i] = old;
    const changes = changesOf(old, dish);
    if (!changes.name && !changes.grams && !changes.nutrients) {
      // The mark comes from the new answer even on an unchanged dish; none there, none here.
      const row = regroup(unasked(old), dish, rows, old);
      if (row.source !== 'ai') return row;
      const { original, shown } = row;
      // Fiber only where there is none; the answer is for the shown weight, `original` for its own.
      const fiber =
        original.micros?.fiberG === undefined && shown > 0
          ? scaleMicros(
              microsOf(dish.fiberG).micros,
              (v) => (v * original.grams) / shown,
            )
          : undefined;
      if (
        !fiber &&
        JSON.stringify(original.mayContain) === JSON.stringify(dish.mayContain)
      )
        return row;
      return {
        ...row,
        original: {
          ...original,
          mayContain: dish.mayContain,
          ...(fiber && { micros: { ...fiber, ...original.micros } }),
        },
      };
    }
    // Changed: an AI dish now; what the user set and the AI left alone stays theirs.
    const row = regroup(aiRow(dish), dish, rows, old);
    row.fixed = fixedOf(old).filter((f) => !changes[f]);
    if (!changes.name && old.original.illustration)
      row.original.illustration = old.original.illustration;
    if (!changes.name && old.drinkId) row.drinkId = old.drinkId;
    if (!changes.grams && old.byHand) row.byHand = true;
    // Refine does not send the flag: the dish stays what it was, the user's switch included.
    if (old.drink !== undefined) row.drink = old.drink;
    if (!dish.drink && old.alcohol) row.alcohol = true;
    marks[row.id] = changedMark(old);
    return row;
  });
  // The user named the dish: its name is theirs, so it is not asked about again (ADR-0062 §4).
  dishes.forEach((dish, i) => {
    const row = next[i]!;
    if (dish.named && row.source === 'ai')
      next[i] = { ...row, fixed: withFixed(row.fixed, 'name') };
  });
  let byOwn = false;
  const named = withWholes(withQuestions(next, questions), wholeQuestions).map(
    (row, i) => {
      const dish = dishes[i]!;
      const drink =
        dish.named && row.drink ? findOwnDrink(dish.name, own) : undefined;
      if (!drink) return row;
      const old = olds[i];
      // Left as it was: numbers typed by hand and a package's exact ones stay.
      if (!marks[row.id] && row.drinkId === drink.id)
        return { ...row, question: undefined };
      if (
        !marks[row.id] &&
        (row.original.barcode ||
          row.source === 'barcode' ||
          row.source === 'label')
      )
        return row;
      // The note is the latest word on the volume, then the hand.
      const set =
        saidMl(text, dish.grams) ?? (old?.byHand ? old.shown : undefined);
      const mine = ownDrinkRow(
        row,
        drink,
        set ?? drink.defaultMl ?? round1(dish.grams),
        set !== undefined,
      );
      if (old) {
        // The model's other volume is gone: what counts is the row the user gets, in the whole
        // numbers of the screen (an option's 90 kcal are 90.08 of the drink itself).
        const was = valuesOf(old);
        const now = valuesOf(mine);
        if (
          now.name !== was.name ||
          now.grams !== was.grams ||
          NUTRIENTS.some((k) => Math.round(now[k]) !== Math.round(was[k]))
        )
          marks[row.id] = changedMark(old);
        else delete marks[row.id];
      }
      if (marks[row.id] || old?.drinkId !== drink.id) byOwn = true;
      return mine;
    },
  );
  const dishMarks = dishChanges(rows, named, olds, marks);
  return {
    ...result(
      rows,
      [...named, ...rows.filter((r) => !forAi(r))],
      marks,
      sent.filter((_, i) => !used.has(i)),
    ),
    dishMarks,
    byOwn,
  };
}

/**
 * «Recognize again»: every AI dish goes, edited or not (AC-1.5); manual and «Same as last
 * time» ones stay. Marks pair old and new AI dishes by `nameKey` (ADR-0020 §3).
 */
export function applyAgain(
  rows: Row[],
  dishes: RecognizedDish[],
  questions?: AiQuestion[],
  wholeQuestions?: WholeQuestion[],
): Applied {
  const kept = rows.filter(keptOnAgain).map(unasked);
  const oldAi = rows.filter((r) => !keptOnAgain(r));
  const marks: Applied['marks'] = {};
  const next = dishes.map((dish) => {
    const row = regroup(aiRow(dish), dish);
    const at = oldAi.findIndex(
      (r) => nameKey(r.original.name) === nameKey(dish.name),
    );
    const old = oldAi[at];
    if (!old) marks[row.id] = { kind: 'new' };
    else {
      oldAi.splice(at, 1);
      const changes = changesOf(old, dish);
      if (changes.grams || changes.nutrients) marks[row.id] = changedMark(old);
    }
    return row;
  });
  return result(
    rows,
    [...kept, ...withWholes(withQuestions(next, questions), wholeQuestions)],
    marks,
    oldAi,
  );
}
