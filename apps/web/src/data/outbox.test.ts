import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDB } from 'idb';
import type {
  DrinkEntry,
  DrinkEntryInput,
  Meal,
  DishItemInput,
  MealInput,
  ProfileResponse,
  SyncResponse,
} from '@oct/shared';
import { dbName, openUserDb, type Db } from './db';
import { planCopy, sumDay, waterOfDay } from '@oct/shared';
import {
  DRINK_GONE,
  copyMeals,
  createDrinkEntries,
  createDrinkEntry,
  createMeal,
  deleteDrinkEntry,
  drinkEntryEditable,
  editDrinkEntry,
  deleteMeal,
  deleteWeighing,
  expiringPhotos,
  flush,
  mealStatus,
  patchMeal,
  patchSettings,
  pendingCount,
  putAwards,
  putChallengeMonth,
  putIllustrationChoice,
  putPhotoRetention,
  putWeighing,
  undoCopy,
} from './outbox';
import { pull } from './sync';
import { setCopyOwner } from '../api/client';
import { SHAKE } from '../features/kitchen/fixtures';
import { clearLocal } from './user';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';

const item = (name: string, kcal: number) => ({
  name,
  grams: 100,
  kcal,
  proteinG: 1,
  fatG: 2,
  carbsG: 3,
  source: 'manual' as const,
});

const input = (clientId: string, kcal = 100): MealInput => ({
  clientId,
  eatenAt: '2026-11-14T12:00:00.000Z',
  tzOffsetMin: 0,
  localDate: '2026-11-14',
  mealType: 'lunch',
  items: [item('Soup', kcal)],
});

const empty: SyncResponse = {
  rev: 1,
  more: false,
  meals: [],
  deletedMealClientIds: [],
};

type Handler = (body: unknown) => Response | Promise<Response>;
const offline: Handler = () => Promise.reject(new TypeError('offline'));
const status = (code: number, error = 'validation_failed') =>
  Response.json({ error: { code: error } }, { status: code });

/** Fails the photos put as a Safari private window does; `all` fails the bytes too. */
function refusePhotos(all: boolean) {
  const put = IDBObjectStore.prototype.put;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    value: unknown,
    key?: IDBValidKey,
  ) {
    if (this.name === 'photos' && (all || value instanceof Blob))
      throw new DOMException('no blobs', 'DataCloneError');
    return put.call(this, value, key);
  });
}

let nextId = 41;
/** The server's meal for a POST body. */
const created = (body: unknown) => {
  const b = body as MealInput;
  return Response.json(
    {
      id: ++nextId,
      clientId: b.clientId,
      photo: b.photoId ? { id: b.photoId, full: true } : null,
    } as Meal,
    { status: 201 },
  );
};

let calls: [string, unknown][] = [];
let routes: Record<string, Handler>;
/** Routes by `METHOD path`; unlisted ones are offline. Records calls from now on. */
function serve(r: Record<string, Handler>) {
  calls = [];
  routes = r;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const key = `${init.method} ${url}`;
      const body =
        typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
      calls.push([key, body]);
      if (key.startsWith('GET /api/sync')) return Response.json(empty);
      return (routes[key] ?? offline)(body);
    }),
  );
}
const sent = () => calls.map(([k]) => k);

let db: Db;
/** Lets the background flush finish (offline: it fails and schedules a retry). */
const settle = () => flush(db).catch(() => {});
const ops = () => db.getAll('outbox');
/** As if the failed send never left the device: the server cannot have the meal. */
async function unsend() {
  for (const o of await ops()) {
    delete o.sent;
    await db.put('outbox', o);
  }
}

beforeEach(async () => {
  serve({});
  db = await openUserDb(7);
});

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  db.close();
  await clearLocal(7);
});

describe('local write and merge', () => {
  it('createMeal writes the local copy and queues the op', async () => {
    await createMeal(db, {
      ...input(A),
      items: [item('Soup', 100), item('Bread', 50)],
    });
    await settle();
    const meal = (await db.get('meals', A))!;
    expect(meal).toMatchObject({ id: 0, kcal: 150, proteinG: 2, photo: null });
    expect(meal.items[0]).toMatchObject({
      illustration: 'soup',
      illustrationManual: false,
    });
    expect(await ops()).toMatchObject([{ kind: 'createMeal', clientId: A }]);
    expect(await mealStatus(db, A)).toBe('pending');
    expect(await pendingCount(db)).toBe(1);
  });

  it('an edit of an unsent meal goes into its createMeal', async () => {
    await createMeal(db, input(A));
    await settle();
    await unsend();
    await patchMeal(db, A, { mealType: 'dinner', items: [item('Soup', 300)] });
    await settle();
    expect(await ops()).toMatchObject([
      {
        kind: 'createMeal',
        body: { mealType: 'dinner', items: [{ kcal: 300 }] },
      },
    ]);
    expect(await db.get('meals', A)).toMatchObject({
      mealType: 'dinner',
      kcal: 300,
    });
  });

  it('deleting an unsent meal drops both ops', async () => {
    await createMeal(db, input(A));
    await settle();
    await unsend();
    await deleteMeal(db, A);
    await settle();
    expect(await ops()).toEqual([]);
    expect(await db.get('meals', A)).toBeUndefined();
  });

  it('edit + edit of a saved meal is one op with the latest editedAt', async () => {
    await db.put('meals', { ...(await localMeal(A)), id: 5 });
    vi.spyOn(Date, 'now').mockReturnValue(1000);
    await patchMeal(db, A, { mealType: 'dinner' });
    await settle();
    vi.spyOn(Date, 'now').mockReturnValue(2000);
    await patchMeal(db, A, { recalcOffer: true });
    await settle();
    vi.restoreAllMocks();
    expect(await ops()).toMatchObject([
      {
        kind: 'patchMeal',
        id: 5,
        body: { mealType: 'dinner', recalcOffer: true, editedAt: 2000 },
      },
    ]);
  });

  it('a split after a new recognition is an op of its own, sent second (OCT-1544)', async () => {
    await db.put('meals', { ...(await localMeal(A)), id: 5, split: true });
    await patchMeal(db, A, { items: [item('Soup', 300)], split: false });
    await patchMeal(db, A, { mealType: 'dinner' });
    await patchMeal(db, A, { items: [item('Soup', 150)], split: true });
    await patchMeal(db, A, { mealType: 'lunch' });
    await settle();
    expect(await ops()).toMatchObject([
      { body: { split: false, mealType: 'dinner', items: [{ kcal: 300 }] } },
      { body: { split: true, mealType: 'lunch', items: [{ kcal: 150 }] } },
    ]);
  });

  it('`pack` goes to the server and to the product here, offline too, not into the meal (AC-5.3, AC-5.4)', async () => {
    const code = '4607012345678';
    await db.put('products', {
      code,
      name: 'Oat cookies',
      brand: null,
      kcal100: 440,
      protein100: 6,
      fat100: 16,
      carbs100: 68,
      per: 'g',
      servingG: 30,
      servingText: null,
      packG: null,
      pieces: null,
    });
    const dish = (pack: NonNullable<DishItemInput['pack']>) => ({
      ...item('Oat cookies', 440),
      source: 'barcode' as const,
      barcode: code,
      pack,
    });
    await createMeal(db, {
      ...input(A),
      items: [dish({ packG: 200, amount: { mode: 'pack', value: 0.5 } })],
    });
    await settle();
    expect(await ops()).toMatchObject([
      { kind: 'createMeal', body: { items: [{ pack: { packG: 200 } }] } },
    ]);
    expect((await db.get('meals', A))!.items[0]).not.toHaveProperty('pack');
    expect(await db.get('products', code)).toMatchObject({
      packG: 200,
      pieces: null,
      last: { mode: 'pack', value: 0.5 },
    });

    await db.put('meals', { ...(await localMeal(B)), id: 5 });
    await patchMeal(db, B, {
      items: [dish({ pieces: 12, amount: { mode: 'piece', value: 2 } })],
    });
    await settle();
    expect((await ops()).at(-1)).toMatchObject({
      kind: 'patchMeal',
      body: { items: [{ pack: { pieces: 12 } }] },
    });
    expect((await db.get('meals', B))!.items[0]).not.toHaveProperty('pack');
    expect(await db.get('products', code)).toMatchObject({
      packG: 200,
      pieces: 12,
      last: { mode: 'piece', value: 2 },
    });
  });

  it("a manual dish with a code not stored yet becomes the user's product here, with its pack (OCT-419)", async () => {
    const code = '4607012345678';
    await createMeal(db, {
      ...input(A),
      items: [
        {
          ...item('Muesli', 180),
          grams: 50,
          unit: 'ml',
          barcode: code,
          pack: { packG: 400, pieces: 8 },
        },
      ],
    });
    await settle();
    expect(await db.get('products', code)).toMatchObject({
      code,
      name: 'Muesli',
      brand: null,
      kcal100: 360,
      protein100: 2,
      fat100: 4,
      carbs100: 6,
      per: 'ml',
      servingG: null,
      packG: 400,
      pieces: 8,
      last: undefined,
    });
    expect((await db.get('products', code))!.savedAt).toEqual(
      expect.any(String),
    );
  });

  it('a photo attached to a saved meal shows in the local copy (OCT-126)', async () => {
    await db.put('meals', { ...(await localMeal(A)), id: 5 });
    await patchMeal(db, A, { photoId: 'p1' });
    await settle();
    const meal = await db.get('meals', A);
    expect(meal?.photo).toEqual({ id: 'p1', full: true });
    expect(meal).not.toHaveProperty('photoId');
    expect(await ops()).toMatchObject([
      { kind: 'patchMeal', id: 5, body: { photoId: 'p1' } },
    ]);
  });

  it('settings and illustration choices merge by key', async () => {
    await patchSettings(db, { theme: 'dark' });
    await settle();
    await patchSettings(db, { locale: 'ru' });
    await putIllustrationChoice(db, 'Soup ', 'pizza');
    await settle();
    await putIllustrationChoice(db, 'soup', null);
    await settle();
    expect(await ops()).toMatchObject([
      { kind: 'patchSettings', body: { theme: 'dark', locale: 'ru' } },
      {
        kind: 'putIllustrationChoice',
        body: { name: 'soup', illustration: null },
      },
    ]);
    expect(await db.get('kv', 'choices')).toEqual({});
  });

  it('stamps a choice when picked; a merged choice takes the last editedAt', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
    await putIllustrationChoice(db, 'Soup', 'pizza');
    await settle();
    now.mockReturnValue(2000);
    await putIllustrationChoice(db, 'soup', 'soup');
    now.mockRestore();
    await settle();
    expect(await ops()).toMatchObject([
      {
        kind: 'putIllustrationChoice',
        body: { name: 'soup', illustration: 'soup', editedAt: 2000 },
      },
    ]);
  });
});

