import { describe, expect, it } from 'vitest';
import {
  pickReady,
  readyAgeDays,
  readyDishPatchSchema,
  readyLeftG,
  readyPortionDefault,
  readyServings,
  readyVisible,
} from './ready.js';

const dish = { id: 7, poolG: 1000 };

describe('readyLeftG', () => {
  it.each([
    ['nothing logged', [], 1000],
    [
      'own portions only',
      [
        { readyDishId: 7, grams: 300 },
        { readyDishId: 8, grams: 500 },
        { grams: 50 },
      ],
      700,
    ],
    ['quick dish has no grams', [{ readyDishId: 7, grams: null }], 1000],
    ['more than left clamps to 0', [{ readyDishId: 7, grams: 1200 }], 0],
  ])('%s', (_, items, left) => expect(readyLeftG(dish, items)).toBe(left));

  it('takes what was given away off a corrected pool', () => {
    expect(
      readyLeftG({ ...dish, poolG: 800 }, [
        { readyDishId: 7, grams: 100, givenG: 200 },
      ]),
    ).toBe(500);
  });
});

describe('readyServings', () => {
  it.each([
    [600, 200, 3],
    [500, 200, 2.5],
    [540, 200, 2.5],
    [560, 200, 3],
    [0, 200, 0],
    [600, null, null],
  ])('%d g of %s g servings → %s', (left, serving, n) =>
    expect(readyServings(left, serving)).toBe(n),
  );
});

describe('readyVisible', () => {
  it.each([
    [null, 100, true],
    [null, 0, false],
    ['2026-12-01T10:00:00.000Z', 100, false],
  ])('discardedAt %s, left %d → %s', (discardedAt, left, shown) =>
    expect(readyVisible({ discardedAt }, left)).toBe(shown),
  );
});

describe('readyAgeDays', () => {
  const at = (d: number, h: number) => new Date(2026, 11, d, h).toISOString();
  it.each([
    [at(1, 8), new Date(2026, 11, 1, 23), 0],
    [at(1, 23), new Date(2026, 11, 2, 1), 1],
    [at(1, 12), new Date(2026, 11, 5, 9), 4],
    [new Date(2026, 10, 30, 12).toISOString(), new Date(2026, 11, 1, 12), 1],
  ])('%s → %s is %d days', (cookedAt, now, days) =>
    expect(readyAgeDays(cookedAt, now)).toBe(days),
  );
});

describe('readyPortionDefault', () => {
  it.each([
    [250, 180, 250],
    [null, 180, 180],
    [null, null, 100],
  ])('serving %s, last %s → %d', (servingG, last, g) =>
    expect(readyPortionDefault({ servingG }, last)).toBe(g),
  );
});

describe('readyDishPatchSchema', () => {
  it.each([
    [{ leftG: 300 }, true],
    [{ leftG: 0 }, true],
    [{ discarded: true }, true],
    [{ discarded: false }, true],
    [{}, false],
    [{ leftG: 300, discarded: true }, false],
    [{ leftG: -1 }, false],
  ])('%j → %s', (body, ok) =>
    expect(readyDishPatchSchema.safeParse(body).success).toBe(ok),
  );
});

describe('pickReady (ADR-0095 §2)', () => {
  const pot = (
    id: number,
    day: number,
    leftG: number,
    over: {
      person?: number;
      recipeId?: number | null;
      discardedAt?: string;
    } = {},
  ) => ({
    dish: {
      id,
      recipeId: over.recipeId === undefined ? 1 : over.recipeId,
      cookedAt: new Date(2026, 10, day, 18).toISOString(),
      discardedAt: over.discardedAt ?? null,
    },
    leftG,
    person: over.person,
  });
  const pick = (
    list: ReturnType<typeof pot>[],
    over: { grams?: number; person?: number; recipeId?: 'any' } = {},
  ) =>
    pickReady(list, {
      recipeId: 1,
      grams: 300,
      at: new Date(2026, 10, 15, 12),
      ...over,
    })?.dish.id;

  it.each([
    ['the oldest', [pot(2, 14, 900), pot(1, 13, 500)], {}, 1],
    ['the oldest with enough', [pot(1, 13, 200), pot(2, 14, 900)], {}, 2],
    ['exactly enough', [pot(1, 13, 300), pot(2, 14, 900)], {}, 1],
    ['enough in none: the fullest', [pot(1, 13, 100), pot(2, 14, 200)], {}, 2],
    [
      'the chosen fridge first, even with too little',
      [pot(1, 13, 900), pot(2, 14, 100, { person: 5 })],
      { person: 5 },
      2,
    ],
    [
      'the own fridge first when it is the chosen one',
      [pot(1, 13, 900, { person: 5 }), pot(2, 14, 900)],
      {},
      2,
    ],
    [
      'another fridge when the chosen one has none',
      [pot(1, 13, 900, { person: 5 })],
      {},
      1,
    ],
    ['cooked later on the same day', [pot(1, 15, 900)], {}, 1],
    ['cooked after the day of the meal', [pot(1, 16, 900)], {}, undefined],
    ['nothing left', [pot(1, 13, 0)], {}, undefined],
    [
      'thrown out',
      [pot(1, 13, 900, { discardedAt: '2026-11-14T08:00:00.000Z' })],
      {},
      undefined,
    ],
    ['another recipe', [pot(1, 13, 900, { recipeId: 2 })], {}, undefined],
    [
      'any recipe: the same rules for all, a deleted recipe too',
      [pot(1, 13, 200, { recipeId: 2 }), pot(2, 14, 900, { recipeId: null })],
      { recipeId: 'any' as const },
      2,
    ],
    ['no dishes', [], {}, undefined],
  ])('%s', (_, list, over, id) => expect(pick(list, over)).toBe(id));
});
