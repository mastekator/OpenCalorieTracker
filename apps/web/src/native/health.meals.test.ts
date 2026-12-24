import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { HealthPlugin } from '@oct/health';
import type { Meal, Offer, Split } from '@oct/shared';
import { openUserDb, type Db } from '../data/db';
import { settleOffer } from '../data/offers';
import { withSplit } from '../data/splits';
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

it('micronutrients estimated later are written once, over the same meal (OCT-1272)', async () => {
  meals(true);
  const dish = { name: 'Banana', kcal: 107, grams: 120, source: 'ai' };
  const before = { ...meal, editRev: 5, items: [{ ...dish, micros: null }] };
  await db.put('meals', before as unknown as Meal);
  const written: Awaited<ReturnType<HealthPlugin['listMeals']>>['meals'] = [];
  health.listMeals.mockImplementation(async () => ({ meals: [...written] }));
  health.writeMeal.mockImplementation(async ({ id, version }) => {
    written.splice(0, written.length, { id, version });
  });
  try {
    await syncHealthNow(db, user, false);
    expect(health.writeMeal).toHaveBeenCalledTimes(1);

    const micros = { potassiumMg: 430, photo: {} };
    await db.put('meals', {
      ...before,
      editRev: 9,
      items: [{ ...dish, micros }],
    } as unknown as Meal);
    await syncHealthNow(db, user, false);
    await syncHealthNow(db, user, false);
    expect(health.writeMeal).toHaveBeenCalledTimes(2);
    expect(health.writeMeal.mock.lastCall![0]).toMatchObject({
      id: 'm',
      micros: { potassiumMg: 430 },
    });
    expect(health.deleteMeal).not.toHaveBeenCalled();
  } finally {
    health.listMeals.mockImplementation(async () => ({ meals: [] }));
    health.writeMeal.mockImplementation(async () => {});
  }
});

it('a split dish: the sender’s one entry follows the share and the whole, the other gets one of their own (AC-I.1)', async () => {
  // The sync after each answer has no network; the answer itself is already in the copy.
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
  meals(true);
  // As in Health: one entry per id, and only a higher version replaces it.
  type Entry = Parameters<HealthPlugin['writeMeal']>[0];
  const store = new Map<string, Entry>();
  health.listMeals.mockImplementation(async () => ({
    meals: [...store.values()].map(({ id, version }) => ({ id, version })),
  }));
  health.writeMeal.mockImplementation(async (entry) => {
    if (entry.version > (store.get(entry.id)?.version ?? -1))
      store.set(entry.id, entry);
  });
  /** What Health shows after one more pass. */
  const shown = async () => {
    await syncHealthNow(db, user, false);
    return [...store.values()].map((e) => [
      e.id,
      e.kcal,
      e.proteinG,
      e.fatG,
      e.carbsG,
    ]);
  };
  const half = { kcal: 250, proteinG: 10, fatG: 7.5, carbsG: 30 };
  const answer = (over: Partial<Meal>, status: Split['status']) =>
    withSplit(
      db,
      Promise.resolve({
        split: { id: 1, mealClientId: 'm', status } as Split,
        meal: { ...meal, ...over },
      }),
    );
  try {
    await db.put('meals', { ...meal, editRev: 5 });
    expect(await shown()).toEqual([['m', 500, 20, 15, 60]]);
    // The server raises `editRev` each time: splits.test.ts, «a new revision of the same meal».
    await answer({ ...half, editRev: 8 }, 'pending');
    expect(await shown()).toEqual([['m', 250, 10, 7.5, 30]]);
    await answer({ editRev: 11 }, 'recalled');
    expect(await shown()).toEqual([['m', 500, 20, 15, 60]]);

    // The recipient's phone: nothing of the offer before «Accept», one entry after.
    store.clear();
    await db.clear('meals');
    await db.put('kv', [{ id: 7 } as Offer], 'offers');
    expect(await shown()).toEqual([]);
    await settleOffer(db, 7, { ...meal, ...half, clientId: 'own', editRev: 3 });
    expect(await shown()).toEqual([['own', 250, 10, 7.5, 30]]);
    expect(await shown()).toHaveLength(1);
    expect(health.writeMeal).toHaveBeenCalledTimes(4);
    expect(health.deleteMeal).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
    health.listMeals.mockImplementation(async () => ({ meals: [] }));
    health.writeMeal.mockImplementation(async () => {});
  }
});
