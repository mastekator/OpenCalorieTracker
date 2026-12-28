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

/** A text about gluten; in `custom` it works like the "Gluten-free" item (ADR-0088 §1). */
const GLUTEN_RE = /gluten|глютен|целиак|celiac|coeliac/i;

/** The keys the user's restrictions allow in a mark, in `MAY_CONTAIN_KEYS` order. */
export function dietKeys(diet: Diet): MayContainKey[] {
  const keys = new Set([
    ...TYPE_KEYS[diet.type],
    ...diet.avoid.flatMap((a) => AVOID_KEYS[a]),
  ]);
  if (GLUTEN_RE.test(diet.custom ?? '')) keys.add('gluten');
  return MAY_CONTAIN_KEYS.filter((k) => keys.has(k));
}

/** A `custom` text that is medical: its own items get the allergy wording (ADR-0049 §2). */
export const ALLERGY_RE =
  /аллерг|непереносим|целиак|allerg|intoleran|celiac|coeliac/i;

// Say nothing about the food, so they never make a match: negations, prepositions, conjunctions.
const STOP_WORDS = new Set(
  (
    'без не нет ни в во на с со от к ко из у о об по для до и или а но болезнь ' +
    'no not non without free of in on to with from for at by and or but the a an disease'
  ).split(' '),
);

/** Words worth comparing, as written; "allergy" and the like name no food. */
export const foodWords = (text: string) =>
  text
    .normalize('NFC')
    .split(/[^\p{L}\p{N}\p{M}]+/u)
    .filter(
      (w) => w && !STOP_WORDS.has(w.toLowerCase()) && !ALLERGY_RE.test(w),
    );

/** The text names gluten and no other food: "no gluten", but not "nuts and gluten". */
export const onlyGluten = (text: string) =>
  GLUTEN_RE.test(text) && foodWords(text).every((w) => GLUTEN_RE.test(w));

/** What the server knows of a dish besides the model's mark. */
export interface NamedDish {
  name?: string;
  /** Its English name for the food database. */
  food?: string | null;
  /** The name of the whole dish this one is a part of. */
  whole?: string;
}

const END = '(?:а|я|ы|и|е|о|у|ю|ой|ей|ом|ем|ам|ям|ами|ями|ах|ях|ов|ев)?';
/** Dishes that are plainly made with gluten (ADR-0088 §2), whole words in every form; the rest is up to the model. */
const GLUTEN_FOOD = [
  // "печенью" is left out: it is also "with liver".
  '(?:pizza|pasta|lasagn[ae]|bread|toast|baguette|bagel|bun|\\p{L}*burger|dough|crust|noodle)s?',
  'spaghetti|macaroni|mac (?:and|&|n) cheese|penne|fettuccine|tagliatelle|linguine|fusilli|farfalle|ravioli',
  '(?:cake|cheesecake|cupcake|pie|cookie|biscuit|croissant|muffin|doughnut|donut|brownie|panettone)s?',
  'ciabatta|focaccia|sandwich(?:es)?|pastry|pastries|ramen|udon',
  `(?:пицц|паст|макарон|лазань|хлеб|батон|лаваш|тост|багет|булк|булочк|с[эе]ндвич|бутерброд|\\p{L}*бургер|тест|лапш|рамен|удон)${END}`,
  `(?:торт|тортик|пирог|пирожк|круассан|кекс|маффин|капкейк|чизкейк|пончик|выпечк|печеньк)${END}`,
  'спагетти|пенне|феттуч+ин[еи]|чиабатта|фокачча|булок|булочек|пирожок|пирожн\\p{L}+|брауни|панет+он[еи]',
  'печень(?:е|я|ем|ям|ями|ях)|печений',
].join('|');
const RICE_RU = '(?:рисов|стеклянн|крахмальн|фунчоз|ширатаки)\\p{L}*';
const NOODLE_RU = `(?:лапш|паст|макарон|спагетти)${END}`;
const PASTE_RU =
  '(?:томатн|шоколадн|арахисов|орехов|кунжутн|соев|креветочн|мисо|карри)\\p{L}*';
