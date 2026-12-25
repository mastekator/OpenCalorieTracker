import { afterEach, describe, expect, it, vi } from 'vitest';
import { photoToFridge, type Person, type SyncResponse } from '@oct/shared';
import { FRIDGE } from '../features/kitchen/fixtures';
import {
  addFridgeItems,
  cook,
  listCooks,
  refreshFridge,
  undoCook,
  deleteFridgeItem,
  restoreFridgeItem,
  saveFridgeItem,
  transferFridge,
  undoTransfer,
  UnsentPortions,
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
      clientId: expect.any(String),
    });
    expect(await db.get('fridgeItems', CHICKEN.id)).toEqual(CHICKEN);
    await saveFridgeItem(db, { ...input, qty: 0 }, CHICKEN);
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
    const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
      async () => Response.json({ ...CHICKEN, qty: 900 }),
    );
    vi.stubGlobal('fetch', fetch);
    await addFridgeItems(db, [], [{ id: CHICKEN.id, qty: 300 }]);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      `/api/fridge/items/${CHICKEN.id}/add`,
    ]);
    expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toEqual({
      qty: 300,
      clientId: expect.any(String),
    });
    expect((await db.get('fridgeItems', CHICKEN.id))?.qty).toBe(900);
  });

  it('a photo save failing after the POST throws and pulls the copy (OCT-891)', async () => {
    db = await openUserDb(7);
    await db.put('fridgeItems', CHICKEN);
    const tomatoes = {
      ...CHICKEN,
      id: 99,
      name: 'Tomatoes',
      qty: 500,
      unit: 'g' as const,
      pieceG: null,
    };
    const fetch = vi.fn(async (url: string) =>
      url === '/api/fridge/items'
        ? Response.json([tomatoes], { status: 201 })
        : url.startsWith('/api/sync')
          ? Response.json(page({ fridgeItems: [CHICKEN, tomatoes] }))
          : Response.json({ error: { code: 'internal' } }, { status: 500 }),
    );
    vi.stubGlobal('fetch', fetch);
    const row = {
      name: 'Tomatoes',
      grams: 500,
      unit: 'g' as const,
      per100: { kcal: 20, proteinG: 1, fatG: 0, carbsG: 4 },
      source: 'ai' as const,
    };
    const first = photoToFridge([row], [CHICKEN]);
    await expect(
      addFridgeItems(db, first.creates, [{ id: CHICKEN.id, qty: 300 }]),
    ).rejects.toThrow();
    // One POST, no retry inside; the copy is the server's: the new item is in, the match unchanged.
    expect(
      fetch.mock.calls.filter(([u]) => u === '/api/fridge/items'),
    ).toHaveLength(1);
    expect(await db.getAll('fridgeItems')).toEqual([CHICKEN, tomatoes]);
    // Trying the same photo again matches the item it created instead of making a second one.
    const again = photoToFridge([row], await db.getAll('fridgeItems'));
    expect(again).toEqual({ creates: [], adds: [{ id: 99, qty: 500 }] });
  });

  it('a failed save throws and leaves the copy as it is', async () => {
    db = await openUserDb(7);
    await db.put('fridgeItems', CHICKEN);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    await expect(
      saveFridgeItem(db, { ...CHICKEN, qty: 1 }, CHICKEN),
    ).rejects.toThrow();
    await expect(deleteFridgeItem(db, CHICKEN.id)).rejects.toThrow();
    expect(await db.get('fridgeItems', CHICKEN.id)).toEqual(CHICKEN);
  });
});

