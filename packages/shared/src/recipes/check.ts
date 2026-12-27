import { z } from 'zod';
import { nameKey } from '../meals.js';
import {
  ALLERGY_RE,
  dietKeys,
  MAY_CONTAIN_ITEM_MAX,
  MAY_CONTAIN_KEYS,
  MAY_CONTAIN_MAX,
  type MayContain,
} from '../norm/may-contain.js';
import type { Diet } from '../norm/schemas.js';

/** One ingredient of a check: a mark, "unclear by its name", or neither when nothing was found. */
export interface RecipeCheckItem {
  name: string;
  mark?: MayContain;
  unclear?: true;
}

/** A recipe checked against the user's diet, with the names and the diet it was checked for (ADR-0078 §1). */
export interface RecipeCheck {
  recipeId: number;
  /** Whose recipe it is, by the user's own link as in `Person`; absent on their own recipes. */
  personId?: number;
  diet: Diet;
  items: RecipeCheckItem[];
  checkedAt: string;
}

/** The model's answer. No length bounds: Gemini rejects them, and one odd row must not fail the rest. */
export const recipeCheckModelSchema = z.object({
  items: z.array(
    z.object({
      index: z.number(),
      /** Category keys from "allowed". */
      keys: z.array(z.string()),
      /** Foods from the user's own text, in dictionary form. */
      custom: z.array(z.string()),
      unclear: z.boolean(),
    }),
  ),
});
type ModelRow = z.infer<typeof recipeCheckModelSchema>['items'][number];

/** Ingredient names without repeats, the first spelling of each. */
export const checkedNames = (ingredients: { name: string }[]) =>
  ingredients
    .map((i) => i.name)
    .filter(
      (name, at, all) =>
        all.findIndex((x) => nameKey(x) === nameKey(name)) === at,
    );

export type RecipeCheckState = 'fresh' | 'recipe_changed' | 'diet_changed';

/** Whether a check still holds: compares names and diet, so nothing has to reset it (ADR-0078 §2). */
export function recipeCheckState(
  check: Pick<RecipeCheck, 'items' | 'diet'>,
  ingredients: { name: string }[],
  diet: Diet,
): RecipeCheckState {
  const names = (list: { name: string }[]) =>
    JSON.stringify([...new Set(list.map((i) => nameKey(i.name)))].sort());
  if (names(check.items) !== names(ingredients)) return 'recipe_changed';
  const key = (d: Diet) =>
    JSON.stringify([d.type, [...d.avoid].sort(), d.custom]);
  return key(check.diet) === key(diet) ? 'fresh' : 'diet_changed';
}

// Say nothing about the food, so they never make a match: negations, prepositions, conjunctions.
const STOP_WORDS = new Set(
  (
    'без не нет ни в во на с со от к ко из у о об по для до и или а но ' +
    'no not non without free of in on to with from for at by and or but the a an'
  ).split(' '),
);

/** Words worth comparing, as written; "allergy" and the like name no food. */
const foodWords = (text: string) =>
  text
    .normalize('NFC')
    .split(/[^\p{L}\p{N}\p{M}]+/u)
    .filter(
      (w) => w && !STOP_WORDS.has(w.toLowerCase()) && !ALLERGY_RE.test(w),
    );

/** Two forms of one word by their common start: "орехи" and "орехов" (ADR-0078 §4). */
function sameWord(a: string, b: string) {
  const [x, y] = [a, b].map((w) => w.toLowerCase().replaceAll('ё', 'е'));
  if (x === y) return true;
  const short = Math.min(x!.length, y!.length);
  if (short < 3) return false;
  let common = 0;
  while (common < short && x![common] === y![common]) common++;
  return common >= (short === 3 ? 2 : Math.max(3, short - 2));
}

// First, so the limit of reasons never cuts them off.
const FIRST_KEYS = ['gluten', 'lactose'];

/** What one answer says about an ingredient. Anything we had to drop turns into "unclear", never into "nothing found". */
function judge(row: ModelRow | undefined, diet: Diet) {
  if (!row) return { unclear: true as const };
  const allowed = dietKeys(diet);
  const own = foodWords(diet.custom ?? '');
  const keys = new Set<string>();
  const custom = new Map<string, string>();
  let { unclear } = row;
  const words = [...row.custom];
  for (const raw of row.keys) {
    const key = MAY_CONTAIN_KEYS.find((k) => k === raw.trim().toLowerCase());
    if (!key) words.push(raw);
    else if (allowed.includes(key)) keys.add(key);
    // It may be the category of a food in the user's own text ("no fish" and `fish`).
    else if (diet.custom) unclear = true;
  }
  for (const raw of words) {
    if (!raw.trim()) continue;
    const text = foodWords(raw)
      .filter((w) => own.some((o) => sameWord(w, o)))
      .join(' ')
      .slice(0, MAY_CONTAIN_ITEM_MAX)
      .trim();
    if (!text) unclear = true;
    else if (!custom.has(text.toLowerCase()))
      custom.set(text.toLowerCase(), text);
  }
  const items = [
    ...FIRST_KEYS.filter((k) => keys.has(k)),
    ...custom.values(),
    ...allowed.filter((k) => keys.has(k) && !FIRST_KEYS.includes(k)),
  ].slice(0, MAY_CONTAIN_MAX);
  if (!items.length) return unclear ? { unclear: true as const } : {};
  const allergy =
    FIRST_KEYS.some((k) => keys.has(k)) ||
    (custom.size > 0 && ALLERGY_RE.test(diet.custom ?? ''));
  return { mark: { items, allergy } };
}

/**
 * The model's rows checked against the names it was asked about and the user's diet (ADR-0078 §4);
 * null when no row is usable. A repeated or unknown index is dropped.
 */
export function recipeCheckItems(
  rows: ModelRow[],
  names: string[],
  diet: Diet,
): RecipeCheckItem[] | null {
  const byIndex = new Map<number, ModelRow>();
  for (const r of rows)
    if (names[r.index] !== undefined && !byIndex.has(r.index))
      byIndex.set(r.index, r);
  if (!byIndex.size) return null;
  return names.map((name, i) => ({ name, ...judge(byIndex.get(i), diet) }));
}
