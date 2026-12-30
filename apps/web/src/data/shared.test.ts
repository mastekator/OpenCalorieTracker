import { openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  FridgeItem,
  Person,
  ReadyDish,
  Recipe,
  SharedRecipe,
  SharedResponse,
  SyncResponse,
} from '@oct/shared';
import { onChange } from './changes';
import { dbName, openUserDb, type Db } from './db';
import { storePerson } from './people';
import {
  dropSharedItem,
  loadEnded,
  loadFailed,
  pullShared,
  retryShared,
  storeSharedItem,
  type FridgeReads,
} from './shared';
import { pull } from './sync';
import { clearLocal } from './user';

/** `pull` does not wait for `pullShared`, so its promises are kept here. */
const loads = vi.hoisted((): Promise<void>[] => []);
vi.mock('./shared', async (original) => {
  const real = await original<typeof import('./shared')>();
  return {
    ...real,
    pullShared: (db: Db) => {
      const load = real.pullShared(db);
      loads.push(load);
      return load;
    },
  };
});

const person = (id: number, recipes?: boolean, fridge?: boolean): Person => ({
  id,
  name: `P${id}`,
  shares: { dishes: true },
  sharesWithMe: { dishes: true, recipes, fridge },
  lastSharedAt: null,
});
const recipe = (id: number, name = `R${id}`) => ({ id, name }) as SharedRecipe;
const shared = (
  cursor: number,
  ids: number[],
  changed: SharedRecipe[] = [],
  more = false,
): SharedResponse => ({ recipes: { cursor, more, ids, changed } });
const notFound = () =>
  Response.json({ error: { code: 'not_found' } }, { status: 404 });

let db: Db;
/** The server's list, sent by every sync. */
let people: Person[] | undefined;
let urls: string[] = [];
type Answer = (url: string) => unknown;

/** Answers /shared with `answer`: a body, a Response or a promise of them. */
function serve(answer: Answer) {
  urls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/api/sync'))
        return Response.json({
          rev: 1,
          more: false,
          meals: [],
          deletedMealClientIds: [],
          people,
        } satisfies SyncResponse);
      urls.push(url);
      const res = await answer(url);
      return res instanceof Response ? res : Response.json(res);
    }),
  );
}
/** Waits for the background loads the pulls have started, however slow the machine is. */
const settled = () => Promise.all(loads);
const sync = async () => {
  await pull(db);
  await settled();
};
const names = async () =>
  (await db.getAll('sharedRecipes')).map((r) => `${r.personId}:${r.name}`);
const deferred = () => {
  let answer!: (body: unknown) => void;
  const promise = new Promise((r) => (answer = r));
  return { promise, answer };
};

beforeEach(async () => {
  people = [person(1, true)];
  db = await openUserDb(7);
});
afterEach(async () => {
  await settled();
  loads.length = 0;
  vi.unstubAllGlobals();
  db.close();
  await clearLocal(7);
});

it('the upgrade from version 14 adds the store and keeps the rest', async () => {
  db.close();
  await clearLocal(7);
  const old = await openDB(dbName(7), 14, {
    upgrade(raw) {
      raw.createObjectStore('kv');
      raw.createObjectStore('recipes', { keyPath: 'id' });
    },
  });
  await old.put('recipes', recipe(1));
  old.close();
  db = await openUserDb(7);
  expect(await db.count('sharedRecipes')).toBe(0);
  expect(await db.count('recipes')).toBe(1);
});

it('nothing open: not one extra request', async () => {
  people = [person(1), person(2, false)];
  serve(() => shared(1, []));
  await sync();
  expect(urls).toEqual([]);
});

it('reads all pages, then only the changes; the own recipes stay apart', async () => {
  await db.put('recipes', recipe(100, 'Mine') as Recipe);
  const pages = [
    shared(5, [1, 2, 3], [recipe(1), recipe(2)], true),
    shared(6, [1, 2, 3], [recipe(3)]),
    shared(8, [1, 3], [recipe(3, 'New')]),
  ];
  serve(() => pages.shift());
  await sync();
  expect(await names()).toEqual(['1:R1', '1:R2', '1:R3']);
  await sync();
  expect(await names()).toEqual(['1:R1', '1:New']);
  expect(urls).toEqual(
    [0, 5, 6].map((c) => `/api/people/1/shared?recipes=${c}`),
  );
  expect((await db.getAll('recipes')).map((r) => r.name)).toEqual(['Mine']);
});

