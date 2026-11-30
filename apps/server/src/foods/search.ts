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
