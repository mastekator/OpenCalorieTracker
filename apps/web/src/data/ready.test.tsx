import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import {
  recipePortion,
  type MeResponse,
  type ReadyDish,
  type SyncResponse,
} from '@oct/shared';
import { PILAF } from '../features/kitchen/fixtures';
import { portionMeal } from '../features/kitchen/portion';
import { I18nProvider } from '../i18n';
import { ToastProvider } from '../ui/Toast/Toast';
import { DataProvider, saveReadyDish, useReadyDishes } from './DataContext';
import { openUserDb, type Db } from './db';
import { createMeal, deleteMeal, patchMeal } from './outbox';
import { pull } from './sync';
import { clearLocal } from './user';

const dish = (id: number, cookedAt: string): ReadyDish => ({
  id,
  recipeId: PILAF.id,
  name: PILAF.name,
  per100: { kcal: 166, proteinG: 7, fatG: 7, carbsG: 20 },
  servingG: 350,
  initialG: 1000,
  adjustG: 0,
  cookedAt,
  discardedAt: null,
});
const OLD = dish(1, '2026-11-17T18:00:00.000Z');
const NEW = dish(2, '2026-11-18T18:00:00.000Z');

const page = (p: Partial<SyncResponse>): SyncResponse => ({
  rev: 1,
  more: false,
  meals: [],
  deletedMealClientIds: [],
  ...p,
});

let db: Db | undefined;
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  db?.close();
  db = undefined;
  await clearLocal(7);
});

function Left() {
  const ready = useReadyDishes(PILAF.id);
  if (!ready) return null;
  return (
    <p>{`left: ${ready.map((r) => `${r.dish.id}=${r.leftG}`).join(',')}`}</p>
  );
}

const item = (grams: number, readyDishId: number) => ({
  ...recipePortion(PILAF, grams),
  readyDishId,
});

describe('ready dishes on the device (ADR-0047 §5)', () => {
  it('a pull stores ready dishes', async () => {
    db = await openUserDb(7);
    vi.stubGlobal('fetch', async () =>
      Response.json(page({ readyDishes: [OLD, NEW] })),
    );
    await pull(db);
    expect(await db.getAllKeys('readyDishes')).toEqual([1, 2]);
  });

  it('POST and PATCH land in the local copy at once', async () => {
    db = await openUserDb(7);
    const fetch = vi.fn(async (_url: string, init?: RequestInit) =>
      Response.json(
        init?.method === 'PATCH'
          ? { ...OLD, discardedAt: '2026-11-18T19:00:00.000Z' }
          : OLD,
      ),
    );
    vi.stubGlobal('fetch', fetch);
    await saveReadyDish(db, { recipeId: PILAF.id, cookedG: 1000 });
    expect(fetch.mock.calls[0]![0]).toBe('/api/ready-dishes');
    expect(await db.get('readyDishes', 1)).toEqual(OLD);
    await saveReadyDish(db, { discarded: true }, 1);
    expect(fetch.mock.calls[1]![0]).toBe('/api/ready-dishes/1');
    expect((await db.get('readyDishes', 1))?.discardedAt).not.toBeNull();
  });

  it('left counts unsent servings; edited grams and a deleted meal give it back; oldest first', async () => {
    db = await openUserDb(7);
    await db.put('readyDishes', NEW);
    await db.put('readyDishes', OLD);
    await db.put('readyDishes', {
      ...dish(3, '2026-11-16T18:00:00.000Z'),
      discardedAt: '2026-11-17T08:00:00.000Z',
    });
    await db.put('readyDishes', {
      ...dish(4, '2026-11-16T18:00:00.000Z'),
      adjustG: -1000,
    });
    // Offline: the meal stays unsent in the outbox.
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    render(
      <I18nProvider>
        <ToastProvider>
          <DataProvider user={{ id: 7, email: 'a@example.com' } as MeResponse}>
            <Left />
          </DataProvider>
        </ToastProvider>
      </I18nProvider>,
    );
    await screen.findByText('left: 1=1000,2=1000');

    const meal = portionMeal(item(350, 1), 'lunch', new Date());
    await act(() => createMeal(db!, meal));
    await screen.findByText('left: 1=650,2=1000');

    await act(() => patchMeal(db!, meal.clientId, { items: [item(1000, 1)] }));
    await screen.findByText('left: 2=1000');

    await act(() => patchMeal(db!, meal.clientId, { items: [item(200, 1)] }));
    await screen.findByText('left: 1=800,2=1000');

    await act(() => deleteMeal(db!, meal.clientId));
    await screen.findByText('left: 1=1000,2=1000');
  });
});
