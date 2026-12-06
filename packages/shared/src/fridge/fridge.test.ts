import { describe, expect, it } from 'vitest';
import {
  canCook,
  fridgeItemInputSchema,
  matchIngredient,
  photoMatch,
  photoToFridge,
  type PhotoFridgeRow,
  toItemQty,
  writeOffPlan,
  type FridgeItem,
} from './fridge.js';

const item = (id: number, over: Partial<FridgeItem> = {}): FridgeItem => ({
  id,
  name: `Item ${id}`,
  qty: 500,
  unit: 'g',
  pieceG: null,
  per100: null,
  source: 'manual',
  foodId: null,
  barcode: null,
  createdAt: '2026-12-01T08:00:00.000Z',
  deletedAt: null,
  ...over,
});

const ing = (name: string, grams: number, over = {}) => ({
  name,
  grams,
  ...over,
});

describe('fridgeItemInputSchema', () => {
  const base = { name: 'Eggs', qty: 10, unit: 'pcs', source: 'manual' };
  it.each([
    ['a plain item', base, true],
    ['pieceG on pcs', { ...base, pieceG: 55 }, true],
    ['pieceG on grams', { ...base, unit: 'g', pieceG: 55 }, false],
    ['qty 0', { ...base, qty: 0 }, true],
    ['qty over 100 000', { ...base, qty: 100001 }, false],
    ['name of 121 chars', { ...base, name: 'x'.repeat(121) }, false],
    [
      'all of per100',
      { ...base, per100: { kcal: 150, proteinG: 13, fatG: 11, carbsG: 1 } },
      true,
    ],
    ['part of per100', { ...base, per100: { kcal: 150 } }, false],
    ['foodId on a manual item', { ...base, foodId: 'usda:1' }, false],
    [
      'foodId on a food item',
      { ...base, source: 'food', foodId: 'usda:1' },
      true,
    ],
    ['a bad barcode', { ...base, barcode: '123' }, false],
  ])('%s', (_, input, ok) => {
    expect(fridgeItemInputSchema.safeParse(input).success).toBe(ok);
  });
});

describe('toItemQty', () => {
  it.each([
    ['g → g', 150, { unit: 'g', pieceG: null }, 150],
    ['ml → ml 1:1', 200, { unit: 'ml', pieceG: null }, 200],
    ['g → pcs via pieceG', 110, { unit: 'pcs', pieceG: 55 }, 2],
    ['pcs without pieceG', 110, { unit: 'pcs', pieceG: null }, null],
  ] as const)('%s', (_, grams, it, qty) => {
    expect(toItemQty(grams, it)).toBe(qty);
  });
});

describe('matchIngredient', () => {
  const byLink = item(1, { name: 'Other' });
  const byFood = item(2, { name: 'Other', source: 'food', foodId: 'usda:7' });
  const byCode = item(3, { name: 'Other', barcode: '4600000000008' });
  const byName = item(4, { name: '  milk ' });
  const all = [byName, byCode, byFood, byLink];
  const full = ing('Milk', 100, {
    fridgeItemId: 1,
    foodId: 'usda:7',
    barcode: '4600000000008',
  });

  it.each([
    ['link first', full, all, byLink, 'link'],
    ['then foodId', { ...full, fridgeItemId: 99 }, all, byFood, 'db'],
    [
      'then barcode',
      { ...full, fridgeItemId: null, foodId: null },
      all,
      byCode,
      'db',
    ],
    ['then name', ing('Milk', 100), all, byName, 'name'],
    [
      'link to a deleted item falls through',
      full,
      [{ ...byLink, deletedAt: '2026-12-02T08:00:00.000Z' }, byFood],
      byFood,
      'db',
    ],
    [
      'link to an empty item falls through',
      full,
      [{ ...byLink, qty: 0 }, byName],
      byName,
      'name',
    ],
    [
      'first in list order wins',
      ing('Milk', 100),
      [item(5, { name: 'milk' }), byName],
      item(5, { name: 'milk' }),
      'name',
    ],
  ] as const)('%s', (_, i, items, want, by) => {
    expect(matchIngredient(i, items)).toEqual({ item: want, by });
  });

  it.each([
    ['0 g', ing('Milk', 0, { fridgeItemId: 1 }), all],
    ['no match', ing('Bread', 100), all],
    ['only an empty item', ing('Milk', 100), [{ ...byName, qty: 0 }]],
  ])('%s → null', (_, i, items) => {
    expect(matchIngredient(i, items)).toBeNull();
  });
});

