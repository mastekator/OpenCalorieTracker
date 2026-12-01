import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  macrosDiverge,
  mealItemInputSchema,
  mealPatchSchema,
  nameKey,
  uuid,
} from './meals.js';

describe('nameKey', () => {
  it('normalizes width, case and spaces, including non-breaking ones', () => {
    expect(nameKey('  Гречка С   Курицей\t')).toBe('гречка с курицей');
    expect(nameKey('ＰＬＯＶ')).toBe('plov');
  });
});

describe('mealItemInputSchema', () => {
  const item = {
    name: 'Rice',
    grams: 100,
    kcal: 130,
    proteinG: 2.7,
    fatG: 0.3,
    carbsG: 28,
    source: 'manual',
  };
  const ok = (patch: object) =>
    mealItemInputSchema.safeParse({ ...item, ...patch }).success;

  it('accepts 0.1..5000 g with one decimal (AC-3.4, AC-3.15)', () => {
    expect(ok({ grams: 283.5 })).toBe(true);
    expect(ok({ grams: 0.1 })).toBe(true);
    expect(ok({ grams: 5000 })).toBe(true);
    expect(ok({ grams: 0 })).toBe(false);
    expect(ok({ grams: 5000.1 })).toBe(false);
    expect(ok({ grams: 10.25 })).toBe(false);
  });

  it('takes foodId only on a food dish (ADR-0042 §5)', () => {
    expect(ok({ source: 'food', foodId: 'usda:171688' })).toBe(true);
    expect(ok({ source: 'food' })).toBe(true);
    expect(ok({ foodId: null })).toBe(true);
    expect(ok({ foodId: 'usda:171688' })).toBe(false);
    expect(ok({ source: 'food', foodId: 'off:1' })).toBe(false);
  });

  it('takes recipeId only on a recipe portion (ADR-0023 §5)', () => {
    expect(ok({ source: 'recipe', recipeId: 3 })).toBe(true);
    expect(ok({ source: 'recipe' })).toBe(true);
    expect(ok({ source: 'manual', recipeId: 3 })).toBe(false);
    expect(ok({ source: 'recipe', recipeId: 0 })).toBe(false);
    expect(ok({ source: 'recipe', recipeId: 1.5 })).toBe(false);
  });

  it('takes readyDishId only on a recipe portion (ADR-0047 §4)', () => {
    expect(ok({ source: 'recipe', recipeId: 3, readyDishId: 5 })).toBe(true);
    expect(ok({ source: 'manual', readyDishId: 5 })).toBe(false);
    expect(ok({ source: 'recipe', readyDishId: 0 })).toBe(false);
  });

  it('takes confidence only from the AI', () => {
    expect(ok({ source: 'ai', confidence: 0.9 })).toBe(true);
    expect(ok({ confidence: 0.9 })).toBe(false);
  });
});

describe('quick dish (ADR-0044 §1)', () => {
  const parse = (patch: object) =>
    mealItemInputSchema.safeParse({ source: 'quick', kcal: 350, ...patch });

  it('needs only kcal: no name and macros default to empty and 0', () => {
    expect(parse({}).data).toEqual({
      source: 'quick',
      name: '',
      kcal: 350,
      proteinG: 0,
      fatG: 0,
      carbsG: 0,
    });
    expect(parse({ name: 'x'.repeat(60), proteinG: 20 }).success).toBe(true);
  });

  it('takes whole kcal 1..10 000, macros up to 1000 and a label up to 60', () => {
    for (const bad of [
      { kcal: 0 },
      { kcal: 10.5 },
      { kcal: 10001 },
      { fatG: 1001 },
      { name: 'x'.repeat(61) },
    ])
      expect(parse(bad).success, JSON.stringify(bad)).toBe(false);
  });

  it('refuses an amount, a code, a recipe and AI fields', () => {
    for (const extra of [
      { grams: 100 },
      { unit: 'g' },
      { barcode: '4607012345678' },
      { recipeId: 1 },
      { confidence: 0.5 },
      { aiGrams: 100 },
      { illustration: 'rice' },
    ])
      expect(parse(extra).success, JSON.stringify(extra)).toBe(false);
  });

  it('keeps an ordinary dish needing its grams', () => {
    expect(
      mealItemInputSchema.safeParse({
        name: 'Rice',
        kcal: 130,
        proteinG: 0,
        fatG: 0,
        carbsG: 0,
        source: 'manual',
      }).success,
    ).toBe(false);
  });
});

describe('macrosDiverge', () => {
  it('warns past 20 % off 4/9/4, not without macros', () => {
    // 4·10 + 9·10 + 4·10 = 170
    expect(macrosDiverge(170, 10, 10, 10)).toBe(false);
    expect(macrosDiverge(210, 10, 10, 10)).toBe(false);
    expect(macrosDiverge(220, 10, 10, 10)).toBe(true);
    expect(macrosDiverge(130, 10, 10, 10)).toBe(true);
    expect(macrosDiverge(500, 0, 0, 0)).toBe(false);
  });
});

describe('mealPatchSchema', () => {
  it('needs the date and time fields together', () => {
    expect(mealPatchSchema.safeParse({ mealType: 'lunch' }).success).toBe(true);
    expect(
      mealPatchSchema.safeParse({ eatenAt: '2026-11-14T10:00:00Z' }).success,
    ).toBe(false);
    expect(
      mealPatchSchema.safeParse({
        eatenAt: '2026-11-14T10:00:00Z',
        tzOffsetMin: 180,
        localDate: '2026-11-14',
      }).success,
    ).toBe(true);
  });
});

describe('uuid', () => {
  it('makes distinct v4 UUIDs that the clientId schema accepts', () => {
    const a = uuid();
    expect(z.uuid().safeParse(a).success).toBe(true);
    expect(a[14]).toBe('4');
    expect(a).not.toBe(uuid());
  });
});
