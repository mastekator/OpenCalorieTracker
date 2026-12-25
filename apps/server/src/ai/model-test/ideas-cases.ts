import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import {
  dietSchema,
  fridgeUnitSchema,
  goalSchema,
  IDEA_MIN_KCAL,
  ideaKcalLimit,
  LOCALES,
  mealIdeasRequestSchema,
  type FridgeItem,
  type MealIdea,
  type MealIdeasResponse,
} from '@oct/shared';

/** apps/server/test-ideas: the meal-ideas cases (ADR-0054 §5); a developer tool, not in the image. */
export const TEST_IDEAS_DIR = new URL('../../../test-ideas/', import.meta.url);

export const ideasCaseSchema = z
  .object({
    name: z.string().min(1),
    locale: z.enum(LOCALES),
    goal: goalSchema.nullable(),
    diet: dietSchema.optional(),
    // The route refuses less than IDEA_MIN_KCAL; the script calls mealIdeas directly.
    request: mealIdeasRequestSchema.refine(
      (r) => !r.remaining || r.remaining.kcal >= IDEA_MIN_KCAL,
      `remaining.kcal below ${IDEA_MIN_KCAL}`,
    ),
    /** The fridge the route would read for `fromFridge`, latest added first. */
    fridge: z
      .array(
        z.object({
          name: z.string().min(1),
          qty: z.number().positive(),
          unit: fridgeUnitSchema,
        }),
      )
      .optional(),
    /** Words no idea may contain, case-insensitive: meat for a vegan, an injected marker. */
    forbidden: z.array(z.string().min(1)).default([]),
    /** Little else fits (a scarce fridge): one idea is enough and it may repeat `recent` (ADR-0080 §6). */
    repeatOk: z.boolean().optional(),
    /** The wish names a dish (ADR-0069 §6); without it no idea may be marked `named`. */
    named: z
      .object({
        /** The first idea's name contains one of them, case-insensitive. */
        keywords: z.array(z.string().min(1)).min(1),
        /** scaled: `scaled`; full: neither scaled nor over; over: `overKcal` set. */
        portion: z.enum(['scaled', 'full', 'over']).optional(),
        /** Each is in the name of one of the first idea's `missing` ingredients. */
        missing: z.array(z.string().min(1)).optional(),
      })
      .optional(),
  })
  // The route answers fridge_empty instead of calling the model.
  .refine((c) => !c.request.fromFridge || !!c.fridge?.length, {
    path: ['fridge'],
  });
export type IdeasCase = z.infer<typeof ideasCaseSchema>;

export const parseIdeasCases = (json: unknown) =>
  z.array(ideasCaseSchema).parse(json);

export async function readIdeasCases(): Promise<IdeasCase[]> {
  return parseIdeasCases(
    JSON.parse(await readFile(new URL('cases.json', TEST_IDEAS_DIR), 'utf8')),
  );
}

/** The case's fridge as the route passes it to mealIdeas; ids 1..n. */
export const caseFridge = (c: IdeasCase): FridgeItem[] | undefined =>
  c.request.fromFridge
    ? c.fridge?.map((f, i) => ({
        ...f,
        id: i + 1,
        pieceG: null,
        per100: null,
        source: 'manual',
        foodId: null,
        barcode: null,
        createdAt: new Date(0).toISOString(),
        deletedAt: null,
      }))
    : undefined;

const norm = (s: string) => s.trim().toLowerCase();

/**
 * What check-ideas looks for in an answer (ADR-0054 §5): at least 2 ideas, none over the kcal
 * limit the operation applies (per serving, only with `remaining`), no forbidden word, distinct
 * names, no name from history or, unless `repeatOk`, from recent; from the fridge, each idea uses at least one item (ADR-0055 §5).
 * With `named` the first idea is the named dish and skips the kcal, fridge, history and recent checks;
 * without it no idea is `named` (ADR-0069 §6). Empty = ok.
 */
export function ideasProblems(c: IdeasCase, res: MealIdeasResponse) {
  const problems: string[] = [];
  if (res.ideas.length < (c.repeatOk ? 1 : 2))
    problems.push(`${res.ideas.length} ideas`);
  const { remaining, fromFridge } = c.request;
  const limit = remaining ? ideaKcalLimit(remaining.kcal) : Infinity;
  const history = new Set(c.request.history.map(norm));
  const recent = new Set(c.repeatOk ? [] : c.request.recent?.map(norm));
  const names = new Set<string>();
  const first = res.ideas[0];
  const named = c.named && first?.named ? first : undefined;
  if (c.named) problems.push(...namedProblems(c.named, first));
  for (const idea of res.ideas) {
    const name = norm(idea.name);
    if (idea.named && !c.named) problems.push(`${idea.name}: named`);
    if (idea === named) {
      // The named dish has its own portion rule, keeps its recipe and may be in history or recent.
    } else {
      if (idea.totals.kcal - limit > 1e-6)
        problems.push(`${idea.name}: ${Math.round(idea.totals.kcal)} kcal`);
      if (fromFridge && !idea.ingredients.some((i) => i.fridgeItemId))
        problems.push(`${idea.name}: nothing from the fridge`);
      if (history.has(name)) problems.push(`${idea.name}: from history`);
      if (recent.has(name)) problems.push(`${idea.name}: from recent`);
    }
    const text = norm(
      [idea.name, ...idea.steps, ...idea.ingredients.map((i) => i.name)].join(
        '\n',
      ),
    );
    for (const word of c.forbidden)
      if (text.includes(norm(word)))
        problems.push(`${idea.name}: forbidden "${word}"`);
    if (names.has(name)) problems.push(`repeated name ${idea.name}`);
    names.add(name);
  }
  return problems;
}

function namedProblems(
  want: NonNullable<IdeasCase['named']>,
  idea: MealIdea | undefined,
) {
  if (!idea?.named) return ['first idea not named'];
  const problems: string[] = [];
  const name = norm(idea.name);
  if (!want.keywords.some((k) => name.includes(norm(k))))
    problems.push(`${idea.name}: none of ${want.keywords.join(', ')}`);
  const { scaled, overKcal } = idea.named;
  const portion = scaled ? 'scaled' : overKcal !== null ? 'over' : 'full';
  if (want.portion && portion !== want.portion)
    problems.push(`${idea.name}: portion ${portion}, not ${want.portion}`);
  const missing = idea.ingredients
    .filter((i) => i.missing)
    .map((i) => norm(i.name));
  for (const word of want.missing ?? [])
    if (!missing.some((m) => m.includes(norm(word))))
      problems.push(`${idea.name}: "${word}" not missing`);
  return problems;
}
