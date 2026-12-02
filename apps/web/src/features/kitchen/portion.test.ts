import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recipePortion } from '@oct/shared';
import { openUserDb, type Db } from '../../data/db';
import { clearLocal } from '../../data/user';
import { PILAF } from './fixtures';
import { logPortion, portionMeal } from './portion';

let db: Db;
beforeEach(async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new TypeError('offline'))),
  );
  db = await openUserDb(9);
});
afterEach(async () => {
  vi.unstubAllGlobals();
  db.close();
  await clearLocal(9);
});

describe('logPortion', () => {
  it('offline: the meal is saved locally and queued', async () => {
    const item = recipePortion(PILAF, 350);
    const at = new Date(2026, 10, 19, 19, 40);
    const clientId = await logPortion(db, item, { mealType: 'dinner', at });
    const [op] = await db.getAll('outbox');
    expect(op).toMatchObject({
      kind: 'createMeal',
      body: {
        clientId,
        mealType: 'dinner',
        eatenAt: at.toISOString(),
        localDate: '2026-11-19',
        items: [{ source: 'recipe', recipeId: 1, grams: 350 }],
      },
    });
    expect(await db.count('meals')).toBe(1);
  });

  it('with a recipe photo: the meal gets its own copy, not the recipe photoId', async () => {
    const photo = new Blob(['jpeg'], { type: 'image/jpeg' });
    const fetchMock = vi.fn((url: string) =>
      url === '/api/photos/rp1?size=full'
        ? Promise.resolve(new Response(photo))
        : Promise.reject(new TypeError('offline')),
    );
    vi.stubGlobal('fetch', fetchMock);
    const at = new Date(2026, 10, 19, 13, 0);
    await logPortion(
      db,
      recipePortion(PILAF, 100),
      { mealType: 'lunch', at },
      'rp1',
    );
    const ops = await db.getAll('outbox');
    expect(ops.map((o) => o.kind)).toEqual(['uploadPhoto', 'createMeal']);
    expect(ops[1]).not.toHaveProperty('body.photoId');
    expect(await db.count('photos')).toBe(1);
  });

  it('the photo cannot be fetched: the portion is saved without it', async () => {
    const at = new Date(2026, 10, 19, 13, 0);
    await logPortion(
      db,
      recipePortion(PILAF, 100),
      { mealType: 'lunch', at },
      'rp1',
    );
    const ops = await db.getAll('outbox');
    expect(ops.map((o) => o.kind)).toEqual(['createMeal']);
    expect(await db.count('meals')).toBe(1);
  });

  it('no recipe photo: nothing is fetched', async () => {
    const at = new Date(2026, 10, 19, 13, 0);
    await logPortion(
      db,
      recipePortion(PILAF, 100),
      { mealType: 'lunch', at },
      null,
    );
    expect(fetch).not.toHaveBeenCalled();
    expect(await db.count('photos')).toBe(0);
  });

  it('builds a new meal on the local day of `at`', () => {
    const at = new Date(2026, 10, 19, 1, 0);
    const meal = portionMeal(recipePortion(PILAF, 100), 'snack', at);
    expect(meal.localDate).toBe('2026-11-19');
    expect(meal.tzOffsetMin).toBe(-at.getTimezoneOffset());
  });
});
