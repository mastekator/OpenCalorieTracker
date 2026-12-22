import { describe, expect, it } from 'vitest';
import type { PackageDish } from '@oct/shared';
import { baseReliable, foodIndex } from '../foods/search.js';
import { aiMicros, photoMicros } from './base.js';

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

describe('photoMicros (ADR-0074 §3)', () => {
  const dish = (over: Partial<PackageDish> = {}): PackageDish => ({
    name: 'Dish',
    grams: 200,
    kcal: 178,
    proteinG: 2,
    fatG: 1,
    carbsG: 45,
    confidence: 0.9,
    ...over,
  });
  const run = (food: string | null, over?: Partial<PackageDish>) => {
    const d = dish(over);
    return { d, got: photoMicros([d], [{ ...d, food }], index)[0]! };
  };

  it('gives the food values for the grams, marked photo; nothing else changes', () => {
    const { d, got } = run('banana, raw');
    const { micros: m, ...rest } = got;
    const banana = index.find((f) => f.food.names.en === 'Banana')!.food;
    expect(rest).toEqual(d);
    expect(m!.photo).toEqual({});
    expect(m!.potassiumMg).toBeCloseTo(banana.micros!.potassiumMg! * 2);
    expect(m!.fiberG).toBeCloseTo(banana.micros!.fiberG! * 2);
  });

  it('counts a drink the same way, whatever its unit', () => {
    for (const unit of ['ml', 'g'] as const)
      expect(
        run('orange juice, raw', { unit, kcal: 94 }).got.micros!.vitCMg,
      ).toBeGreaterThan(50);
  });

  it('a key the food lacks is unknown, the model fiber does not fill it', () => {
    const { got } = run('chicken breast, raw', { kcal: 240, fiberG: 1 });
    expect(got.micros).not.toHaveProperty('fiberG');
    expect(got.micros!.sodiumMg).toBeGreaterThan(0);
  });

  it.each<[string, string | null, Partial<PackageDish>]>([
    ['kcal more than 40 % off', 'banana, raw', { kcal: 260 }],
    ['0 kcal', 'banana, raw', { kcal: 0 }],
    ['0 g', 'banana, raw', { grams: 0 }],
    ['a composite dish', null, {}],
    ['a label', 'banana, raw', { label: true }],
    ['a barcode', 'banana, raw', { barcode: '4006381333931' }],
    ['printed micros', 'banana, raw', { micros: { vitCMg: 1 } }],
  ])('adds nothing for %s', (_, food, over) => {
    const { d, got } = run(food, over);
    expect(got).toEqual(d);
  });
});
