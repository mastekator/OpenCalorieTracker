import { z } from 'zod';
import type { Diet } from './schemas.js';

/** Category keys the model may put in `mayContain` (ADR-0049 §1); the client translates them. */
export const MAY_CONTAIN_KEYS = [
  'meat',
  'fish',
  'seafood',
  'dairy',
  'eggs',
  'gluten',
  'lactose',
  'pork',
  'alcohol',
] as const;
export type MayContainKey = (typeof MAY_CONTAIN_KEYS)[number];

export const MAY_CONTAIN_MAX = 5;
export const MAY_CONTAIN_ITEM_MAX = 40;

/** A dish's mark as the server returns it: checked items and whether it reads as an allergy. */
export const mayContainSchema = z.object({
  items: z
    .array(z.string().min(1).max(MAY_CONTAIN_ITEM_MAX))
    .max(MAY_CONTAIN_MAX),
  allergy: z.boolean(),
});
export type MayContain = z.infer<typeof mayContainSchema>;

const TYPE_KEYS: Record<Diet['type'], MayContainKey[]> = {
  none: [],
  pescatarian: ['meat'],
  vegetarian: ['meat', 'fish', 'seafood'],
  vegan: ['meat', 'fish', 'seafood', 'dairy', 'eggs'],
};
const AVOID_KEYS: Record<Diet['avoid'][number], MayContainKey[]> = {
  lactose_free: ['lactose'],
  gluten_free: ['gluten'],
  halal: ['pork', 'alcohol'],
  kosher: ['pork', 'seafood'],
};

/** The keys the user's restrictions allow in a mark, in `MAY_CONTAIN_KEYS` order. */
export function dietKeys(diet: Diet): MayContainKey[] {
  const keys = new Set([
    ...TYPE_KEYS[diet.type],
    ...diet.avoid.flatMap((a) => AVOID_KEYS[a]),
  ]);
  return MAY_CONTAIN_KEYS.filter((k) => keys.has(k));
}

/** A `custom` text that is medical: its own items get the allergy wording (ADR-0049 §2). */
export const ALLERGY_RE =
  /аллерг|непереносим|целиак|allerg|intoleran|celiac|coeliac/i;

/**
 * The model's `mayContain` narrowed to the user's restrictions (ADR-0049 §2): allowed keys and
 * verbatim pieces of `custom` (3+ chars, from a word start), no repeats, at most 5. Anything else, or nothing left, gives undefined.
 */
export function sanitizeMayContain(
  raw: unknown,
  diet: Diet,
): MayContain | undefined {
  if (!Array.isArray(raw)) return undefined;
  const keys: string[] = dietKeys(diet);
  const custom = diet.custom?.toLowerCase();
  const items: string[] = [];
  const seen = new Set<string>();
  let allergy = false;
  for (const v of raw) {
    if (typeof v !== 'string') continue;
    const s = v.trim();
    const low = s.toLowerCase();
    if (!s || seen.has(low)) continue;
    if (keys.includes(low)) {
      if (low === 'gluten' || low === 'lactose') allergy = true;
    } else if (
      custom &&
      s.length >= 3 &&
      s.length <= MAY_CONTAIN_ITEM_MAX &&
      // from a word start, so fragments like "на" fail but "гриб" in "грибы" passes
      new RegExp(
        `(^|\\P{L})${low.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`,
        'u',
      ).test(custom)
    ) {
      if (ALLERGY_RE.test(custom)) allergy = true;
    } else continue;
    seen.add(low);
    items.push(keys.includes(low) ? low : s);
    if (items.length === MAY_CONTAIN_MAX) break;
  }
  return items.length ? { items, allergy } : undefined;
}
