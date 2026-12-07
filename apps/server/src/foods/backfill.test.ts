import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { Meal, MealItemInput, SyncResponse } from '@oct/shared';
import { ensureAdmin } from '../auth/admin.js';
import { setCookie, testApp } from '../test/app.js';
import { backfillFoodMicros } from './backfill.js';
import { loadFoods } from './search.js';

const foods = loadFoods().map((f) => f.food);
const SPINACH = 'usda:168462';
const spinach = foods.find((f) => f.id === SPINACH)!.micros!;

const dish = (patch: Partial<MealItemInput>): MealItemInput =>
  ({
    name: 'Шпинат',
    grams: 150,
    kcal: 35,
    proteinG: 4,
    fatG: 0.6,
    carbsG: 5,
    source: 'food',
    foodId: SPINACH,
    ...patch,
  }) as MealItemInput;

async function setup() {
  const t = testApp();
  await ensureAdmin(t.config, t.db);
  const login = await t.app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: 'admin@example.com',
      password: 'Correct-horse-battery-9',
    }),
  });
  const cookie = setCookie(login, 'oct_session')!.split(';')[0]!;
  const call = async (path: string, body?: unknown) =>
    (
      await t.app.request(`/api${path}`, {
        method: body ? 'POST' : 'GET',
        headers: { 'content-type': 'application/json', cookie },
        body: body && JSON.stringify(body),
      })
    ).json();
  const addMeal = (items: MealItemInput[]) =>
    call('/meals', {
      clientId: randomUUID(),
      eatenAt: '2026-01-10T12:00:00.000Z',
      tzOffsetMin: 0,
      localDate: '2026-01-10',
      mealType: 'lunch',
      items,
    }) as Promise<Meal>;
  const editRev = (id: number) =>
    t.db.prepare('SELECT edit_rev FROM meals WHERE id = ?').pluck().get(id);
  return { ...t, call, addMeal, editRev };
}

describe('backfillFoodMicros', () => {
  it('fills food dishes once, sends the meal by sync, keeps the edit rev', async () => {
    const t = await setup();
    const food = await t.addMeal([dish({})]);
    const other = await t.addMeal([
      dish({ source: 'manual', foodId: undefined }),
      dish({ micros: { fiberG: 1 } }),
    ]);
    const before = t.editRev(food.id);
    const { rev } = (await t.call('/sync?since=0')) as SyncResponse;

    expect(backfillFoodMicros(t.db, foods)).toBe(1);

    const synced = (await t.call(`/sync?since=${rev}`)) as SyncResponse;
    expect(synced.meals.map((m) => m.id)).toEqual([food.id]);
    const micros = synced.meals[0]!.items[0]!.micros!;
    for (const [k, v] of Object.entries(spinach))
      expect(micros[k as keyof typeof micros]).toBeCloseTo(v * 1.5);
    expect(t.editRev(food.id)).toBe(before);
    // Untouched: a manual dish and one that had micros already.
    const kept = (await t.call(`/meals/${other.id}`)) as Meal;
    expect(kept.items.map((i) => i.micros ?? null)).toEqual([
      null,
      { fiberG: 1 },
    ]);

    // Second start: nothing to do, no new rev.
    expect(backfillFoodMicros(t.db, foods)).toBe(0);
    expect(
      ((await t.call(`/sync?since=${synced.rev}`)) as SyncResponse).meals,
    ).toEqual([]);
  });

  it('leaves a dish whose food has no micros', async () => {
    const t = await setup();
    await t.addMeal([dish({})]);
    const noMicros = foods.map((f) => ({ ...f, micros: undefined }));
    expect(backfillFoodMicros(t.db, noMicros)).toBe(0);
  });

  it('scans once per food database (OCT-856)', async () => {
    const t = await setup();
    const noMicros = foods.map((f) => ({ ...f, micros: undefined }));
    expect(backfillFoodMicros(t.db, noMicros)).toBe(0);
    const meal = await t.addMeal([dish({})]);
    // Same database: the new dish is not looked at.
    expect(backfillFoodMicros(t.db, noMicros)).toBe(0);
    // A database that gained micros runs once more and fills it.
    expect(backfillFoodMicros(t.db, foods)).toBe(1);
    const read = (await t.call(`/meals/${meal.id}`)) as Meal;
    expect(read.items[0]!.micros?.fiberG).toBeGreaterThan(0);
  });
});