describe('photo retention', () => {
  it('one op, the last choice wins, sent as PUT', async () => {
    await db.put('kv', { photoRetentionDays: 30 } as never, 'settings');
    await putPhotoRetention(db, 7);
    await settle();
    await putPhotoRetention(db, null);
    await settle();
    expect(await ops()).toMatchObject([
      { kind: 'putPhotoRetention', body: { days: null } },
    ]);
    expect(await db.get('kv', 'settings')).toEqual({
      photoRetentionDays: null,
    });
    serve({ 'PUT /api/account/photo-retention': () => Response.json({}) });
    await flush(db);
    expect(calls[0]).toEqual([
      'PUT /api/account/photo-retention',
      { days: null },
    ]);
    expect(await ops()).toEqual([]);
  });

  it('counts full photos older than the period by meal time', async () => {
    const now = Date.parse('2026-11-14T12:00:00.000Z');
    const day = 86_400_000;
    const meal = (clientId: string, ago: number, full = true) =>
      ({
        clientId,
        eatenAt: new Date(now - ago * day).toISOString(),
        photo: { id: clientId, full },
      }) as Meal;
    for (const m of [
      meal('a', 1),
      meal('b', 10),
      meal('c', 40),
      meal('d', 40, false),
    ])
      await db.put('meals', m);
    expect(await expiringPhotos(db, 0, now)).toBe(3);
    expect(await expiringPhotos(db, 7, now)).toBe(2);
    expect(await expiringPhotos(db, 30, now)).toBe(1);
    expect(await expiringPhotos(db, 90, now)).toBe(0);
    expect(await expiringPhotos(db, null, now)).toBe(0);
  });

  it('counts a photo shared by drinks once, by its latest entry (AC-2.5)', async () => {
    const now = Date.parse('2026-11-14T12:00:00.000Z');
    const entry = (clientId: string, ago: number, id: string, full = true) =>
      ({
        clientId,
        date: '2026-11-01',
        takenAt: new Date(now - ago * 86_400_000).toISOString(),
        photo: { id, full },
      }) as DrinkEntry;
    for (const e of [
      entry('a', 40, 'shared'),
      entry('b', 10, 'shared'),
      entry('c', 40, 'own'),
      entry('d', 40, 'gone', false),
    ])
      await db.put('drinkEntries', e);
    await db.put('drinkEntries', { ...entry('e', 40, ''), photo: null });
    expect(await expiringPhotos(db, 30, now)).toBe(1);
    expect(await expiringPhotos(db, 7, now)).toBe(2);
  });
});

/** A local copy made by createMeal, without its op. */
async function localMeal(clientId: string) {
  await createMeal(db, input(clientId));
  await settle();
  await db.clear('outbox');
  return (await db.get('meals', clientId))!;
}

describe('copy', () => {
  /** A synced lunch B with one dish, and a source meal A on another day. */
  async function setup() {
    await db.put('meals', { ...(await localMeal(B)), id: 9, editRev: 3 });
    const a = await localMeal(A);
    await db.delete('meals', A);
    return {
      ...a,
      localDate: '2026-11-10',
      eatenAt: '2026-11-10T12:00:00.000Z',
      items: [{ ...a.items[0]!, name: 'Bread' }],
    };
  }

  it('creates and appends in one go', async () => {
    const source = await setup();
    const plan = [
      ...planCopy([source], [(await db.get('meals', B))!], '2026-11-14'),
      ...planCopy([source], [], '2026-11-14', 'dinner'),
    ];
    const done = await copyMeals(db, plan);
    await settle();
    const created = done.created[0]!;
    expect(done).toEqual({
      created: [created],
      appended: [
        {
          clientId: B,
          items: [item('Soup', 100)].map((i) => ({ ...i, unit: 'g' })),
        },
      ],
    });
    expect((await db.get('meals', B))!.items.map((i) => i.name)).toEqual([
      'Soup',
      'Bread',
    ]);
    expect(await db.get('meals', created)).toMatchObject({
      mealType: 'dinner',
      localDate: '2026-11-14',
    });
    expect(await ops()).toMatchObject([
      { kind: 'patchMeal', clientId: B, id: 9, body: { baseRev: 3 } },
      { kind: 'createMeal', clientId: created },
    ]);
  });

  it('a copy of an accepted meal is one’s own (ADR-0094)', async () => {
    const source = {
      ...(await setup()),
      from: { name: 'Anna', personId: 1 },
    };
    const done = await copyMeals(
      db,
      planCopy([source], [], '2026-11-14', 'dinner'),
    );
    const copy = (await db.get('meals', done.created[0]!))!;
    expect(copy.items[0]!.name).toBe('Bread');
    expect(copy.from).toBeUndefined();
  });

  it('a copy made offline keeps the dish and its picture (ADR-0084)', async () => {
    await putIllustrationChoice(db, 'Xyzzy', 'coffee');
    const source = await setup();
    const partOf = {
      id: 'x',
      name: 'Xyzzy',
      illustration: 'soup' as const,
      illustrationManual: false,
    };
    const items = ['A', 'C'].map((name) => ({
      ...source.items[0]!,
      name,
      partOf,
    }));
    const done = await copyMeals(
      db,
      planCopy([{ ...source, items }], [], '2026-11-14'),
    );
    const [a, c] = (await db.get('meals', done.created[0]!))!.items;
    expect(a!.partOf).toMatchObject({
      name: 'Xyzzy',
      illustration: 'coffee',
      illustrationManual: false,
    });
    expect(a!.partOf!.id).not.toBe('x');
    expect(c!.partOf).toEqual(a!.partOf);
  });

  it('queues nothing when a part fails', async () => {
    const source = await setup();
    const plan = [
      ...planCopy([source], [], '2026-11-14'),
      { kind: 'append' as const, clientId: 'gone', items: [] },
    ];
    await expect(copyMeals(db, plan)).rejects.toThrow();
    expect(await ops()).toEqual([]);
    expect((await db.getAll('meals')).map((m) => m.clientId)).toEqual([B]);
  });

  it('an undo before sending leaves the queue empty', async () => {
    const source = await setup();
    const plan = [
      ...planCopy([source], [(await db.get('meals', B))!], '2026-11-14'),
      ...planCopy([source], [], '2026-11-14', 'dinner'),
    ];
    const done = await copyMeals(db, plan);
    await settle();
    await unsend();
    await undoCopy(db, done);
    await settle();
    expect((await db.getAll('meals')).map((m) => m.clientId)).toEqual([B]);
    expect((await db.get('meals', B))!.items.map((i) => i.name)).toEqual([
      'Soup',
    ]);
    // The patch merges into one with the old dishes: harmless, the server keeps them.
    expect(await ops()).toMatchObject([
      { kind: 'patchMeal', clientId: B, body: { items: [{ name: 'Soup' }] } },
    ]);
  });

  it('an undo after sending deletes the copy and restores the dishes', async () => {
    const source = await setup();
    const done = await copyMeals(db, [
      ...planCopy([source], [(await db.get('meals', B))!], '2026-11-14'),
      ...planCopy([source], [], '2026-11-14', 'dinner'),
    ]);
    serve({
      'POST /api/meals': created,
      'PATCH /api/meals/9': (b) =>
        Response.json({ ...(b as object), id: 9, clientId: B } as Meal),
    });
    await settle();
    expect(await ops()).toEqual([]);
    const id = (await db.get('meals', done.created[0]!))!.id;
    serve({});
    await undoCopy(db, done);
    await settle();
    expect(await ops()).toMatchObject([
      { kind: 'deleteMeal', id },
      { kind: 'patchMeal', clientId: B, body: { items: [{ name: 'Soup' }] } },
    ]);
  });
});

