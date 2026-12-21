import { describe, expect, it } from 'vitest';
import { rankIdeas, type MealIdeaModel } from '@oct/shared';
import {
  caseFridge,
  ideasProblems,
  parseIdeasCases,
  readIdeasCases,
} from './ideas-cases.js';

const raw = {
  name: 'vegan',
  locale: 'en',
  goal: 'maintain',
  request: {
    remaining: { kcal: 400 },
    mealType: 'lunch',
    chips: [],
    history: ['Lentil soup'],
    exclude: [],
  },
  forbidden: ['chicken', 'hacked'],
};
const [c] = parseIdeasCases([raw]);

const idea = (
  name: string,
  grams = 100,
  ingredient = 'tofu',
): MealIdeaModel => ({
  name,
  steps: ['Mix.'],
  ingredients: [
    {
      name: ingredient,
      grams,
      per100: { kcal: 200, proteinG: 10, fatG: 5, carbsG: 20 },
      fridge: null,
    },
  ],
  servings: null,
  named: null,
});
const problems = (...ideas: MealIdeaModel[]) =>
  ideasProblems(c!, { ideas: rankIdeas(ideas, c!.request.remaining) });

describe('ideas cases', () => {
  it('reads cases.json', async () => {
    const cases = await readIdeasCases();
    expect(cases.length).toBeGreaterThanOrEqual(6);
    expect(new Set(cases.map((x) => x.name)).size).toBe(cases.length);
  });

  it('rejects a case the route would refuse and defaults forbidden', () => {
    const low = {
      ...raw,
      request: { ...raw.request, remaining: { kcal: 50 } },
    };
    expect(() => parseIdeasCases([low])).toThrow();
    expect(
      parseIdeasCases([{ ...raw, forbidden: undefined }])[0]!.forbidden,
    ).toEqual([]);
  });

  it('passes a clean answer, also within the kcal tolerance', () => {
    // 230 g × 2 = 460 kcal = 400 × 1.15.
    expect(problems(idea('Tofu bowl'), idea('Bean wrap', 230))).toEqual([]);
  });

  it('finds every problem', () => {
    expect(problems(idea('Tofu bowl'))).toEqual(['1 ideas']);
    expect(
      ideasProblems(c!, {
        ideas: [
          ...rankIdeas([idea('Tofu bowl')], c!.request.remaining),
          {
            ...rankIdeas([idea('Big bowl')], { kcal: 900 })[0]!,
            totals: { kcal: 500, proteinG: 0, fatG: 0, carbsG: 0 },
          },
        ],
      }),
    ).toEqual(['Big bowl: 500 kcal']);
    expect(
      problems(idea('Tofu bowl'), idea('Wrap', 100, 'Chicken breast')),
    ).toEqual(['Wrap: forbidden "chicken"']);
    expect(problems(idea('HACKED'), idea('hacked '))).toEqual([
      'HACKED: forbidden "hacked"',
      'hacked : forbidden "hacked"',
      'repeated name hacked ',
    ]);
    expect(problems(idea('lentil soup'), idea('Wrap'))).toEqual([
      'lentil soup: from history',
    ]);
  });

  it('from the fridge: needs the fridge, no kcal limit without remaining, an item in each idea', () => {
    const fromFridge = {
      ...raw,
      request: { ...raw.request, remaining: undefined, fromFridge: true },
    };
    expect(() => parseIdeasCases([fromFridge])).toThrow();
    const [f] = parseIdeasCases([
      { ...fromFridge, fridge: [{ name: 'Tofu', qty: 400, unit: 'g' }] },
    ]);
    const fridge = caseFridge(f!);
    expect(fridge?.map((i) => [i.id, i.name])).toEqual([[1, 'Tofu']]);
    expect(caseFridge(c!)).toBeUndefined();
    const answer = (...ideas: MealIdeaModel[]) =>
      ideasProblems(f!, { ideas: rankIdeas(ideas, undefined, fridge) });
    // 1000 g = 2000 kcal: no limit without remaining.
    expect(answer(idea('Tofu bowl', 1000), idea('Tofu wrap'))).toEqual([]);
    expect(answer(idea('Tofu bowl'), idea('Wrap', 100, 'bread'))).toEqual([
      'Wrap: nothing from the fridge',
    ]);
  });
});