/** The same words where they mean no gluten; cut out first, so "rice noodles with bread" is still marked. */
const SAFE_FOOD = [
  '(?:rice|glass|cellophane|shirataki|konjac|mung bean)[ -]noodles?',
  'rice[ -](?:pasta|spaghetti|macaroni|penne|fusilli)',
  '(?:rice|fish|crab|potato)[ -]cakes?',
  `(?:${GLUTEN_FOOD}) (?:sauce|patty|patties)`,
  `(?:without|no|без) (?:an? )?(?:${GLUTEN_FOOD})`,
  `${RICE_RU} ${NOODLE_RU}|${NOODLE_RU} ${RICE_RU}`,
  `${PASTE_RU} паст${END}|паст${END} ${PASTE_RU}`,
  `(?:соус|котлет)${END} для (?:${GLUTEN_FOOD})`,
].join('|');
const words = (list: string, flags: string) =>
  new RegExp(`(?<!\\p{L})(?:${list})(?!\\p{L})`, flags);
const GLUTEN_FOOD_RE = words(GLUTEN_FOOD, 'u');
const SAFE_FOOD_RE = words(SAFE_FOOD, 'gu');
const GLUTEN_FREE_RE =
  /gluten[ -]?free|(?:without|no|free (?:of|from)) gluten|без глютена|безглютенов/;

/** Whether the names alone say the dish has gluten; "gluten-free" in any of them, the whole dish's too, says it has not. */
function namesGluten({ name, food, whole }: NamedDish) {
  const [own, all] = [
    [name, food],
    [name, food, whole],
  ].map((names) =>
    names
      .filter(Boolean)
      .join(' | ')
      .normalize('NFC')
      .toLowerCase()
      .replaceAll('ё', 'е')
      .replace(/\s+/g, ' ')
      .replace(/[‐‑]/g, '-'),
  );
  return (
    !GLUTEN_FREE_RE.test(all!) &&
    GLUTEN_FOOD_RE.test(own!.replace(SAFE_FOOD_RE, '|'))
  );
}

/**
 * The model's `mayContain` narrowed to the user's restrictions (ADR-0049 §2): allowed keys and
 * verbatim pieces of `custom` (3+ chars, from a word start), no repeats, at most 5. `gluten` goes first
 * and is added by the dish's names when the model missed it (ADR-0088 §2). Nothing left gives undefined.
 */
export function sanitizeMayContain(
  raw: unknown,
  diet: Diet,
  dish: NamedDish = {},
): MayContain | undefined {
  const keys: string[] = dietKeys(diet);
  const custom = diet.custom?.toLowerCase();
  // By lower case, so repeats fall together.
  const found = new Map<string, string>();
  for (const v of Array.isArray(raw) ? raw : []) {
    if (typeof v !== 'string') continue;
    const s = v.trim();
    const low = s.toLowerCase();
    if (keys.includes(low)) found.set(low, low);
    else if (
      custom &&
      s.length >= 3 &&
      s.length <= MAY_CONTAIN_ITEM_MAX &&
      // from a word start, so fragments like "на" fail but "гриб" in "грибы" passes
      new RegExp(
        `(^|\\P{L})${low.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`,
        'u',
      ).test(custom)
    ) {
      if (onlyGluten(s)) found.set('gluten', 'gluten');
      else if (!found.has(low)) found.set(low, s);
    }
  }
  const gluten =
    found.delete('gluten') || (keys.includes('gluten') && namesGluten(dish));
  const items = [...(gluten ? ['gluten'] : []), ...found.values()].slice(
    0,
    MAY_CONTAIN_MAX,
  );
  if (!items.length) return undefined;
  const allergy = items.some((i) =>
    keys.includes(i)
      ? i === 'gluten' || i === 'lactose'
      : ALLERGY_RE.test(custom ?? ''),
  );
  return { items, allergy };
}