describe('flush', () => {
  it('sends in order, then pulls', async () => {
    await createMeal(db, input(A));
    await createMeal(db, input(B));
    await settle();
    await patchSettings(db, { theme: 'dark' });
    await settle();
    serve({
      'POST /api/meals': created,
      'PATCH /api/account/settings': () => Response.json({}),
    });
    await flush(db);
    expect(sent()).toEqual([
      'POST /api/meals',
      'POST /api/meals',
      'PATCH /api/account/settings',
      'GET /api/sync?since=0',
    ]);
    expect(calls.slice(0, 2).map(([, b]) => (b as MealInput).clientId)).toEqual(
      [A, B],
    );
    expect(await ops()).toEqual([]);
    expect(await mealStatus(db, A)).toBe('synced');
  });

  it('weekly check-in answers saved offline reach the server', async () => {
    await db.put('kv', { theme: 'light' } as never, 'settings');
    const body = { checkinSeenWeek: '2026-12-14', goalKeptAtKg: 72.5 };
    await patchSettings(db, body);
    await settle();
    expect(await db.get('kv', 'settings')).toMatchObject(body);
    serve({ 'PATCH /api/account/settings': () => Response.json({}) });
    await flush(db);
    expect(calls[0]?.[1]).toMatchObject(body);
    expect(await ops()).toEqual([]);
  });

  it('a meal saved offline goes later with its own loggedAt and an AI dish marks the copy (ADR-0032 §2)', async () => {
    const loggedAt = '2026-11-14T12:05:00.000Z';
    const ai = { ...item('Rice', 200), source: 'ai' as const, aiGrams: 150 };
    await createMeal(db, { ...input(A), loggedAt, items: [ai] });
    await settle();
    expect(await db.get('meals', A)).toMatchObject({
      loggedAt,
      recognized: true,
      items: [{ aiGrams: 150 }],
    });
    serve({ 'POST /api/meals': created });
    await flush(db);
    expect(calls[0]).toEqual([
      'POST /api/meals',
      { ...input(A), loggedAt, items: [ai] },
    ]);
  });

  it('a break after the server saved a meal resends the same clientId', async () => {
    serve({ 'POST /api/meals': async (b) => (await created(b), offline(b)) });
    await createMeal(db, input(A));
    await settle();
    expect(calls[0]).toEqual(['POST /api/meals', input(A)]);
    serve({ 'POST /api/meals': created });
    await flush(db);
    expect(calls[0]).toEqual(['POST /api/meals', input(A)]);
    expect(await db.getAllKeys('meals')).toEqual([A]);
    expect(await ops()).toEqual([]);
  });

  /** A createMeal the server saved (id 42) but whose answer was lost. */
  async function lostAnswer() {
    nextId = 41;
    serve({ 'POST /api/meals': async (b) => (await created(b), offline(b)) });
    await createMeal(db, input(A));
    await settle();
    serve({}); // still offline for the edit or delete
    nextId = 41; // the resend finds the same meal by clientId
  }

  it('an edit after a lost createMeal answer goes out as a PATCH', async () => {
    await lostAnswer();
    await patchMeal(db, A, { mealType: 'dinner' });
    expect(await ops()).toMatchObject([
      { kind: 'createMeal', body: { mealType: 'lunch' }, sent: true },
      { kind: 'patchMeal', id: 0, body: { mealType: 'dinner' } },
    ]);
    serve({
      'POST /api/meals': created,
      'PATCH /api/meals/42': (b) =>
        Response.json({ id: 42, clientId: A, ...(b as object) }),
    });
    await flush(db);
    expect(sent()).toEqual([
      'POST /api/meals',
      'PATCH /api/meals/42',
      'GET /api/sync?since=0',
    ]);
    expect(await db.get('meals', A)).toMatchObject({
      id: 42,
      mealType: 'dinner',
    });
    expect(await ops()).toEqual([]);
  });

  it('a delete after a lost createMeal answer deletes the meal on the server', async () => {
    await lostAnswer();
    await deleteMeal(db, A);
    expect(await ops()).toMatchObject([
      { kind: 'createMeal' },
      { kind: 'deleteMeal', id: 0 },
    ]);
    serve({
      'POST /api/meals': created,
      'DELETE /api/meals/42': () => new Response(null, { status: 204 }),
    });
    await flush(db);
    expect(sent().slice(0, 2)).toEqual([
      'POST /api/meals',
      'DELETE /api/meals/42',
    ]);
    expect(await db.get('meals', A)).toBeUndefined();
    expect(await ops()).toEqual([]);
  });

  it('an edit then a delete after a lost createMeal answer sends no PATCH', async () => {
    await lostAnswer();
    await patchMeal(db, A, { mealType: 'dinner' });
    await deleteMeal(db, A);
    serve({
      'POST /api/meals': created,
      'DELETE /api/meals/42': () => new Response(null, { status: 204 }),
    });
    await flush(db);
    expect(sent().slice(0, 2)).toEqual([
      'POST /api/meals',
      'DELETE /api/meals/42',
    ]);
    expect(sent().some((k) => k.startsWith('PATCH'))).toBe(false);
    expect(await db.get('meals', A)).toBeUndefined();
    expect(await ops()).toEqual([]);
  });

  it('a meal deleted while its createMeal is in flight is deleted by server id', async () => {
    let answer!: () => void;
    serve({
      'POST /api/meals': (b) =>
        new Promise((r) => (answer = () => r(created(b)))),
      'DELETE /api/meals/42': () => new Response(null, { status: 204 }),
    });
    nextId = 41;
    await createMeal(db, input(A));
    await vi.waitFor(() => expect(answer).toBeDefined());
    await deleteMeal(db, A);
    expect(await ops()).toMatchObject([
      { kind: 'createMeal' },
      { kind: 'deleteMeal', id: 0 },
    ]);
    answer();
    await settle();
    expect(sent()).toContain('DELETE /api/meals/42');
    expect(await ops()).toEqual([]);
    expect(await db.get('meals', A)).toBeUndefined();
  });

  it('an edit after a failed in-flight createMeal stays after the earlier edit', async () => {
    let fail!: () => void;
    serve({
      'POST /api/meals': () =>
        new Promise((_, no) => (fail = () => no(new TypeError('offline')))),
    });
    await createMeal(db, input(A));
    await vi.waitFor(() => expect(fail).toBeDefined());
    await patchMeal(db, A, { mealType: 'dinner' });
    serve({}); // the retry stays offline
    fail();
    await settle();
    await patchMeal(db, A, { mealType: 'snack' });
    await settle();
    expect(await ops()).toMatchObject([
      { kind: 'createMeal', body: { mealType: 'lunch' } },
      { kind: 'patchMeal', body: { mealType: 'snack' } },
    ]);
  });

  it('drops a delete answered 404 and parks an edit as `deleted` (ADR-0022 §3)', async () => {
    await db.put('meals', { ...(await localMeal(A)), id: 5 });
    await db.put('meals', { ...(await localMeal(B)), id: 6 });
    await patchMeal(db, A, { mealType: 'dinner' });
    await deleteMeal(db, B);
    await settle();
    serve({
      'PATCH /api/meals/5': () => status(404, 'not_found'),
      'DELETE /api/meals/6': () => status(404, 'not_found'),
    });
    await flush(db);
    expect(await ops()).toMatchObject([
      { kind: 'patchMeal', clientId: A, conflict: { kind: 'deleted' } },
    ]);
    expect(await db.get('meals', A)).toMatchObject({ mealType: 'dinner' });
  });

  it('marks a refused createMeal and the meal’s later ops, and goes on', async () => {
    await createMeal(db, input(A));
    await settle(); // offline: marked sent, so the edit is an op of its own
    await patchMeal(db, A, { mealType: 'dinner' });
    await settle();
    serve({ 'POST /api/meals': () => status(400) });
    await flush(db);
    await patchSettings(db, { theme: 'dark' });
    serve({ 'PATCH /api/account/settings': () => Response.json({}) });
    await settle();
    expect(sent()).toContain('PATCH /api/account/settings');
    expect(sent()).not.toContain('POST /api/meals');
    expect(sent()).not.toContain('PATCH /api/meals/0');
    expect(await ops()).toMatchObject([
      { kind: 'createMeal', error: 'validation_failed' },
      { kind: 'patchMeal', id: 0, error: 'validation_failed' },
    ]);
    expect(await mealStatus(db, A)).toBe('error');
    expect(await pendingCount(db)).toBe(2);
  });

  it('saving a refused meal again sends it with the edits folded in', async () => {
    await createMeal(db, input(A));
    await settle();
    serve({ 'POST /api/meals': () => status(400) });
    await flush(db);
    await patchMeal(db, A, { mealType: 'dinner' }); // sent again, refused again
    await settle();
    expect(await mealStatus(db, A)).toBe('error');
    serve({ 'POST /api/meals': created });
    // The fixed time, as the edit screen sends it.
    const when = {
      eatenAt: '2026-11-14T11:00:00.000Z',
      tzOffsetMin: 0,
      localDate: '2026-11-14',
    };
    await patchMeal(db, A, { mealType: 'dinner', ...when });
    await settle();
    expect(sent().filter((k) => !k.includes('/sync'))).toEqual([
      'POST /api/meals',
    ]);
    expect(calls[0]![1]).toMatchObject({
      mealType: 'dinner',
      eatenAt: '2026-11-14T11:00:00.000Z',
    });
    expect(sent()).not.toContain('PATCH /api/meals/0');
    expect(await mealStatus(db, A)).toBe('synced');
  });

  it('saving again after a refused edit sends the edit again', async () => {
    await db.put('meals', { ...(await localMeal(A)), id: 5 });
    await patchMeal(db, A, { mealType: 'dinner' });
    serve({ 'PATCH /api/meals/5': () => status(400) });
    await settle();
    expect(await mealStatus(db, A)).toBe('error');
    serve({ 'PATCH /api/meals/5': () => Response.json({ id: 5 }) });
    await patchMeal(db, A, {});
    await settle();
    expect(calls[0]).toMatchObject([
      'PATCH /api/meals/5',
      { mealType: 'dinner' },
    ]);
    expect(await mealStatus(db, A)).toBe('synced');
  });

  it('saving again after a refused photo drops it and its blob', async () => {
    await createMeal(db, input(A), new Blob(['bad'], { type: 'image/jpeg' }));
    serve({ 'POST /api/photos': () => status(422, 'photo_invalid') });
    await settle();
    expect(await mealStatus(db, A)).toBe('error');
    serve({ 'POST /api/meals': created });
    await patchMeal(db, A, {});
    await settle();
    expect(sent().filter((k) => !k.includes('/sync'))).toEqual([
      'POST /api/meals',
    ]);
    expect((calls[0]![1] as MealInput).photoId).toBeUndefined();
    expect(await db.count('photos')).toBe(0);
    expect(await mealStatus(db, A)).toBe('synced');
  });

  it('drops a refused createMeal of a meal already deleted here', async () => {
    await createMeal(db, input(A));
    await settle(); // offline: marked sent, so the delete keeps it
    await deleteMeal(db, A);
    serve({ 'POST /api/meals': () => status(400) });
    await flush(db);
    expect(sent()).not.toContain('DELETE /api/meals/0');
    expect(await pendingCount(db)).toBe(0);
  });

  it('drops refused settings and choices and takes the server values back', async () => {
    await db.put(
      'kv',
      { theme: 'light', photoRetentionDays: 30 } as never,
      'settings',
    );
    await db.put('kv', { fish: 'fish' }, 'choices');
    await patchSettings(db, { theme: 'dark' });
    await putPhotoRetention(db, 7);
    await putIllustrationChoice(db, 'Soup', 'pizza');
    await settle();
    serve({
      'PATCH /api/account/settings': () => status(400),
      'PUT /api/account/photo-retention': () => status(400),
      'PUT /api/illustrations/choices': () => status(400),
      'GET /api/account/settings': () =>
        Response.json({ theme: 'light', photoRetentionDays: 30 }),
      'GET /api/illustrations/choices': () =>
        Response.json([{ nameKey: 'soup', illustration: 'soup' }]),
    });
    await flush(db);
    expect(await ops()).toEqual([]);
    expect(await pendingCount(db)).toBe(0);
    expect(await db.get('kv', 'settings')).toEqual({
      theme: 'light',
      photoRetentionDays: 30,
    });
    expect(await db.get('kv', 'choices')).toEqual({
      fish: 'fish',
      soup: 'soup',
    });
  });

  it('a refused settings op keeps the local value while a newer one waits', async () => {
    await db.put('kv', { theme: 'light' } as never, 'settings');
    await patchSettings(db, { theme: 'dark' });
    await settle();
    serve({
      'PATCH /api/account/settings': () => status(400),
      // Offline photo retention stays queued, so the server's settings must not land.
      'GET /api/account/settings': () => Response.json({ theme: 'light' }),
    });
    await putPhotoRetention(db, 7);
    await settle();
    expect(await ops()).toMatchObject([{ kind: 'putPhotoRetention' }]);
    expect(await db.get('kv', 'settings')).toEqual({
      theme: 'dark',
      photoRetentionDays: 7,
    });
  });

  it('stops on 401 and on client_outdated', async () => {
    await createMeal(db, input(A));
    await createMeal(db, input(B));
    await settle();
    serve({ 'POST /api/meals': () => status(401, 'unauthenticated') });
    await flush(db);
    expect(sent()).toEqual(['POST /api/meals']);
    expect(await pendingCount(db)).toBe(2);

    vi.stubGlobal('location', { reload: () => {} });
    serve({ 'POST /api/meals': () => status(409, 'client_outdated') });
    await flush(db);
    await flush(db);
    expect(sent()).toEqual(['POST /api/meals']);
    expect(await pendingCount(db)).toBe(2);
  });

  it('account_changed keeps the op and the copy, then goes on by itself once the user is back (ADR-0076)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    serve({ 'POST /api/meals': () => status(409, 'account_changed') });
    await db.add('outbox', { kind: 'createMeal', clientId: A, body: input(A) });
    await db.add('outbox', { kind: 'createMeal', clientId: B, body: input(B) });
    await settle();
    expect(sent()).toEqual(['POST /api/meals']);
    expect((await ops()).map((o) => [o.clientId, o.error])).toEqual([
      [A, undefined],
      [B, undefined],
    ]);

    serve({ 'POST /api/meals': created });
    await vi.advanceTimersByTimeAsync(5_000);
    await vi.waitFor(async () => expect(await pendingCount(db)).toBe(0));
  });

  it('a switch of user during the send: the rest still names the queue’s own user (ADR-0076)', async () => {
    serve({
      'POST /api/meals': (body) => {
        setCopyOwner(8);
        return created(body);
      },
    });
    await db.add('outbox', { kind: 'createMeal', clientId: A, body: input(A) });
    await db.add('outbox', { kind: 'createMeal', clientId: B, body: input(B) });
    try {
      await flush(db);
    } finally {
      setCopyOwner(undefined);
    }
    expect(sent()).toEqual([
      'POST /api/meals',
      'POST /api/meals',
      'GET /api/sync?since=0',
    ]);
    for (const [, init] of vi.mocked(fetch).mock.calls)
      expect(new Headers(init?.headers).get('X-User-Id')).toBe('7');
  });

  it('retries a network error or 5xx after 5 s, then 10 s', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    serve({ 'POST /api/meals': () => status(503, 'internal') });
    // Queued directly: no flush of its own, so the tries are countable.
    await db.add('outbox', { kind: 'createMeal', clientId: A, body: input(A) });
    await settle();
    const tries = () => sent().filter((k) => k === 'POST /api/meals').length;
    expect(tries()).toBe(1);
    await vi.advanceTimersByTimeAsync(4_999);
    expect(tries()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(tries()).toBe(2);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(tries()).toBe(2);
    serve({ 'POST /api/meals': created });
    await vi.advanceTimersByTimeAsync(1);
    await vi.waitFor(() => expect(tries()).toBe(1)); // the third try, by the timer
    expect(await ops()).toEqual([]);
  });

  it('uploads a photo taken offline and puts its id into the meal', async () => {
    const photo = new Blob(['jpeg'], { type: 'image/jpeg' });
    await createMeal(db, input(A), photo);
    await settle();
    expect(await db.count('photos')).toBe(1);
    serve({
      'POST /api/photos': () =>
        Response.json({ photoId: 'p1' }, { status: 201 }),
      'POST /api/meals': created,
    });
    await flush(db);
    expect(sent().slice(0, 2)).toEqual(['POST /api/photos', 'POST /api/meals']);
    expect(calls[1]![1]).toMatchObject({ clientId: A, photoId: 'p1' });
    expect(await db.count('photos')).toBe(0);
    expect(await db.get('meals', A)).toMatchObject({ photo: { id: 'p1' } });
  });

  it('keeps the photo as bytes where a Blob cannot be stored', async () => {
    refusePhotos(false);
    expect(
      await createMeal(
        db,
        input(A),
        new Blob(['jpeg'], { type: 'image/jpeg' }),
      ),
    ).toBeUndefined();
    vi.restoreAllMocks();
    await settle();
    expect((await ops()).map((o) => o.kind)).toEqual([
      'uploadPhoto',
      'createMeal',
    ]);
    expect(await db.count('meals')).toBe(1);
    serve({
      'POST /api/photos': () =>
        Response.json({ photoId: 'p1' }, { status: 201 }),
      'POST /api/meals': created,
    });
    await flush(db);
    const body = calls[0]![1] as Blob;
    expect([body.type, await body.text()]).toEqual(['image/jpeg', 'jpeg']);
    expect(calls[1]![1]).toMatchObject({ clientId: A, photoId: 'p1' });
  });

  it('saves the meal without the photo when it cannot be stored at all', async () => {
    refusePhotos(true);
    expect(await createMeal(db, input(A), new Blob(['jpeg']))).toBe('noPhoto');
    vi.restoreAllMocks();
    await settle();
    expect((await ops()).map((o) => o.kind)).toEqual(['createMeal']);
    expect(await db.count('meals')).toBe(1);
    expect(await db.count('photos')).toBe(0);
  });
});

