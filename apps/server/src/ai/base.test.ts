import { describe, expect, it } from 'vitest';
import { foodIndex } from '../foods/search.js';
import { aiMicros, baseReliable } from './base.js';

const index = foodIndex();
const micros = (row: Partial<Parameters<typeof aiMicros>[0]>) =>
  aiMicros(
    { food: null, fiber100: null, kcal100: 0, grams: 100, ...row },
    index,
  );

describe('baseReliable', () => {
  it('agrees within BASE_MAX_DIFF, and near 0 for a 0 kcal food', () => {
    expect(baseReliable(25, 25)).toBe(true);
    expect(baseReliable(35, 25)).toBe(true);
    expect(baseReliable(36, 25)).toBe(false);
    expect(baseReliable(0, 25)).toBe(false);
    expect(baseReliable(0, 0)).toBe(true);
    expect(baseReliable(5, 0)).toBe(true);
    expect(baseReliable(6, 0)).toBe(false);
    expect(baseReliable(NaN, 0)).toBe(false);
  });
});

describe('aiMicros', () => {
  it('takes the food database values for a reliable match; its fiber wins over the model', () => {
    const m = micros({
      food: 'cabbage, raw',
      kcal100: 25,
      fiber100: 3,
      grams: 340,
    })!;
    expect(m.fiberG).toBeCloseTo(8.5);
    expect(m.vitCMg).toBeCloseTo(125.8);
    expect(m.sodiumMg).toBeCloseTo(61.2);
  });

  it('kcal too far from the food: only the model fiber', () => {
    expect(
      micros({ food: 'cabbage, raw', kcal100: 60, fiber100: 3, grams: 340 }),
    ).toEqual({ fiberG: 10.2 });
  });

  it('salt: 0 kcal matches the 0 kcal food, sodium from the database; 10 kcal does not', () => {
    const m = micros({ food: 'salt, raw', kcal100: 0, fiber100: 0, grams: 3 })!;
    expect(m.fiberG).toBe(0);
    expect(m.sodiumMg).toBeCloseTo(1162.74);
    expect(
      micros({ food: 'salt, raw', kcal100: 10, fiber100: 0, grams: 3 }),
    ).toEqual({ fiberG: 0 });
  });

  it('no food (a composite) or no match: only the model fiber; nothing known: undefined', () => {
    expect(micros({ fiber100: 0.5, kcal100: 680, grams: 30 })).toEqual({
      fiberG: 0.15,
    });
    expect(micros({ food: 'water, raw', fiber100: 0 })).toEqual({ fiberG: 0 });
    expect(micros({ kcal100: 680, grams: 30 })).toBeUndefined();
  });

  it('a food without fiber in the database takes the model fiber beside its own values', () => {
    const m = micros({
      food: 'chicken breast, raw',
      kcal100: 120,
      fiber100: 0,
      grams: 400,
    })!;
    expect(m.fiberG).toBe(0);
    expect(m.sodiumMg).toBeCloseTo(264);
  });

  it('fiber above the cap (heavier than the ingredient) is dropped, the database values stay', () => {
    const m = micros({
      food: 'cabbage, raw',
      kcal100: 25,
      fiber100: 150,
      grams: 100,
    })!;
    expect(m.fiberG).toBe(2.5);
    expect(m.vitCMg).toBe(37);
    expect(micros({ fiber100: 150 })).toBeUndefined();
    expect(micros({ fiber100: -1 })).toBeUndefined();
  });

  it('0 g (to taste): no micronutrients', () => {
    expect(
      micros({ food: 'salt, raw', fiber100: 0, grams: 0 }),
    ).toBeUndefined();
  });
});
