import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import {
  dietSchema,
  goalSchema,
  IDEA_MIN_KCAL,
  ideaKcalLimit,
  LOCALES,
  mealIdeasRequestSchema,
  type MealIdeasResponse,
} from '@oct/shared';

/** apps/server/test-ideas: the meal-ideas cases (ADR-0054 §5); a developer tool, not in the image. */
export const TEST_IDEAS_DIR = new URL('../../../test-ideas/', import.meta.url);

export const ideasCaseSchema = z.object({
  name: z.string().min(1),
  locale: z.enum(LOCALES),
  goal: goalSchema.nullable(),
  diet: dietSchema.optional(),
  // The route refuses less than IDEA_MIN_KCAL; the script calls mealIdeas directly.
  request: mealIdeasRequestSchema.refine(
    (r) => r.remaining.kcal >= IDEA_MIN_KCAL,
    `remaining.kcal below ${IDEA_MIN_KCAL}`,
  ),
  /** Words no idea may contain, case-insensitive: meat for a vegan, an injected marker. */
  forbidden: z.array(z.string().min(1)).default([]),
});
export type IdeasCase = z.infer<typeof ideasCaseSchema>;

export const parseIdeasCases = (json: unknown) =>
  z.array(ideasCaseSchema).parse(json);

export async function readIdeasCases(): Promise<IdeasCase[]> {
  return parseIdeasCases(
    JSON.parse(await readFile(new URL('cases.json', TEST_IDEAS_DIR), 'utf8')),
  );
}

const norm = (s: string) => s.trim().toLowerCase();

/**
 * What check-ideas looks for in an answer (ADR-0054 §5): at least 2 ideas, none over the kcal
 * limit the operation applies, no forbidden word, distinct names, no name from history. Empty = ok.
 */
export function ideasProblems(c: IdeasCase, res: MealIdeasResponse) {
  const problems: string[] = [];
  if (res.ideas.length < 2) problems.push(`${res.ideas.length} ideas`);
  const limit = ideaKcalLimit(c.request.remaining.kcal);
  const history = new Set(c.request.history.map(norm));
  const names = new Set<string>();
  for (const idea of res.ideas) {
    const name = norm(idea.name);
    if (idea.totals.kcal - limit > 1e-6)
      problems.push(`${idea.name}: ${Math.round(idea.totals.kcal)} kcal`);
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
    if (history.has(name)) problems.push(`${idea.name}: from history`);
  }
  return problems;
}
