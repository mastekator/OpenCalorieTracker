import { describe, expect, it } from 'vitest';
import {
  addDays,
  fridgeItemInputSchema,
  mealInputSchema,
  profileRequestSchema,
  sumDay,
} from '@oct/shared';
import { BIG_DAY, EMPTY_DAY, seed } from './seed';

const today = '2026-11-30';

describe('seed', () => {
  const { profile, meals, fridge, recipe } = seed(today, 'en', 180);

  it('gives valid fridge items, two of them in the recipe (OCT-835)', () => {
    for (const i of fridge)
      expect(fridgeItemInputSchema.safeParse(i).success).toBe(true);
    const names = new Set(fridge.map((i) => i.name));
    expect(recipe.ingredients.filter((i) => names.has(i.name))).toHaveLength(2);
  });

  it('gives valid inputs with unique clientIds', () => {
    expect(profileRequestSchema.safeParse(profile).success).toBe(true);
    for (const m of meals)
      expect(mealInputSchema.safeParse(m).success).toBe(true);
    expect(new Set(meals.map((m) => m.clientId)).size).toBe(meals.length);
  });

  it('covers 14 days in a row up to today, one of them empty', () => {
    const days = new Set(meals.map((m) => m.localDate));
    expect(days.size).toBe(13);
    for (let d = -13; d <= 0; d++)
      expect(days.has(addDays(today, d))).toBe(d !== EMPTY_DAY);
  });

  it('today has breakfast and lunch only', () => {
    expect(
      meals.filter((m) => m.localDate === today).map((m) => m.mealType),
    ).toEqual(['breakfast', 'lunch']);
  });

  it('keeps days around the norm, one day over it', () => {
    const kcal = (date: string) =>
      sumDay(meals.filter((m) => m.localDate === date).flatMap((m) => m.items))
        .kcal;
    for (let d = -13; d < 0; d++) {
      if (d === EMPTY_DAY) continue;
      const k = kcal(addDays(today, d));
      if (d === BIG_DAY) expect(k).toBeGreaterThan(2300);
      else expect(k > 1000 && k < 2300, `day ${d}: ${k}`).toBe(true);
    }
  });

  it('puts meals at local time on their day', () => {
    const lunch = meals.find(
      (m) => m.localDate === today && m.mealType === 'lunch',
    )!;
    expect(lunch.eatenAt).toBe('2026-11-30T10:00:00.000Z');
  });

  it('names dishes in the locale', () => {
    expect(meals[0]!.items[0]!.name).toBe('Scrambled eggs');
    expect(seed(today, 'ru', 0).meals[0]!.items[0]!.name).toBe('Яичница');
  });
});
