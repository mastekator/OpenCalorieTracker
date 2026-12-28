import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { refineDishInSchema, refineModeSchema, round1 } from '@oct/shared';
import type { Refined } from '../refine.js';
import { readExpected, totalKcal } from './compare.js';

/** apps/server/test-refine: the refine prompt cases (ADR-0020 §10); a developer tool, not in the image. */
export const TEST_REFINE_DIR = new URL(
  '../../../test-refine/',
  import.meta.url,
);

const pattern = z.string().refine(
  (s) => {
    try {
      new RegExp(s, 'i');
      return true;
    } catch {
      return false;
    }
  },
  { message: 'not a valid regular expression' },
);
const range = z
  .tuple([z.number(), z.number()])
  .refine(([min, max]) => min <= max, { message: 'min > max' });

export const refineCaseSchema = z
  .object({
    name: z.string().min(1),
    mode: refineModeSchema,
    photo: z.string().optional(),
    text: z.string().max(300),
    locale: z.string().default('en'),
    dishes: z.array(refineDishInSchema),
    expect: z.object({
      dishes: z
        .array(
          z.object({
            name: pattern,
            grams: range.optional(),
            kcal: range.optional(),
          }),
        )
        .optional(),
      absent: z.array(pattern).optional(),
      kept: z.array(z.string()).optional(),
      question: pattern.optional(),
      /** Dishes with parts: exactly these input rows, the total of all parts (ADR-0084 §6). */
      plates: z
        .array(
          z.object({
            name: pattern,
            refs: z.array(z.string()).min(2),
            grams: range.optional(),
          }),
        )
        .optional(),
      /** Input rows that are no part of a dish. */
      alone: z.array(z.string()).optional(),
      /** No «What is it?» question: the user already named the dish (ADR-0062 §5). */
      noWhat: z.literal(true).optional(),
    }),
  })
  .refine((c) => c.mode === 'again' || c.text.trim().length > 0, {
    message: 'refine needs a text',
  });
export type RefineCase = z.infer<typeof refineCaseSchema>;

/** Parses cases.json; an error names the case. A photo must be one of the test photos. */
export function parseCases(json: unknown, photos: string[]): RefineCase[] {
  if (!Array.isArray(json)) throw new Error('cases.json: expected an array');
  return json.map((raw, i) => {
    const name = (raw as { name?: string })?.name ?? `#${i + 1}`;
    const parsed = refineCaseSchema.safeParse(raw);
    if (!parsed.success)
      throw new Error(`case ${name}: ${z.prettifyError(parsed.error)}`);
    const c = parsed.data;
    if (c.photo && !photos.includes(c.photo))
      throw new Error(`case ${name}: photo ${c.photo} is not in test-photos`);
    return c;
  });
}

export async function readCases(): Promise<RefineCase[]> {
  const json = JSON.parse(
    await readFile(new URL('cases.json', TEST_REFINE_DIR), 'utf8'),
  ) as unknown;
  return parseCases(
    json,
    (await readExpected()).photos.map((e) => e.file),
  );
}

const re = (s: string) => new RegExp(s, 'i');
const within = (n: number, r?: [number, number]) =>
  !r || (n >= r[0] && n <= r[1]);

/** Names of the dishes asked about, whole dishes with parts included. */
const askedNames = (got: Refined) => [
  ...(got.wholeQuestions ?? []).map(
    (q) =>
      got.dishes.find((d) => d.partOf?.id === q.partOfId)?.partOf?.name ?? '',
  ),
  ...got.questions.map((q) => got.dishes[q.dish]?.name ?? ''),
];

/** Why the answer misses the case, or null when it matches. */
export function checkCase(c: RefineCase, got: Refined): string | null {
  const { expect } = c;
  for (const e of expect.dishes ?? []) {
    const named = got.dishes.filter((d) => re(e.name).test(d.name));
    if (!named.length) return `no dish /${e.name}/`;
    if (!named.some((d) => within(d.grams, e.grams) && within(d.kcal, e.kcal)))
      return `/${e.name}/ out of range`;
  }
  for (const a of expect.absent ?? [])
    if (got.dishes.some((d) => re(a).test(d.name))) return `unexpected /${a}/`;
  for (const id of expect.kept ?? []) {
    const was = c.dishes.find((d) => d.id === id);
    const now = got.dishes.find((d) => d.ref === id);
    if (
      !was ||
      !now ||
      Math.abs(now.grams - was.grams) > 1 ||
      Math.abs(now.kcal - was.kcal) > 1
    )
      return `${id} not kept`;
  }
  for (const p of expect.plates ?? []) {
    const id = got.dishes.find((d) => d.ref === p.refs[0])?.partOf?.id;
    const parts = got.dishes.filter((d) => id && d.partOf?.id === id);
    const refs = parts.flatMap((d) => d.ref ?? []).sort();
    if (
      refs.join() !== [...p.refs].sort().join() ||
      !re(p.name).test(parts[0]!.partOf!.name)
    )
      return `not one dish: /${p.name}/`;
    if (!within(round1(parts.reduce((s, d) => s + d.grams, 0)), p.grams))
      return `/${p.name}/ total out of range`;
  }
  for (const id of expect.alone ?? []) {
    const now = got.dishes.find((d) => d.ref === id);
    if (!now || now.partOf) return `${id} not on its own`;
  }
  if (
    expect.question &&
    !askedNames(got).some((name) => re(expect.question!).test(name))
  )
    return 'question';
  if (
    expect.noWhat &&
    (got.wholeQuestions?.length || got.questions.some((q) => q.what))
  )
    return 'what';
  return null;
}

/** What the case expects, for the table: `rice 195-205 g; -soup; kept d1; ?salad`. */
export function expectedCaseText({ expect: e }: RefineCase) {
  return [
    ...(e.dishes ?? []).map((d) =>
      [
        d.name,
        d.grams && `${d.grams.join('-')} g`,
        d.kcal && `${d.kcal.join('-')} kcal`,
      ]
        .filter(Boolean)
        .join(' '),
    ),
    ...(e.absent ?? []).map((a) => `-${a}`),
    ...(e.kept ?? []).map((id) => `kept ${id}`),
    ...(e.plates ?? []).map(
      (p) =>
        `${p.name} = ${p.refs.join('+')}${p.grams ? ` ${p.grams.join('-')} g` : ''}`,
    ),
    ...(e.alone ?? []).map((id) => `${id} alone`),
    ...(e.question ? [`?${e.question}`] : []),
    ...(e.noWhat ? ['no «What is it?»'] : []),
  ].join('; ');
}

/** One case's columns, from the answer. */
export function checkRefined(c: RefineCase, got: Refined) {
  return {
    got:
      got.dishes
        .map(
          (d) =>
            `${d.name} ${Math.round(d.grams)} g${d.ref ? ` (${d.ref})` : ''}${d.partOf ? ` [${d.partOf.name}]` : ''}`,
        )
        .join(', ') || '(none)',
    kcal: totalKcal(got),
    asked: askedNames(got).join(', '),
    result: checkCase(c, got) ?? 'ok',
  };
}
