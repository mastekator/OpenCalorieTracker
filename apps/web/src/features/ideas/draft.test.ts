import { describe, expect, it } from 'vitest';
import type { MealIdea } from '@oct/shared';
import { ideaRecipe, ideaRows } from './draft';
import { NAMED_IDEA } from './fixtures';

const per100 = { kcal: 165, proteinG: 31, fatG: 3.6, carbsG: 0 };
const idea: MealIdea = {
  name: 'Chicken for two',
  servings: 2,
  topProtein: false,
  totals: { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 },
  ingredients: [
    { name: 'Chicken breast', grams: 275, per100, fridgeItemId: 7 },
    { name: 'Bulgur', grams: 125, per100, missing: true },
    {
      name: 'Salt',
      grams: 1,
      per100: { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 },
    },
  ],
  steps: ['Fry.', 'Serve.'],
};

describe('idea drafts (ADR-0054 §4)', () => {
  it('«Log»: one serving, each ingredient an AI dish counted from per 100 g; under 1 g left out', () => {
    const rows = ideaRows(idea);
    expect(rows.map((r) => [r.source, r.grams, r.original])).toEqual([
      [
        'ai',
        137.5,
        {
          name: 'Chicken breast',
          grams: 137.5,
          kcal: 226.875,
          proteinG: 42.625,
          fatG: 4.95,
          carbsG: 0,
        },
      ],
      [
        'ai',
        62.5,
        {
          name: 'Bulgur',
          grams: 62.5,
          kcal: 103.125,
          proteinG: 19.375,
          fatG: 2.25,
          carbsG: 0,
        },
      ],
    ]);
  });

  it('grams that do not split evenly: one decimal, totals for the rounded grams', () => {
    const [row] = ideaRows({
      ...idea,
      servings: 3,
      ingredients: [{ name: 'Rice', grams: 100, per100 }],
    });
    expect(row!.grams).toBe(33.3);
    expect(row!.original.kcal).toBeCloseTo(54.945);
  });

  it('«To recipes»: all servings, grams as given, fridge link kept, steps', () => {
    const r = ideaRecipe(idea);
    expect(r).toMatchObject({
      name: 'Chicken for two',
      servings: 2,
      cookedG: null,
      per100: null,
      servingG: null,
      steps: [
        { text: 'Fry.', photoId: null },
        { text: 'Serve.', photoId: null },
      ],
    });
    expect(
      r.ingredients.map((i) => [i.name, i.grams, i.source, i.fridgeItemId]),
    ).toEqual([
      ['Chicken breast', 275, 'ai', 7],
      ['Bulgur', 125, 'ai', undefined],
      ['Salt', 1, 'ai', undefined],
    ]);
    expect(r.ingredients[0]!.kcal).toBeCloseTo(453.75);
  });

  it('the named dish scaled to fit: «Log» and «To recipes» take the card grams (ADR-0069 §3)', () => {
    const grams = NAMED_IDEA.ingredients.map((i) => i.grams);
    expect(ideaRows(NAMED_IDEA).map((r) => r.grams)).toEqual(grams);
    expect(ideaRecipe(NAMED_IDEA).ingredients.map((i) => i.grams)).toEqual(
      grams,
    );
  });
});
