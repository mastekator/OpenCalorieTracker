import { describe, expect, it } from 'vitest';
import type { HistoryDish } from '../../data/DataContext';
import { PILAF, SALAD, SHAKE } from '../kitchen/fixtures';
import { ownIdeas } from './ownIdeas';

const dish = (name: string, kcal: number, proteinG = 10): HistoryDish => ({
  name,
  grams: 200,
  kcal,
  proteinG,
  fatG: 5,
  carbsG: 30,
  eatenAt: '2026-11-01T12:00:00.000Z',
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
    expect(ownIdeas([dish('Cake', 900)], [], left)).toEqual([]);
    expect(ownIdeas([], [], left)).toEqual([]);
  });

  it('a recipe is one serving; drinks and recipes without servings stay out; a logged recipe comes once', () => {
    const pilaf = { ...PILAF, per100: null };
    const own = ownIdeas(
      [dish(PILAF.name, 300)],
      [pilaf, { ...SHAKE, isDrink: true }, SALAD],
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