it('tells the screens only about a change', async () => {
  let cursor = 1;
  serve(() => shared(cursor, [1], cursor === 1 ? [recipe(1)] : []));
  await sync();
  cursor = 2;
  const changed = vi.fn();
  const off = onChange(changed);
  await pullShared(db);
  off();
  expect(changed).not.toHaveBeenCalled();
  expect(await db.get('kv', 'sharedCursors')).toEqual({ 1: 2 });
});

it.each<[string, () => Promise<unknown>]>([
  ['closed', () => ((people = [person(1), person(2, true)]), pull(db))],
  ['removed', () => ((people = [person(2, true)]), pull(db))],
  ['declined here', () => storePerson(db, 1, person(1, false))],
  ['removed here', () => storePerson(db, 1, null)],
])('%s: the recipes and the cursor of that person go', async (_, act) => {
  people = [person(1, true), person(2, true)];
  serve(() => shared(4, [1], [recipe(1)]));
  await sync();
  expect(await names()).toEqual(['1:R1', '2:R1']);
  await act();
  expect(await names()).toEqual(['2:R1']);
  expect(await db.get('kv', 'sharedCursors')).toEqual({ 2: 4 });
});

it('404 clears that person only; a failure of one does not stop the others', async () => {
  people = [person(1, true), person(2, true), person(3, true)];
  let failing = false;
  serve((url) =>
    failing && url.includes('/1/')
      ? notFound()
      : failing && url.includes('/2/')
        ? new Response(null, { status: 500 })
        : shared(4, [1], [recipe(1, failing ? 'New' : 'Old')]),
  );
  await sync();
  failing = true;
  await sync();
  expect(await names()).toEqual(['2:Old', '3:New']);
  expect(await db.get('kv', 'sharedCursors')).toEqual({ 2: 4, 3: 4 });
  expect(((await db.get('kv', 'people')) as Person[]).length).toBe(3);
});

it('a failure stays shown through failed background tries and goes with the first success', async () => {
  let down = true;
  serve(() =>
    down ? new Response(null, { status: 500 }) : shared(4, [1], [recipe(1)]),
  );
  await sync();
  expect(loadFailed(db, 1)).toBe(true);
  const changed = vi.fn();
  const off = onChange(changed);
  await sync();
  off();
  expect(changed).not.toHaveBeenCalled();
  expect(loadFailed(db, 1)).toBe(true);
  down = false;
  await sync();
  expect(loadFailed(db, 1)).toBe(false);
});

it('«Try again» shows the load at once, also while a background one is failing', async () => {
  serve(() => new Response(null, { status: 500 }));
  await sync();
  const slow = deferred();
  serve(() => (urls.length === 1 ? slow.promise : shared(4, [1], [recipe(1)])));
  await pull(db);
  await vi.waitFor(() => expect(urls).toHaveLength(1));
  expect(loadFailed(db, 1)).toBe(true);
  void retryShared(db);
  expect(loadFailed(db, 1)).toBe(false);
  const failedAgain = vi.fn();
  const off = onChange(() => loadFailed(db, 1) && failedAgain());
  slow.answer(new Response(null, { status: 500 }));
  await settled();
  off();
  expect(failedAgain).not.toHaveBeenCalled();
  expect(await names()).toEqual(['1:R1']);
});

it('everything closed is not a failed load, and nothing is waited for; opened again it loads anew', async () => {
  let closed = true;
  serve(() => (closed ? notFound() : shared(4, [1], [recipe(1)])));
  await sync();
  expect([loadFailed(db, 1), loadEnded(db, 1)]).toEqual([false, true]);
  people = [person(1)];
  await sync();
  expect(loadEnded(db, 1)).toBe(false);
  closed = false;
  people = [person(1, true)];
  await sync();
  expect(await names()).toEqual(['1:R1']);
});