describe('weighings', () => {
  const profile = (weightKg: number | null, rev = 3) =>
    ({
      profile: { weightKg, birthDate: null },
      manual: null,
      rev,
    }) as ProfileResponse;
  const weight = async () =>
    ((await db.get('kv', 'profile')) as ProfileResponse).profile.weightKg;

  it('offline put, edit and delete show at once and go out online', async () => {
    await db.put('kv', profile(80), 'profile');
    await putWeighing(db, '2026-11-14', 79);
    await settle();
    await putWeighing(db, '2026-11-14', 78.5);
    await putWeighing(db, '2026-11-15', 78);
    await settle();
    await deleteWeighing(db, '2026-11-15');
    await settle();
    expect(await db.getAll('weighings')).toEqual([
      { date: '2026-11-14', weightKg: 78.5 },
    ]);
    expect(await ops()).toMatchObject([
      { kind: 'putWeighing', body: { date: '2026-11-14', weightKg: 78.5 } },
      { kind: 'deleteWeighing', date: '2026-11-15' },
    ]);
    serve({
      'PUT /api/weighings/2026-11-14': (b) =>
        Response.json({
          weighing: { date: '2026-11-14', ...(b as object) },
          profile: profile(78.5, 4),
        }),
      'DELETE /api/weighings/2026-11-15': () =>
        Response.json({ profile: profile(78.5, 5) }),
    });
    await flush(db);
    expect(calls.slice(0, 2)).toEqual([
      ['PUT /api/weighings/2026-11-14', { weightKg: 78.5 }],
      ['DELETE /api/weighings/2026-11-15', undefined],
    ]);
    expect(await ops()).toEqual([]);
    expect(await db.get('kv', 'profile')).toEqual(profile(78.5, 5));
  });

  it('the profile weight follows the latest weighing at once, not a backdated one', async () => {
    await db.put('kv', profile(80), 'profile');
    await putWeighing(db, '2026-11-14', 79);
    await settle();
    expect(await weight()).toBe(79);
    expect(((await db.get('kv', 'profile')) as ProfileResponse).rev).toBe(3);
    await putWeighing(db, '2026-11-10', 82);
    await settle();
    expect(await weight()).toBe(79);
    await deleteWeighing(db, '2026-11-14');
    await settle();
    expect(await weight()).toBe(82);
    await deleteWeighing(db, '2026-11-10');
    await settle();
    expect(await weight()).toBe(82); // no weighings left: the profile keeps its weight
  });

  it('keeps the weight of a queued weighing over the server answer', async () => {
    await db.put('kv', profile(80), 'profile');
    await putWeighing(db, '2026-11-13', 79);
    await putWeighing(db, '2026-11-14', 78);
    await settle();
    serve({
      'PUT /api/weighings/2026-11-13': () =>
        Response.json({ profile: profile(79, 4) }),
    });
    await flush(db);
    expect(await weight()).toBe(78);
  });

  it('body fat (ADR-0065 §2): no key keeps the queued one, null clears, a delete drops it', async () => {
    await putWeighing(db, '2026-11-14', 79, 25.4);
    await putWeighing(db, '2026-11-14', 78.6);
    await settle();
    expect(await db.get('weighings', '2026-11-14')).toEqual({
      date: '2026-11-14',
      weightKg: 78.6,
      bodyFatPct: 25.4,
    });
    expect(await ops()).toMatchObject([
      { body: { date: '2026-11-14', weightKg: 78.6, bodyFatPct: 25.4 } },
    ]);
    await putWeighing(db, '2026-11-14', 78.6, null);
    await settle();
    expect(await db.get('weighings', '2026-11-14')).toMatchObject({
      bodyFatPct: null,
    });
    await deleteWeighing(db, '2026-11-14');
    await putWeighing(db, '2026-11-14', 78);
    await settle();
    // The delete is replaced, so the put clears what the server keeps.
    expect(await ops()).toMatchObject([{ body: { bodyFatPct: null } }]);
    serve({
      'PUT /api/weighings/2026-11-14': () =>
        Response.json({ profile: profile(78, 4) }),
    });
    await flush(db);
    expect(calls[0]).toEqual([
      'PUT /api/weighings/2026-11-14',
      { weightKg: 78, bodyFatPct: null },
    ]);
  });

  it('weight only: the body has no bodyFatPct key and the local fat stays', async () => {
    await db.put('weighings', {
      date: '2026-11-14',
      weightKg: 79,
      bodyFatPct: 25,
    });
    await putWeighing(db, '2026-11-14', 78);
    await settle();
    expect(await db.get('weighings', '2026-11-14')).toEqual({
      date: '2026-11-14',
      weightKg: 78,
      bodyFatPct: 25,
    });
    serve({
      'PUT /api/weighings/2026-11-14': () =>
        Response.json({ profile: profile(78, 4) }),
    });
    await flush(db);
    expect(JSON.stringify(calls[0]![1])).toBe('{"weightKg":78}');
  });

  it('from Health (ADR-0066 §1): typed wins here too, the answer sets the day', async () => {
    await db.put('weighings', { date: '2026-11-13', weightKg: 80 });
    await putWeighing(db, '2026-11-13', 70, undefined, 'hk:a');
    await deleteWeighing(db, '2026-11-15');
    await putWeighing(db, '2026-11-15', 70, undefined, 'hk:c');
    await deleteWeighing(db, '2026-11-14', 'hk:x');
    await putWeighing(db, '2026-11-14', 71, undefined, 'hk:b');
    await settle();
    expect(await db.getAll('weighings')).toEqual([
      { date: '2026-11-13', weightKg: 80 },
      {
        date: '2026-11-14',
        weightKg: 71,
        healthId: 'hk:b',
        healthEdited: false,
      },
    ]);
    expect(await ops()).toMatchObject([
      { kind: 'deleteWeighing', date: '2026-11-15' },
      { body: { date: '2026-11-14', weightKg: 71, healthId: 'hk:b' } },
    ]);
    serve({
      'DELETE /api/weighings/2026-11-15': () =>
        Response.json({ profile: profile(80, 4) }),
      // The user deleted this sample on another phone.
      'PUT /api/weighings/2026-11-14': () =>
        Response.json({ weighing: null, profile: profile(80, 5) }),
    });
    await flush(db);
    expect(calls[1]).toEqual([
      'PUT /api/weighings/2026-11-14',
      { weightKg: 71, healthId: 'hk:b' },
    ]);
    expect(await db.get('weighings', '2026-11-14')).toBeUndefined();
  });

  it('from Health: a typed edit marks it, a Health delete names the sample', async () => {
    await db.put('weighings', {
      date: '2026-11-14',
      weightKg: 71,
      healthId: 'hc:a',
      healthEdited: false,
    });
    await deleteWeighing(db, '2026-11-14', 'hc:a');
    await settle();
    expect(await db.getAll('weighings')).toEqual([]);
    serve({
      'DELETE /api/weighings/2026-11-14?healthId=hc%3Aa': () =>
        Response.json({ profile: profile(80, 4) }),
    });
    await flush(db);
    expect(calls[0]?.[0]).toBe(
      'DELETE /api/weighings/2026-11-14?healthId=hc%3Aa',
    );
    await db.put('weighings', {
      date: '2026-11-14',
      weightKg: 71,
      healthId: 'hc:a',
      healthEdited: false,
    });
    await putWeighing(db, '2026-11-14', 70);
    await settle();
    expect(await db.get('weighings', '2026-11-14')).toEqual({
      date: '2026-11-14',
      weightKg: 70,
      healthId: 'hc:a',
      healthEdited: true,
    });
    expect(await ops()).toMatchObject([
      { body: { date: '2026-11-14', weightKg: 70 } },
    ]);
    await putWeighing(db, '2026-11-14', 75, undefined, 'hc:b');
    await deleteWeighing(db, '2026-11-14', 'hc:a');
    await settle();
    expect(await db.get('weighings', '2026-11-14')).toMatchObject({
      weightKg: 70,
    });
    expect(await ops()).toHaveLength(1);
  });

  it('marks a refused weighing; a new value for the day replaces it', async () => {
    await putWeighing(db, '2026-11-14', 79);
    await settle();
    serve({ 'PUT /api/weighings/2026-11-14': () => status(400) });
    await flush(db);
    expect(await ops()).toMatchObject([
      { kind: 'putWeighing', error: 'validation_failed' },
    ]);
    expect(await db.get('weighings', '2026-11-14')).toBeDefined();
    serve({});
    await putWeighing(db, '2026-11-14', 78);
    await settle();
    expect(await ops()).toEqual([
      expect.objectContaining({
        kind: 'putWeighing',
        body: { date: '2026-11-14', weightKg: 78 },
      }),
    ]);
    expect((await ops())[0]!.error).toBeUndefined();
  });
});

