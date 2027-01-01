import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { openDB } from 'idb';
import {
  planCopy,
  readyLeftG,
  recipePortion,
  splitItems,
  type MeResponse,
  type ReadyDish,
  type SyncResponse,
} from '@oct/shared';
import { PILAF } from '../features/kitchen/fixtures';
import { portionMeal } from '../features/kitchen/portion';
import { I18nProvider } from '../i18n';
import { ToastProvider } from '../ui/Toast/Toast';
import {
  DataProvider,
  saveReadyDish,
  unsentReadyG,
  useReadyDishes,
} from './DataContext';
import { dbName, openUserDb, type Db, type Op } from './db';
import { copyMeals, createMeal, deleteMeal, patchMeal } from './outbox';
import { pull } from './sync';
import { pullShared } from './shared';
import { clearLocal } from './user';

const dish = (id: number, cookedAt: string): ReadyDish => ({
  id,
  recipeId: PILAF.id,
  name: PILAF.name,
  per100: { kcal: 166, proteinG: 7, fatG: 7, carbsG: 20 },
  servingG: 350,
  poolG: 1000,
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

function Left({ without }: { without?: string }) {
  const ready = useReadyDishes(PILAF.id, without);
  if (!ready) return null;
  return (
    <>
      <p>{`left: ${ready.map((r) => `${r.dish.id}=${r.leftG}`).join(',')}`}</p>
      <p>{`last: ${ready.map((r) => `${r.dish.id}=${r.lastG}`).join(',')}`}</p>
    </>
  );
}

const item = (grams: number, readyDishId: number) => ({
  ...recipePortion(PILAF, grams),
  readyDishId,
});

/** A base of an older version with the stores of today, except the ones an upgrade adds. */
async function openOld(version: number) {
  const now = await openUserDb(7);
  const names = [...now.objectStoreNames].filter(
    (name) =>
      (name !== 'splits' || version >= 14) &&
      (name !== 'sharedRecipes' || version >= 15) &&
      (!['sharedFridge', 'sharedReady'].includes(name) || version >= 16) &&
      (name !== 'recipeChecks' || version >= 18),
  );
  const stores = names.map((name) => {
    const { keyPath, autoIncrement, indexNames } = now
      .transaction(name)
      .objectStore(name);
    return { name, keyPath, autoIncrement, indexes: [...indexNames] };
  });
  now.close();
  await clearLocal(7);
  return openDB(dbName(7), version, {
    upgrade(raw) {
      for (const { name, keyPath, autoIncrement, indexes } of stores) {
        const store = raw.createObjectStore(name, { keyPath, autoIncrement });
        for (const i of indexes) store.createIndex(i, i);
      }
    },
  });
}

describe('ready dishes on the device (ADR-0047 §5)', () => {
  it('the upgrade from version 11 keeps what is left, offline too (ADR-0075 §5)', async () => {
    const v11 = await openOld(11);
    const { poolG, ...old } = OLD;
    await v11.put('readyDishes', { ...old, initialG: poolG, adjustG: -200 });
    // Synced from a new server by the app before the update: left as it is.
    await v11.put('readyDishes', { ...NEW, poolG: 640 });
    v11.close();

    db = await openUserDb(7);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    // Unsent, 100 g mine and 150 g given away: 1000 − 200 − 250.
    await createMeal(
      db,
      portionMeal({ ...item(100, 1), givenG: 150 }, 'lunch', new Date()),
    );
    expect(await db.getAll('readyDishes')).toEqual([
      { ...OLD, poolG: 800 },
      { ...NEW, poolG: 640 },
    ]);
    render(
      <I18nProvider>
        <ToastProvider>
          <DataProvider user={{ id: 7, email: 'a@example.com' } as MeResponse}>
            <Left />
          </DataProvider>
        </ToastProvider>
      </I18nProvider>,
    );
    await screen.findByText('left: 1=550,2=640');
  });

  it('the upgrade from version 12 pulls the people and leaves ready dishes as they are (ADR-0072 §4)', async () => {
    const v12 = await openOld(12);
    // `initialG` is here only to show a second count: it would turn 640 into 1000.
    const counted = { ...OLD, poolG: 640, initialG: 1000 };
    await v12.put('readyDishes', counted);
    await v12.put('kv', 5, 'rev');
    await v12.put('kv', 1, 'fullSyncAt');
    v12.close();

    db = await openUserDb(7);
    expect(await db.getAll('readyDishes')).toEqual([counted]);
    const anna = {
      id: 1,
      name: 'Anna',
      shares: { dishes: true },
      sharesWithMe: { dishes: true },
      lastSharedAt: null,
    };
    const fetch = vi.fn();
    fetch.mockResolvedValue(Response.json(page({ rev: 5, people: [anna] })));
    vi.stubGlobal('fetch', fetch);
    await pull(db);
    // From 0: `rev` of version 12 is already past the people.
    expect(fetch.mock.calls[0]![0]).toBe('/api/sync?since=0');
    expect(await db.get('kv', 'people')).toEqual([anna]);
  });

  it('the upgrade from version 13 pulls the sent offers (ADR-0073 §5)', async () => {
    const v13 = await openOld(13);
    await v13.put('kv', 5, 'rev');
    await v13.put('kv', 1, 'fullSyncAt');
    v13.close();
    db = await openUserDb(7);
    expect(await db.getAll('splits')).toEqual([]);
    expect(await db.get('kv', 'fullSyncAt')).toBeUndefined();
  });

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

  it('a new «Left» adds unsent servings, so after they go out it is what was entered', async () => {
    db = await openUserDb(7);
    await db.put('readyDishes', OLD);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    await createMeal(db, portionMeal(item(350, 1), 'lunch', new Date()));
    await createMeal(db, portionMeal(item(200, 2), 'dinner', new Date()));
    const sent: unknown[] = [];
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      // Meals stay unsent: only the ready dish answers.
      if (url !== '/api/ready-dishes/1') throw new TypeError('offline');
      sent.push(JSON.parse(String(init!.body)));
      const { leftG } = JSON.parse(String(init!.body)) as { leftG: number };
      return Response.json({ ...OLD, poolG: leftG });
    });
    vi.stubGlobal('fetch', fetch);
    await saveReadyDish(db, { leftG: 400 }, 1);
    expect(sent).toEqual([{ leftG: 750 }]);
    // The server has no servings yet: 750 g there, minus the unsent 350 g here.
    const local = await db.get('readyDishes', 1);
    expect(readyLeftG(local!, [item(350, 1)])).toBe(400);

    // Nothing unsent: sent as entered.
    await db.clear('outbox');
    await saveReadyDish(db, { leftG: 400 }, 1);
    expect(sent[1]).toEqual({ leftG: 400 });
  });

  const anna = {
    id: 1,
    name: 'Anna',
    shares: { dishes: true },
    sharesWithMe: { dishes: true, fridge: true },
    lastSharedAt: null,
  };
  /** Anna's fridge is open and was read once. */
  const openAnna = async () => {
    const db = await openUserDb(7);
    await db.put('kv', [anna], 'people');
    await db.put('kv', { 1: { cursor: 5, edits: 0, at: 0 } }, 'fridgeReads');
    return db;
  };

  it('in another person’s fridge: its own request and copy; a repeat is the same one, another fridge is not (AC-C.30)', async () => {
    db = await openAnna();
    const sent: { url: string; clientId: string }[] = [];
    let lost = true;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (!url.startsWith('/api/ready-dishes')) throw new TypeError('offline');
      const { clientId } = JSON.parse(String(init!.body)) as {
        clientId: string;
      };
      sent.push({ url, clientId });
      if (lost) throw new TypeError('offline');
      return Response.json(OLD);
    });
    const keep = (person?: number) =>
      saveReadyDish(
        db!,
        { recipeId: PILAF.id, cookedG: 1000 },
        undefined,
        person,
      );
    await expect(keep(1)).rejects.toThrow();
    lost = false;
    await keep(1);
    await keep();
    expect(sent.map((r) => r.url)).toEqual([
      '/api/ready-dishes?person=1',
      '/api/ready-dishes?person=1',
      '/api/ready-dishes',
    ]);
    expect(sent[1]!.clientId).toBe(sent[0]!.clientId);
    expect(sent[2]!.clientId).not.toBe(sent[0]!.clientId);
    expect(await db.getAll('sharedReady')).toEqual([{ ...OLD, personId: 1 }]);
    expect(await db.getAll('readyDishes')).toEqual([OLD]);
  });

  it('a read of the fridge begun before an edit does not undo it', async () => {
    db = await openAnna();
    await db.put('sharedReady', { ...OLD, personId: 1 });
    let reads = 0;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (init?.method === 'PATCH')
        return Response.json({ ...OLD, poolG: 400 });
      if (!url.includes('/shared?')) throw new TypeError('offline');
      const poolG = ++reads === 1 ? 1000 : 400;
      // The edit is made while the first answer is on its way.
      if (reads === 1) await saveReadyDish(db!, { leftG: 400 }, 1, 1);
      return Response.json({
        fridge: { cursor: 6, items: [], ready: [{ ...OLD, poolG }] },
      });
    });
    await pullShared(db);
    expect(reads).toBe(2);
    expect((await db.get('sharedReady', [1, 1]))?.poolG).toBe(400);
  });

  it('closed meanwhile: an error, nothing gets into the own fridge', async () => {
    db = await openAnna();
    vi.stubGlobal('fetch', async () =>
      Response.json({ error: { code: 'not_found' } }, { status: 404 }),
    );
    await expect(
      saveReadyDish(db, { recipeId: PILAF.id, cookedG: 1000 }, undefined, 1),
    ).rejects.toMatchObject({ status: 404 });
    expect(await db.count('readyDishes')).toBe(0);
    expect(await db.count('sharedReady')).toBe(0);
  });

  it('shared leftovers: 1200 − 300 of others − 400 of mine = 500, unsent and sent alike (AC-C.32, C.35)', async () => {
    db = await openAnna();
    // 300 g of others are out of the pool already.
    const pot = { ...OLD, poolG: 900, personId: 1 };
    await db.put('sharedReady', pot);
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
    await screen.findByText('left: 1=900');
    const meal = portionMeal(item(400, 1), 'lunch', new Date());
    await act(() => createMeal(db!, meal));
    await screen.findByText('left: 1=500');
    // Sent, and the fridge is read again: the pool is still without the user's own portion.
    await db.clear('outbox');
    await db.put('sharedReady', pot);
    await act(() => patchMeal(db!, meal.clientId, { items: [item(100, 1)] }));
    await screen.findByText('left: 1=800');
    // Split: the part given away is out of the pot once (AC-C.37).
    await act(() =>
      patchMeal(db!, meal.clientId, {
        split: true,
        items: [{ ...item(150, 1), givenG: 250 }],
      }),
    );
    await screen.findByText('left: 1=500');
    await act(() => deleteMeal(db!, meal.clientId));
    await screen.findByText('left: 1=900');
  });

  it('unsentReadyG sums the dish servings of queued creates only', () => {
    const create = (grams: number, id: number) =>
      ({
        kind: 'createMeal',
        clientId: `m${grams}`,
        body: portionMeal(item(grams, id), 'lunch', new Date()),
      }) as Op;
    expect(
      unsentReadyG(
        [
          create(350, 1),
          create(200, 2),
          { ...create(100, 1), error: 'x' } as Op,
        ],
        1,
      ),
    ).toBe(450);
    // Given away in a split before it was sent: out of the pot too (ADR-0073 §2).
    const split = {
      kind: 'createMeal',
      clientId: 's',
      body: portionMeal({ ...item(100, 1), givenG: 200 }, 'lunch', new Date()),
    } as Op;
    expect(unsentReadyG([split], 1)).toBe(300);
    expect(unsentReadyG([], 1)).toBe(0);
  });

  it('dishes of a split meal do not mark it as logged by photo, as on the server (ADR-0073 §2)', async () => {
    db = await openUserDb(7);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const meal = portionMeal(item(100, 1), 'lunch', new Date());
    await createMeal(db, { ...meal, split: true });
    const { name, grams, kcal, proteinG, fatG, carbsG } = item(100, 1);
    const items = [
      { name, grams, kcal, proteinG, fatG, carbsG, source: 'ai' as const },
    ];
    await patchMeal(db, meal.clientId, { items });
    const kept = (await db.get('meals', meal.clientId))!;
    expect(kept.split).toBe(true);
    expect(kept.recognized).toBeFalsy();
    await patchMeal(db, meal.clientId, { items, split: false });
    expect(await db.get('meals', meal.clientId)).toMatchObject({
      split: false,
      recognized: true,
    });
  });

  it('an unsent meal split and undone is sent as it was created (AC-G.2)', async () => {
    db = await openUserDb(7);
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    );
    // The request in flight keeps the next meal unsent.
    await createMeal(db, portionMeal(item(100, 2), 'lunch', new Date()));
    const meal = portionMeal(item(301, 1), 'lunch', new Date());
    await createMeal(db, meal);
    const kept = splitItems(meal.items, 3, 1)!.mine;
    await patchMeal(db, meal.clientId, { items: kept, split: true });
    const body = async () =>
      (await db!.getAll('outbox'))
        .filter((o) => 'clientId' in o && o.clientId === meal.clientId)
        .map((o) => 'body' in o && o.body);
    expect(await body()).toEqual([{ ...meal, items: kept, split: true }]);
    await patchMeal(db, meal.clientId, { items: meal.items, split: false });
    expect(await body()).toEqual([{ ...meal, split: false }]);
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
      poolG: 0,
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
    // The latest portion: where a dish without servings starts.
    await screen.findByText('last: 1=350,2=null');

    // Split offline: my 150 g and the 200 g given away are the same 350 g (AC-I.2).
    await act(() =>
      patchMeal(db!, meal.clientId, {
        split: true,
        items: [{ ...item(150, 1), givenG: 200 }],
      }),
    );
    await screen.findByText('last: 1=150,2=null');
    await screen.findByText('left: 1=650,2=1000');
    expect(await db.get('meals', meal.clientId)).toMatchObject({ split: true });

    await act(() => patchMeal(db!, meal.clientId, { items: [item(1000, 1)] }));
    await screen.findByText('left: 2=1000');

    await act(() => patchMeal(db!, meal.clientId, { items: [item(200, 1)] }));
    await screen.findByText('left: 1=800,2=1000');
    await screen.findByText('last: 1=200,2=null');

    await act(() => deleteMeal(db!, meal.clientId));
    await screen.findByText('left: 1=1000,2=1000');
  });

  it('without a meal: its portions are not counted, the dish it finished is in the list, others’ are not (OCT-1565)', async () => {
    db = await openUserDb(7);
    await db.put('readyDishes', OLD);
    await db.put('readyDishes', NEW);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const edited = portionMeal(item(400, 1), 'lunch', new Date());
    await createMeal(db, edited);
    await createMeal(db, portionMeal(item(1000, 1), 'dinner', new Date()));
    await createMeal(db, portionMeal(item(1000, 2), 'dinner', new Date()));
    render(
      <I18nProvider>
        <ToastProvider>
          <DataProvider user={{ id: 7, email: 'a@example.com' } as MeResponse}>
            <Left without={edited.clientId} />
          </DataProvider>
        </ToastProvider>
      </I18nProvider>,
    );
    await screen.findByText('left: 1=0');
  });

  it('a copy appended to a meal with a serving from a ready dish leaves «Left» as it was', async () => {
    db = await openUserDb(7);
    await db.put('readyDishes', OLD);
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
    const meal = portionMeal(item(350, 1), 'lunch', new Date());
    await act(() => createMeal(db!, meal));
    await screen.findByText('left: 1=650');

    // The meal's own serving is sent again with its link; the copy has none.
    const stored = (await db.get('meals', meal.clientId))!;
    const plan = planCopy([stored], [stored], stored.localDate);
    expect(plan).toMatchObject([{ kind: 'append' }]);
    await act(async () => {
      await copyMeals(db!, plan);
    });
    const after = (await db.get('meals', meal.clientId))!;
    expect(after.items.map((i) => i.readyDishId ?? null)).toEqual([1, null]);
    await screen.findByText('left: 1=650');
  });
});
