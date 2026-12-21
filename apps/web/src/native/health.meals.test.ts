import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { HealthPlugin } from '@oct/health';
import type { Meal } from '@oct/shared';
import { openUserDb, type Db } from '../data/db';
import { syncHealthNow } from './health';

const health = vi.hoisted(() => ({
  listMeals: vi.fn<HealthPlugin['listMeals']>(async () => ({ meals: [] })),
  writeMeal: vi.fn<HealthPlugin['writeMeal']>(async () => {}),
  deleteMeal: vi.fn<HealthPlugin['deleteMeal']>(async () => {}),
  requestAuthorization: vi.fn<HealthPlugin['requestAuthorization']>(
    async () => ({}) as never,
  ),
}));
vi.mock('@oct/health', () => ({ Health: health }));

const user = 737;
const today = new Date();
today.setHours(9, 0, 0, 0);
const meal = {
  id: 1,
  clientId: 'm',
  eatenAt: today.toISOString(),
  tzOffsetMin: 0,
  localDate: today.toLocaleDateString('sv'),
  mealType: 'breakfast',
  photo: null,
  items: [],
  kcal: 500,
  proteinG: 20,
  fatG: 15,
  carbsG: 60,
} as unknown as Meal;

let db: Db;
beforeEach(async () => {
  vi.stubEnv('MODE', 'native');
  db = await openUserDb(user);
  await db.put('meals', meal);
});
afterEach(async () => {
  await db.clear('meals');
  db.close();
  localStorage.clear();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const meals = (on: boolean) =>
  on
    ? localStorage.setItem(`oct.healthMeals.${user}`, '1')
    : localStorage.removeItem(`oct.healthMeals.${user}`);

it('iOS asks for the meal types once per user, before writing; a failed request still writes', async () => {
  meals(true);
  health.requestAuthorization.mockRejectedValueOnce(new Error('denied'));
  await syncHealthNow(db, user, false);
  expect(health.requestAuthorization.mock.calls).toEqual([
    [{ types: ['meals'] }],
  ]);
  expect(health.requestAuthorization.mock.invocationCallOrder[0]!).toBeLessThan(
    health.writeMeal.mock.invocationCallOrder[0]!,
  );

  await syncHealthNow(db, user, false);
  expect(health.requestAuthorization).toHaveBeenCalledTimes(1);
  expect(health.writeMeal).toHaveBeenCalledTimes(2);
});

it('not in the background, and not on Android: no request and no flag', async () => {
  meals(true);
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  await syncHealthNow(db, user, false);
  expect(health.writeMeal).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem(`oct.healthMealsAsked.${user}`)).toBeNull();

  vi.restoreAllMocks();
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Android 15');
  await syncHealthNow(db, user, false);
  expect(health.requestAuthorization).not.toHaveBeenCalled();
});

it('«Meals» off: nothing asked and nothing written', async () => {
  meals(false);
  localStorage.setItem(`oct.healthWater.${user}`, '1');
  await syncHealthNow(db, user, false).catch(() => {});
  expect(health.requestAuthorization).not.toHaveBeenCalled();
  expect(health.writeMeal).not.toHaveBeenCalled();
});
