import { z } from 'zod';
import { microsSchema, type Micros } from '../micros/micros.js';

/** Household portions of a built-in food; the client labels them from i18n (ADR-0042 §2). */
export const PORTION_KINDS = [
  'piece',
  'slice',
  'cup',
  'glass',
  'tbsp',
  'tsp',
  'serving',
] as const;
export type PortionKind = (typeof PORTION_KINDS)[number];

const macro = z.number().min(0).max(100);

/** One item of apps/server/data/foods.json; values per 100 g or 100 ml (ADR-0042 §2). */
export const foodSchema = z.strictObject({
  id: z.string().regex(/^usda:\d+$/),
  names: z.strictObject({
    en: z.string().trim().min(1),
    ru: z.string().trim().min(1),
  }),
  kcal: z.number().min(0).max(900),
  protein: macro,
  fat: macro,
  carbs: macro,
  per: z.enum(['g', 'ml']),
  portions: z.array(
    z.strictObject({ kind: z.enum(PORTION_KINDS), g: z.number().positive() }),
  ),
  // Per 100 like the rest; a missing key is "no data" (ADR-0053 §3).
  micros: microsSchema.optional(),
});
export type Food = z.infer<typeof foodSchema>;

/** The whole file; its order is the frequency rank. */
export const foodsFileSchema = z.array(foodSchema).superRefine((foods, ctx) => {
  const seen = new Set<string>();
  for (const [i, f] of foods.entries()) {
    if (seen.has(f.id))
      ctx.addIssue({
        code: 'custom',
        path: [i, 'id'],
        message: 'duplicate id',
      });
    seen.add(f.id);
  }
});

/** How far a matched food's kcal per 100 may be from the model's estimate, as a share of the food's, to be applied on its own (ADR-0056 §3). */
export const BASE_MAX_DIFF = 0.4;

/** A search result: the name in the user's language, `last` = grams/ml logged last time (ADR-0042 §4). */
export interface FoodHit {
  id: string;
  name: string;
  kcal100: number;
  protein100: number;
  fat100: number;
  carbs100: number;
  per: 'g' | 'ml';
  portions: Food['portions'];
  micros100?: Micros;
  last: number | null;
}

export interface FoodSearchResponse {
  foods: FoodHit[];
  more: boolean;
  /** Some found food, on any page, is what was typed and not only like it (OCT-1391). None: an older server. */
  exact?: boolean;
}

/** Search form of a text: no diacritics (ё → е), lower case, anything but letters and digits → one space. */
export const searchKey = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

// Longer combinations first: the regex alternation tries them in this order.
const TRANSLIT: [string, string][] = [
  ['shch', 'щ'],
  ['sch', 'щ'],
  ['zh', 'ж'],
  ['kh', 'х'],
  ['ts', 'ц'],
  ['ch', 'ч'],
  ['sh', 'ш'],
  ['yu', 'ю'],
  ['ya', 'я'],
  ['yo', 'ё'],
  ['ye', 'е'],
  ['a', 'а'],
  ['b', 'б'],
  ['v', 'в'],
  ['g', 'г'],
  ['d', 'д'],
  ['e', 'е'],
  ['z', 'з'],
  ['i', 'и'],
  ['j', 'й'],
  ['k', 'к'],
  ['l', 'л'],
  ['m', 'м'],
  ['n', 'н'],
  ['o', 'о'],
  ['p', 'п'],
  ['r', 'р'],
  ['s', 'с'],
  ['t', 'т'],
  ['u', 'у'],
  ['f', 'ф'],
  ['h', 'х'],
  ['c', 'к'],
  ['y', 'ы'],
  ['w', 'в'],
  ['x', 'кс'],
  ['q', 'к'],
];
const TRANSLIT_RE = new RegExp(TRANSLIT.map(([l]) => l).join('|'), 'g');
const TRANSLIT_MAP = new Map(TRANSLIT);

/** Latin → Cyrillic for a Russian word typed in Latin ("tvorog" → "творог"); other characters stay. */
export const translit = (text: string) =>
  text.toLowerCase().replace(TRANSLIT_RE, (l) => TRANSLIT_MAP.get(l)!);
