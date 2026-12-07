import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SyncResponse } from '@oct/shared';
import { FRIDGE } from '../features/kitchen/fixtures';
import {
  addFridgeItems,
  deleteFridgeItem,
  saveFridgeItem,
} from './DataContext';
import { openUserDb, type Db } from './db';
import { pull } from './sync';
import { clearLocal } from './user';

const page = (p: Partial<SyncResponse>): SyncResponse => ({
  rev: 1,
  more: false,
  meals: [],
  deletedMealClientIds: [],
  ...p,
});
const [CHICKEN, EGGS] = FRIDGE as [(typeof FRIDGE)[0], (typeof FRIDGE)[0]];

let db: Db | undefined;
afterEach(async () => {
  vi.unstubAllGlobals();
  db?.close();
  db = undefined;
  await clearLocal(7);
});

describe('fridge on the device (ADR-0055 §4)', () => {
  it('a pull stores items and drops deleted ones', async () => {
    db = await openUserDb(7);
    await db.put('fridgeItems', EGGS);
    vi.stubGlobal('fetch', async () =>
      Response.json(
        page({
          fridgeItems: [
            CHICKEN,
            { ...EGGS, deletedAt: '2026-12-02T08:00:00.000Z' },
          ],
        }),
      ),
    );
    await pull(db);
    expect(await db.getAllKeys('fridgeItems')).toEqual([CHICKEN.id]);
  });

  it('POST, PUT and DELETE land in the local copy at once', async () => {
    db = await openUserDb(7);
    const fetch = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === 'DELETE'
        ? new Response(null, { status: 204 })
        : Response.json(
            init?.method === 'POST' ? [CHICKEN] : { ...CHICKEN, qty: 0 },
            { status: init?.method === 'POST' ? 201 : 200 },
          ),
    );
    vi.stubGlobal('fetch', fetch);
    const input = {
      name: CHICKEN.name,
      qty: 600,
      unit: 'g' as const,
      source: 'manual' as const,
    };
    await saveFridgeItem(db, input);
    expect(fetch.mock.calls[0]![0]).toBe('/api/fridge/items');
    expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toEqual({
      items: [input],
    });
    expect(await db.get('fridgeItems', CHICKEN.id)).toEqual(CHICKEN);
    await saveFridgeItem(db, { ...input, qty: 0 }, CHICKEN.id);
    expect(fetch.mock.calls[1]![0]).toBe(`/api/fridge/items/${CHICKEN.id}`);
    expect(fetch.mock.calls[1]![1]!.method).toBe('PUT');
    expect((await db.get('fridgeItems', CHICKEN.id))?.qty).toBe(0);
    await deleteFridgeItem(db, CHICKEN.id);
    expect(fetch.mock.calls[2]![1]!.method).toBe('DELETE');
    expect(await db.get('fridgeItems', CHICKEN.id)).toBeUndefined();
  });

  it('a photo match sends only the amount to add (OCT-876)', async () => {
    db = await openUserDb(7);
    await db.put('fridgeItems', CHICKEN);
    const fetch = vi.fn(async () => Response.json({ ...CHICKEN, qty: 900 }));
    vi.stubGlobal('fetch', fetch);
    await addFridgeItems(db, [], [{ id: CHICKEN.id, qty: 300 }]);
    expect(fetch.mock.calls).toEqual([
      [
        `/api/fridge/items/${CHICKEN.id}/add`,
        expect.objectContaining({ method: 'POST', body: '{"qty":300}' }),
      ],
    ]);
    expect((await db.get('fridgeItems', CHICKEN.id))?.qty).toBe(900);
  });

  it('a failed save throws and leaves the copy as it is', async () => {
    db = await openUserDb(7);
    await db.put('fridgeItems', CHICKEN);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    await expect(
      saveFridgeItem(db, { ...CHICKEN, qty: 1 }, CHICKEN.id),
    ).rejects.toThrow();
    await expect(deleteFridgeItem(db, CHICKEN.id)).rejects.toThrow();
    expect(await db.get('fridgeItems', CHICKEN.id)).toEqual(CHICKEN);
  });
});
