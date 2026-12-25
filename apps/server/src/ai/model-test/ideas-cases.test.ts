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

  it('finds a name from recent, except the named dish or with repeatOk (ADR-0080 §6)', () => {
    const request = { ...raw.request, recent: ['Tofu Bowl'] };
    const answer = (extra: object, ...ideas: MealIdeaModel[]) =>
      ideasProblems(parseIdeasCases([{ ...raw, request, ...extra }])[0]!, {
        ideas: rankIdeas(ideas, request.remaining),
      });
    const bowl = idea('Tofu bowl');
    expect(answer({}, bowl, idea('Wrap'))).toEqual(['Tofu bowl: from recent']);
    expect(
      answer(
        { named: { keywords: ['bowl'] } },
        { ...bowl, named: true },
        idea('Wrap'),
      ),
    ).toEqual([]);
    expect(answer({ repeatOk: true }, bowl)).toEqual([]);
    expect(answer({ repeatOk: true })).toEqual(['0 ideas']);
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

  describe('named dish', () => {
    const [n] = parseIdeasCases([
      {
        ...raw,
        named: { keywords: ['ramen'], portion: 'scaled' },
      },
    ]);
    const named = (name: string, grams: number, ingredient = 'tofu') => ({
      ...idea(name, grams, ingredient),
      named: true,
    });
    const answer = (want: object, ...ideas: MealIdeaModel[]) =>
      ideasProblems(
        { ...n!, named: { keywords: ['ramen'], ...want } },
        { ideas: rankIdeas(ideas, n!.request.remaining) },
      );

    it('without named in the case, a named idea is a problem', () => {
      // 300 g = 600 kcal: scaled to 400.
      expect(problems(named('Ramen', 300), idea('Wrap'))).toEqual([
        'Ramen: named',
      ]);
    });

    it('needs the first idea named, with a keyword', () => {
      expect(n!.named?.keywords).toEqual(['ramen']);
      expect(answer({}, named('Tofu RAMEN', 300), idea('Wrap'))).toEqual([]);
      expect(answer({}, idea('Ramen'), idea('Wrap'))).toEqual([
        'first idea not named',
      ]);
      expect(answer({}, named('Pho', 100), idea('Wrap'))).toEqual([
        'Pho: none of ramen',
      ]);
    });

    it('checks the portion', () => {
      // L = 460: 300 g = 600 kcal is scaled, 1000 g = 2000 kcal is over, 100 g = 200 kcal is full.
      const cases = [
        ['scaled', 300],
        ['over', 1000],
        ['full', 100],
      ] as const;
      for (const [portion, grams] of cases) {
        expect(
          answer({ portion }, named('Ramen', grams), idea('Wrap')),
        ).toEqual([]);
        const other = cases.find(([p]) => p !== portion)![1];
        expect(
          answer({ portion }, named('Ramen', other), idea('Wrap')),
        ).toHaveLength(1);
      }
    });

    it('skips kcal and history for the named dish, keeps the rest', () => {
      // 2000 kcal over the limit, a name from history: still fine as the named dish.
      expect(
        answer(
          { portion: 'over' },
          named('Lentil soup ramen', 1000),
          idea('Wrap'),
        ),
      ).toEqual([]);
      const history = {
        ...n!,
        named: { keywords: ['ramen'] },
        request: { ...n!.request, history: ['Ramen'] },
      };
      expect(
        ideasProblems(history, {
          ideas: rankIdeas(
            [named('Ramen', 100), idea('Wrap')],
            history.request.remaining,
          ),
        }),
      ).toEqual([]);
      expect(answer({}, named('Ramen', 100))).toEqual(['1 ideas']);
      expect(answer({}, named('Ramen', 100, 'chicken'), idea('Wrap'))).toEqual([
        'Ramen: forbidden "chicken"',
      ]);
    });

    it('with the fridge: skips the fridge check, finds the missing words', () => {
      const [f] = parseIdeasCases([
        {
          ...raw,
          request: { ...raw.request, fromFridge: true },
          fridge: [{ name: 'Tofu', qty: 400, unit: 'g' }],
          named: { keywords: ['ramen'], missing: ['noodle'] },
        },
      ]);
      const fridge = caseFridge(f!);
      const answer = (...ideas: MealIdeaModel[]) =>
        ideasProblems(f!, {
          ideas: rankIdeas(ideas, f!.request.remaining, fridge),
        });
      expect(
        answer(
          named('Ramen', 100, 'Wheat noodles'),
          idea('Tofu bowl', 100, 'Tofu'),
        ),
      ).toEqual([]);
      expect(
        answer(named('Ramen', 100, 'Tofu'), idea('Tofu bowl', 100, 'Tofu')),
      ).toEqual(['Ramen: "noodle" not missing']);
    });
  });
});
