import { readFileSync } from 'node:fs';
import {
  BASE_MAX_DIFF,
  foodsFileSchema,
  searchKey,
  translit,
  type Food,
  type Locale,
} from '@oct/shared';

/** apps/server/data/foods.json: same depth from src/ and dist/, copied into the image (ADR-0042 §2). */
export const FOODS_FILE = new URL('../../data/foods.json', import.meta.url);

/** A food with the search words of both names; `rank` is its place in the file. */
export interface IndexedFood {
  food: Food;
  rank: number;
  words: string[][];
}

export const indexFoods = (foods: Food[]): IndexedFood[] =>
  foods.map((food, rank) => ({
    food,
    rank,
    words: [food.names.en, food.names.ru].map((n) => searchKey(n).split(' ')),
  }));

/** Reads and validates the file; a missing or broken file stops the server at start. */
export function loadFoods(file: URL = FOODS_FILE): IndexedFood[] {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`Cannot read the food database ${file.pathname}`, {
      cause: err,
    });
  }
  const parsed = foodsFileSchema.safeParse(raw);
  if (!parsed.success)
    throw new Error(
      `Invalid food database ${file.pathname}: ${parsed.error.issues[0]?.message} at ${parsed.error.issues[0]?.path.join('.')}`,
    );
  return indexFoods(parsed.data);
}

/** One insertion, deletion, substitution or swap of neighbours turns a into b (or none). */
export function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length > b.length) return a.slice(i + 1) === b.slice(i);
  if (a.length < b.length) return a.slice(i) === b.slice(i + 1);
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] &&
      a[i + 1] === b[i] &&
      a.slice(i + 2) === b.slice(i + 2))
  );
}

const MIN_FUZZY = 5;

/** 0: q starts a name word; 1: one edit to a word or its start of about the same length; null: no match. */
function wordMatch(q: string, word: string): 0 | 1 | null {
  if (word.startsWith(q)) return 0;
  if (q.length < MIN_FUZZY || word.length < q.length - 1) return null;
  for (let len = q.length - 1; len <= q.length + 1; len++)
    if (withinOneEdit(q, word.slice(0, len))) return 1;
  return null;
}

/** Sort key of a name against query words (lower is better, -1: the whole name), or null when some query word is missing. */
export function nameScore(query: string[], words: string[]): number | null {
  if (query.length === words.length && query.every((q, i) => q === words[i]))
    return -1;
  let fuzzy = 0;
  let missingNumber = 0;
  for (const q of query) {
    let best: 0 | 1 | null = null;
    for (const w of words) {
      const m = wordMatch(q, w);
      if (m !== null && (best === null || m < best)) best = m;
      if (best === 0) break;
    }
    // A fat % the name does not state ("кефир 2,5%") ranks the food lower instead of hiding it.
    if (best === null && /^\d+$/.test(q)) missingNumber = 1;
    else if (best === null) return null;
    else fuzzy ||= best;
  }
  if (query.every((q) => /^\d+$/.test(q)) && missingNumber) return null;
  const firstWord = wordMatch(query[0]!, words[0]!) === null ? 1 : 0;
  return missingNumber * 4 + fuzzy * 2 + firstWord;
}

/**
 * What people say → the words of the database (ADR-0090). A row is either for a query that finds
 * nothing without it, or adds words to the query ("flour" → "wheat flour") and only puts the usual
 * food first: it finds nothing new. "eggs" is not "egg": that also starts "eggplant" and
 * "eggnog". A name is searched in one language, so "eggs" with a state needs its own English row.
 */
export const SPOKEN_NAMES: [string, string][] = [
  ['яйца', 'яйцо'],
  ['eggs', 'яйцо'],
  ['boiled eggs', 'egg whole boiled'],
  ['fried eggs', 'egg whole fried'],
  ['scrambled eggs', 'egg whole scrambled'],
  ['raw eggs', 'egg whole raw'],
  ['картошка', 'картофель'],
  ['морковка', 'морковь'],
  ['куриное филе', 'куриная грудка'],
  ['филе индейки', 'грудка индейки'],
  ['говяжий фарш', 'говядина фарш'],
  ['кабачки', 'кабачок'],
  ['редиска', 'редис'],
  ['сёмга', 'лосось'],
  ['геркулес', 'овсяные хлопья'],
  ['prawns', 'shrimp'],
  ['beef mince', 'ground beef'],
  ['chicken fillet', 'chicken breast'],
  ['flour', 'wheat flour'],
  ['rice', 'white rice'],
  ['bread', 'white bread'],
  ['corn', 'sweet corn'],
];
const SPOKEN = SPOKEN_NAMES.map((row) =>
  row.map((side) => searchKey(side).split(' ')),
) as [string[], string[]][];

