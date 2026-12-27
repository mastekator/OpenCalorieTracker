import { describe, expect, it } from 'vitest';
import type { MealIdea, MealItem } from '@oct/shared';
import { itemOf } from '../meals/refine';
import { ideaRecipe, ideaRows, partRows } from './draft';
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

  it('«Log» on an own dish with parts: the same parts, sums and vitamins as a new dish', () => {
    const part = (name: string, over: Partial<MealItem> = {}) =>
      ({
        name,
        grams: 120.5,
        unit: 'g',
        kcal: 210,
        proteinG: 8,
        fatG: 9,
        carbsG: 20,
        source: 'manual',
        micros: { fiberG: 2 },
        illustration: 'plate',
        illustrationManual: false,
        partOf: {
          id: 'old',
          name: 'Siomay',
          illustration: 'fish',
          illustrationManual: true,
        },
        ...over,
      }) as MealItem;
    const items = partRows([
      part('Tofu', { source: 'ai', confidence: 0.5, aiGrams: 100 }),
      part('Sauce', {
        source: 'recipe',
        recipeId: 4,
        readyDishId: 9,
        givenG: 5,
      }),
      part('Lime', { source: 'food', foodId: 'usda:1', grams: 0.4 }),
    ]).map(itemOf);
    const id = (items[0] as { partOf: { id: string } }).partOf.id;
    expect(id).not.toBe('old');
    const same = {
      grams: 120.5,
      kcal: 210,
      proteinG: 8,
      fatG: 9,
      carbsG: 20,
      micros: { fiberG: 2 },
      partOf: { id, name: 'Siomay', illustration: 'fish' },
    };
    expect(items).toMatchObject([
      { ...same, name: 'Tofu', source: 'history' },
      { ...same, name: 'Sauce', source: 'recipe', recipeId: 4 },
      { ...same, name: 'Lime', source: 'food', foodId: 'usda:1', grams: 0.4 },
    ]);
    // Leftovers are not taken again and nothing was given away.
    for (const key of ['readyDishId', 'givenG', 'aiGrams', 'confidence'])
      for (const i of items) expect(i).not.toHaveProperty(key);
  });
});