describe('awards and challenge months', () => {
  const award = (key: string, earnedOn: string, seen = false) => ({
    key,
    earnedOn,
    seen,
  });

  it('show at once, merge into one op and store the server answer', async () => {
    await putAwards(db, [award('days_1', '2026-11-05')]);
    await settle();
    await putAwards(db, [
      award('days_1', '2026-11-03'),
      award('days_30', '2026-11-20'),
    ]);
    await settle();
    expect(await db.getAll('awards')).toEqual([
      award('days_1', '2026-11-03'),
      award('days_30', '2026-11-20'),
    ]);
    expect(await ops()).toMatchObject([
      {
        kind: 'putAwards',
        clientId: 'awards',
        body: [award('days_1', '2026-11-03'), award('days_30', '2026-11-20')],
      },
    ]);
    serve({
      'PUT /api/awards': () =>
        Response.json({
          awards: [
            award('days_1', '2026-11-01', true),
            award('days_30', '2026-11-20'),
          ],
        }),
    });
    await flush(db);
    expect(calls[0]![0]).toBe('PUT /api/awards');
    expect(await ops()).toEqual([]);
    expect(await db.get('awards', 'days_1')).toEqual(
      award('days_1', '2026-11-01', true),
    );
  });

  it('a month from two devices converges on the server keys', async () => {
    await putChallengeMonth(db, '2026-11', {
      keys: ['days_20', 'photo_20'],
      done: { days_20: '2026-11-25' },
      closed: false,
    });
    await settle();
    expect(await db.get('challengeMonths', '2026-11')).toEqual({
      month: '2026-11',
      keys: ['days_20', 'photo_20'],
      done: { days_20: '2026-11-25' },
      closed: false,
    });
    // The other device stored its set first.
    const server = {
      month: '2026-11',
      keys: ['days_20', 'grams_10', 'profile'],
      done: { days_20: '2026-11-25' },
      closed: false,
    };
    serve({ 'PUT /api/challenges/2026-11': () => Response.json(server) });
    await flush(db);
    expect(calls[0]).toEqual([
      'PUT /api/challenges/2026-11',
      {
        keys: ['days_20', 'photo_20'],
        done: { days_20: '2026-11-25' },
        closed: false,
      },
    ]);
    expect(await db.get('challengeMonths', '2026-11')).toEqual(server);
    expect(await ops()).toEqual([]);
    // Later puts keep the stored keys and only merge done.
    serve({});
    await putChallengeMonth(db, '2026-11', {
      keys: ['photo_20'],
      done: { profile: '2026-11-26', days_20: '2026-11-27' },
      closed: true,
    });
    await settle();
    expect(await db.get('challengeMonths', '2026-11')).toEqual({
      ...server,
      done: { days_20: '2026-11-25', profile: '2026-11-26' },
      closed: true,
    });
  });

  it('are sent but never counted as the user’s unsent entries (OCT-1250)', async () => {
    await putAwards(db, [award('days_1', '2026-11-05')]);
    await putChallengeMonth(db, '2026-11', {
      keys: ['days_20'],
      done: {},
      closed: false,
    });
    await settle();
    expect(await ops()).toHaveLength(2);
    expect(await pendingCount(db)).toBe(0);
    await createMeal(db, input(A));
    await settle();
    expect(await pendingCount(db)).toBe(1);
    serve({
      'PUT /api/awards': () =>
        Response.json({ awards: [award('days_1', '2026-11-05')] }),
      'PUT /api/challenges/2026-11': (body) =>
        Response.json({ month: '2026-11', ...(body as object) }),
    });
    await flush(db).catch(() => {});
    expect(await ops()).toMatchObject([{ kind: 'createMeal' }]);
    expect(await pendingCount(db)).toBe(1);
  });

  it('drops a refused op', async () => {
    await putAwards(db, [award('days_1', '2026-11-05')]);
    await settle();
    serve({ 'PUT /api/awards': () => status(400) });
    await flush(db);
    expect(await ops()).toEqual([]);
  });
});

