import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import {
  confidenceLevel,
  dietSchema,
  groupDishes,
  type AiTestMiss,
  type AiTestPhoto,
  type Recognition,
} from '@oct/shared';

/** apps/server/test-photos: same depth from src/ and dist/, copied into the image (ADR-0019). */
export const TEST_PHOTOS_DIR = new URL(
  '../../../test-photos/',
  import.meta.url,
);

const kcalPair = z
  .tuple([z.number().positive(), z.number().positive()])
  .refine(([a, b]) => a <= b, 'min above max');

/** One expected dish: any of `words` names it; the first one is its label (ADR-0033 §1). */
const expectedDishSchema = z.strictObject({
  words: z.array(z.string().trim().min(1)).min(1),
  count: z.number().int().positive().optional(),
  /** Items its «May contain» mark must have; `[]`: no mark at all (ADR-0049 §5). */
  mayContain: z.array(z.string().trim().min(1)).optional(),
});

const foodSchema = z
  .strictObject({
    file: z.string().min(1),
    level: z.enum(['exact', 'notExact']),
    dishes: z.array(expectedDishSchema).min(1),
    /** kcal of the portion in the photo; the range is computed (AC-9a). */
    ref: z.number().positive().optional(),
    /** Label kcal per 100 g, for a pack without a visible weight (AC-5a). */
    per100: kcalPair.optional(),
    /** The answer must ask at least one question, of any kind (ADR-0039 §6). */
    question: z.literal(true).optional(),
    /** true: a «What is it?» question with another dish named by `words`; false: none (ADR-0062 §5). */
    what: z.boolean().optional(),
    /** The user's restrictions passed to the recognition (ADR-0029 §5). */
    diet: dietSchema.optional(),
    /** One plain product: its deviation counts in the base summary (ADR-0056 §4). */
    simple: z.literal(true).optional(),
    /**
     * Dishes with parts the answer should have, each named by `words` with at least `min` parts; `[]`: none
     * (ADR-0084 §11). Only a check-model column, a photo never fails by it.
     */
    groups: z
      .array(
        z.strictObject({
          words: z.array(z.string().trim().min(1)).min(1),
          min: z.number().int().min(2),
        }),
      )
      .optional(),
    /** The built-in food the `base` hint should name, with `simple`. */
    food: z.string().startsWith('usda:').optional(),
    /** Edible grams of the portion, weighed: a check-model column only, a photo never fails by it. */
    grams: z.number().positive().optional(),
  })
  .refine((p) => (p.ref === undefined) !== (p.per100 === undefined), {
    message: 'exactly one of ref and per100',
  })
  .refine((p) => !p.simple || p.ref !== undefined, {
    message: 'simple needs ref',
  })
  .refine((p) => p.food === undefined || p.simple, {
    message: 'food needs simple',
  });

/** Raw products for a recipe, run through `?mode=ingredients` recognition (ADR-0040 §7). */
const ingredientsSchema = z.strictObject({
  file: z.string().min(1),
  mode: z.literal('ingredients'),
  /** Grams within ±20% for `exact` (scale, package), ±30% for `notExact` (an estimate). */
  level: z.enum(['exact', 'notExact']),
  items: z
    .array(
      z.strictObject({
        words: z.array(z.string().trim().min(1)).min(1),
        /** Edible grams of the product in the photo. */
        grams: z.number().positive(),
        /** A GTIN the answer must carry for this product, read or printed. */
        barcode: z.string().min(1).optional(),
      }),
    )
    .min(1),
});

const caseSchema = z.union([foodSchema, ingredientsSchema]);

const photoSchema = z.union([
  z.strictObject({ file: z.string().min(1), empty: z.literal(true) }),
  caseSchema,
]);

export const expectedFileSchema = z.strictObject({
  /** Bumped on any change of photos, words or ref (ADR-0033 §1). */
  set: z.number().int().positive(),
  photos: z.array(photoSchema).min(1),
  /** Cases waiting for a free photo: never run, moved to `photos` when one comes. */
  awaiting: z.array(caseSchema).optional(),
});

export type Expected = z.infer<typeof photoSchema>;
export type ExpectedIngredients = z.infer<typeof ingredientsSchema>;
type ExpectedMeal = Exclude<Expected, { empty: true } | ExpectedIngredients>;
export type ExpectedFile = z.infer<typeof expectedFileSchema>;

