import { describe, expect, it } from 'vitest';
import type { FoodHit, Product } from '@oct/shared';
import {
  foodAmount,
  foodPortions,
  hasShares,
  pickerModes,
  stepAmount,
  toKind,
  toMode,
} from './amount';

const COOKIES: Product = {
  code: '4607012345678',
  name: 'Oat cookies',
  brand: null,
  kcal100: 440,
  protein100: 6,
  fat100: 16,
  carbs100: 68,
  per: 'g',
  servingG: 30,
  servingText: null,
  packG: 200,
  pieces: 12,
};

describe('stepAmount', () => {
  it('steps ¼ package, ½ serving, 1 piece', () => {
    expect(stepAmount(COOKIES, { mode: 'pack', value: 0.5 }, 1).value).toBe(
      0.75,
    );
    expect(stepAmount(COOKIES, { mode: 'serving', value: 1 }, -1).value).toBe(
      0.5,
    );
    expect(stepAmount(COOKIES, { mode: 'piece', value: 2 }, 1).value).toBe(3);
  });

  it('goes to the next step on the grid from a third', () => {
    expect(stepAmount(COOKIES, { mode: 'pack', value: 1 / 3 }, 1).value).toBe(
      0.5,
    );
    expect(stepAmount(COOKIES, { mode: 'pack', value: 1 / 3 }, -1).value).toBe(
      0.25,
    );
  });

  it('never goes under one step or over 10 packages', () => {
    expect(stepAmount(COOKIES, { mode: 'pack', value: 0.25 }, -1).value).toBe(
      0.25,
    );
    expect(stepAmount(COOKIES, { mode: 'piece', value: 1 }, -1).value).toBe(1);
    expect(stepAmount(COOKIES, { mode: 'pack', value: 10 }, 1).value).toBe(10);
  });
});

describe('toMode', () => {
  it('keeps the grams, rounded to the step', () => {
    expect(toMode(COOKIES, 'pack', 100)).toEqual({ mode: 'pack', value: 0.5 });
    expect(toMode(COOKIES, 'piece', 100)).toEqual({ mode: 'piece', value: 6 });
    expect(toMode(COOKIES, 'serving', 10)).toEqual({
      mode: 'serving',
      value: 0.5,
    });
    expect(toMode(COOKIES, 'weight', 33.3)).toEqual({
      mode: 'weight',
      value: 33,
    });
  });
});

describe('hasShares', () => {
  it('needs a package or a serving', () => {
    expect(hasShares(COOKIES)).toBe(true);
    expect(hasShares({ ...COOKIES, packG: null, servingG: null })).toBe(false);
    expect(hasShares(undefined)).toBe(false);
  });
});

describe('pickerModes', () => {
  it('adds «Pieces» while the count or the weight is unknown', () => {
    expect(pickerModes(COOKIES)).toEqual([
      'pack',
      'serving',
      'piece',
      'weight',
    ]);
    expect(pickerModes({ ...COOKIES, pieces: null })).toEqual([
      'pack',
      'serving',
      'piece',
      'weight',
    ]);
    expect(
      pickerModes({ ...COOKIES, packG: null, servingG: null, pieces: null }),
    ).toEqual(['piece', 'weight']);
    // One piece is the package.
    expect(pickerModes({ ...COOKIES, pieces: 1 })).toEqual([
      'pack',
      'serving',
      'weight',
    ]);
  });
});

const APPLE: FoodHit = {
  id: 'usda:1',
  name: 'Apple',
  kcal100: 52,
  protein100: 0.3,
  fat100: 0.2,
  carbs100: 14,
  per: 'g',
  portions: [
    { kind: 'piece', g: 180 },
    { kind: 'piece', g: 220 },
    { kind: 'slice', g: 25 },
    { kind: 'cup', g: 110 },
    { kind: 'tbsp', g: 15 },
  ],
  last: null,
};

describe('foodPortions', () => {
  it('keeps the first weight of each kind, at most 3', () => {
    expect(foodPortions(APPLE.portions)).toEqual([
      { kind: 'piece', g: 180 },
      { kind: 'slice', g: 25 },
      { kind: 'cup', g: 110 },
    ]);
  });
});

describe('foodAmount', () => {
  it('opens on 1 of the first kind, or 100 g without portions', () => {
    expect(foodAmount(APPLE)).toEqual({
      kind: { kind: 'piece', g: 180 },
      amount: { mode: 'serving', value: 1 },
    });
    expect(foodAmount({ ...APPLE, portions: [] })).toEqual({
      kind: null,
      amount: { mode: 'weight', value: 100 },
    });
  });

  it('opens last grams as the first kind they divide into by ½', () => {
    expect(foodAmount({ ...APPLE, last: 360 }).amount).toEqual({
      mode: 'serving',
      value: 2,
    });
    // Not 180 × n, but 25 × 2.5.
    expect(foodAmount({ ...APPLE, last: 62.5 })).toEqual({
      kind: { kind: 'slice', g: 25 },
      amount: { mode: 'serving', value: 2.5 },
    });
    // 0.1 × 3 is not exactly 0.3: the check has a tolerance.
    expect(
      foodAmount({ ...APPLE, portions: [{ kind: 'tsp', g: 0.1 }], last: 0.3 })
        .amount,
    ).toEqual({ mode: 'serving', value: 3 });
  });

  it('opens grams that divide into no kind as grams', () => {
    expect(foodAmount({ ...APPLE, last: 203 })).toEqual({
      kind: null,
      amount: { mode: 'weight', value: 203 },
    });
  });
});

describe('toKind', () => {
  it('rounds to ½ of the kind, at least ½; grams exactly', () => {
    expect(toKind(360, { kind: 'tbsp', g: 15 })).toEqual({
      mode: 'serving',
      value: 24,
    });
    expect(toKind(200, { kind: 'piece', g: 180 }).value).toBe(1);
    expect(toKind(40, { kind: 'piece', g: 180 }).value).toBe(0.5);
    expect(toKind(203, null)).toEqual({ mode: 'weight', value: 203 });
  });
});