describe('fridge conflicts and retries (ADR-0075 §4)', () => {
  const BASE = { ...CHICKEN, fridgeRev: 4 };
  const conflict = (now: typeof BASE) =>
    Response.json(
      { error: { code: 'fridge_conflict', details: now } },
      { status: 409 },
    );
  /** Answers in turn; keeps the bodies sent. */
  const serve = (...answers: (() => Response)[]) => {
    const sent: Record<string, unknown>[] = [];
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      if (!init?.body) return Response.json(page({}));
      sent.push(JSON.parse(init.body as string) as Record<string, unknown>);
      return answers.shift()!();
    });
    return sent;
  };
  const lost = () => {
    throw new TypeError('offline');
  };

  it('one changes the name, another the nutrition: both stay', async () => {
    db = await openUserDb(7);
    const per100 = { kcal: 200, proteinG: 1, fatG: 2, carbsG: 3 };
    const now = { ...BASE, per100, source: 'manual' as const, fridgeRev: 5 };
    const sent = serve(
      () => conflict(now),
      () => Response.json({ ...now, name: 'Thigh', fridgeRev: 6 }),
    );
    await saveFridgeItem(
      db,
      { ...CHICKEN, name: 'Thigh', qty: undefined },
      BASE,
    );
    expect(sent[0]).toMatchObject({ name: 'Thigh', baseRev: 4 });
    expect(sent[1]).toMatchObject({
      name: 'Thigh',
      per100,
      source: 'manual',
      baseRev: 5,
    });
    // The amount stays the server's: a cook in between isn't undone.
    expect(sent[1]).not.toHaveProperty('qty');
    expect(await db.get('fridgeItems', BASE.id)).toMatchObject({
      name: 'Thigh',
      per100,
    });
  });

  it('the same field: nothing is sent again, the error has the current item', async () => {
    db = await openUserDb(7);
    const now = { ...BASE, qty: 50, fridgeRev: 5 };
    const sent = serve(() => conflict(now));
    await expect(
      saveFridgeItem(db, { ...CHICKEN, qty: 10 }, BASE),
    ).rejects.toMatchObject({ code: 'fridge_conflict', details: now });
    expect(sent).toHaveLength(1);
    expect((await db.get('fridgeItems', BASE.id))?.qty).toBe(50);
  });

  it('retries by itself once: a second conflict goes to the user', async () => {
    db = await openUserDb(7);
    const sent = serve(
      () => conflict({ ...BASE, qty: 50, fridgeRev: 5 }),
      () => conflict({ ...BASE, qty: 40, fridgeRev: 6 }),
    );
    await expect(
      saveFridgeItem(db, { ...CHICKEN, name: 'Thigh', qty: undefined }, BASE),
    ).rejects.toMatchObject({ code: 'fridge_conflict' });
    expect(sent).toHaveLength(2);
  });

  it('an item stored before there was fridgeRev is edited from 0', async () => {
    db = await openUserDb(7);
    const sent = serve(() => Response.json(CHICKEN));
    await saveFridgeItem(db, { ...CHICKEN, qty: 1 }, CHICKEN);
    expect(sent[0]).toMatchObject({ baseRev: 0 });
  });

  it('a retry with the same data has the same clientId, other data or a new action another', async () => {
    db = await openUserDb(7);
    const input = {
      recipeId: 1,
      times: 1,
      writeoffs: [{ fridgeItemId: 1, qty: 5, unit: 'g' as const }],
    };
    const done = () =>
      Response.json({
        id: 1,
        recipeId: 1,
        name: 'x',
        times: 1,
        cookedAt: '2026-12-02T08:00:00.000Z',
        undoneAt: null,
        writeoffs: 1,
        by: 'me' as const,
        products: [],
      });
    const sent = serve(lost, lost, done, done);
    const more = { ...input, times: 2 };
    await expect(cook(db, input)).rejects.toThrow();
    await expect(cook(db, input)).rejects.toThrow();
    await cook(db, more);
    await cook(db, more);
    const ids = sent.map((b) => b.clientId);
    expect(ids[1]).toBe(ids[0]);
    expect(new Set(ids).size).toBe(3);
  });

  it('cooking, its undo and the history go to the chosen fridge; two fridges are two requests', async () => {
    db = await openUserDb(7);
    const input = {
      recipeId: 1,
      times: 1,
      writeoffs: [{ fridgeItemId: 1, qty: 5, unit: 'g' as const }],
    };
    const calls: { url: string; clientId?: string }[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (url.includes('/cooks'))
        calls.push({
          url,
          clientId: (
            JSON.parse((init?.body as string) ?? '{}') as { clientId?: string }
          ).clientId,
        });
      throw new TypeError('offline');
    });
    for (const person of [undefined, 1, undefined, 1])
      await expect(cook(db, input, person)).rejects.toThrow();
    const [own, theirs, ownAgain, theirsAgain] = calls.map((c) => c.clientId);
    expect(theirs).not.toBe(own);
    expect([ownAgain, theirsAgain]).toEqual([own, theirs]);
    await expect(undoCook(db, 3, 1)).rejects.toThrow();
    await expect(listCooks(1)).rejects.toThrow();
    await expect(listCooks()).rejects.toThrow();
    expect(
      calls
        .slice(1, 2)
        .concat(calls.slice(4))
        .map((c) => c.url),
    ).toEqual([
      '/api/cooks?person=1',
      '/api/cooks/3/undo?person=1',
      '/api/cooks?days=7&person=1',
      '/api/cooks?days=7',
    ]);
  });

  it('a fridge that is closed is not read as an empty one', async () => {
    db = await openUserDb(7);
    vi.stubGlobal('fetch', async () => Response.json(page({ people: [] })));
    await expect(refreshFridge(db, 1)).rejects.toMatchObject({ status: 404 });
  });

  it('each top-up from a photo has its own clientId', async () => {
    db = await openUserDb(7);
    const sent = serve(
      () => Response.json([BASE]),
      () => Response.json(BASE),
      () => Response.json(EGGS),
    );
    const input = {
      name: 'x',
      qty: 1,
      unit: 'g' as const,
      source: 'ai' as const,
    };
    await addFridgeItems(
      db,
      [input],
      [
        { id: BASE.id, qty: 5 },
        { id: EGGS.id, qty: 5 },
      ],
    );
    expect(new Set(sent.map((b) => b.clientId)).size).toBe(3);
  });

  it('a repeated add of an item removed since keeps it out of the copy', async () => {
    db = await openUserDb(7);
    await db.put('fridgeItems', BASE);
    serve(() =>
      Response.json({ ...BASE, deletedAt: '2026-12-02T08:00:00.000Z' }),
    );
    await addFridgeItems(db, [], [{ id: BASE.id, qty: 5 }]);
    expect(await db.get('fridgeItems', BASE.id)).toBeUndefined();
  });
});