/** ±20% for countable items, ±30% for mixed dishes (AC-9a). */
export function kcalRange(e: ExpectedMeal) {
  if (e.per100)
    return [Math.round(e.per100[0] * 0.9), Math.round(e.per100[1] * 1.1)];
  const d = e.level === 'exact' ? 0.2 : 0.3;
  return [Math.round(e.ref! * (1 - d)), Math.round(e.ref! * (1 + d))];
}

/** Lower case without diacritics, for names and words alike. */
const norm = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A word matches from the start of a word of the name, with an optional plural ending:
 * «eggs» is egg, «eggplant» is not (E-2).
 */
const matches = (name: string, word: string) =>
  new RegExp(`(^|[^a-z0-9])${escape(norm(word))}(e?s)?($|[^a-z0-9])`).test(
    name,
  );

const NUMBER_WORDS = [
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
];

/** How many items one entry names: «3 eggs», «Eggs ×3», «three eggs» (E-3); otherwise 1. */
export function quantityOf(name: string) {
  const n = norm(name);
  // 1–2 digits not part of a weight or a decimal: «Egg 50 g» is one egg.
  const digits =
    /(?:^|[^0-9.,])(\d{1,2})(?![0-9.,]|\s*(?:g|gr|ml|kcal|oz|%)\b)/.exec(n);
  if (digits) return Math.max(1, Number(digits[1]));
  const word = new RegExp(
    `(^|[^a-z])(${NUMBER_WORDS.join('|')})($|[^a-z])`,
  ).exec(n);
  return word ? NUMBER_WORDS.indexOf(word[2]!) + 1 : 1;
}

export const totalKcal = (r: Recognition) =>
  Math.round(r.dishes.reduce((sum, d) => sum + d.kcal, 0));

/** Every reason the recognition misses the expectation, none when it matches (ADR-0033 §2). */
export function compare(
  expected: Exclude<Expected, ExpectedIngredients>,
  got: Recognition,
): AiTestMiss[] {
  if ('empty' in expected)
    return got.dishes.length === 0 ? [] : [{ code: 'empty' }];
  if (got.dishes.length === 0) return [{ code: 'nothing' }];

  // Each entry goes to the first expected dish it names, and to no other (E-5).
  const counts = expected.dishes.map(() => 0);
  const marks = expected.dishes.map(() => [] as string[]);
  const matched: Recognition['dishes'] = [];
  for (const d of got.dishes) {
    const name = norm(d.name);
    const i = expected.dishes.findIndex((e) =>
      e.words.some((w) => matches(name, w)),
    );
    if (i < 0) continue; // An extra dish fails nothing (AC-4).
    counts[i]! += quantityOf(d.name);
    marks[i]!.push(...(d.mayContain?.items ?? []));
    matched.push(d);
  }
  // A plate with its own name, «nasi campur», is no row now: its name counts when no row has the words.
  for (const { partOf, items } of groupDishes(got.dishes)) {
    if (!partOf) continue;
    const i = expected.dishes.findIndex((e) =>
      e.words.some((w) => matches(norm(partOf.name), w)),
    );
    if (i < 0 || counts[i]) continue;
    counts[i] = 1;
    marks[i]!.push(...items.flatMap((d) => d.mayContain?.items ?? []));
    matched.push(...items);
  }

  const misses: AiTestMiss[] = [];
  const label = (i: number) => expected.dishes[i]!.words[0]!;
  const missing = counts.flatMap((n, i) => (n ? [] : [label(i)]));
  if (missing.length) misses.push({ code: 'not_recognized', dishes: missing });
  expected.dishes.forEach(({ count }, i) => {
    const n = counts[i]!;
    if (count && n && n !== count)
      misses.push({ code: 'count', dish: label(i), expected: count, got: n });
  });

  expected.dishes.forEach(({ mayContain }, i) => {
    if (!mayContain || !counts[i]) return;
    const got = marks[i]!.map(norm);
    if (!mayContain.length) {
      if (got.length)
        misses.push({
          code: 'false_may_contain',
          dish: label(i),
          items: marks[i]!,
        });
      return;
    }
    // A key is copied as is; a piece of «custom» may come back longer, «аллергия на арахис».
    const lacking = mayContain.filter(
      (e) => !got.some((g) => g.includes(norm(e))),
    );
    if (lacking.length)
      misses.push({ code: 'may_contain', dish: label(i), items: lacking });
  });

  const [min, max] = kcalRange(expected);
  const inRange = (k: number) => k >= min! && k <= max!;
  const kcalOk = expected.per100
    ? // Density of every matched entry; one without grams can't be checked (E-7).
      matched.length > 0 &&
      matched.every((d) => d.grams > 0 && inRange((d.kcal / d.grams) * 100))
    : inRange(totalKcal(got));
  if (!kcalOk) misses.push({ code: 'kcal' });

  const exact = got.dishes.map(
    (d) => confidenceLevel(d.confidence) === 'exact',
  );
  if (expected.level === 'exact' && !exact.every(Boolean))
    misses.push({ code: 'exact' });
  if (expected.level === 'notExact' && exact.some(Boolean))
    misses.push({ code: 'approx' });
  if (
    expected.question &&
    !got.questions?.length &&
    !got.wholeQuestions?.length
  )
    misses.push({ code: 'no_question' });
  const whats = [
    ...(got.wholeQuestions ?? []).map((q) => ({
      ...q,
      about: got.dishes.find((d) => d.partOf?.id === q.partOfId)?.partOf?.name,
    })),
    ...(got.questions ?? [])
      .filter((q) => q.what)
      .map((q) => ({ ...q, about: got.dishes[q.dish]?.name })),
  ];
  if (expected.what === false && whats.length) misses.push({ code: 'what' });
  if (expected.what && !whats.some((q) => otherOption(expected, q)))
    misses.push({ code: 'no_what' });
  return misses;
}

