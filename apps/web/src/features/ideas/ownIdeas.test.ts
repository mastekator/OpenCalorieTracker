import { describe, expect, it } from 'vitest';
import type { FrequentDish } from '../../data/DataContext';
import { PILAF, SALAD, SHAKE } from '../kitchen/fixtures';
import { forMeal, ownIdeas } from './ownIdeas';

const dish = (
  name: string,
  kcal: number,
  proteinG = 10,
  byMeal: FrequentDish['byMeal'] = { lunch: 1 },
): FrequentDish => ({
  name,
  grams: 200,
  kcal,
  proteinG,
  fatG: 5,
  carbsG: 30,
  eatenAt: '2026-11-01T12:00:00.000Z',
  times: Object.values(byMeal).reduce((a, b) => a + b, 0),
  byMeal,
});
const left = { kcal: 600, proteinG: 40, fatG: 20, carbsG: 60 };

describe('ownIdeas (ADR-0054 §4)', () => {
  it('keeps what fits, closest first, at most 3, with what is left after each', () => {
    const own = ownIdeas(
      [
        dish('Cake', 900),
        dish('Soup', 200),
        dish('Chicken', 500, 38),
        dish('Toast', 150),
        dish('Rice', 400),
      ],
      [],
      'lunch',
      left,
    );
    expect(own.map((o) => o.name)).toEqual(['Chicken', 'Rice', 'Soup']);
    expect(own[0]!.left).toEqual({
      kcal: 100,
      proteinG: 2,
      fatG: 15,
      carbsG: 30,
    });
  });

  it('nothing fits or no history: nothing', () => {
    expect(ownIdeas([dish('Cake', 900)], [], 'lunch', left)).toEqual([]);
    expect(ownIdeas([], [], 'lunch', left)).toEqual([]);
  });

  it('a recipe is one serving; drinks and recipes without servings stay out; a logged recipe comes once', () => {
    const pilaf = { ...PILAF, per100: null };
    const own = ownIdeas(
      [dish(PILAF.name, 300)],
      [pilaf, { ...SHAKE, isDrink: true }, SALAD],
      'lunch',
      { kcal: 1500 },
    );
    expect(own).toHaveLength(1);
    expect(own[0]).toMatchObject({
      name: PILAF.name,
      grams: 350,
      recipe: pilaf,
    });
  });
});

describe('dishes by meal (ADR-0080 §5)', () => {
  const breakfast = { breakfast: 1 };
  const names = (list: { name: string }[]) => list.map((d) => d.name);
  const many = (n: number, name: string, kcal: number, byMeal = breakfast) =>
    Array.from({ length: n }, (_, i) => dish(`${name} ${i}`, kcal, 1, byMeal));

  it('forMeal: this meal by its own count, ties newest first, then the rest as they were', () => {
    const list = [
      dish('Borscht', 300, 10, { lunch: 9 }),
      dish('Eggs', 300, 10, { lunch: 5, breakfast: 2 }),
      dish('Oats', 300, 10, { breakfast: 4 }),
      dish('Toast', 300, 10, { dinner: 3 }),
      {
        ...dish('Yogurt', 300, 10, { breakfast: 2 }),
        eatenAt: '2026-11-02T08:00:00.000Z',
      },
    ];
    expect(names(forMeal(list, 'breakfast'))).toEqual([
      'Oats',
      'Yogurt',
      'Eggs',
      'Borscht',
      'Toast',
    ]);
  });

  it('three of this meal fit: no other meals, even a closer one', () => {
    const own = ownIdeas(
      [dish('Borscht', 590, 40), ...many(3, 'Oats', 200)],
      [],
      'breakfast',
      left,
    );
    expect(names(own).sort()).toEqual(['Oats 0', 'Oats 1', 'Oats 2']);
  });

  it('fewer than three fit: other meals are added and ranked together', () => {
    const own = ownIdeas(
      [dish('Borscht', 590, 40), ...many(2, 'Oats', 200)],
      [],
      'breakfast',
      left,
    );
    expect(names(own)).toEqual(['Borscht', 'Oats 0', 'Oats 1']);
  });

  it('ten of this meal, one fits: those that do not fit take no place', () => {
    const own = ownIdeas(
      [
        ...many(9, 'Cake', 900),
        dish('Oats', 200, 10, breakfast),
        dish('Borscht', 590, 40),
      ],
      [],
      'breakfast',
      left,
    );
    expect(names(own)).toEqual(['Borscht', 'Oats']);
  });

  it('three of this meal fit past the first ten: still no other meals', () => {
    const own = ownIdeas(
      [
        ...many(10, 'Cake', 900),
        ...many(3, 'Oats', 200),
        dish('Borscht', 590, 40),
      ],
      [],
      'breakfast',
      left,
    );
    expect(names(own).sort()).toEqual(['Oats 0', 'Oats 1', 'Oats 2']);
  });

  it('ten candidates at most: a closer eleventh stays out, of this meal or another', () => {
    const best = (byMeal: FrequentDish['byMeal']) =>
      dish('Best', 590, 40, byMeal);
    expect(
      names(
        ownIdeas(
          [...many(10, 'Oats', 200), best(breakfast)],
          [],
          'breakfast',
          left,
        ),
      ),
    ).not.toContain('Best');
    const others = Array.from({ length: 9 }, (_, i) => dish(`Soup ${i}`, 200));
    expect(
      names(
        ownIdeas(
          [dish('Oats', 200, 10, breakfast), ...others, best({ lunch: 1 })],
          [],
          'breakfast',
          left,
        ),
      ),
    ).not.toContain('Best');
  });
});