/**
 * The query words, the same in Cyrillic when typed in Latin, and each of them with a spoken name
 * replaced by the database's.
 */
function queriesOf(key: string): string[][] {
  const typed = (
    /[a-z]/.test(key) ? [key, searchKey(translit(key))] : [key]
  ).map((k) => k.split(' '));
  const replaced = typed.flatMap((query) =>
    SPOKEN.filter(([said]) => said.every((w) => query.includes(w))).map(
      ([said, base]) => [...base, ...query.filter((w) => !said.includes(w))],
    ),
  );
  return [...typed, ...replaced];
}

/**
 * Every query word starts a word of the food's name in one language, or is one edit from a whole
 * word. "T-bone" is whole here, so "bones" is not a typo of its "bone" (OCT-1391).
 */
export function isExactMatch(food: Food, key: string): boolean {
  const queries = queriesOf(key);
  return [food.names.en, food.names.ru].some((name) => {
    const words = name.split(/\s+/).map(searchKey);
    return queries.some((query) =>
      query.every((q) =>
        words.some(
          (w) =>
            ` ${w}`.includes(` ${q}`) ||
            (q.length >= MIN_FUZZY && withinOneEdit(q, w)),
        ),
      ),
    );
  });
}

export interface FoodMatch {
  food: Food;
  name: string;
}

/**
 * Every food whose name (either language, or the query in Cyrillic transliteration) holds all query words,
 * in the order of ADR-0042 §3: the whole name → asked number in the name → no typos → first word
 * matched → rank (usual foods come first in the file).
 * shortcut: a full scan sized for ≤ 10 000 foods; move to FTS5 trigram beyond that.
 */
export function searchFoods(
  index: IndexedFood[],
  key: string,
  locale: Locale,
): FoodMatch[] {
  const queries = queriesOf(key);
  const found: { score: number; name: string; rank: number; food: Food }[] = [];
  for (const { food, rank, words } of index) {
    let score: number | null = null;
    for (const q of queries)
      for (const w of words) {
        const s = nameScore(q, w);
        if (s !== null && (score === null || s < score)) score = s;
      }
    if (score === null) continue;
    found.push({ score, name: food.names[locale], rank, food });
  }
  return found
    .sort((a, b) => a.score - b.score || a.rank - b.rank)
    .map(({ food, name }) => ({ food, name }));
}

/** The states the model may name (ADR-0056 §1) and the words of a food's name that mean each (§2). */
const STATE_WORDS: Record<string, string[]> = {
  raw: ['raw'],
  boiled: ['boiled', 'hard-boiled'],
  fried: ['fried', 'pan-fried', 'pan-broiled'],
  grilled: ['grilled', 'broiled'],
  baked: ['baked', 'roasted'],
  dried: ['dried'],
  dry: ['dry'],
};
const STATE_OF = new Map(
  Object.entries(STATE_WORDS).flatMap(([state, words]) =>
    words.map((w) => [w, state] as const),
  ),
);
/**
 * Form words (singular) that do not change the product: "Buckwheat groats" is buckwheat, "Cashew nuts"
 * are cashews. A name ending in one needs no head word in the model's `food`. Seeds, kernels, flour,
 * juice and oil are left out on purpose: they are other products.
 */
const FORM_WORDS = new Set(['groat', 'nut', 'melon', 'bean']);
/**
 * Category words (singular): a `food` made of these alone names no product ("fish, raw" is not
 * Gefilte fish, "salad, raw" is not Tuna salad).
 */
const CATEGORY_WORDS = new Set(
  'fish fruit vegetable sandwich soup salad wheat grain meat berry chili'.split(
    ' ',
  ),
);
/**
 * Words before the comma that make another product and must be named: "Ground pork", "Sour cream",
 * "Ice cream sandwich", "Almond milk", "Salt pork". After the comma they do not ("Cinnamon, ground").
 * "Atlantic", "sweet", "rolled", "green" keep the product and are not here.
 */
const QUALIFIERS = new Set(
  'ground sour ice almond soy coconut rice salt'.split(' '),
);
/** A tail that adds an ingredient must be named: "Spaghetti with meat sauce"; "with skin" need not. */
const WITH_TAIL = /\swith\s(.*)$/i;
const TAIL_KEEPS = new Set(['skin']);
/** "cooked" alone is boiled; next to a method ("cooked, roasted") the method wins. */
const COOKED = 'cooked';