const same = (a: string, b?: string) =>
  a.trim().toLowerCase() === b?.trim().toLowerCase();

/** An option named by the case's words that is not the guess itself (ADR-0062 §5). */
function otherOption(
  expected: ExpectedMeal,
  q: { guess: number; options: { name: string }[]; about?: string },
) {
  const guess = q.options[q.guess]?.name;
  return q.options.some(
    (o) =>
      !same(o.name, guess) &&
      !same(o.name, q.about) &&
      expected.dishes.some((e) =>
        e.words.some((w) => matches(norm(o.name), w)),
      ),
  );
}

/** A recognized raw product with every code the answer gave for it. */
export type GotIngredient = { name: string; grams: number; codes: string[] };

const gramsRange = (e: ExpectedIngredients, grams: number) => {
  const d = e.level === 'exact' ? 0.2 : 0.3;
  return [Math.round(grams * (1 - d)), Math.round(grams * (1 + d))] as const;
};

/** Every miss of a raw-products answer (ADR-0040 §7): names by words, grams by range, codes. */
export function compareIngredients(
  expected: ExpectedIngredients,
  got: GotIngredient[],
): AiTestMiss[] {
  if (got.length === 0) return [{ code: 'nothing' }];
  // Each row goes to the first expected product it names, like a meal's dish (E-5).
  const rows = expected.items.map(() => [] as GotIngredient[]);
  for (const g of got) {
    const name = norm(g.name);
    const i = expected.items.findIndex((e) =>
      e.words.some((w) => matches(name, w)),
    );
    if (i >= 0) rows[i]!.push(g);
  }
  const misses: AiTestMiss[] = [];
  const label = (i: number) => expected.items[i]!.words[0]!;
  const missing = rows.flatMap((r, i) => (r.length ? [] : [label(i)]));
  if (missing.length) misses.push({ code: 'not_recognized', dishes: missing });
  expected.items.forEach((e, i) => {
    const r = rows[i]!;
    if (!r.length) return;
    const grams = Math.round(r.reduce((sum, g) => sum + g.grams, 0));
    const [min, max] = gramsRange(expected, e.grams);
    if (grams < min || grams > max)
      misses.push({ code: 'grams', dish: label(i), got: grams });
    if (e.barcode && !r.some((g) => g.codes.includes(e.barcode!)))
      misses.push({ code: 'barcode', dish: label(i) });
  });
  return misses;
}

