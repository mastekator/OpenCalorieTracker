import { describe, expect, it } from 'vitest';
import {
  canCook,
  fridgeItemInputSchema,
  isStaple,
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

describe('isStaple (OCT-992)', () => {
  it.each([
    'Tap water',
    'вода',
    'Кубики льда',
    'соль',
    'Pinch of salt',
    'соль и перец по вкусу',
    'black pepper',
    'паприка молотая',
    'red pepper flakes',
    'мускатный орех',
    'щепотка соли',
    'перца по вкусу',
    'специй по вкусу',
  ])('%s is a staple', (name) => expect(isStaple(name)).toBe(true));

  it.each([
    'coconut water',
    'watermelon',
    'ice cream',
    'фруктовый лёд',
    'water chestnuts',
    'болгарский перец',
    'jalapeno',
    'chili pepper',
    'солёные огурцы',
    'вода с лимоном',
    'вода по вкусу',
    'минеральная вода',
    'sparkling water',
    'salted butter',
    'Garlic',
    'масло',
    'сахар',
    'мука',
  ])('%s is not', (name) => expect(isStaple(name)).toBe(false));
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

  it('counts two ingredients from one item against what is left (OCT-878)', () => {
    const over = r('over', [ing('Flour', 200), ing('Flour', 150)]);
    const fits = r('fits', [ing('Flour', 200), ing('Flour', 100)]);
    expect(
      writeOffPlan(over, 1, items).rows.map((x) => [x.qty, x.less]),
    ).toEqual([
      [200, false],
      [150, true],
    ]);
    expect(writeOffPlan(fits, 1, items).rows.every((x) => !x.less)).toBe(true);
    const res = canCook([over, fits], items);
    expect(res.all.map((x) => x.name)).toEqual(['fits']);
    expect(res.almost.map((x) => x.recipe.name)).toEqual(['over']);
  });

  it('never misses staples of any weight (OCT-992)', () => {
    const shake = r('shake', [
      ing('Milk', 100),
      ing('Tap water', 250),
      ing('Ice', 100),
      ing('Salt, table', 2),
    ]);
    expect(writeOffPlan(shake, 1, items).rows).toHaveLength(1);
    expect(canCook([shake], items).all).toEqual([shake]);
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
    const { creates, adds } = photoToFridge(
      [
        row('milk 2.5%', 930, { unit: 'ml' }),
        row('Apples', 450),
        row('Gouda', 200, { source: 'barcode', barcode: '4600000000001' }),
      ],
      [milk, eggs, apples, cheese],
    );
    expect(creates).toEqual([]);
    // Only what is added: the server sums with what it has (OCT-876).
    expect(adds).toEqual([
      { id: 1, qty: 930 },
      { id: 3, qty: 3 },
      { id: 4, qty: 200 },
    ]);
  });

  it('pieces without pieceG take the typed count', () => {
    expect(photoMatch({ name: 'Eggs' }, [eggs])).toMatchObject({ pcs: true });
    const { adds } = photoToFridge([row('Eggs', 550, { pieces: 10 })], [eggs]);
    expect(adds).toEqual([{ id: 2, qty: 10 }]);
  });

  it('new rows go in one POST, a skipped row goes nowhere', () => {
    const { creates, adds } = photoToFridge(
      [
        row('Tomatoes', 500),
        row('Juice', 1000, { unit: 'ml', per100: { ...per100, kcal: 9999 } }),
        row('Milk 2.5%', 500, { unit: 'ml', skip: true }),
      ],
      [milk],
    );
    expect(adds).toEqual([]);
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

  it('new rows of one product make one item: barcode, then name, same unit', () => {
    const { creates } = photoToFridge(
      [
        row('Kefir', 0.15, { unit: 'ml' }),
        row('kefir', 0.15, { unit: 'ml', barcode: '4600000000002' }),
        row('Yogurt', 0.15, { unit: 'ml' }),
        row('Kefir', 300),
        row('Kefir 1%', 500, { unit: 'ml', barcode: '4600000000002' }),
        row('kefir', 100, { unit: 'ml', skip: true }),
      ],
      [milk],
    );
    expect(creates).toEqual([
      // Summed before rounding: 0.15 + 0.15 + 500, not 0.2 + 0.2 + 500.
      expect.objectContaining({
        name: 'Kefir',
        qty: 500.3,
        unit: 'ml',
        barcode: '4600000000002',
      }),
      expect.objectContaining({ name: 'Yogurt', qty: 0.2, unit: 'ml' }),
      // g and ml don't convert without a density.
      expect.objectContaining({ name: 'Kefir', qty: 300, unit: 'g' }),
    ]);
  });

  it('two rows on one item add up', () => {
    const { adds } = photoToFridge(
      [
        row('Milk 2.5%', 500, { unit: 'ml' }),
        row('Milk 2.5%', 500, { unit: 'ml' }),
      ],
      [milk],
    );
    expect(adds).toEqual([{ id: 1, qty: 1000 }]);
  });

  it('a match with 0 typed sends nothing', () => {
    expect(
      photoToFridge([row('Milk 2.5%', 0, { unit: 'ml' })], [milk]).adds,
    ).toEqual([]);
  });

  it('restocks a run-out item instead of adding a twin (OCT-876)', () => {
    const empty = { ...milk, qty: 0 };
    expect(
      photoToFridge([row('Milk 2.5%', 1000, { unit: 'ml' })], [empty]),
    ).toEqual({
      creates: [],
      adds: [{ id: 1, qty: 1000 }],
    });
    // Writing off still skips it.
    expect(matchIngredient({ name: 'Milk 2.5%', grams: 100 }, [empty])).toBe(
      null,
    );
  });
});