/**
 * Processing words of the database's names outside the table: a food with one is not `raw` and is
 * never matched ("tuna, raw" must not become canned tuna). Words that keep the calories (frozen,
 * chopped, peeled, unsweetened) are not here.
 */
const PROCESSED = new Set(
  `canned stewed braised simmered smoked pickled microwaved sauteed toasted breaded coated
  caramel-coated browned pan-browned steamed poached scrambled blanched candied glazed creamed
  mashed refried scalloped stir-fried air-popped oil-popped puffed kippered corned dehydrated
  desiccated dried-frozen dry-roasted oven-roasted oven-heated heated parboiled sun-dried sulfured
  condensed evaporated powdered prepared home-prepared homemade sweetened whipped extruded drained
  instant concentrate rotisserie restaurant defatted diluted`.split(/\s+/),
);

/** Lower-case words, hyphenated ones whole. */
const wordsOf = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) ?? [];

/** English plural → singular, applied to both sides, so an odd result still compares equal. */
const singular = (w: string) =>
  w.length > 3 && w.endsWith('ies')
    ? `${w.slice(0, -3)}y`
    : /(ch|sh|ss|x|o)es$/.test(w)
      ? w.slice(0, -2)
      : /[^su]s$/.test(w) && w.length > 2
        ? w.slice(0, -1)
        : w;

/**
 * The head word of a database name: the last word of its part before the first comma ("Beef liver,
 * pan-fried" → liver, "Vinegar, red wine" → vinegar). Brackets, a tail after a preposition and
 * numbers do not count: "Pork leg (ham)" → leg, "Chicken thigh with skin" → thigh, "Ground beef
 * 80/20" → beef.
 */
export function headWord(name: string): string | undefined {
  const part = name
    .split(',')[0]!
    .replace(/\([^)]*\)?/g, ' ')
    .replace(/\s(with|in|on|from)\s.*$/i, '');
  const head = wordsOf(part).findLast((w) => !/^\d/.test(w));
  return head && singular(head);
}

/** Words of the "with …" tail of a name's first part, states, numbers and form words aside. */
function withWords(first: string) {
  const tail = WITH_TAIL.exec(first)?.[1] ?? '';
  return wordsOf(tail)
    .filter((w) => !STATE_OF.has(w) && w !== COOKED && !/^\d/.test(w))
    .map(singular)
    .filter((w) => !FORM_WORDS.has(w) && !TAIL_KEEPS.has(w));
}

/** The state of a database name and its other words, or null for a food that is never matched. */
function stateAndWords(name: string) {
  const states = new Set<string>();
  const rest: string[] = [];
  let cooked = false;
  for (const w of wordsOf(name)) {
    if (PROCESSED.has(w)) return null;
    const state = STATE_OF.get(w);
    if (state) states.add(state);
    else if (w === COOKED) cooked = true;
    else rest.push(singular(w));
  }
  if (states.size > 1) return null;
  const [state] = states;
  if (!state) return { state: cooked ? 'boiled' : 'raw', rest };
  // "dried, cooked" or "raw, cooked" says two things at once.
  if (cooked && ['raw', 'dried', 'dry'].includes(state)) return null;
  return { state, rest };
}

/**
 * The state of a food whose name is the wanted product, and its words that were not named;
 * null when a wanted word is missing or the name is another product.
 */
function namedEntry(f: Food, wanted: string[]) {
  const entry = stateAndWords(f.names.en);
  if (!entry || !wanted.every((w) => entry.rest.includes(w))) return null;
  const named = (w: string) => wanted.includes(w);
  // Another product that only shares a word: "beef" is not "Beef liver" (ADR-0056 §2, version 3).
  const head = headWord(f.names.en);
  if (head && !named(head) && !FORM_WORDS.has(head)) return null;
  const first = f.names.en.split(',')[0]!;
  if (wordsOf(first).some((w) => QUALIFIERS.has(w) && !named(w))) return null;
  if (withWords(first).some((w) => !named(w))) return null;
  return { state: entry.state, extra: entry.rest.filter((w) => !named(w)) };
}

/**
 * The built-in food the model's `food` ("buckwheat, boiled") names, or null (ADR-0056 §2). Strict on
 * purpose, unlike searchFoods: whole words of the English name only (case and plural aside), the same
 * state, the same unit, the name's head word among the words; the fewest other words wins, and equal candidates with different kcal are no match.
 * shortcut: re-splits every name on each call, fine for ≤ 10 000 foods and 20 dishes; precompute in indexFoods beyond that.
 */