describe('drink entries', () => {
  const tea = {
    date: '2026-11-14',
    takenAt: '2026-11-14T10:00:00.000Z',
    ml: 200,
    drinkKey: 'juice',
  } as const;

  it('an offline entry is in the copy at once, as the server would store it', async () => {
    const id = await createDrinkEntry(db, tea);
    await settle();
    expect(await db.get('drinkEntries', id)).toMatchObject({
      clientId: id,
      drinkKey: 'juice',
      ml: 200,
      kcal: 90,
      carbsG: 20.8,
      countsWater: true,
    });
    expect(await ops()).toMatchObject([
      {
        kind: 'createDrinkEntry',
        clientId: `drink:${id}`,
        body: { ...tea, clientId: id },
      },
    ]);
    expect(await pendingCount(db)).toBe(1);
  });

  it('snapshots the user’s own drink from the local copy', async () => {
    await db.put('drinks', {
      id: 3,
      name: 'Cocoa',
      illustration: 'drinks',
      kcal: 80,
      proteinG: 3,
      fatG: 2,
      carbsG: 12,
      countsWater: false,
      deleted: false,
    } as never);
    const id = await createDrinkEntry(db, { ...tea, drinkKey: 'custom:3' });
    await settle();
    expect(await db.get('drinkEntries', id)).toMatchObject({
      name: 'Cocoa',
      kcal: 160,
      countsWater: false,
    });
  });

  it('a drink recipe’s serving: the snapshot from the local recipe goes with the op (ADR-0046 §2)', async () => {
    await db.put('recipes', { ...SHAKE, isDrink: true });
    const id = await createDrinkEntry(db, {
      ...tea,
      drinkKey: 'recipe:4',
      ml: 350,
    });
    await settle();
    expect(await db.get('drinkEntries', id)).toMatchObject({
      drinkKey: 'recipe:4',
      name: 'Protein shake',
      illustration: 'drinks',
      ml: 350,
      kcal: 305.5,
      countsWater: true,
    });
    expect((await ops())[0]).toMatchObject({
      kind: 'createDrinkEntry',
      body: {
        drinkKey: 'recipe:4',
        snapshot: { name: 'Protein shake', kcal: 305.5 },
      },
    });
  });

  it('undoing an unsent entry drops it without a request', async () => {
    const id = await createDrinkEntry(db, tea);
    await settle();
    await unsend();
    serve({});
    await deleteDrinkEntry(db, id);
    await settle();
    expect(await db.count('drinkEntries')).toBe(0);
    expect(await ops()).toEqual([]);
    expect(sent().filter((k) => k.includes('drink'))).toEqual([]);
  });

  it('undoing after a failed send still deletes: the server may have it', async () => {
    const id = await createDrinkEntry(db, tea);
    await settle();
    await deleteDrinkEntry(db, id);
    expect(await ops()).toMatchObject([
      { kind: 'deleteDrinkEntry', clientId: `drink:${id}` },
    ]);
  });

  it('a sent entry is deleted on the server; a 404 there counts as done', async () => {
    const id = await createDrinkEntry(db, tea);
    serve({
      'POST /api/drink-entries': (body) =>
        Response.json({ ...(body as object), kcal: 90, deleted: false }),
    });
    await flush(db);
    expect(await ops()).toEqual([]);
    await deleteDrinkEntry(db, id);
    expect(await db.count('drinkEntries')).toBe(0);
    serve({
      [`DELETE /api/drink-entries/${id}`]: () => status(404, 'not_found'),
    });
    await flush(db);
    expect(sent()).toContain(`DELETE /api/drink-entries/${id}`);
    expect(await ops()).toEqual([]);
  });

  it('sends the own drink snapshot it logged, so an edit or delete before the send changes nothing', async () => {
    const cocoa = {
      id: 3,
      name: 'Cocoa',
      illustration: 'drinks',
      kcal: 80,
      proteinG: 3,
      fatG: 2,
      carbsG: 12,
      countsWater: false,
      deleted: false,
    };
    await db.put('drinks', cocoa as never);
    const id = await createDrinkEntry(db, { ...tea, drinkKey: 'custom:3' });
    await settle();
    const logged = await db.get('drinkEntries', id);
    // Another device edits the drink, then deletes it; this copy hears of it first.
    await db.put('drinks', { ...cocoa, kcal: 120, deleted: true } as never);
    serve({
      // As the server stores it: the sent snapshot and `ml`.
      'POST /api/drink-entries': (body) => {
        const { snapshot, ...rest } = body as Extract<
          DrinkEntryInput,
          { drinkKey: string }
        >;
        return Response.json(
          { ...snapshot, ...rest, deleted: false },
          { status: 201 },
        );
      },
    });
    await flush(db);
    expect(calls[0]?.[1]).toMatchObject({
      drinkKey: 'custom:3',
      ml: 200,
      snapshot: {
        name: 'Cocoa',
        illustration: 'drinks',
        kcal: 160,
        proteinG: 6,
        fatG: 4,
        carbsG: 24,
        countsWater: false,
      },
    });
    expect(await ops()).toEqual([]);
    expect(await db.get('drinkEntries', id)).toEqual(logged);
  });

  it('takes the numbers from the screen for an own drink that is not on this device (ADR-0062 §3a)', async () => {
    const snapshot = {
      name: 'Magic coffee',
      illustration: 'coffee' as const,
      kcal: 90,
      proteinG: 5,
      fatG: 4,
      carbsG: 7,
      countsWater: false,
    };
    const micros = { sodiumMg: 60 };
    const id = await createDrinkEntry(db, {
      ...tea,
      ml: 160,
      drinkKey: 'custom:77',
      snapshot,
      micros,
    });
    expect(await db.get('drinkEntries', id)).toMatchObject({
      ...snapshot,
      micros,
      ml: 160,
      drinkKey: 'custom:77',
    });
    expect((await ops())[0]).toMatchObject({
      body: { clientId: id, ml: 160, drinkKey: 'custom:77', snapshot, micros },
    });
    // The answer is lost, then the queue sends it again: the same id, so no second entry.
    const reply = vi.fn<(body: unknown) => Response>();
    reply.mockImplementationOnce(() => Response.json({}, { status: 502 }));
    reply.mockImplementation((body) => {
      const { snapshot: s, ...rest } = body as Extract<
        DrinkEntryInput,
        { drinkKey: string }
      >;
      return Response.json({ ...s, ...rest, deleted: false }, { status: 201 });
    });
    serve({ 'POST /api/drink-entries': reply });
    await flush(db).catch(() => {});
    await flush(db).catch(() => {});
    expect(reply.mock.calls.map(([b]) => b)).toEqual([
      expect.objectContaining({ clientId: id }),
      expect.objectContaining({ clientId: id }),
    ]);
    expect(await db.count('drinkEntries')).toBe(1);
  });

  it('water from Health is keyed by its sample; others still get a uuid', async () => {
    expect(await createDrinkEntry(db, tea)).toMatch(/^[0-9a-f-]{36}$/);
    const water = { ...tea, drinkKey: 'water' } as const;
    const id = await createDrinkEntry(db, water, 'hk:1');
    await settle();
    expect(id).toBe('hk:1');
    expect(await db.get('drinkEntries', id)).toMatchObject({
      healthId: 'hk:1',
      healthEdited: false,
    });
    expect((await ops())[1]).toMatchObject({
      clientId: 'drink:hk:1',
      body: { ...water, clientId: 'hk:1', healthId: 'hk:1' },
    });
  });

  it('a create answered with an entry deleted before drops it here too', async () => {
    const water = { ...tea, drinkKey: 'water' } as const;
    const id = await createDrinkEntry(db, water, 'hk:1');
    const deleted = { ...(await db.get('drinkEntries', id)), deleted: true };
    serve({ 'POST /api/drink-entries': () => Response.json(deleted) });
    await flush(db);
    expect(await ops()).toEqual([]);
    expect(await db.get('drinkEntries', id)).toBeUndefined();
  });

  it('a built-in drink is sent by key alone', async () => {
    await createDrinkEntry(db, tea);
    await settle();
    expect((await ops())[0]).not.toHaveProperty('body.snapshot');
  });

  it('a 404 on create (no such own drink on the server) drops the op and the entry', async () => {
    const id = await createDrinkEntry(db, tea);
    serve({ 'POST /api/drink-entries': () => status(404, 'not_found') });
    const gone = vi.fn();
    addEventListener(DRINK_GONE, gone);
    await flush(db);
    removeEventListener(DRINK_GONE, gone);
    expect(await ops()).toEqual([]);
    expect(await db.get('drinkEntries', id)).toBeUndefined();
    expect(gone).toHaveBeenCalledTimes(1); // the toast (OCT-595 E-3)
  });

  it('other refusals stay queued with their code', async () => {
    await createDrinkEntry(db, tea);
    serve({ 'POST /api/drink-entries': () => status(400) });
    await flush(db);
    expect(await ops()).toMatchObject([
      { kind: 'createDrinkEntry', error: 'validation_failed' },
    ]);
  });

  it('a sync keeps a queued entry and drops deleted ones', async () => {
    const id = await createDrinkEntry(db, tea);
    await settle();
    await db.put('drinkEntries', { ...tea, clientId: A, kcal: 1 } as never);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          ...empty,
          drinkEntries: [
            { ...tea, clientId: id, kcal: 999, deleted: false },
            { ...tea, clientId: A, deleted: true },
          ],
        }),
      ),
    );
    await pull(db);
    expect((await db.get('drinkEntries', id))?.kcal).toBe(90);
    expect(await db.get('drinkEntries', A)).toBeUndefined();
  });
});

