import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDB } from 'idb';
import type { SyncResponse } from '@oct/shared';
import { dbName, openUserDb, type Db } from './db';
import { pull } from './sync';
import { clearLocal } from './user';

const page = (p: Partial<SyncResponse>): SyncResponse => ({
  rev: 1,
  more: false,
  meals: [],
  deletedMealClientIds: [],
  ...p,
});
const AT = '2026-12-09T06:20:00.000Z';

let db: Db | undefined;
afterEach(async () => {
  vi.unstubAllGlobals();
  db?.close();
  db = undefined;
  await clearLocal(7);
});

describe('active energy on the device (ADR-0048 §7)', () => {
  it('a pull writes, updates and deletes days', async () => {
    db = await openUserDb(7);
    const pages = [
      page({
        rev: 1,
        energyDays: [
          { date: '2026-12-08', activeKcal: 510, final: true, updatedAt: AT },
          { date: '2026-12-09', activeKcal: 120, final: false, updatedAt: AT },
        ],
      }),
      page({
        rev: 2,
        energyDays: [
          { date: '2026-12-08', activeKcal: null, updatedAt: AT },
          { date: '2026-12-09', activeKcal: 420, updatedAt: AT },
        ],
      }),
    ];
    vi.stubGlobal('fetch', async () => Response.json(pages.shift()));
    await pull(db);
    expect(await db.getAll('energyDays')).toEqual([
      { date: '2026-12-08', activeKcal: 510, final: true, updatedAt: AT },
      { date: '2026-12-09', activeKcal: 120, final: false, updatedAt: AT },
    ]);
    await pull(db);
    expect(await db.getAll('energyDays')).toEqual([
      { date: '2026-12-09', activeKcal: 420, updatedAt: AT },
    ]);
  });

  it('after the upgrade from version 10 the days already on the server come down', async () => {
    // The stores of version 10, synced up to rev 50.
    const old = await openDB(dbName(7), 10, {
      upgrade(raw) {
        raw.createObjectStore('meals', { keyPath: 'clientId' });
        raw
          .createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true })
          .createIndex('clientId', 'clientId');
        raw.createObjectStore('kv');
        for (const [name, keyPath] of [
          ['weighings', 'date'],
          ['recipes', 'id'],
          ['awards', 'key'],
          ['challengeMonths', 'month'],
          ['drinks', 'id'],
          ['drinkEntries', 'clientId'],
          ['waterGoals', 'fromDate'],
          ['readyDishes', 'id'],
          ['fridgeItems', 'id'],
          ['supplements', 'id'],
          ['supplementDoses', 'clientId'],
        ] as const)
          raw.createObjectStore(name, { keyPath });
      },
    });
    await old.put('kv', 50, 'rev');
    await old.put('kv', Date.now(), 'fullSyncAt');
    old.close();

    db = await openUserDb(7);
    expect(await db.get('kv', 'fullSyncAt')).toBeUndefined();
    const fetch = vi.fn<(url: string) => Promise<Response>>(async () =>
      Response.json(
        page({
          rev: 51,
          energyDays: [{ date: '2026-12-09', activeKcal: 420, updatedAt: AT }],
        }),
      ),
    );
    vi.stubGlobal('fetch', fetch);
    await pull(db);
    expect(String(fetch.mock.calls[0]?.[0])).toContain('since=0');
    expect(await db.get('energyDays', '2026-12-09')).toMatchObject({
      activeKcal: 420,
    });
  });

  it('after the upgrade from version 16 the days come down again with `final`', async () => {
    db = await openUserDb(7);
    const stores = [...db.objectStoreNames].filter((n) => n !== 'recipeChecks');
    const keyPaths = stores.map((n) => db!.transaction(n).store.keyPath);
    db.close();
    await clearLocal(7);
    const old = await openDB(dbName(7), 16, {
      upgrade(raw) {
        stores.forEach((n, i) =>
          raw.createObjectStore(n, { keyPath: keyPaths[i] }),
        );
      },
    });
    await old.put('kv', 50, 'rev');
    await old.put('kv', Date.now(), 'fullSyncAt');
    old.close();

    db = await openUserDb(7);
    expect(await db.get('kv', 'fullSyncAt')).toBeUndefined();
  });
});
