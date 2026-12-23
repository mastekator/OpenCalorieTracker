import { describe, expect, it } from 'vitest';
import {
  dishItemInputSchema,
  mealItemInputSchema,
  type MealItem,
  type MealItemInput,
} from '../meals.js';
import { MICRO_KEYS } from '../micros/micros.js';
import { readyLeftG, readyVisible } from '../recipes/ready.js';
import { dayFacts } from '../streaks/streaks.js';
import { inputItem } from './copy.js';
import { splitItems } from './split.js';

const pizza = {
  name: 'Pizza',
  grams: 457.3,
  unit: 'g',
  kcal: 1201.7,
  proteinG: 47.3,
  fatG: 51.9,
  carbsG: 133.1,
  source: 'ai',
  aiGrams: 433.1,
  micros: {
    ...Object.fromEntries(MICRO_KEYS.map((k, i) => [k, 0.37 + i / 7])),
    known: { ironMg: 0.5 },
  },
} satisfies MealItemInput;
const quick = {
  source: 'quick',
  name: 'Cafe',
  kcal: 501,
  proteinG: 20,
  fatG: 7,
  carbsG: 33,
} satisfies MealItemInput;

const RATIOS = [
  [2, 1],
  [4, 1],
  [7, 3],
  [8, 3],
  [12, 11],
] as const;

describe('splitItems (ADR-0073 §1)', () => {
  it.each(RATIOS)(
    '%d parts, %d mine: the shares add up to the whole',
    (p, m) => {
      const { mine, given } = splitItems([pizza], p, m)!;
      const [a, b] = [mine[0]!, given[0]!];
      for (const k of [
        'grams',
        'aiGrams',
        'kcal',
        'proteinG',
        'fatG',
        'carbsG',
      ] as const)
        expect(a[k] + b[k], k).toBeCloseTo(pizza[k], 9);
      const micros = (i: typeof a) =>
        i.micros as unknown as Record<string, number>;
      for (const k of MICRO_KEYS)
        expect(micros(a)[k]! + micros(b)[k]!, k).toBeCloseTo(
          micros(pizza as typeof a)[k]!,
          9,
        );
      // Within the rounding of the grams, mine is its parts of the whole.
      expect(Math.abs(a.grams - (pizza.grams * m) / p)).toBeLessThan(0.051);
      // The density and the known shares stay; both can be saved as they are.
      for (const i of [a, b]) {
        expect(i.kcal / i.grams).toBeCloseTo(pizza.kcal / pizza.grams, 9);
        expect(i.micros.known).toEqual({ ironMg: 0.5 });
        expect(dishItemInputSchema.safeParse(i).error).toBeUndefined();
      }
      expect(a).toMatchObject({ givenG: b.grams });
      expect(b).not.toHaveProperty('givenG');
    },
  );

  it('keeps unknown values unknown on both sides (AC-B.5)', () => {
    const { mine, given } = splitItems(
      [
        { ...pizza, aiGrams: undefined, micros: { fiberG: 4 } },
        { ...pizza, aiGrams: undefined, micros: undefined },
      ],
      2,
      1,
    )!;
    for (const [a, b] of [mine, given]) {
      expect(a!.micros).toEqual({ fiberG: expect.closeTo(2, 1) });
      expect(a).not.toHaveProperty('aiGrams');
      expect(b).not.toHaveProperty('micros');
    }
  });

  it('shares whole kcal of a dish with only kcal, mine rounded up (AC-B.6)', () => {
    const { mine, given } = splitItems([quick], 2, 1)!;
    expect(mine).toEqual([
      { ...quick, kcal: 251, proteinG: 10, fatG: 3.5, carbsG: 16.5 },
    ]);
    expect(given).toEqual([
      { ...quick, kcal: 250, proteinG: 10, fatG: 3.5, carbsG: 16.5 },
    ]);
    for (const i of [...mine, ...given])
      expect(mealItemInputSchema.safeParse(i).error).toBeUndefined();
  });

  it.each([
    ['0.075 g would round up to 0.1', { ...pizza, grams: 0.3 }, 4, 1, false],
    ['exactly 0.1 g', { ...pizza, grams: 0.3 }, 3, 1, true],
    ['the other share is too small', { ...pizza, grams: 1 }, 12, 11, false],
    ['0.5 kcal would round up to 1', { ...quick, kcal: 2 }, 4, 1, false],
    ['nothing left for the other', { ...quick, kcal: 5 }, 12, 11, false],
    ['exactly 1 kcal', { ...quick, kcal: 12 }, 12, 11, true],
  ])('too small (E-2): %s', (_, item: MealItemInput, p, m, ok) => {
    // One such dish refuses the whole meal.
    expect(splitItems<MealItemInput>([pizza, item], p, m) !== null).toBe(ok);
  });

  it('forgets the AI grams of both when a share of them is too small', () => {
    const { mine, given } = splitItems([{ ...pizza, aiGrams: 0.1 }], 2, 1)!;
    expect(mine[0]).not.toHaveProperty('aiGrams');
    expect(given[0]).not.toHaveProperty('aiGrams');
  });

  it.each(RATIOS)(
    'an unedited AI weight stays unedited for streaks at %d/%d',
    (p, m) => {
      const { mine, given } = splitItems([{ ...pizza, aiGrams: 457.3 }], p, m)!;
      const [day] = dayFacts([
        {
          localDate: '2026-12-22',
          tzOffsetMin: 0,
          loggedAt: '2026-12-22T10:00:00.000Z',
          items: [...mine, ...given],
        } as never,
      ]);
      expect(day!.preciseDishes).toBe(0);
    },
  );

  it('a repeated split adds up what was given; the leftovers do not move (AC-I.2)', () => {
    const dish = { id: 3, initialG: 1000, adjustG: 0, discardedAt: null };
    const stew = {
      ...pizza,
      grams: 57.1,
      source: 'recipe',
      readyDishId: 3,
    } as unknown as MealItem;
    const once = splitItems([stew], 3, 2)!.mine;
    const twice = splitItems(once, 2, 1)!.mine;
    expect(twice[0]!.grams! + twice[0]!.givenG!).toBeCloseTo(57.1, 9);
    expect(readyLeftG(dish, [stew])).toBe(942.9);
    expect(readyLeftG(dish, once)).toBe(942.9);
    expect(readyLeftG(dish, twice)).toBe(942.9);
    expect(inputItem(once[0]!)).toMatchObject({ givenG: once[0]!.givenG });
  });

  it('all of a ready dish split leaves nothing in leftovers, no float tail', () => {
    const dish = { id: 3, initialG: 0.9, adjustG: 0, discardedAt: null };
    const all = { ...pizza, grams: 0.9, readyDishId: 3 };
    const { mine } = splitItems([all], 4, 1)!;
    const left = readyLeftG(dish, mine);
    expect(left).toBe(0);
    expect(readyVisible(dish, left)).toBe(false);
  });
});