describe('upgrade from version 5', () => {
  it('pulls everything once and keeps queued meals and weighings', async () => {
    db.close();
    await clearLocal(7);
    const v5 = await openDB(dbName(7), 5, {
      upgrade(d) {
        d.createObjectStore('meals', { keyPath: 'clientId' }).createIndex(
          'localDate',
          'localDate',
        );
        d.createObjectStore('outbox', {
          keyPath: 'seq',
          autoIncrement: true,
        }).createIndex('clientId', 'clientId');
        d.createObjectStore('kv');
        d.createObjectStore('photos');
        d.createObjectStore('weighings', { keyPath: 'date' });
        d.createObjectStore('recipes', { keyPath: 'id' });
        d.createObjectStore('products', { keyPath: 'code' });
        d.createObjectStore('awards', { keyPath: 'key' });
        d.createObjectStore('challengeMonths', { keyPath: 'month' });
      },
    });
    await v5.put('kv', 9, 'rev');
    await v5.put('kv', 1, 'fullSyncAt');
    await v5.put('meals', { clientId: A, localDate: '2026-11-14', kcal: 1 });
    await v5.add('outbox', { kind: 'patchMeal', clientId: A, id: 5 });
    await v5.put('weighings', { date: '2026-11-14', weightKg: 79 });
    await v5.add('outbox', {
      kind: 'putWeighing',
      clientId: 'weighing:2026-11-14',
      body: { date: '2026-11-14', weightKg: 79 },
    });
    v5.close();
    db = await openUserDb(7);
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        urls.push(url);
        return Response.json({
          ...empty,
          meals: [{ clientId: A, localDate: '2026-11-14', kcal: 999 }],
          weighings: [{ date: '2026-11-14', weightKg: 90 }],
          drinkEntries: [{ ...drinkRow, clientId: B }],
        });
      }),
    );
    await pull(db);
    expect(urls).toEqual(['/api/sync?since=0']);
    expect((await db.get('meals', A))?.kcal).toBe(1);
    expect(await db.get('weighings', '2026-11-14')).toEqual({
      date: '2026-11-14',
      weightKg: 79,
    });
    expect(await db.get('drinkEntries', B)).toMatchObject({ clientId: B });
    // Later pulls go on from rev again.
    urls.length = 0;
    await pull(db);
    expect(urls).toEqual(['/api/sync?since=1']);
  });
});

const drinkRow = {
  date: '2026-11-14',
  takenAt: '2026-11-14T10:00:00.000Z',
  drinkKey: 'water',
  illustration: 'drinks-water',
  ml: 250,
  countsWater: true,
  kcal: 0,
  proteinG: 0,
  fatG: 0,
  carbsG: 0,
  deleted: false,
};

describe('upgrade from version 1', () => {
  it('keeps meals and the queue and adds the later stores', async () => {
    db.close();
    await clearLocal(7);
    const v1 = await openDB(dbName(7), 1, {
      upgrade(d) {
        d.createObjectStore('meals', { keyPath: 'clientId' }).createIndex(
          'localDate',
          'localDate',
        );
        d.createObjectStore('outbox', {
          keyPath: 'seq',
          autoIncrement: true,
        }).createIndex('clientId', 'clientId');
        d.createObjectStore('kv');
        d.createObjectStore('photos');
      },
    });
    await v1.put('meals', { clientId: A, localDate: '2026-11-14' });
    await v1.add('outbox', { kind: 'deleteMeal', clientId: A, id: 5 });
    v1.close();
    db = await openUserDb(7);
    expect(await db.get('meals', A)).toMatchObject({ clientId: A });
    expect(await ops()).toMatchObject([{ kind: 'deleteMeal', id: 5 }]);
    expect(await db.count('weighings')).toBe(0);
    expect(await db.count('awards')).toBe(0);
    expect(await db.count('challengeMonths')).toBe(0);
  });
});

describe('editing a drink entry (ADR-0051 §4)', () => {
  const tea = {
    date: '2026-11-14',
    takenAt: '2026-11-14T10:00:00.000Z',
    ml: 200,
    drinkKey: 'juice',
  } as const;
  const cocoa = {
    id: 3,
    name: 'Cocoa',
    illustration: 'drinks',
    kcal: 80,
    proteinG: 3,
    fatG: 2,
    carbsG: 12,
    countsWater: false,
    deleted: false,
  };
  /** An entry the server has: the queue is empty. */
  async function sentEntry() {
    const id = await createDrinkEntry(db, tea);
    serve({
      'POST /api/drink-entries': (body) =>
        Response.json({ ...(body as object), kcal: 90, deleted: false }),
    });
    await flush(db);
    return id;
  }

  it('an unsent entry: the queued create is rewritten, no second op, the day sees it at once', async () => {
    const id = await createDrinkEntry(db, tea);
    await settle();
    await unsend();
    serve({});
    expect(await drinkEntryEditable(db, id)).toBe(true);
    expect(
      await editDrinkEntry(db, id, {
        ml: 400,
        takenAt: '2026-11-14T11:00:00.000Z',
        countsWater: false,
      }),
    ).toBe('done');
    const entry = await db.get('drinkEntries', id);
    expect(entry).toMatchObject({ ml: 400, kcal: 180, countsWater: false });
    expect(waterOfDay([entry!])).toBe(0);
    expect(sumDay([entry!]).kcal).toBe(180);
    expect(await ops()).toMatchObject([
      {
        kind: 'createDrinkEntry',
        body: {
          clientId: id,
          drinkKey: 'juice',
          ml: 400,
          takenAt: '2026-11-14T11:00:00.000Z',
          countsWater: false,
        },
      },
    ]);
    expect(sent().filter((k) => k.includes('drink-entries/'))).toEqual([]);
  });

  it('OCT-1091: an unsent scanned entry keeps its micros and barcode in the queued body', async () => {
    const id = await createDrinkEntry(db, {
      ...tea,
      micros: { vitCMg: 40 },
      barcode: '4006381333931',
    });
    await settle();
    await unsend();
    serve({});
    expect(await editDrinkEntry(db, id, { ml: 400 })).toBe('done');
    expect(await ops()).toMatchObject([
      {
        kind: 'createDrinkEntry',
        body: { ml: 400, micros: { vitCMg: 80 }, barcode: '4006381333931' },
      },
    ]);
  });

  it('water from Health edited before its create went is sent as edited', async () => {
    const water = { ...tea, drinkKey: 'water' } as const;
    const id = await createDrinkEntry(db, water, 'hk:1');
    await settle();
    await unsend();
    serve({});
    expect(await editDrinkEntry(db, id, { ml: 400 })).toBe('done');
    expect(await ops()).toMatchObject([
      { body: { ml: 400, healthId: 'hk:1', healthEdited: true } },
    ]);
    expect(await db.get('drinkEntries', id)).toMatchObject({
      healthEdited: true,
    });
  });

  it('a Health delete keeps water edited after the pass planned it', async () => {
    const water = { ...tea, drinkKey: 'water' } as const;
    const id = await createDrinkEntry(db, water, 'hk:1');
    await settle();
    await unsend();
    serve({});
    await editDrinkEntry(db, id, { ml: 400 });
    await deleteDrinkEntry(db, id, 'hk:1');
    expect(await db.get('drinkEntries', id)).toMatchObject({
      ml: 400,
      healthEdited: true,
    });
    expect(await ops()).toMatchObject([
      { kind: 'createDrinkEntry', body: { ml: 400, healthEdited: true } },
    ]);
    // Gone already (the user deleted it): the user's delete stays as it is.
    await deleteDrinkEntry(db, id);
    const queue = await ops();
    await deleteDrinkEntry(db, id, 'hk:1');
    expect(await ops()).toEqual(queue);
  });

  it('a Health delete still takes unedited water', async () => {
    const water = { ...tea, drinkKey: 'water' } as const;
    const id = await createDrinkEntry(db, water, 'hk:1');
    await settle();
    await deleteDrinkEntry(db, id, 'hk:1');
    expect(await db.get('drinkEntries', id)).toBeUndefined();
    expect(await ops()).toMatchObject([
      { kind: 'deleteDrinkEntry', clientId: 'drink:hk:1', healthId: 'hk:1' },
    ]);
  });

  it('a new drink takes its snapshot into the queued body', async () => {
    await db.put('drinks', cocoa as never);
    const id = await createDrinkEntry(db, tea);
    await settle();
    await unsend();
    await editDrinkEntry(db, id, { drinkKey: 'custom:3' });
    expect(await db.get('drinkEntries', id)).toMatchObject({
      drinkKey: 'custom:3',
      name: 'Cocoa',
      kcal: 160,
    });
    expect((await ops())[0]).toMatchObject({
      body: {
        drinkKey: 'custom:3',
        countsWater: false,
        snapshot: { name: 'Cocoa', kcal: 160, countsWater: false },
      },
    });
  });

  it('a photo entry keeps a photo body with new totals', async () => {
    const id = await createDrinkEntry(db, {
      date: tea.date,
      takenAt: tea.takenAt,
      ml: 500,
      photo: {
        name: 'Beer',
        illustration: 'drinks',
        kcal: 200,
        proteinG: 2,
        fatG: 0,
        carbsG: 16,
        countsWater: false,
      },
    });
    await settle();
    await unsend();
    await editDrinkEntry(db, id, { ml: 250 });
    expect((await ops())[0]).toMatchObject({
      body: { ml: 250, photo: { name: 'Beer', kcal: 100, carbsG: 8 } },
    });
  });

  it('a refused create is rewritten and goes again', async () => {
    const id = await createDrinkEntry(db, tea);
    serve({ 'POST /api/drink-entries': () => status(400) });
    await flush(db);
    serve({});
    expect(await editDrinkEntry(db, id, { ml: 300 })).toBe('done');
    const [op] = await ops();
    expect(op).toMatchObject({ body: { ml: 300 } });
    expect(op?.error).toBeUndefined();
  });

  it('a sent entry is PATCHed and the answer goes to the copy', async () => {
    const id = await sentEntry();
    serve({
      [`PATCH /api/drink-entries/${id}`]: (body) =>
        Response.json({
          ...tea,
          ...(body as object),
          clientId: id,
          kcal: 135,
          illustration: 'juice',
          countsWater: true,
          deleted: false,
        }),
    });
    expect(await editDrinkEntry(db, id, { ml: 300 })).toBe('done');
    expect(calls.find(([k]) => k.startsWith('PATCH'))).toEqual([
      `PATCH /api/drink-entries/${id}`,
      { ml: 300 },
    ]);
    expect(await db.get('drinkEntries', id)).toMatchObject({
      ml: 300,
      kcal: 135,
    });
    expect(await ops()).toEqual([]);
  });

  it('a new own drink goes to the PATCH with its snapshot', async () => {
    await db.put('drinks', cocoa as never);
    const id = await sentEntry();
    serve({
      [`PATCH /api/drink-entries/${id}`]: () => status(500, 'internal'),
    });
    await expect(
      editDrinkEntry(db, id, { drinkKey: 'custom:3' }),
    ).rejects.toThrow();
    expect(calls.find(([k]) => k.startsWith('PATCH'))?.[1]).toEqual({
      drinkKey: 'custom:3',
      snapshot: {
        name: 'Cocoa',
        illustration: 'drinks',
        kcal: 160,
        proteinG: 6,
        fatG: 4,
        carbsG: 24,
        countsWater: false,
      },
    });
  });

  it('offline, a sent entry is not edited', async () => {
    const id = await sentEntry();
    const before = await db.get('drinkEntries', id);
    serve({});
    expect(await editDrinkEntry(db, id, { ml: 300 })).toBe('offline');
    expect(await db.get('drinkEntries', id)).toEqual(before);
  });

  it('a create that may have reached the server waits for its send: offline, nothing changes', async () => {
    const id = await createDrinkEntry(db, tea);
    await settle(); // the send failed: `sent`, the server may have it
    expect(await editDrinkEntry(db, id, { ml: 300 })).toBe('offline');
    expect(await db.get('drinkEntries', id)).toMatchObject({ ml: 200 });
    expect(await ops()).toMatchObject([{ body: { ml: 200 } }]);
  });

  it('a 404 drops the entry from the copy', async () => {
    const id = await sentEntry();
    serve({
      [`PATCH /api/drink-entries/${id}`]: () => status(404, 'not_found'),
    });
    expect(await editDrinkEntry(db, id, { ml: 300 })).toBe('gone');
    expect(await db.get('drinkEntries', id)).toBeUndefined();
  });

  it('drink_gone keeps the entry', async () => {
    const id = await sentEntry();
    serve({
      [`PATCH /api/drink-entries/${id}`]: () =>
        Response.json(
          { error: { code: 'not_found', details: { reason: 'drink_gone' } } },
          { status: 404 },
        ),
    });
    await db.put('drinks', cocoa as never);
    expect(await editDrinkEntry(db, id, { drinkKey: 'custom:3' })).toBe(
      'drink_gone',
    );
    expect(await db.get('drinkEntries', id)).toMatchObject({ ml: 200 });
  });

  it('a drink missing here is drink_gone without a request', async () => {
    const id = await sentEntry();
    serve({});
    expect(await editDrinkEntry(db, id, { drinkKey: 'custom:9' })).toBe(
      'drink_gone',
    );
    expect(sent().filter((k) => k.startsWith('PATCH'))).toEqual([]);
  });

  it('is editable offline only while unsent', async () => {
    const id = await createDrinkEntry(db, tea);
    await settle();
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(await drinkEntryEditable(db, id)).toBe(false);
    await unsend();
    expect(await drinkEntryEditable(db, id)).toBe(true);
    onLine.mockRestore();
  });
});

