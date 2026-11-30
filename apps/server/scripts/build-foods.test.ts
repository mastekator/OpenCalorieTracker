import { describe, expect, it } from 'vitest';
import {
  buildFood,
  kcalOf,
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
});