describe('writeOffPlan', () => {
  const flour = item(1, { name: 'Flour', qty: 300 });
  const eggs = item(2, { name: 'Eggs', unit: 'pcs', qty: 3, pieceG: 50 });
  const apples = item(3, { name: 'Apples', unit: 'pcs', qty: 4 });
  const recipe = {
    ingredients: [
      ing('Flour', 200),
      ing('Salt', 0),
      ing('Eggs', 100),
      ing('Apples', 300),
      ing('Sugar', 50),
    ],
  };
  const items = [flour, eggs, apples];

  it.each([
    [1, [200, 2, null], [false, false, false]],
    [0.5, [100, 1, null], [false, false, false]],
    [2, [400, 4, null], [true, true, false]],
  ])('× %s', (times, qty, less) => {
    const plan = writeOffPlan(recipe, times, items);
    expect(plan.rows.map((r) => r.index)).toEqual([0, 2, 3, 4]);
    expect(plan.rows.slice(0, 3).map((r) => r.qty)).toEqual(qty);
    expect(plan.rows.slice(0, 3).map((r) => r.less)).toEqual(less);
    expect(plan.rows[3]).toMatchObject({
      item: null,
      by: null,
      qty: null,
      less: false,
      unmatched: true,
    });
    expect([plan.have, plan.total]).toEqual([3, 4]);
  });
});

describe('canCook', () => {
  const items = [
    item(1, { name: 'Flour', qty: 300 }),
    item(2, { name: 'Eggs', unit: 'pcs', qty: 1 }),
    item(3, { name: 'Milk', unit: 'ml', qty: 100 }),
  ];
  const r = (name: string, ings: ReturnType<typeof ing>[], per100 = null) => ({
    name,
    per100,
    ingredients: ings,
  });
  const ok = r('ok', [ing('Flour', 200), ing('Salt', 0), ing('Eggs', 120)]);
  const one = r('one', [ing('Flour', 200), ing('Butter', 20)]);
  const two = r('two', [ing('Flour', 400), ing('Butter', 20), ing('Eggs', 50)]);
  const three = r('three', [
    ing('Milk', 500),
    ing('Butter', 20),
    ing('Sugar', 5),
  ]);
  const noIngs = {
    name: 'per100',
    per100: { kcal: 1, proteinG: 0, fatG: 0, carbsG: 0 },
    ingredients: [],
  };

  it('splits recipes into all, almost and none', () => {
    const res = canCook([ok, one, two, three, noIngs], items);
    expect(res.all.map((x) => x.name)).toEqual(['ok']);
    expect(
      res.almost.map((x) => [x.recipe.name, x.missing.map((m) => m.name)]),
    ).toEqual([
      ['one', ['Butter']],
      ['two', ['Flour', 'Butter']],
    ]);
  });
});

describe('photoToFridge', () => {
  const per100 = { kcal: 52, proteinG: 2.9, fatG: 2.5, carbsG: 4.7 };
  const row = (name: string, grams: number, over = {}): PhotoFridgeRow => ({
    name,
    grams,
    unit: 'g',
    per100,
    source: 'ai',
    ...over,
  });
  const milk = item(1, { name: 'Milk 2.5%', qty: 1000, unit: 'ml' });
  const eggs = item(2, { name: 'Eggs', qty: 4, unit: 'pcs' });
  const apples = item(3, { name: 'Apples', qty: 2, unit: 'pcs', pieceG: 150 });
  const cheese = item(4, {
    name: 'Cheese',
    qty: 100,
    barcode: '4600000000001',
  });

  it('adds grams and ml up 1:1 and pieces through pieceG', () => {
    const { creates, updates } = photoToFridge(
      [
        row('milk 2.5%', 930, { unit: 'ml' }),
        row('Apples', 450),
        row('Gouda', 200, { source: 'barcode', barcode: '4600000000001' }),
      ],
      [milk, eggs, apples, cheese],
    );
    expect(creates).toEqual([]);
    expect(updates.map((u) => [u.id, u.input.qty])).toEqual([
      [1, 1930],
      [3, 5],
      [4, 300],
    ]);
    expect(updates[0]!.input).toMatchObject({ name: 'Milk 2.5%', unit: 'ml' });
  });

  it('pieces without pieceG take the typed count', () => {
    expect(photoMatch({ name: 'Eggs' }, [eggs])).toMatchObject({ pcs: true });
    const { updates } = photoToFridge(
      [row('Eggs', 550, { pieces: 10 })],
      [eggs],
    );
    expect(updates).toEqual([
      { id: 2, input: expect.objectContaining({ qty: 14 }) },
    ]);
  });

  it('new rows go in one POST, a skipped row goes nowhere', () => {
    const { creates, updates } = photoToFridge(
      [
        row('Tomatoes', 500),
        row('Juice', 1000, { unit: 'ml', per100: { ...per100, kcal: 9999 } }),
        row('Milk 2.5%', 500, { unit: 'ml', skip: true }),
      ],
      [milk],
    );
    expect(updates).toEqual([]);
    expect(creates).toEqual([
      {
        name: 'Tomatoes',
        qty: 500,
        unit: 'g',
        per100,
        source: 'ai',
        barcode: null,
      },
      {
        name: 'Juice',
        qty: 1000,
        unit: 'ml',
        per100: null,
        source: 'ai',
        barcode: null,
      },
    ]);
    creates.forEach((c) =>
      expect(fridgeItemInputSchema.safeParse(c).success).toBe(true),
    );
  });

  it('two rows on one item add up', () => {
    const { updates } = photoToFridge(
      [
        row('Milk 2.5%', 500, { unit: 'ml' }),
        row('Milk 2.5%', 500, { unit: 'ml' }),
      ],
      [milk],
    );
    expect(updates.map((u) => u.input.qty)).toEqual([2000]);
  });
});
