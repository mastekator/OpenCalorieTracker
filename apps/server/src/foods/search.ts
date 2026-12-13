import { readFileSync } from 'node:fs';
import {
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

/** Sort key of a name against query words (lower is better), or null when some query word is missing. */
function nameScore(query: string[], words: string[]): number | null {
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

export interface FoodMatch {
  food: Food;
  name: string;
}

/**
 * Every food whose name (either language, or the query in Cyrillic transliteration) holds all query words,
 * in the order of ADR-0042 §3: exact starts → first word matched → shorter name → rank.
 * shortcut: a full scan sized for ≤ 10 000 foods; move to FTS5 trigram beyond that.
 */
export function searchFoods(
  index: IndexedFood[],
  key: string,
  locale: Locale,
): FoodMatch[] {
  const queries = [key.split(' ')];
  if (/[a-z]/.test(key)) queries.push(searchKey(translit(key)).split(' '));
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
    .sort(
      (a, b) =>
        a.score - b.score || a.name.length - b.name.length || a.rank - b.rank,
    )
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
    const entry = stateAndWords(f.names.en);
    if (!entry || entry.state !== state) continue;
    if (!wanted.every((w) => entry.rest.includes(w))) continue;
    // Another product that only shares a word: "beef" is not "Beef liver" (ADR-0056 §2, version 3).
    const head = headWord(f.names.en);
    if (head && !wanted.includes(head) && !FORM_WORDS.has(head)) continue;
    const first = f.names.en.split(',')[0]!;
    const named = (w: string) => wanted.includes(w);
    if (wordsOf(first).some((w) => QUALIFIERS.has(w) && !named(w))) continue;
    if (withWords(first).some((w) => !named(w))) continue;
    const extra = entry.rest.filter((w) => !named(w)).length;
    if (extra < bestExtra) [best, bestExtra] = [[f], extra];
    else if (extra === bestExtra) best.push(f);
  }
  const first = best[0];
  if (!first || best.some((f) => f.kcal !== first.kcal)) return null;
  return first;
}

// Read once per process: every createApp in tests shares the parsed file.
let loaded: IndexedFood[] | undefined;
export const foodIndex = () => (loaded ??= loadFoods());