export function matchFood(
  index: IndexedFood[],
  food: string,
  unit: 'g' | 'ml',
): Food | null {
  const comma = food.lastIndexOf(',');
  if (comma < 0) return null;
  const state = food
    .slice(comma + 1)
    .trim()
    .toLowerCase();
  const wanted = wordsOf(food.slice(0, comma)).map(singular);
  if (!(state in STATE_WORDS) || !wanted.length) return null;
  if (wanted.every((w) => CATEGORY_WORDS.has(w))) return null;
  let best: Food[] = [];
  let bestExtra = Infinity;
  for (const { food: f } of index) {
    if (f.per !== unit) continue;
    const entry = namedEntry(f, wanted);
    if (!entry || entry.state !== state) continue;
    const extra = entry.extra.length;
    if (extra < bestExtra) [best, bestExtra] = [[f], extra];
    else if (extra === bestExtra) best.push(f);
  }
  const first = best[0];
  if (!first || best.some((f) => f.kcal !== first.kcal)) return null;
  return first;
}

/** At most this many kcal per 100 g from the model still agrees with a 0 kcal food (salt, water). */
const ZERO_KCAL_MAX = 5;

/**
 * The model's kcal per 100 g agrees with the built-in food's (ADR-0063 §2): within `BASE_MAX_DIFF`,
 * or near 0 for a 0 kcal food.
 */
export function baseReliable(kcal100: number, foodKcal100: number) {
  if (!Number.isFinite(kcal100) || kcal100 < 0) return false;
  return foodKcal100 > 0
    ? Math.abs(kcal100 - foodKcal100) / foodKcal100 <= BASE_MAX_DIFF
    : kcal100 <= ZERO_KCAL_MAX;
}

/** Other names of the same product in the model's answer (ADR-0074 §2). */
const SYNONYMS: [RegExp, string][] = [
  [/\bbeetroot/gi, 'beet'],
  [/\b(?:chicken|hen)(?:['’]?s)?\s+(?=eggs?\b)/gi, ''],
  [/\bcow(?:['’]?s)?\s+(?=milk\b)/gi, ''],
];
/**
 * Words anywhere in a name that make a less common product: "milk" is cow's, "rice" is not wild rice,
 * "cheese" is not cream cheese.
 */
const MUST_NAME = new Set(
  'goat sheep buffalo quail duck goose wild glutinous cream'.split(' '),
);
/** A part, not the product: "Potatoes, baked, skin only" has 10 × the iron of a potato. */
const SKIN_ONLY = /\bskin only\b/i;
/** Fat words are not extra: "Milk, whole, 3.25% fat" and "Milk, nonfat" are told apart by kcal. */
const FAT_WORDS = new Set(['whole', 'fat', 'low-fat', 'nonfat', 'skim']);

/**
 * The built-in food for the micronutrients of a plain food on a photo (ADR-0074 §2), or null. The name
 * is checked as in matchFood, but the state and unit need not agree: the food's kcal per 100 must.
 * `matchFood` goes first, so the micros and the `base` hint point at one food when they can; then
 * the same state, the fewest extra words and the closest kcal win.
 */
export function matchIngredient(
  index: IndexedFood[],
  food: string,
  kcal100: number,
  unit: 'g' | 'ml',
): Food | null {
  const name = SYNONYMS.reduce((s, [re, to]) => s.replace(re, to), food);
  const asked = stateAndWords(name);
  if (!asked?.rest.length) return null;
  const wanted = asked.rest;
  if (wanted.every((w) => CATEGORY_WORDS.has(w))) return null;
  const fits = (f: Food) =>
    baseReliable(kcal100, f.kcal) &&
    !SKIN_ONLY.test(f.names.en) &&
    !wordsOf(f.names.en)
      .map(singular)
      .some((w) => MUST_NAME.has(w) && !wanted.includes(w));

  const strict = matchFood(index, name, unit);
  if (strict && fits(strict)) return strict;

  let best: { food: Food; key: number[] } | undefined;
  for (const { food: f } of index) {
    if (!fits(f)) continue;
    const entry = namedEntry(f, wanted);
    if (!entry) continue;
    const key = [
      entry.state === asked.state ? 0 : 1,
      entry.extra.filter((w) => !FAT_WORDS.has(w) && !/^\d+$/.test(w)).length,
      Math.abs(kcal100 - f.kcal),
    ];
    const diff = best && key.map((k, i) => k - best!.key[i]!).find((d) => d);
    if (!best || (diff ?? 0) < 0) best = { food: f, key };
  }
  return best?.food ?? null;
}

// Read once per process: every createApp in tests shares the parsed file.
let loaded: IndexedFood[] | undefined;
export const foodIndex = () => (loaded ??= loadFoods());