it('an answer that comes after the access was closed brings nothing back', async () => {
  const late = deferred();
  serve(() => late.promise);
  await pull(db);
  await vi.waitFor(() => expect(urls).toHaveLength(1));
  people = [person(1)];
  await pull(db);
  late.answer(shared(4, [1], [recipe(1)]));
  await settled();
  expect(await names()).toEqual([]);
  expect((await db.get('kv', 'sharedCursors')) ?? {}).toEqual({});
});

it('closed and opened again while an answer is on its way: everything is read anew', async () => {
  serve(() => shared(5, [1, 2], [recipe(1), recipe(2)]));
  await sync();
  const late = deferred();
  serve((url) =>
    url.endsWith('=5')
      ? late.promise
      : url.endsWith('=0')
        ? shared(
            6,
            [1, 2, 3],
            [1, 2, 3].map((id) => recipe(id)),
          )
        : shared(6, [1, 2, 3]),
  );
  await pull(db);
  await vi.waitFor(() => expect(urls).toHaveLength(1));
  people = [person(1)];
  await pull(db);
  people = [person(1, true)];
  await pull(db);
  late.answer(shared(6, [1, 2, 3], [recipe(3)]));
  await settled();
  expect(await names()).toEqual(['1:R1', '1:R2', '1:R3']);
});

it('a sync that ends during the load is not lost: one more pass with the new list', async () => {
  const slow = deferred();
  serve((url) =>
    url.includes('/1/') && url.endsWith('=0')
      ? slow.promise
      : shared(4, [1], [recipe(1)]),
  );
  await pull(db);
  await vi.waitFor(() => expect(urls).toHaveLength(1));
  people = [person(1, true), person(2, true)];
  await pull(db);
  slow.answer(shared(4, [1], [recipe(1)]));
  await settled();
  expect(await names()).toEqual(['1:R1', '2:R1']);
});

