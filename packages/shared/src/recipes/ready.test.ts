import { describe, expect, it } from 'vitest';
import {
  readyAgeDays,
  readyDishPatchSchema,
  readyLeftG,
  readyPortionDefault,
  readyServings,
  readyVisible,
} from './ready.js';

const dish = { id: 7, initialG: 1000, adjustG: 0 };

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

  it('adds the adjustment', () => {
    expect(
      readyLeftG({ ...dish, adjustG: -200 }, [{ readyDishId: 7, grams: 300 }]),
    ).toBe(500);
    expect(readyLeftG({ ...dish, adjustG: 150 }, [])).toBe(1150);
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