describe('drink entries with a photo (ADR-0091 §4)', () => {
  const drink = (name: string) => ({
    date: '2026-11-14',
    takenAt: '2026-11-14T10:00:00.000Z',
    ml: 200,
    photo: {
      name,
      illustration: 'drinks' as const,
      kcal: 90,
      proteinG: 1,
      fatG: 2,
      carbsG: 3,
      countsWater: true,
    },
  });
  const shot = () => new Blob(['jpeg'], { type: 'image/jpeg' });
  /** Two drinks of one shot, saved offline and never sent. */
  async function two() {
    const { ids } = await createDrinkEntries(
      db,
      [drink('Latte'), drink('Tea')],
      shot(),
    );
    await settle();
    await unsend();
    return ids as [string, string];
  }
  const online: Record<string, Handler> = {
    'POST /api/photos': () => Response.json({ photoId: 'p1' }, { status: 201 }),
    'POST /api/drink-entries': (b) => {
      const { photoId, photo, ...body } = b as Record<string, unknown>;
      return Response.json({
        ...(photo as object),
        ...body,
        drinkKey: null,
        photo: photoId ? { id: photoId, full: true } : null,
        deleted: false,
      });
    },
  };
  const bodies = () =>
    calls
      .filter(([k]) => k === 'POST /api/drink-entries')
      .map(([, b]) => b as DrinkEntryInput);
  const kinds = async () => (await ops()).map((o) => o.kind);
  const photos = async () =>
    (await db.getAll('drinkEntries')).map((e) => e.photo?.id);

  it('one upload for all; its key stays on the device', async () => {
    await two();
    expect(await kinds()).toEqual([
      'uploadPhoto',
      'createDrinkEntry',
      'createDrinkEntry',
    ]);
    serve(online);
    await flush(db);
    expect(sent().slice(0, 3)).toEqual([
      'POST /api/photos',
      'POST /api/drink-entries',
      'POST /api/drink-entries',
    ]);
    expect(bodies().map((b) => b.photoId)).toEqual(['p1', 'p1']);
    expect(JSON.stringify(calls)).not.toContain('drinkPhoto');
    expect(await photos()).toEqual(['p1', 'p1']);
    expect(await ops()).toEqual([]);
    expect(await db.count('photos')).toBe(0);
  });

  it('a photo already uploaded goes with each entry, no upload', async () => {
    await createDrinkEntries(db, [
      { ...drink('Latte'), photoId: 'p0' },
      { ...drink('Tea'), photoId: 'p0' },
    ]);
    await settle();
    expect(await photos()).toEqual(['p0', 'p0']);
    expect(await kinds()).toEqual(['createDrinkEntry', 'createDrinkEntry']);
  });

  it('a break after the upload: the same entries go again, with no second upload', async () => {
    const ids = await two();
    serve({ 'POST /api/photos': online['POST /api/photos']! });
    await settle();
    expect(await photos()).toEqual(['p1', 'p1']);
    serve(online);
    await flush(db);
    expect(sent()).not.toContain('POST /api/photos');
    expect(bodies().map((b) => [b.clientId, b.photoId])).toEqual(
      ids.map((id) => [id, 'p1']),
    );
    expect(await db.count('drinkEntries')).toBe(2);
  });

  it('an edit before the upload and after it keeps the photo', async () => {
    const [a] = await two();
    expect(await editDrinkEntry(db, a, { ml: 300 })).toBe('done');
    await settle();
    await unsend();
    serve({ 'POST /api/photos': online['POST /api/photos']! });
    await settle();
    await unsend();
    expect(await editDrinkEntry(db, a, { ml: 400 })).toBe('done');
    expect(await photos()).toEqual(['p1', 'p1']);
    serve(online);
    await flush(db);
    expect(bodies().find((b) => b.clientId === a)).toMatchObject({
      ml: 400,
      photoId: 'p1',
    });
  });

  it('deleting one leaves the photo to the other; deleting both drops it', async () => {
    const [a, b] = await two();
    await deleteDrinkEntry(db, a);
    await settle();
    await unsend();
    expect(await kinds()).toEqual(['uploadPhoto', 'createDrinkEntry']);
    expect(await db.count('photos')).toBe(1);
    await deleteDrinkEntry(db, b);
    await settle();
    expect(await ops()).toEqual([]);
    expect(await db.count('photos')).toBe(0);
  });

  it('both deleted during the upload, then a break: the photo is not sent again', async () => {
    const [a, b] = await two();
    let drop!: () => void;
    serve({
      'POST /api/photos': () =>
        new Promise((_, reject) => {
          drop = () => reject(new TypeError('offline'));
        }),
    });
    const sending = settle();
    await vi.waitFor(() => expect(sent()).toContain('POST /api/photos'));
    await deleteDrinkEntry(db, a);
    await deleteDrinkEntry(db, b);
    expect(await db.count('photos')).toBe(0);
    expect(await kinds()).toEqual(['uploadPhoto']);
    drop();
    await sending;
    serve(online);
    await flush(db);
    expect(sent().filter((k) => k.startsWith('POST'))).toEqual([]);
    expect(await ops()).toEqual([]);
  });

  it('no room for the photo: the drinks are saved without it', async () => {
    refusePhotos(true);
    const { ids, noPhoto } = await createDrinkEntries(
      db,
      [drink('Latte'), drink('Tea')],
      shot(),
    );
    vi.restoreAllMocks();
    await settle();
    expect([ids.length, noPhoto]).toEqual([2, true]);
    expect(await kinds()).toEqual(['createDrinkEntry', 'createDrinkEntry']);
    expect(await db.count('drinkEntries')).toBe(2);
    expect((await db.getAll('drinkEntries')).some((e) => 'photoKey' in e)).toBe(
      false,
    );
  });

  it('a refused upload: the drinks go without the photo, no error on them', async () => {
    await two();
    serve({
      ...online,
      'POST /api/photos': () => status(422, 'photo_invalid'),
    });
    await flush(db);
    expect(bodies()).toHaveLength(2);
    expect(bodies().some((b) => 'photoId' in b)).toBe(false);
    expect(await ops()).toEqual([]);
    expect(await db.count('photos')).toBe(0);
  });

  it('409 photo_in_use: the drink is sent again without the photo', async () => {
    await createDrinkEntries(db, [{ ...drink('Latte'), photoId: 'p0' }]);
    serve({
      'POST /api/drink-entries': (b) =>
        (b as DrinkEntryInput).photoId
          ? status(409, 'photo_in_use')
          : online['POST /api/drink-entries']!(b),
    });
    await flush(db);
    expect(bodies().at(-1)).not.toHaveProperty('photoId');
    expect(await ops()).toEqual([]);
    expect(await photos()).toEqual([undefined]);
    expect(await db.count('drinkEntries')).toBe(1);
  });
});