/** A miss in English, for `result`, the report and check-model (ADR-0033 §3). */
function missText(m: AiTestMiss) {
  switch (m.code) {
    case 'not_recognized':
      return `Not recognized: ${m.dishes.join(', ')}`;
    case 'count':
      return `${m.dish}: expected ${m.expected}, got ${m.got}`;
    case 'kcal':
      return 'Calories out of range';
    case 'exact':
      return 'not every dish is exact';
    case 'approx':
      return 'a mixed dish is exact';
    case 'empty':
      return 'expected no dishes';
    case 'nothing':
      return 'no dishes';
    case 'no_question':
      return 'no question asked';
    case 'what':
      return 'unexpected «What is it?»';
    case 'no_what':
      return 'no «What is it?» with another option';
    case 'grams':
      return `${m.dish}: ${m.got} g out of range`;
    case 'barcode':
      return `${m.dish}: barcode not read`;
    case 'may_contain':
      return `${m.dish}: «May contain» lacks ${m.items.join(', ')}`;
    case 'false_may_contain':
      return `${m.dish}: unexpected «May contain» ${m.items.join(', ')}`;
  }
}

export async function readExpected(): Promise<ExpectedFile> {
  const json = JSON.parse(
    await readFile(new URL('expected.json', TEST_PHOTOS_DIR), 'utf8'),
  ) as unknown;
  const parsed = expectedFileSchema.safeParse(json);
  if (!parsed.success)
    throw new Error(`expected.json: ${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

/** What the photo expects, for the report: `egg ×3; 172-258 kcal; exact`. */
export function expectedText(e: Expected) {
  if ('empty' in e) return '(none)';
  if ('mode' in e)
    return `${e.items
      .map((i) => `${i.words[0]} ${gramsRange(e, i.grams).join('-')} g`)
      .join(', ')}; ${e.level}`;
  const dishes = e.dishes
    .map((d) => (d.count ? `${d.words[0]} ×${d.count}` : d.words[0]))
    .join(', ');
  const unit = e.per100 ? 'kcal/100 g' : 'kcal';
  return `${dishes}; ${kcalRange(e).join('-')} ${unit}; ${e.level}`;
}

/**
 * The check-model column on dishes with parts (ADR-0084 §11): what came back, after `ok` or `miss` when
 * the photo expects groups. It never changes the verdict.
 */
export function groupsText(
  expected: Expected | undefined,
  dishes: Recognition['dishes'],
) {
  const groups = groupDishes(dishes).flatMap((g) =>
    g.partOf ? [{ name: g.partOf.name, parts: g.items.length }] : [],
  );
  const text = groups.map((g) => `${g.name} ×${g.parts}`).join(', ') || '—';
  const want = expected && 'groups' in expected ? expected.groups : undefined;
  if (!want) return text;
  const ok =
    groups.length === want.length &&
    want.every((e) =>
      groups.some(
        (g) =>
          g.parts >= e.min && e.words.some((w) => matches(norm(g.name), w)),
      ),
    );
  return `${ok ? 'ok' : 'miss'}: ${text}`;
}

/** One photo's columns of a model test, from a recognition. */
export function checkPhoto(
  expected: Exclude<Expected, ExpectedIngredients>,
  got: Recognition,
) {
  const misses = compare(expected, got);
  const gotNames = got.dishes.map((d) => d.name);
  return {
    got: gotNames.join(', ') || '(none)',
    gotNames,
    kcal: totalKcal(got),
    levels: got.dishes.map((d) => confidenceLevel(d.confidence)).join(','),
    misses,
    result: misses.map(missText).join(' · ') || 'ok',
  };
}

/** Signed % of `got` off `ref`, to 0.1. */
const pct = (got: number, ref: number) =>
  Math.round(((got - ref) / ref) * 1000) / 10;

/** The check-model weight columns: all rows' grams against the weighed ones, and what the edible part came from. */
export function weightCheck(
  expected: Expected | undefined,
  dishes: Recognition['dishes'],
) {
  const grams = dishes.reduce((sum, d) => sum + d.grams, 0);
  const weighed = expected && 'dishes' in expected ? expected.grams : undefined;
  return {
    grams: Math.round(grams),
    ...(weighed !== undefined && {
      weighed,
      gramsPct: pct(grams, weighed),
    }),
    // A gross weight on a photo without a readable one is made up by the model.
    edible: dishes
      .flatMap((d) =>
        d.edible ? [`${d.edible.grossG} g × ${d.edible.pct}%`] : [],
      )
      .join(', '),
  };
}

/**
 * The base columns of a photo with `ref` (ADR-0056 §4): the deviation as the model answered and
 * with every `auto` hint applied, the first hint, and the result with them when it differs.
 * `got` is the answer after withBase; the verdict stays on the model's own numbers.
 */
export function checkBase(
  expected: Exclude<Expected, ExpectedIngredients>,
  got: Recognition,
  result: string,
): Partial<AiTestPhoto> {
  if ('empty' in expected || expected.ref === undefined) return {};
  const applied = {
    ...got,
    dishes: got.dishes.map((d) =>
      d.base?.auto ? { ...d, kcal: (d.base.kcal100 * d.grams) / 100 } : d,
    ),
  };
  const hint = got.dishes.find((d) => d.base)?.base;
  const baseResult = checkPhoto(expected, applied).result;
  return {
    devPct: pct(totalKcal(got), expected.ref),
    devBasePct: pct(totalKcal(applied), expected.ref),
    ...(hint && { base: { foodId: hint.foodId, auto: hint.auto } }),
    ...(baseResult !== result && { baseResult }),
  };
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = xs.toSorted((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : Math.round(((s[m - 1]! + s[m]!) / 2) * 10) / 10;
};

/**
 * The numbers for the AC-9.3 threshold: median |deviation| over the `simple` photos without and
 * with the base, auto hints on them and those naming another food, and photos the base turned from ok to failed.
 */
export function baseSummary(photos: AiTestPhoto[], expected: Expected[]) {
  const simple = photos.flatMap((p) => {
    const e = expected.find((x) => x.file === p.file);
    return e && 'simple' in e && e.simple && p.devPct !== undefined
      ? [{ p, e }]
      : [];
  });
  return {
    simple: simple.length,
    medianDevPct: median(simple.map(({ p }) => Math.abs(p.devPct!))),
    medianDevBasePct: median(
      simple.map(({ p }) => Math.abs(p.devBasePct ?? p.devPct!)),
    ),
    autoBase: simple.filter(({ p }) => p.base?.auto).length,
    wrongBase: simple.filter(
      ({ p, e }) => p.base?.auto && p.base.foodId !== e.food,
    ).length,
    brokenByBase: photos.filter(
      (p) => p.result === 'ok' && p.baseResult !== undefined,
    ).length,
  };
}

/**
 * Photos that expect a question (`question` or `what`) and got it: `no_question` / `no_what` misses
 * show up here as a drop even when a photo fails for other reasons too (ADR-0062 §5).
 */
export function questionSummary(photos: AiTestPhoto[], expected: Expected[]) {
  const wanting = photos.filter((p) => {
    const e = expected.find((x) => x.file === p.file);
    return (
      e &&
      !('empty' in e) &&
      (('question' in e && e.question) || ('what' in e && e.what))
    );
  });
  return {
    asked: wanting.filter(
      (p) =>
        // A provider error asked nothing.
        p.misses !== undefined &&
        !p.misses.some((m) => m.code === 'no_question' || m.code === 'no_what'),
    ).length,
    of: wanting.length,
  };
}

/** One raw-products photo's columns of a model test. */
export function checkIngredients(
  expected: ExpectedIngredients,
  got: (GotIngredient & { kcal: number })[],
) {
  const misses = compareIngredients(expected, got);
  const gotNames = got.map((g) => `${g.name} ${Math.round(g.grams)} g`);
  return {
    got: gotNames.join(', ') || '(none)',
    gotNames,
    kcal: Math.round(got.reduce((sum, g) => sum + g.kcal, 0)),
    misses,
    result: misses.map(missText).join(' · ') || 'ok',
  };
}

/** The check-model line on fiber (OCT-1225): files with a dish without it, and with a zero, wrong for a plant. */
export function fiberSummary(
  rows: { file: string; fiber: (number | undefined)[] }[],
) {
  const all = rows.flatMap((r) => r.fiber);
  const files = (v: number | undefined) =>
    rows
      .filter((r) => r.fiber.includes(v))
      .map((r) => r.file)
      .join(', ') || '—';
  const zeros = all.filter((f) => f === 0).length;
  return `Fiber: ${all.filter((f) => f !== undefined).length} of ${all.length} dishes; missing in: ${files(undefined)}; ${zeros} zeros in: ${files(0)}`;
}