describe('the fridge part (ADR-0081)', () => {
  const item = (id: number, fridgeRev: number, name = `I${id}`) =>
    ({ id, name, qty: 1, deletedAt: null, fridgeRev }) as FridgeItem;
  const gone = (id: number, fridgeRev: number) => ({
    ...item(id, fridgeRev),
    deletedAt: '2026-12-02T08:00:00.000Z',
  });
  const dish = (id: number) =>
    ({ id, name: `D${id}`, poolG: 100 }) as ReadyDish;
  const fridge = (
    cursor: number,
    items: FridgeItem[] = [],
    ready: ReadyDish[] = [],
  ): SharedResponse => ({ fridge: { cursor, items, ready } });
  const items = async () =>
    (await db.getAll('sharedFridge')).map((i) => `${i.personId}:${i.name}`);
  const ready = async () =>
    (await db.getAll('sharedReady')).map((d) => `${d.personId}:${d.name}`);
  const reads = async () =>
    (await db.get('kv', 'fridgeReads')) as FridgeReads | undefined;

  beforeEach(() => (people = [person(1, false, true)]));

  it('one request for both parts, each with its own cursor; the own fridge stays apart', async () => {
    people = [person(1, true, true)];
    await db.put('fridgeItems', item(100, 1, 'Mine'));
    serve((url) => ({
      ...shared(4, [1], url.includes('recipes=0') ? [recipe(1)] : []),
      ...(url.endsWith('fridge=0')
        ? fridge(7, [item(1, 0), item(2, 3)], [dish(1)])
        : fridge(9, [gone(1, 8), item(3, 9)], [dish(2)])),
    }));
    await sync();
    expect(await items()).toEqual(['1:I1', '1:I2']);
    expect(await ready()).toEqual(['1:D1']);
    await sync();
    expect(urls).toEqual([
      '/api/people/1/shared?recipes=0&fridge=0',
      '/api/people/1/shared?recipes=4&fridge=7',
    ]);
    expect(await items()).toEqual(['1:I2', '1:I3']);
    expect(await ready()).toEqual(['1:D2']);
    expect(await names()).toEqual(['1:R1']);
    expect((await db.getAll('fridgeItems')).map((i) => i.name)).toEqual([
      'Mine',
    ]);
  });

  it('a cursor behind the one sent: the whole list is replaced', async () => {
    serve(() => fridge(7, [item(1, 1), item(2, 2)]));
    await sync();
    serve(() => fridge(3, [item(2, 2, 'Restored')]));
    await sync();
    expect(await items()).toEqual(['1:Restored']);
  });

  it.each<[string, Person, string[], string[]]>([
    ['the fridge', person(1, true), ['1:R1'], []],
    ['the recipes', person(1, false, true), [], ['1:I1']],
  ])(
    'closed %s: only that part goes',
    async (_, after, wantRecipes, wantItems) => {
      people = [person(1, true, true)];
      serve(() => ({
        ...shared(4, [1], [recipe(1)]),
        ...fridge(4, [item(1, 1)], [dish(1)]),
      }));
      await sync();
      await storePerson(db, 1, after);
      people = [after];
      expect(await names()).toEqual(wantRecipes);
      expect(await items()).toEqual(wantItems);
      expect(await db.count('sharedReady')).toBe(wantItems.length);
    },
  );

  it('a part missing in the answer is cleared, the other one is stored', async () => {
    people = [person(1, true, true)];
    serve(() => ({
      ...shared(4, [1], [recipe(1)]),
      ...fridge(4, [item(1, 1)]),
    }));
    await sync();
    serve(() => shared(5, [1, 2], [recipe(2)]));
    await sync();
    expect(await names()).toEqual(['1:R1', '1:R2']);
    expect(await items()).toEqual([]);
  });

  it.each([
    ['the closed one was open: «Mine»', 1, 'mine'],
    ['another one is open: it stays', 2, 2],
    ['«Mine» stays', 'mine', 'mine'],
    ['not chosen: «Mine», not the last one left', undefined, 'mine'],
  ] as const)('the choice when a fridge closes: %s', async (_, was, now) => {
    people = [person(1, false, true), person(2, false, true)];
    serve(() => fridge(4, [item(1, 1)]));
    await sync();
    if (was) await db.put('kv', was, 'fridgeChoice');
    await storePerson(db, 1, null);
    expect(await db.get('kv', 'fridgeChoice')).toBe(now);
  });

  it('an answer that comes after the access was closed brings nothing back', async () => {
    const late = deferred();
    serve(() => late.promise);
    await pull(db);
    await vi.waitFor(() => expect(urls).toHaveLength(1));
    people = [person(1)];
    await pull(db);
    late.answer(fridge(4, [item(1, 1)], [dish(1)]));
    await settled();
    await storeSharedItem(db, 1, item(5, 9));
    expect(await items()).toEqual([]);
    expect(await ready()).toEqual([]);
    expect(await reads()).toBeUndefined();
  });

  it('a list read before a removal or an edit here is asked for again', async () => {
    serve(() => fridge(4, [item(1, 1), item(2, 2)]));
    await sync();
    const late = deferred();
    serve(() =>
      urls.length === 1
        ? late.promise
        : fridge(7, [gone(1, 6), item(2, 7, 'Edited')]),
    );
    await pull(db);
    await vi.waitFor(() => expect(urls).toHaveLength(1));
    await dropSharedItem(db, 1, 1);
    await storeSharedItem(db, 1, item(2, 7, 'Edited'), true);
    late.answer(fridge(5, [item(1, 5, 'Back'), item(2, 5, 'Old')]));
    await vi.waitFor(() => expect(urls).toHaveLength(2));
    expect(await items()).toEqual(['1:Edited']);
    await settled();
    expect(urls[1]).toBe('/api/people/1/shared?fridge=4');
    expect(await items()).toEqual(['1:Edited']);
  });

  it('a late answer to a write does not undo what was read since', async () => {
    serve(() => fridge(8, [item(2, 8, 'Newer')]));
    await sync();
    await storeSharedItem(db, 1, item(1, 6), true); // removed in 7
    await storeSharedItem(db, 1, item(2, 5, 'Old'), true);
    await storeSharedItem(db, 1, item(3, 9), true); // removed here meanwhile
    await storeSharedItem(db, 1, item(4, 9)); // a new one
    expect(await items()).toEqual(['1:Newer', '1:I4']);
  });
});
