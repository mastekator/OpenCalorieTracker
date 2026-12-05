import { describe, expect, it } from 'vitest';
import {
  ideaTotals,
  mealIdeasRequestSchema,
  rankIdeas,
  rankOwn,
  type MealIdeaModel,
} from './ideas.js';

/** One-ingredient idea: `grams` of a food with `kcal` and `proteinG` per 100 g. */
const idea = (
  name: string,
  grams: number,
  kcal = 100,
  proteinG = 0,
): MealIdeaModel => ({
  name,
  steps: ['Cook'],
  ingredients: [
    { name, grams, per100: { kcal, proteinG, fatG: 0, carbsG: 0 } },
  ],
});
const names = (xs: { name: string }[]) => xs.map((x) => x.name);

describe('ideaTotals', () => {
  it('sums grams × per 100 g; 0 g counts as nothing', () => {
    expect(
      ideaTotals({
        ingredients: [
          {
            name: 'a',
            grams: 200,
            per100: { kcal: 100, proteinG: 10, fatG: 5, carbsG: 2 },
          },
          {
            name: 'b',
            grams: 0,
            per100: { kcal: 500, proteinG: 1, fatG: 1, carbsG: 1 },
          },
        ],
      }),
    ).toEqual({ kcal: 200, proteinG: 20, fatG: 10, carbsG: 4 });
  });

  it('is null for no ingredients, a bad per 100 g or bad grams', () => {
    expect(ideaTotals({ ingredients: [] })).toBeNull();
    expect(ideaTotals(idea('x', 100, 1000))).toBeNull();
    expect(ideaTotals(idea('x', -1))).toBeNull();
  });
});

describe('rankIdeas', () => {
  it('keeps an idea at exactly remaining × 1.15 and drops one just over', () => {
    const r = rankIdeas([idea('fits', 460), idea('over', 461)], { kcal: 400 });
    expect(names(r)).toEqual(['fits']);
    expect(r[0]!.left).toEqual({ kcal: -60 });
  });

  it('drops ideas over the 900 kcal cap', () => {
    expect(
      names(rankIdeas([idea('a', 900), idea('b', 950)], { kcal: 1500 })),
    ).toEqual(['a']);
  });

  it('drops an idea with a bad per 100 g', () => {
    expect(
      names(
        rankIdeas([idea('bad', 100, 1000), idea('ok', 300)], { kcal: 500 }),
      ),
    ).toEqual(['ok']);
  });

  it('puts the idea closer to the protein left first and marks the top protein one', () => {
    const r = rankIdeas([idea('low', 500, 100, 2), idea('high', 500, 100, 7)], {
      kcal: 500,
      proteinG: 40,
    });
    expect(names(r)).toEqual(['high', 'low']);
    expect(r.map((x) => x.topProtein)).toEqual([true, false]);
  });

  it('macro excess does not drop an idea', () => {
    expect(
      rankIdeas([idea('a', 400, 100, 20)], { kcal: 500, proteinG: 10 }),
    ).toHaveLength(1);
  });

  it('ranks by kcal only when the norm has no macros (E-3)', () => {
    const r = rankIdeas([idea('far', 200, 100, 20), idea('near', 480)], {
      kcal: 500,
    });
    expect(names(r)).toEqual(['near', 'far']);
    expect(r[0]!.left).toEqual({ kcal: 20 });
    expect(r.map((x) => x.topProtein)).toEqual([false, true]);
  });

  it('treats a negative nutrient left as 0', () => {
    const r = rankIdeas([idea('a', 300, 100, 10)], {
      kcal: 500,
      proteinG: -15,
    });
    expect(r[0]!.left.proteinG).toBe(-30);
  });

  it('drops everything with kcal when no kcal are left', () => {
    expect(rankIdeas([idea('a', 100)], { kcal: 0 })).toEqual([]);
  });
});

describe('rankOwn', () => {
  it('ranks saved totals the same way', () => {
    const own = (name: string, kcal: number) => ({
      name,
      totals: { kcal, proteinG: 0, fatG: 0, carbsG: 0 },
    });
    expect(
      names(
        rankOwn([own('a', 100), own('b', 390), own('c', 700)], { kcal: 400 }),
      ),
    ).toEqual(['b', 'a']);
  });
});

describe('mealIdeasRequestSchema', () => {
  const base = {
    remaining: { kcal: 500 },
    mealType: 'lunch',
    chips: [],
    history: [],
    exclude: [],
  };

  it('accepts the limits and rejects past them', () => {
    const ok = (body: object) =>
      mealIdeasRequestSchema.safeParse({ ...base, ...body }).success;
    expect(
      ok({ wish: 'x'.repeat(200), history: Array(20).fill('y'.repeat(80)) }),
    ).toBe(true);
    expect(ok({ wish: 'x'.repeat(201) })).toBe(false);
    expect(ok({ history: Array(21).fill('y') })).toBe(false);
    expect(ok({ history: ['y'.repeat(81)] })).toBe(false);
    expect(ok({ exclude: Array(13).fill('z') })).toBe(false);
    expect(ok({ remaining: { kcal: -1 } })).toBe(false);
    expect(ok({ chips: ['noCook', 'quick'] })).toBe(true);
  });
});