describe("another person's fridge (ADR-0075 §4)", () => {
  const ITEM = { ...CHICKEN, fridgeRev: 4, addedBy: 1 };
  const NEW = { ...EGGS, fridgeRev: 9, addedBy: 'me' as const };
  const input = {
    name: 'Eggs',
    qty: 6,
    unit: 'pcs' as const,
    source: 'manual' as const,
  };
  const anna: Person = {
    id: 1,
    name: 'Anna',
    shares: { dishes: true },
    sharesWithMe: { dishes: true, fridge: true },
    lastSharedAt: null,
  };
  type Sent = { method: string; url: string; body?: Record<string, unknown> };
  /** Anna's fridge is on the device; writes get `answers` in turn, a sync brings `people`. */
  const open = async (people: Person[], ...answers: (() => Response)[]) => {
    db = await openUserDb(7);
    await db.put('kv', [anna], 'people');
    await db.put('kv', { 1: { cursor: 5, edits: 0, at: 1 } }, 'fridgeReads');
    await db.put('sharedFridge', { ...ITEM, personId: 1 });
    const sent: Sent[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (url.startsWith('/api/sync')) return Response.json(page({ people }));
      if (url.includes('/shared?'))
        return Response.json({ fridge: { cursor: 5, items: [], ready: [] } });
      sent.push({
        method: init!.method!,
        url,
        body: init?.body
          ? (JSON.parse(init.body as string) as Sent['body'])
          : undefined,
      });
      return answers.shift()!();
    });
    return sent;
  };
  const theirs = async () =>
    (await db!.getAll('sharedFridge')).map((i) => [i.personId, i.id, i.qty]);
  const fail = (status: number, code: string, details?: unknown) =>
    Response.json({ error: { code, details } }, { status });

  it('adds, tops up, edits, removes and brings back there; the own list and the queue stay empty', async () => {
    const sent = await open(
      [anna],
      () => Response.json([NEW], { status: 201 }),
      () => Response.json({ ...ITEM, qty: 900, fridgeRev: 10 }),
      () => Response.json({ ...ITEM, qty: 5, fridgeRev: 11 }),
      () => new Response(null, { status: 204 }),
      () => Response.json({ ...ITEM, qty: 5, fridgeRev: 13 }),
    );
    await saveFridgeItem(db!, input, undefined, 1);
    await addFridgeItems(db!, [], [{ id: ITEM.id, qty: 300 }], 1);
    expect(await theirs()).toEqual([
      [1, ITEM.id, 900],
      [1, NEW.id, NEW.qty],
    ]);
    await saveFridgeItem(db!, { ...input, qty: 5 }, ITEM, 1);
    await deleteFridgeItem(db!, ITEM.id, 1);
    expect(await theirs()).toEqual([[1, NEW.id, NEW.qty]]);
    await restoreFridgeItem(db!, ITEM.id, 1);
    expect(await theirs()).toEqual([
      [1, ITEM.id, 5],
      [1, NEW.id, NEW.qty],
    ]);
    expect(sent.map((s) => `${s.method} ${s.url}`)).toEqual([
      'POST /api/fridge/items?person=1',
      `POST /api/fridge/items/${ITEM.id}/add?person=1`,
      `PUT /api/fridge/items/${ITEM.id}?person=1`,
      `DELETE /api/fridge/items/${ITEM.id}?person=1`,
      `POST /api/fridge/items/${ITEM.id}/restore?person=1`,
    ]);
    expect(await db!.count('fridgeItems')).toBe(0);
    expect(await db!.count('outbox')).toBe(0);
  });

  it('the same addition to two fridges is two requests; each retry keeps its own clientId', async () => {
    const lost = () => {
      throw new TypeError('offline');
    };
    const made = () => Response.json([NEW], { status: 201 });
    const sent = await open([anna], lost, lost, made, made);
    await expect(saveFridgeItem(db!, input, undefined, 1)).rejects.toThrow();
    await expect(saveFridgeItem(db!, input)).rejects.toThrow();
    await saveFridgeItem(db!, input, undefined, 1);
    await saveFridgeItem(db!, input);
    const ids = sent.map((s) => s.body!.clientId);
    expect(ids[0]).not.toBe(ids[1]);
    expect(ids.slice(2)).toEqual(ids.slice(0, 2));
  });

  it('a 404 on a removal is not a success: the people and their data are read anew', async () => {
    const closed = { ...anna, sharesWithMe: { dishes: true } };
    await open([closed], () => fail(404, 'not_found'));
    await expect(deleteFridgeItem(db!, ITEM.id, 1)).rejects.toMatchObject({
      status: 404,
    });
    await vi.waitFor(async () => expect(await theirs()).toEqual([]));
    expect(await db!.get('kv', 'people')).toEqual([closed]);
  });

  it('a transfer: a lost answer is asked for with the same clientId, and so is the undo', async () => {
    const sent = await open(
      [anna],
      () => {
        throw new TypeError('offline');
      },
      () => Response.json({ items: 2, dishes: 1 }),
      () => Response.json({ items: 1, dishes: 1 }),
    );
    await expect(transferFridge(db!, 1)).rejects.toMatchObject({ status: 0 });
    const done = await transferFridge(db!, 1);
    expect(done).toMatchObject({ items: 2, dishes: 1 });
    expect(await undoTransfer(db!, 1, done.clientId)).toEqual({
      items: 1,
      dishes: 1,
    });
    expect(sent.map((s) => s.url)).toEqual([
      '/api/fridge/transfer?person=1',
      '/api/fridge/transfer?person=1',
      '/api/fridge/transfer/undo?person=1',
    ]);
    expect(new Set(sent.map((s) => s.body!.clientId))).toEqual(
      new Set([done.clientId]),
    );
  });

  it('a transfer waits for the diary: an unsent or refused portion of a cooked dish stops it', async () => {
    const sent = await open([anna], () => fail(500, 'internal'));
    const op = {
      kind: 'createMeal',
      clientId: 'c1',
      body: { items: [{ readyDishId: 5, grams: 100 }] },
    };
    // Refused earlier: it is not sent again by itself.
    await db!.add('outbox', { ...op, error: 'validation' } as never);
    await expect(transferFridge(db!, 1)).rejects.toBeInstanceOf(UnsentPortions);
    expect(sent).toEqual([]);
    await db!.clear('outbox');
    // The server does not take the queue now.
    await db!.add('outbox', op as never);
    await expect(transferFridge(db!, 1)).rejects.toBeInstanceOf(UnsentPortions);
    expect(sent.filter((s) => s.url.includes('transfer'))).toEqual([]);
  });

  it('a conflict is settled in the same fridge', async () => {
    const now = { ...ITEM, qty: 50, fridgeRev: 7 };
    const sent = await open(
      [anna],
      () => fail(409, 'fridge_conflict', now),
      () => Response.json({ ...now, name: 'Thigh', fridgeRev: 8 }),
    );
    await saveFridgeItem(
      db!,
      { ...CHICKEN, name: 'Thigh', qty: undefined },
      ITEM,
      1,
    );
    expect(sent[1]).toMatchObject({
      url: `/api/fridge/items/${ITEM.id}?person=1`,
      body: { name: 'Thigh', baseRev: 7 },
    });
    expect(await db!.count('fridgeItems')).toBe(0);
    expect(await db!.get('sharedFridge', [1, ITEM.id])).toMatchObject({
      name: 'Thigh',
      qty: 50,
    });
  });
});
