import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Food } from '@oct/shared';
import {
  buildFood,
  kcalOf,
  microsOf,
  parseCsv,
  parseTsv,
  portionKind,
  type UsdaPortion,
} from './build-foods.js';

const n = (o: Record<string, number>) => new Map(Object.entries(o));
const macros = { '1003': 3.3, '1004': 1, '1005': 4.8 };
const portion = (
  unit: string,
  modifier: string,
  amount: number,
  grams: number,
): UsdaPortion => ({
  unit,
  modifier,
  amount,
  grams,
});

describe('parseCsv', () => {
  it('reads quoted commas, doubled quotes and newlines', () => {
    expect(parseCsv('"a","b"\r\n"1, x","say ""hi""\nthere"\n"2",""\n')).toEqual(
      [
        { a: '1, x', b: 'say "hi"\nthere' },
        { a: '2', b: '' },
      ],
    );
  });
});

describe('portionKind', () => {
  it('maps USDA measures to our kinds and drops the rest', () => {
    expect(portionKind('undetermined', 'cup, chopped')).toEqual(['cup', 0]);
    expect(portionKind('tablespoon', '')).toEqual(['tbsp', 0]);
    expect(portionKind('undetermined', 'medium (7" long)')).toEqual([
      'piece',
      0,
    ]);
    expect(portionKind('undetermined', 'fl oz')).toBeUndefined();
    expect(portionKind('undetermined', 'oz')).toBeUndefined();
    expect(portionKind('', '')).toBeUndefined();
  });
});

describe('kcalOf', () => {
  it('takes 1008, then 2048, then 2047', () => {
    expect(kcalOf(n({ '2047': 3, '2048': 2, '1008': 1 }))).toBe(1);
    expect(kcalOf(n({ '2047': 3, '2048': 2 }))).toBe(2);
    expect(kcalOf(n({ '2047': 3 }))).toBe(3);
    expect(kcalOf(n({}))).toBeUndefined();
  });
});

describe('parseTsv', () => {
  it('skips the header and rejects a broken line', () => {
    expect(parseTsv('fdc_id\tru\ten\tper\n1\tЯблоко\tApple, raw\tg\n')).toEqual(
      [{ fdcId: '1', ru: 'Яблоко', en: 'Apple, raw', per: 'g' }],
    );
    expect(() => parseTsv('h\n1\tЯблоко\tApple\tkg\n')).toThrow(/line 2/);
  });
});

describe('buildFood', () => {
  const row = { fdcId: '7', ru: 'Яблоко', en: 'Apple, raw', per: 'g' as const };

  it('keeps one portion per kind: grams per unit, plainest measure first', () => {
    const food = buildFood(row, n({ '1008': 52.4, ...macros }), [
      portion('undetermined', 'cup, sliced', 1, 109),
      portion('undetermined', 'cup', 0.5, 62.5),
      portion('undetermined', 'large (3-1/4" dia)', 1, 223),
      portion('undetermined', 'medium (3" dia)', 1, 182),
      portion('undetermined', 'oz', 1, 28.35),
      portion('undetermined', 'tbsp', 0, 10),
    ]);
    expect(food).toEqual({
      id: 'usda:7',
      names: { en: 'Apple, raw', ru: 'Яблоко' },
      kcal: 52,
      protein: 3.3,
      fat: 1,
      carbs: 4.8,
      per: 'g',
      portions: [
        { kind: 'cup', g: 125 },
        { kind: 'piece', g: 182 },
      ],
    });
  });

  it('converts a drink to 100 ml by its cup density, glass = 250 ml', () => {
    const food = buildFood(
      { ...row, per: 'ml' },
      n({ '1008': 61, ...macros }),
      [
        portion('undetermined', 'cup', 1, 244),
        portion('undetermined', 'tbsp', 1, 15.3),
      ],
    );
    expect(food.kcal).toBe(63);
    expect(food.protein).toBe(3.4);
    expect(food.portions).toEqual([
      { kind: 'tbsp', g: 15 },
      { kind: 'glass', g: 250 },
    ]);
  });

  it('fails on a food without energy instead of writing 0', () => {
    expect(() => buildFood(row, n(macros), [])).toThrow(/usda:7 .* no kcal/);
    expect(() => buildFood(row, undefined, [])).toThrow(/no kcal/);
  });

  it('adds micros per 100 ml for a drink, leaving out the unknown', () => {
    const food = buildFood(
      { ...row, per: 'ml' },
      n({ '1008': 61, ...macros, '1087': 113, '1093': 43, '1114': 1.3 }),
      [portion('undetermined', 'cup', 1, 244)],
    );
    expect(food.micros).toEqual({ calciumMg: 117, sodiumMg: 44, vitDMcg: 1.3 });
  });
});

describe('microsOf', () => {
  it('drops a missing, negative or broken value; nothing known gives no object', () => {
    expect(
      microsOf(n({ '1079': 2.24, '1089': 2.71, '1162': 28.1, '1092': -1 }), 1),
    ).toEqual({ fiberG: 2.2, ironMg: 2.7, vitCMg: 28 });
    expect(microsOf(n({ '1114': 300 }), 1)).toBeUndefined();
    expect(microsOf(n({}), 1)).toBeUndefined();
  });
});

describe('foods.json', () => {
  const foods = JSON.parse(
    readFileSync(new URL('../data/foods.json', import.meta.url), 'utf8'),
  ) as Food[];
  const micros = (id: string) => foods.find((f) => f.id === id)?.micros;

  it('carries USDA micros of known foods', () => {
    expect(micros('usda:168462')).toEqual({
      fiberG: 2.2,
      sodiumMg: 79,
      potassiumMg: 558,
      calciumMg: 99,
      ironMg: 2.7,
      magnesiumMg: 79,
      vitCMg: 28,
      vitDMcg: 0,
    });
    expect(micros('usda:171287')).toMatchObject({ vitDMcg: 2, ironMg: 1.8 });
    // Whole milk per 100 ml: 113 mg calcium per 100 g × cup density.
    expect(micros('usda:172217')).toMatchObject({ calciumMg: 117 });
  });

  it('has the homemade stocks per 100 g (OCT-1473)', () => {
    const cup = [{ kind: 'cup', g: 240 }];
    expect(foods.find((f) => f.id === 'usda:172883')).toMatchObject({
      kcal: 13,
      protein: 2,
      fat: 0.1,
      carbs: 1.2,
      per: 'g',
      portions: cup,
    });
    expect(foods.find((f) => f.id === 'usda:172884')).toMatchObject({
      kcal: 36,
      protein: 2.5,
      fat: 1.2,
      carbs: 3.5,
      per: 'g',
      portions: cup,
    });
  });

  it('has no key for an unknown value', () => {
    expect(micros('usda:170554')).not.toHaveProperty('vitDMcg');
    expect(micros('usda:170554')).toMatchObject({ fiberG: 34 });
  });
});
