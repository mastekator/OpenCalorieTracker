import { describe, expect, it } from 'vitest';
import {
  mealItemInputSchema,
  type DishIngredient,
  type PackageDish,
} from '@oct/shared';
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

describe('photoMicros of a composite dish (ADR-0074 §3)', () => {
  // Per 100 g in the built-in database: banana 89 kcal, raw cabbage 25 kcal.
  const banana = (grams: number, kcal = grams * 0.89): DishIngredient => ({
    name: 'Банан',
    food: 'banana, raw',
    grams,
    kcal,
  });
  const other = (grams: number, kcal: number): DishIngredient => ({
    name: 'Соус',
    food: null,
    grams,
    kcal,
  });
  const run = (
    ingredients: DishIngredient[],
    over: Partial<PackageDish> = {},
    food: string | null = null,
  ) => {
    const d: PackageDish = {
      name: 'Dish',
      grams: 200,
      kcal: 178,
      proteinG: 2,
      fatG: 1,
      carbsG: 45,
      confidence: 0.9,
      ...over,
    };
    return {
      d,
      got: photoMicros([d], [{ ...d, food, ingredients }], index)[0]!,
    };
  };
  const food100 = index.find((f) => f.food.names.en === 'Banana')!.food.micros!;

  it('scales the ingredients to the dish weight and sums them; nothing else changes', () => {
    // 100 g of ingredients for a 200 g dish: all doubled.
    const { d, got } = run([banana(50), banana(50)]);
    const { micros, ...rest } = got;
    expect(rest).toEqual(d);
    expect(micros!.potassiumMg).toBeCloseTo(food100.potassiumMg! * 2);
    expect(micros!.fiberG).toBeCloseTo(food100.fiberG! * 2);
    expect(micros).not.toHaveProperty('known');
    expect(micros!.photo).toEqual({
      items: [
        { name: 'Банан', grams: 100, known: true },
        { name: 'Банан', grams: 100, known: true },
      ],
    });
    expect(
      mealItemInputSchema.safeParse({ ...got, source: 'ai' }).success,
    ).toBe(true);
  });

  it('known is the kcal share, at most 0.99 with a 0 kcal gap', () => {
    const part = run([banana(150, 133.5), other(50, 44.5)]).got.micros!;
    expect(part.known!.potassiumMg).toBeCloseTo(0.75);
    expect(part.photo!.items![1]).toEqual({
      name: 'Соус',
      grams: 50,
      known: false,
    });
    const gap = run([banana(199, 178), other(1, 0)]).got.micros!;
    expect(gap.known!.potassiumMg).toBe(0.99);
  });

  it('exactly half of the kcal found counts, less is no data', () => {
    expect(run([banana(100, 89), other(100, 89)]).got.micros).toBeDefined();
    expect(run([banana(100, 88), other(100, 90)]).got.micros).toBeUndefined();
  });

  it('exactly 40 % off the dish kcal counts, more is no data', () => {
    const at = (total: number) =>
      run([banana(75, total / 2), banana(75, total / 2)], {
        grams: 150,
        kcal: 100,
      }).got.micros;
    expect(at(140)).toBeDefined();
    expect(at(141)).toBeUndefined();
    const low = (kcal: number) =>
      run([banana(100, 60)], { grams: 100, kcal }).got.micros;
    expect(low(100)).toBeDefined();
    expect(low(101)).toBeUndefined();
  });

  it('takes the model fiber as complete, or the sum', () => {
    const rows = [banana(150, 133.5), other(50, 44.5)];
    const own = run(rows, { fiberG: 9 }).got.micros!;
    expect(own.fiberG).toBe(9);
    expect(own.known).not.toHaveProperty('fiberG');
    expect(own.known).toHaveProperty('potassiumMg');
    const summed = run(rows).got.micros!;
    expect(summed.fiberG).toBeCloseTo(food100.fiberG! * 1.5);
    expect(summed.known!.fiberG).toBeCloseTo(0.75);
  });

  it('a named food that is not found falls back to the ingredients; a found one wins', () => {
    const rows = [banana(200)];
    expect(
      run(rows, {}, 'dragon tail, raw').got.micros!.photo!.items,
    ).toHaveLength(1);
    expect(run(rows, {}, 'banana, raw').got.micros!.photo).toEqual({});
  });

  it.each<[string, DishIngredient[], Partial<PackageDish>]>([
    ['no ingredients', [], {}],
    ['a 0 kcal dish', [banana(200)], { kcal: 0 }],
    ['0 kcal ingredients', [other(200, 0)], {}],
    ['0 kcal of both', [other(200, 0)], { kcal: 0 }],
    ['0 g', [banana(200)], { grams: 0 }],
    ['a label', [banana(200)], { label: true }],
    ['a barcode', [banana(200)], { barcode: '4006381333931' }],
  ])('adds nothing for %s', (_, rows, over) => {
    const { d, got } = run(rows, over);
    expect(got).toEqual(d);
  });
});
