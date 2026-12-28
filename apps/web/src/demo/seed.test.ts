import { describe, expect, it } from 'vitest';
import {
  addDays,
  dayMicros,
  fridgeItemInputSchema,
  MICRO_KEYS,
  type MealItemInput,
  type Micros,
  microOverGrams,
  per100,
  mealInputSchema,
  profileRequestSchema,
  sumDay,
  topContributors,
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

  it('today’s lunch is one dish with three parts, its id is its own in each meal (OCT-1430)', () => {
    const dish = (i: MealItemInput) => ('partOf' in i ? i.partOf : undefined);
    const bowls = meals.filter((m) => m.items.some(dish));
    const lunch = bowls.at(-1)!;
    expect([lunch.localDate, lunch.mealType]).toEqual([today, 'lunch']);
    expect(lunch.items.map((i) => dish(i)?.name)).toEqual(
      Array(3).fill('Chicken with rice and salad'),
    );
    const ids = bowls.map((m) => new Set(m.items.map((i) => dish(i)?.id)));
    expect(ids.every((s) => s.size === 1)).toBe(true);
    expect(new Set(ids.flatMap((s) => [...s])).size).toBe(bowls.length);
    expect(dish(seed(today, 'ru', 0).meals.at(-1)!.items[0]!)?.name).toBe(
      'Курица с рисом и салатом',
    );
  });

  it('gives every dish and fridge item all micros within the per-100 caps (OCT-880)', () => {
    const items = [
      ...meals.flatMap((m) => m.items),
      ...recipe.ingredients,
      ...fridge.map((f) => ({ ...f.per100!, name: f.name, grams: 100 })),
    ] as { name: string; grams: number; micros?: Micros }[];
    for (const i of items) {
      expect(Object.keys(i.micros ?? {}), i.name).toEqual([...MICRO_KEYS]);
      expect(microOverGrams(i.micros, i.grams), i.name).toBeUndefined();
    }
  });

  it('today shows fiber, micros coverage and top sources (OCT-880)', () => {
    const items = meals
      .filter((m) => m.localDate === today)
      .flatMap((m) => m.items);
    const day = dayMicros(items);
    expect(day.totals.fiberG).toBeGreaterThan(0);
    expect(day.minCoverage).toBeGreaterThan(0);
    expect(topContributors(items, 'fiberG', 3).top.length).toBeGreaterThan(0);
  });

  it('a recipe serving carries fiber (OCT-880)', () => {
    expect(per100(recipe).micros?.fiberG).toBeGreaterThan(0);
  });
});
