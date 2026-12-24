import { openDB } from 'idb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type {
  Person,
  Recipe,
  SharedRecipe,
  SharedResponse,
  SyncResponse,
} from '@oct/shared';
import { onChange } from './changes';
import { dbName, openUserDb, type Db } from './db';
import { storePerson } from './people';
import { pullShared } from './shared';
import { pull } from './sync';
import { clearLocal } from './user';

const person = (id: number, recipes?: boolean): Person => ({
  id,
  name: `P${id}`,
  shares: { dishes: true },
  sharesWithMe: { dishes: true, recipes },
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
/** Joins the background load the pull has started; its extra pass finds nothing new. */
const settled = () =>
  vi.waitFor(async () => {
    const before = urls.length;
    await new Promise((r) => setTimeout(r, 20));
    expect(urls).toHaveLength(before);
  });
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
  await old.put('kv', 5, 'fullSyncAt');
  await old.put('recipes', recipe(1));
  old.close();
  db = await openUserDb(7);
  expect(await db.count('sharedRecipes')).toBe(0);
  expect(await db.count('recipes')).toBe(1);
  expect(await db.get('kv', 'fullSyncAt')).toBe(5);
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
