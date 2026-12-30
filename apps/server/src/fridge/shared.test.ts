import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FRIDGE_ITEMS_LIMIT,
  type Cook,
  type FridgeItem,
  type Meal,
  type Person,
  type ReadyDish,
  type Recipe,
  type SharedFridge,
  type SharedResponse,
  type SyncResponse,
} from '@oct/shared';
import { createSession } from '../auth/session.js';
import { mockModel } from '../test/ai.js';
import { testApp } from '../test/app.js';
import { COLS, DISH_COLS } from './columns.js';

const dirs: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true })));
});

const NOT_FOUND = [404, { error: { code: 'not_found' } }];
const DAY = 86_400_000;

const milk = (over: object = {}) => ({
  name: 'Milk',
  qty: 1000,
  unit: 'ml',
  source: 'manual',
  ...over,
});
const stew = (name = 'Stew') => ({
  name,
  cookedG: 1200,
  servings: 4,
  note: '',
  photoId: null,
  ingredients: [
    {
      name: 'Beans',
      grams: 500,
      kcal: 600,
      proteinG: 40,
      fatG: 5,
      carbsG: 90,
      source: 'manual',
    },
  ],
  steps: [],
  per100: null,
  servingG: null,
});

/**
 * Ann owns the fridge and opened it to Bob and Carl; Bob and Carl are not linked. Eve is linked to
 * Ann and to Bob, and nothing is open to her.
 */
async function setup(model: Parameters<typeof testApp>[1] = null) {
  const dataDir = await mkdtemp(join(tmpdir(), 'oct-fridge-'));
  dirs.push(dataDir);
  const t = testApp({ DATA_DIR: dataDir }, model);
  const addUser = (name: string) => {
    const id = t.db
      .prepare(
        "INSERT INTO users (email, name, role, webauthn_user_id, created_at) VALUES (?, ?, 'user', randomblob(16), 0) RETURNING id",
      )
      .pluck()
      .get(`${name}@example.com`, name) as number;
    const token = createSession(
      { req: { header: () => undefined } } as unknown as Parameters<
        typeof createSession
      >[0],
      t.db,
      id,
    );
    const call = async <T = unknown>(
      method: string,
      path: string,
      body?: unknown,
      headers: Record<string, string> = {},
    ) => {
      const res = await t.app.request(
        path.startsWith('/mcp') ? path : `/api${path}`,
        {
          method,
          headers: {
            'content-type': 'application/json',
            origin: 'http://localhost:3000',
            cookie: `oct_session=${token}`,
            ...headers,
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        },
      );
      const text = await res.text();
      return {
        status: res.status,
        body: (text ? JSON.parse(text) : null) as T,
      };
    };
    const sync = async (since = 0) =>
      (await call<SyncResponse>('GET', `/sync?since=${since}`)).body;
    return { id, call, sync };
  };
  const [ann, bob, carl, eve] = [
    addUser('Ann'),
    addUser('Bob'),
    addUser('Carl'),
    addUser('Eve'),
  ];
  const link = (a: number, b: number, fridge = 0) =>
    t.db
      .prepare(
        'INSERT INTO people (user_id, person_id, share_fridge, created_at) VALUES (?, ?, ?, 0) RETURNING id',
      )
      .pluck()
      .get(a, b, fridge) as number;
  // The ids of links differ from each other and from the ids of users.
  link(eve.id, bob.id);
  link(bob.id, eve.id);
  const ids = {
    annToBob: link(ann.id, bob.id, 1),
    bobToAnn: link(bob.id, ann.id),
    annToCarl: link(ann.id, carl.id, 1),
    carlToAnn: link(carl.id, ann.id),
    annToEve: link(ann.id, eve.id),
    eveToAnn: link(eve.id, ann.id),
  };
  const share = (on: boolean) =>
    t.db
      .prepare('UPDATE people SET share_fridge = ? WHERE id = ?')
      .run(+on, ids.annToBob);
  const q = `?person=${ids.bobToAnn}`;
  const add = async (
    who: typeof ann,
    item: object = milk(),
    query = '',
  ): Promise<FridgeItem> => {
    const res = await who.call<FridgeItem[]>('POST', `/fridge/items${query}`, {
      items: [item],
    });
    expect(res.status).toBe(201);
    return res.body[0]!;
  };
  const recipe = async (who: typeof ann, name?: string) =>
    (await who.call<Recipe>('POST', '/recipes', stew(name))).body;
  const keep = async (who: typeof ann, recipeId: number, query = '') => {
    const res = await who.call<ReadyDish>('POST', `/ready-dishes${query}`, {
      recipeId,
      cookedG: 1200,
    });
    expect(res.status).toBe(201);
    return res.body;
  };
  const read = async (cursor = 0, who = bob, person = ids.bobToAnn) => {
    const res = await who.call<SharedResponse>(
      'GET',
      `/people/${person}/shared?fridge=${cursor}`,
    );
    expect(res.status).toBe(200);
    return res.body.fridge as SharedFridge;
  };
  /** Everything a refused request could have changed. */
  const dump = () =>
    [
      'fridge_items',
      'ready_dishes',
      'cooks',
      'cook_writeoffs',
      'client_ops',
      'recipe_ingredients',
    ]
      .map((table) => t.db.prepare(`SELECT * FROM ${table}`).all())
      .concat(t.db.prepare('SELECT id, sync_rev, fridge_rev FROM users').all());
  return {
    ...t,
    ann,
    bob,
    carl,
    eve,
    ids,
    share,
    q,
    add,
    recipe,
    keep,
    read,
    dump,
  };
}
type T = Awaited<ReturnType<typeof setup>>;

const portion = (dish: ReadyDish, grams: number) => ({
  name: dish.name,
  grams,
  kcal: 100,
  proteinG: 1,
  fatG: 1,
  carbsG: 1,
  source: 'recipe',
  readyDishId: dish.id,
});
const mealBody = (items: object[]) => ({
  clientId: randomUUID(),
  eatenAt: '2026-05-01T12:00:00.000Z',
  tzOffsetMin: 0,
  localDate: '2026-05-01',
  mealType: 'lunch',
  items,
});
const eat = async (who: T['ann'], dish: ReadyDish, grams: number) => {
  const res = await who.call<Meal>(
    'POST',
    '/meals',
    mealBody([portion(dish, grams)]),
  );
  expect(res.status).toBe(201);
  return res.body;
};

describe('another person’s fridge', () => {
  it('lets them do all the owner can (AC-C.5)', async () => {
    const t = await setup();
    const item = await t.add(t.bob, milk(), t.q);
    const at = `/fridge/items/${item.id}`;
    const put = await t.bob.call<FridgeItem>('PUT', at + t.q, {
      ...milk({ name: 'Oat milk' }),
      baseRev: item.fridgeRev,
    });
    expect(put).toMatchObject({ status: 200, body: { name: 'Oat milk' } });
    expect(
      await t.bob.call('PUT', at + t.q, { ...milk(), baseRev: 0 }),
    ).toMatchObject({
      status: 409,
      body: {
        error: { code: 'fridge_conflict', details: { addedBy: 'me' } },
      },
    });
    expect(
      await t.bob.call('POST', `${at}/add${t.q}`, { qty: 500 }),
    ).toMatchObject({ status: 200, body: { qty: 1500 } });
    expect((await t.bob.call('DELETE', at + t.q)).status).toBe(204);
    expect((await t.ann.sync()).fridgeItems![0]!.deletedAt).not.toBeNull();
    expect(await t.bob.call('POST', `${at}/restore${t.q}`)).toMatchObject({
      status: 200,
      body: { qty: 1500, deletedAt: null },
    });

    const recipe = await t.recipe(t.bob);
    const cook = await t.bob.call<Cook>('POST', `/cooks${t.q}`, {
      recipeId: recipe.id,
      times: 1,
      writeoffs: [{ fridgeItemId: item.id, qty: 200, unit: 'ml' }],
    });
    expect(cook).toMatchObject({
      status: 201,
      body: {
        by: 'me',
        name: 'Stew',
        items: [{ status: 'done', qty: 200 }],
        products: [{ name: 'Oat milk', qty: 200, unit: 'ml' }],
      },
    });
    expect((await t.ann.sync()).fridgeItems).toMatchObject([
      { id: item.id, qty: 1300, addedBy: t.ids.annToBob },
    ]);
    expect(
      await t.bob.call('POST', `/cooks/${cook.body.id}/undo${t.q}`),
    ).toMatchObject({ status: 200, body: { undoneAt: expect.any(String) } });

    const dish = await t.keep(t.bob, recipe.id, t.q);
    expect(
      await t.bob.call('PATCH', `/ready-dishes/${dish.id}${t.q}`, {
        leftG: 700,
        basePoolG: 1200,
      }),
    ).toMatchObject({ status: 200, body: { poolG: 700, addedBy: 'me' } });
    expect(
      await t.bob.call('PATCH', `/ready-dishes/${dish.id}${t.q}`, {
        discarded: true,
      }),
    ).toMatchObject({ body: { discardedAt: expect.any(String) } });

    const annNow = await t.ann.sync();
    expect(annNow.fridgeItems).toMatchObject([{ qty: 1500 }]);
    expect(annNow.readyDishes).toMatchObject([
      { id: dish.id, poolG: 700, addedBy: t.ids.annToBob },
    ]);
    // Nothing of it is in Bob's own fridge.
    const bobNow = await t.bob.sync();
    expect([bobNow.fridgeItems, bobNow.readyDishes]).toEqual([
      undefined,
      undefined,
    ]);
    expect((await t.bob.call('GET', '/cooks')).body).toEqual([]);
  });

  it('counts the limit by the fridge, not by the person (AC-C.9)', async () => {
    const t = await setup();
    const fill = (userId: number, n: number) =>
      t.db
        .prepare(
          `WITH RECURSIVE k(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM k WHERE i < ?)
           INSERT INTO fridge_items (user_id, added_by, name, name_key, qty, unit, source, created_at, rev)
           SELECT ?, ?, 'x', 'x', 1, 'g', 'manual', 0, 0 FROM k`,
        )
        .run(n, userId, userId);
    fill(t.bob.id, FRIDGE_ITEMS_LIMIT);
    fill(t.ann.id, FRIDGE_ITEMS_LIMIT - 1);
    // Bob's own is full, Ann's takes one more.
    const last = await t.add(t.bob, milk(), t.q);
    const full = { status: 409, body: { error: { code: 'limit_reached' } } };
    expect(
      await t.bob.call('POST', `/fridge/items${t.q}`, { items: [milk()] }),
    ).toMatchObject(full);
    await t.bob.call('DELETE', `/fridge/items/${last.id}${t.q}`);
    await t.add(t.ann);
    expect(
      await t.bob.call('POST', `/fridge/items/${last.id}/restore${t.q}`),
    ).toMatchObject(full);
  });

  it('names who added only to people linked with them (AC-C.6, E-2)', async () => {
    const t = await setup();
    await t.add(t.ann, milk({ name: 'A' }));
    await t.add(t.bob, milk({ name: 'B' }), t.q);
    await t.keep(t.bob, (await t.recipe(t.bob)).id, t.q);
    const by = (xs: { addedBy?: unknown }[]) => xs.map((x) => x.addedBy);
    const { ann, carl, ids } = t;
    const annNow = await ann.sync();
    expect(by(annNow.fridgeItems!)).toEqual(['me', ids.annToBob]);
    expect(by(annNow.readyDishes!)).toEqual([ids.annToBob]);
    const bobs = await t.read();
    expect(by(bobs.items)).toEqual([ids.bobToAnn, 'me']);
    expect(by(bobs.ready)).toEqual(['me']);
    const carls = await t.read(0, carl, ids.carlToAnn);
    expect(by(carls.items)).toEqual([ids.carlToAnn, null]);
    expect(by(carls.ready)).toEqual([null]);
    expect(JSON.stringify(carls)).not.toContain('Bob');

    t.db.prepare('DELETE FROM users WHERE id = ?').run(t.bob.id);
    expect(by((await ann.sync()).fridgeItems!)).toEqual(['me', null]);
  });

  it('is 404 on every route without the access, and nothing changes (AC-D.2, D.3)', async () => {
    const t = await setup();
    const item = await t.add(t.bob, milk(), t.q);
    const own = await t.recipe(t.bob);
    const eves = await t.recipe(t.eve);
    const dish = await t.keep(t.bob, own.id, t.q);
    const writeoffs = [
      { fridgeItemId: item.id, qty: 100, unit: 'ml', ingredientIndex: 0 },
    ];
    const clientId = randomUUID();
    const cook = await t.bob.call<Cook>('POST', `/cooks${t.q}`, {
      recipeId: own.id,
      times: 1,
      writeoffs,
      clientId,
    });
    expect(cook.status).toBe(201);
    const refused = async (who: T['ann'], person: number, recipeId: number) => {
      const p = `?person=${person}`;
      const before = t.dump();
      const all: [string, string, unknown?][] = [
        ['POST', `/fridge/items${p}`, { items: [milk()] }],
        ['PUT', `/fridge/items/${item.id}${p}`, milk()],
        ['POST', `/fridge/items/${item.id}/add${p}`, { qty: 1 }],
        ['POST', `/fridge/items/${item.id}/restore${p}`],
        ['DELETE', `/fridge/items/${item.id}${p}`],
        ['POST', `/cooks${p}`, { recipeId, times: 1, writeoffs }],
        // A repeat does not answer what the first request did.
        ['POST', `/cooks${p}`, { recipeId, times: 1, writeoffs, clientId }],
        ['POST', `/cooks/${cook.body.id}/undo${p}`],
        ['GET', `/cooks${p}`],
        ['POST', `/ready-dishes${p}`, { recipeId, cookedG: 100 }],
        ['PATCH', `/ready-dishes/${dish.id}${p}`, { leftG: 1 }],
        ['PATCH', `/ready-dishes/${dish.id}${p}`, { discarded: true }],
        ['GET', `/people/${person}/shared?fridge=0`],
      ];
      for (const [method, path, body] of all) {
        const res = await who.call(method, path, body);
        expect([path, res.status, res.body]).toEqual([path, ...NOT_FOUND]);
      }
      expect(t.dump()).toEqual(before);
    };
    // Eve is linked to Ann but sees nothing; other links, ids of users and missing ones are no better.
    for (const id of [t.ids.eveToAnn, t.ids.bobToAnn, t.ids.annToBob, 9999])
      await refused(t.eve, id, eves.id);
    t.share(false);
    await refused(t.bob, t.ids.bobToAnn, own.id);
    // The number of an item without its person.
    const before = t.dump();
    t.share(true);
    for (const [method, path, body] of [
      ['PUT', `/fridge/items/${item.id}`, milk()],
      ['POST', `/fridge/items/${item.id}/add`, { qty: 1 }],
      ['DELETE', `/fridge/items/${item.id}`],
      ['POST', `/cooks/${cook.body.id}/undo`],
      ['PATCH', `/ready-dishes/${dish.id}`, { leftG: 1 }],
    ] as const) {
      const res = await t.bob.call(method, path, body);
      expect([path, res.status, res.body]).toEqual([path, ...NOT_FOUND]);
    }
    expect(t.dump()).toEqual(before);
    expect((await t.bob.call('GET', '/cooks?person=x')).status).toBe(400);
  });

  it('answers a repeat only for the same fridge, without doing it twice', async () => {
    const t = await setup();
    const mine = await t.add(t.bob);
    const item = await t.add(t.ann);
    const recipe = await t.recipe(t.bob);
    const cases: [string, object, number][] = [
      ['/fridge/items', { items: [milk()] }, 201],
      [`/fridge/items/${item.id}/add`, { qty: 5 }, 200],
      ['/ready-dishes', { recipeId: recipe.id, cookedG: 500 }, 201],
      [
        '/cooks',
        {
          recipeId: recipe.id,
          times: 1,
          writeoffs: [{ fridgeItemId: item.id, qty: 5, unit: 'ml' }],
        },
        201,
      ],
    ];
    for (const [path, input, status] of cases) {
      const body = { ...input, clientId: randomUUID() };
      const first = await t.bob.call('POST', path + t.q, body);
      expect(first.status).toBe(status);
      const before = t.dump();
      const again = await t.bob.call('POST', path + t.q, body);
      expect([again.status, again.body]).toEqual([200, first.body]);
      const elsewhere = await t.bob.call('POST', path, body);
      expect([elsewhere.status, elsewhere.body]).toEqual(NOT_FOUND);
      expect(t.dump()).toEqual(before);
    }
    expect((await t.bob.sync()).fridgeItems).toMatchObject([
      { id: mine.id, qty: 1000 },
    ]);
  });

  it('is opened by its owner only, one way; a repeat changes nothing', async () => {
    const t = await setup();
    t.share(false);
    const open = () =>
      t.ann.call<Person>('PATCH', `/people/${t.ids.annToBob}`, {
        shareFridge: true,
      });
    expect(
      (
        await t.bob.call('PATCH', `/people/${t.ids.annToBob}`, {
          shareFridge: true,
        })
      ).status,
    ).toBe(404);
    const on = await open();
    expect(on).toMatchObject({
      status: 200,
      body: { shares: { fridge: true }, sharesWithMe: { fridge: false } },
    });
    const seen = await t.bob.sync();
    expect(seen.people!.find((p) => p.id === t.ids.bobToAnn)).toMatchObject({
      shares: { fridge: false },
      sharesWithMe: { fridge: true },
    });
    await t.read();
    const before = t.dump();
    expect((await open()).body).toEqual(on.body);
    expect(t.dump()).toEqual(before);
  });
});

describe('reading a shared fridge', () => {
  it('gives exactly the listed fields (AC-C.31, C.34)', async () => {
    const t = await setup();
    await t.add(t.ann);
    const dish = await t.keep(t.ann, (await t.recipe(t.ann)).id);
    await eat(t.ann, dish, 300);
    const page = await t.read();
    expect(Object.keys(page).sort()).toEqual(['cursor', 'items', 'ready']);
    expect(Object.keys(page.items[0]!).sort()).toEqual([
      'addedBy',
      'barcode',
      'createdAt',
      'deletedAt',
      'foodId',
      'fridgeRev',
      'id',
      'name',
      'per100',
      'pieceG',
      'qty',
      'source',
      'unit',
    ]);
    expect(Object.keys(page.ready[0]!).sort()).toEqual([
      'addedBy',
      'cookedAt',
      'discardedAt',
      'id',
      'name',
      'per100',
      'poolG',
      'recipeId',
      'servingG',
    ]);
    // The recipe itself is not open.
    expect(page.ready[0]).toMatchObject({ poolG: 900, recipeId: null });
  });

  it('gives live items first, then what changed; all again when the cursor is ahead', async () => {
    const t = await setup();
    const a = await t.add(t.ann, milk({ name: 'A' }));
    const b = await t.add(t.ann, milk({ name: 'B' }));
    await t.ann.call('DELETE', `/fridge/items/${a.id}`);
    const names = (f: SharedFridge) => f.items.map((i) => i.name);
    const first = await t.read();
    expect(names(first)).toEqual(['B']);
    expect((await t.read(first.cursor)).items).toEqual([]);
    // Eating does not move the cursor: it would show when the owner eats.
    const dish = await t.keep(t.ann, (await t.recipe(t.ann)).id);
    await eat(t.ann, dish, 100);
    expect((await t.read(first.cursor)).cursor).toBe(first.cursor);
    await t.ann.call('DELETE', `/fridge/items/${b.id}`);
    const next = await t.read(first.cursor);
    expect(next.items).toMatchObject([
      { name: 'B', deletedAt: expect.any(String) },
    ]);
    const restored = await t.read(next.cursor + 100);
    expect(restored).toMatchObject({ cursor: next.cursor, items: [] });
  });

  it('gives only the open parts, 404 when none, 400 when none is asked', async () => {
    const t = await setup();
    const path = `/people/${t.ids.bobToAnn}/shared`;
    const parts = async (query: string) => {
      const res = await t.bob.call('GET', path + query);
      return res.status === 200 ? Object.keys(res.body as object) : res.status;
    };
    expect(await parts('?recipes=0&fridge=0')).toEqual(['fridge']);
    expect(await parts('?recipes=0')).toBe(404);
    await t.ann.call('PATCH', `/people/${t.ids.annToBob}`, {
      shareRecipes: true,
    });
    expect(await parts('?recipes=0&fridge=0')).toEqual(['recipes', 'fridge']);
    t.share(false);
    expect(await parts('?recipes=0&fridge=0')).toEqual(['recipes']);
    expect(await parts('?fridge=0')).toBe(404);
    for (const bad of ['', '?fridge=', '?fridge=-1', '?fridge=x'])
      expect(await parts(bad)).toBe(400);
  });

  it('keeps a dish the reader ate up, drops empty, discarded and old ones', async () => {
    const t = await setup();
    const recipe = await t.recipe(t.ann);
    const [eaten, gone, thrown, old] = [
      await t.keep(t.ann, recipe.id),
      await t.keep(t.ann, recipe.id),
      await t.keep(t.ann, recipe.id),
      await t.keep(t.ann, recipe.id),
    ];
    await eat(t.bob, eaten, 1200);
    await eat(t.ann, gone, 1200);
    await t.ann.call('PATCH', `/ready-dishes/${thrown.id}`, {
      discarded: true,
    });
    t.db
      .prepare('UPDATE ready_dishes SET cooked_at = ? WHERE id = ?')
      .run(Date.now() - 31 * DAY, old.id);
    expect((await t.read()).ready).toMatchObject([
      { id: eaten.id, poolG: 1200 },
    ]);
  });
});

describe('a portion of a shared dish', () => {
  /** Grams left as each app counts them: the pool minus one's own portions. */
  const left = async (t: T, dish: ReadyDish) => {
    const own = async (who: T['ann']) =>
      t.db
        .prepare(
          `SELECT COALESCE(SUM(i.grams + COALESCE(i.given_g, 0)), 0) FROM meal_items i
           JOIN meals m ON m.id = i.meal_id WHERE m.user_id = ? AND i.ready_dish_id = ?`,
        )
        .pluck()
        .get(who.id, dish.id) as number;
    const annPool = (await t.ann.sync()).readyDishes!.find(
      (d) => d.id === dish.id,
    )!.poolG;
    const bobPool = (await t.read()).ready.find((d) => d.id === dish.id)!.poolG;
    return [annPool - (await own(t.ann)), bobPool - (await own(t.bob))];
  };
  const moved = async (t: T, dish: ReadyDish, act: () => Promise<unknown>) => {
    const since = (await t.ann.sync()).rev;
    await act();
    return ((await t.ann.sync(since)).readyDishes ?? []).some(
      (d) => d.id === dish.id,
    );
  };

  it('is taken from both; created, edited, deleted and undone through the API (AC-C.32, C.33)', async () => {
    const t = await setup();
    const dish = await t.keep(t.ann, (await t.recipe(t.ann)).id);
    await eat(t.ann, dish, 300);
    let meal!: Meal;
    expect(
      await moved(t, dish, async () => {
        meal = await eat(t.bob, dish, 400);
      }),
    ).toBe(true);
    expect(meal.items[0]!.readyDishId).toBe(dish.id);
    expect(await left(t, dish)).toEqual([500, 500]);

    let edited!: Meal;
    expect(
      await moved(t, dish, async () => {
        edited = (
          await t.bob.call<Meal>('PATCH', `/meals/${meal.id}`, {
            baseRev: meal.editRev,
            items: [portion(dish, 100)],
          })
        ).body;
      }),
    ).toBe(true);
    expect(edited.items[0]!.readyDishId).toBe(dish.id);
    expect(await left(t, dish)).toEqual([800, 800]);

    expect(
      await moved(t, dish, () => t.bob.call('DELETE', `/meals/${meal.id}`)),
    ).toBe(true);
    expect(await left(t, dish)).toEqual([900, 900]);
    // Undo of the delete: the app sends the meal again.
    expect(await moved(t, dish, () => eat(t.bob, dish, 100))).toBe(true);
    expect(await left(t, dish)).toEqual([800, 800]);
  });

  it('overdrawn by two shows 0 and loses nothing: an edit and a deletion give the exact amount back', async () => {
    const t = await setup();
    const dish = await t.keep(t.ann, (await t.recipe(t.ann)).id);
    // Never below 0, as `readyLeftG` shows it.
    const shown = async () => (await left(t, dish)).map((g) => Math.max(0, g));
    await eat(t.ann, dish, 300);
    const meal = await eat(t.bob, dish, 1000);
    expect(meal.items).toMatchObject([{ grams: 1000, readyDishId: dish.id }]);
    expect(await shown()).toEqual([0, 0]);
    await t.bob.call('PATCH', `/meals/${meal.id}`, {
      baseRev: meal.editRev,
      items: [portion(dish, 600)],
    });
    expect(await shown()).toEqual([300, 300]);
    await t.bob.call('DELETE', `/meals/${meal.id}`);
    expect(await shown()).toEqual([900, 900]);
  });

  it('comes back from «Split» still linked', async () => {
    const t = await setup();
    const dish = await t.keep(t.ann, (await t.recipe(t.ann)).id);
    const meal = await eat(t.bob, dish, 400);
    const eveId = t.db
      .prepare('SELECT id FROM people WHERE user_id = ? AND person_id = ?')
      .pluck()
      .get(t.bob.id, t.eve.id) as number;
    t.db.prepare('UPDATE people SET share_dishes = 1').run();
    const sent = await t.bob.call<{ split: { id: number }; meal: Meal }>(
      'POST',
      '/splits',
      {
        clientId: randomUUID(),
        personId: eveId,
        mealClientId: meal.clientId,
        baseRev: meal.editRev,
        parts: 2,
        mine: 1,
        withPhoto: false,
      },
    );
    expect(sent.status).toBe(201);
    expect(sent.body.meal.items).toMatchObject([
      { grams: 200, givenG: 200, readyDishId: dish.id },
    ]);
    expect(await left(t, dish)).toEqual([800, 800]);
    const back = await t.bob.call<{ meal: Meal }>(
      'POST',
      `/splits/${sent.body.split.id}/recall`,
      { restore: true },
    );
    expect(back.body.meal.items).toMatchObject([
      { grams: 400, givenG: null, readyDishId: dish.id },
    ]);
    expect(await left(t, dish)).toEqual([800, 800]);
  });

  it('is saved without the link after the access ended (D.3)', async () => {
    const t = await setup();
    const dish = await t.keep(t.ann, (await t.recipe(t.ann)).id);
    t.share(false);
    const since = (await t.ann.sync()).rev;
    const meal = await eat(t.bob, dish, 400);
    expect(meal.items).toMatchObject([{ grams: 400, readyDishId: null }]);
    expect((await t.ann.sync(since)).readyDishes).toBeUndefined();
    expect((await t.ann.sync()).readyDishes).toMatchObject([{ poolG: 1200 }]);
    // Nor for someone who never had it.
    expect((await eat(t.eve, dish, 1)).items[0]!.readyDishId).toBeNull();
  });
});

describe('cooking from a shared fridge', () => {
  const cookOf =
    (t: T, who: T['ann'], query: string) =>
    async (recipeId: number, itemId: number, extra: object = {}) => {
      const res = await who.call<Cook>('POST', `/cooks${query}`, {
        recipeId,
        times: 1,
        writeoffs: [
          { fridgeItemId: itemId, qty: 100, unit: 'ml', ingredientIndex: 0 },
        ],
        ...extra,
      });
      expect(res.status).toBe(201);
      return res.body;
    };

  it('shows everyone who and what, the recipe only to those who see it (AC-C.20)', async () => {
    const t = await setup();
    const item = await t.add(t.ann);
    const recipe = await t.recipe(t.bob, 'Secret stew');
    const cook = await cookOf(t, t.bob, t.q)(recipe.id, item.id);
    const history = async (who: T['ann'], query = '') =>
      (await who.call<Cook[]>('GET', `/cooks${query}`)).body;
    const [seen] = await history(t.ann);
    expect(seen).toEqual({
      id: cook.id,
      recipeId: null,
      name: null,
      times: 1,
      cookedAt: cook.cookedAt,
      undoneAt: null,
      writeoffs: 1,
      by: t.ids.annToBob,
      products: [{ name: 'Milk', qty: 100, unit: 'ml' }],
    });
    expect(await history(t.carl, `?person=${t.ids.carlToAnn}`)).toMatchObject([
      { name: null, recipeId: null, by: null },
    ]);
    expect(await history(t.bob, t.q)).toMatchObject([
      { name: 'Secret stew', recipeId: recipe.id, by: 'me' },
    ]);
    await t.bob.call('PATCH', `/people/${t.ids.bobToAnn}`, {
      shareRecipes: true,
    });
    expect(await history(t.ann)).toMatchObject([
      { name: 'Secret stew', recipeId: recipe.id },
    ]);
  });

  it('is undone only by who cooked, while they have the access (AC-C.21)', async () => {
    const t = await setup();
    const item = await t.add(t.ann);
    const cook = await cookOf(
      t,
      t.bob,
      t.q,
    )((await t.recipe(t.bob)).id, item.id);
    const undo = (who: T['ann'], query = '') =>
      who.call('POST', `/cooks/${cook.id}/undo${query}`);
    const before = t.dump();
    for (const res of [
      await undo(t.ann),
      await undo(t.carl, `?person=${t.ids.carlToAnn}`),
    ])
      expect([res.status, res.body]).toEqual(NOT_FOUND);
    expect(t.dump()).toEqual(before);
    await t.ann.call('POST', `/fridge/items/${item.id}/add`, { qty: 50 });
    expect((await undo(t.bob, t.q)).status).toBe(200);
    expect((await undo(t.bob, t.q)).status).toBe(200);
    expect((await t.read()).items).toMatchObject([{ qty: 1050 }]);
  });

  it('remembers the item in one’s own recipe, by one’s own counter (AC-C.13)', async () => {
    const t = await setup();
    const item = await t.add(t.ann);
    const recipe = await t.recipe(t.bob);
    const since = (await t.bob.sync()).rev;
    await cookOf(t, t.bob, t.q)(recipe.id, item.id);
    const linked = (await t.bob.sync(since)).recipes!;
    expect(linked[0]!.ingredients[0]!.fridgeItemId).toBe(item.id);
    const save = async () =>
      (
        await t.bob.call<Recipe>('PUT', `/recipes/${recipe.id}`, {
          ...stew(),
          ingredients: [{ ...stew().ingredients[0], fridgeItemId: item.id }],
          updatedAt: (await t.bob.sync()).recipes![0]!.updatedAt,
        })
      ).body.ingredients[0]!.fridgeItemId;
    expect(await save()).toBe(item.id);
    t.share(false);
    expect(await save()).toBeNull();
  });

  it('keeps the recipe of a dish for those who see it, never in the export or MCP (ADR-0081)', async () => {
    const t = await setup();
    const recipe = await t.recipe(t.bob);
    const dish = await t.keep(t.bob, recipe.id, t.q);
    expect(dish.recipeId).toBe(recipe.id);
    const anns = async () => (await t.ann.sync()).readyDishes![0]!.recipeId;
    expect(await anns()).toBeNull();
    await t.bob.call('PATCH', `/people/${t.ids.bobToAnn}`, {
      shareRecipes: true,
    });
    expect(await anns()).toBe(recipe.id);

    const file = (
      await t.ann.call<{ readyDishes: object[]; fridgeItems: object[] }>(
        'GET',
        '/export?format=json&tz=UTC',
      )
    ).body;
    expect(file.readyDishes).toMatchObject([{ name: 'Stew', recipeId: null }]);
    expect(file.readyDishes[0]).not.toHaveProperty('addedBy');
    expect((await mcp(t, t.ann, 'get_kitchen')).readyDishes).toMatchObject([
      { name: 'Stew', recipeId: null },
    ]);
  });
});

/** Calls a tool as the user's assistant, with writing on. */
async function mcp(t: T, who: T['ann'], name: string, args: object = {}) {
  t.db
    .prepare('UPDATE users SET mcp_enabled = 1, mcp_write = 1 WHERE id = ?')
    .run(who.id);
  const { token } = (
    await who.call<{ token: string }>('POST', '/tokens', {
      name: 'MCP',
      scope: 'write',
    })
  ).body;
  const res = await who.call<{
    result: { isError?: boolean; structuredContent: Record<string, unknown> };
  }>(
    'POST',
    '/mcp',
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name, arguments: args },
    },
    {
      authorization: `Bearer ${token}`,
      accept: 'application/json, text/event-stream',
    },
  );
  const { isError, structuredContent } = res.body.result;
  return { ...structuredContent, isError };
}

describe('export and MCP', () => {
  it('have only one’s own fridge (AC-E.3, E.4)', async () => {
    const t = await setup();
    const item = await t.add(t.ann);
    const dish = await t.keep(t.ann, (await t.recipe(t.ann)).id);
    const file = (
      await t.bob.call<{ readyDishes?: []; fridgeItems?: [] }>(
        'GET',
        '/export?format=json&tz=UTC',
      )
    ).body;
    expect([file.fridgeItems ?? [], file.readyDishes ?? []]).toEqual([[], []]);
    expect(await mcp(t, t.bob, 'get_kitchen')).toMatchObject({
      fridge: [],
      readyDishes: [],
    });
    const before = t.dump();
    expect(
      await mcp(t, t.bob, 'update_fridge', {
        key: 'fridge-0001',
        set: [{ id: item.id, qty: 0 }],
      }),
    ).toMatchObject({ isError: true });
    expect(
      await mcp(t, t.bob, 'log_meal', {
        key: 'meal-0001',
        dishes: [{ readyDishId: dish.id, grams: 100 }],
      }),
    ).toMatchObject({ isError: true });
    expect(t.dump()).toEqual(before);
  });

  it('an edit by the assistant keeps the link of a portion', async () => {
    const t = await setup();
    const dish = await t.keep(t.ann, (await t.recipe(t.ann)).id);
    const meal = await eat(t.bob, dish, 400);
    const res = await mcp(t, t.bob, 'edit_meal', {
      id: meal.clientId,
      rev: meal.editRev,
      dishes: [{ index: 0, grams: 100 }],
    });
    expect(res.isError).toBeFalsy();
    expect(
      (await t.bob.call<Meal>('GET', `/meals/${meal.id}`)).body.items,
    ).toMatchObject([{ grams: 100, readyDishId: dish.id }]);
    expect((await t.ann.sync()).readyDishes).toMatchObject([{ poolG: 1100 }]);
  });
});

describe('ideas from a shared fridge', () => {
  it('sends only the food, and nothing about whose it is (AC-C.23, C.24)', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const idea = {
      name: 'Pudding',
      steps: ['Boil'],
      servings: 1,
      ingredients: [
        {
          name: 'Milk',
          grams: 200,
          fridge: 0,
          per100: { kcal: 60, proteinG: 3, fatG: 3, carbsG: 5 },
        },
      ],
    };
    const model = mockModel({ ideas: [idea] }, { ideas: [idea] });
    const t = await setup(model);
    t.db
      .prepare(
        'INSERT INTO ai_consents (user_id, provider_key, granted_at) VALUES (?, ?, 0)',
      )
      .run(t.bob.id, t.ai.forUser({ id: t.bob.id })!.providerKey);
    const item = await t.add(t.ann);
    await t.keep(t.ann, (await t.recipe(t.ann, 'Leftover stew')).id);
    const annBefore = await t.ann.sync();
    const ask = (fromFridge: unknown) =>
      t.bob.call<{ ideas: { ingredients: object[] }[] }>(
        'POST',
        '/ai/meal-ideas',
        { fromFridge, mealType: 'dinner', chips: [], history: [], exclude: [] },
      );
    const theirs = { person: t.ids.bobToAnn };
    const res = await ask(theirs);
    expect(res.status).toBe(200);
    expect(res.body.ideas[0]!.ingredients).toMatchObject([
      { fridgeItemId: item.id },
    ]);
    const prompts = () =>
      model.doGenerateCalls.map((c) => JSON.stringify(c.prompt));
    expect(prompts()[0]).toContain('\\"name\\":\\"Milk\\"');
    for (const word of ['\\"person', 'Ann', 'Bob', 'Leftover', 'addedBy'])
      expect(prompts()[0]).not.toContain(word);
    expect(await t.ann.sync()).toEqual(annBefore);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/Milk|stew|Pudding/);

    // The same prompt as from one's own fridge with the same food.
    await t.add(t.bob);
    expect((await ask(true)).status).toBe(200);
    expect(prompts()[1]).toBe(prompts()[0]);

    // Not even the earlier answer after the access ended.
    t.share(false);
    const late = await ask(theirs);
    expect([late.status, late.body]).toEqual(NOT_FOUND);
    expect(model.doGenerateCalls).toHaveLength(2);
  });
});

describe('ending the access', () => {
  type Way = (t: T) => Promise<unknown>;
  const turnOff: Way = (t) =>
    t.ann.call('PATCH', `/people/${t.ids.annToBob}`, { shareFridge: false });
  const decline: Way = (t) =>
    t.bob.call('POST', `/people/${t.ids.bobToAnn}/decline`, { kind: 'fridge' });
  const unlink: Way = (t) => t.bob.call('DELETE', `/people/${t.ids.bobToAnn}`);
  const deleteUser = (who: 'ann' | 'bob') => (t: T) => {
    t.db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(t.eve.id);
    return t.eve.call('DELETE', `/admin/users/${t[who].id}`);
  };
  const ways: [string, Way][] = [
    ['turned off', turnOff],
    ['declined', decline],
    ['unlinked', unlink],
    ['the owner’s account deleted', deleteUser('ann')],
    ['the other account deleted', deleteUser('bob')],
  ];
  const turnOn = (t: T) =>
    t.ann.call('PATCH', `/people/${t.ids.annToBob}`, { shareFridge: true });
  /** A user's fridge as stored, without what names a row or a change of it. */
  const stored = (t: T, table: string, userId: number) =>
    (
      t.db
        .prepare(`SELECT * FROM ${table} WHERE user_id = ? ORDER BY id`)
        .all(userId) as Record<string, unknown>[]
    ).map((row) => ({ ...row, rev: undefined, fridge_rev: undefined }));
  /** What is left of each dish of Ann's fridge, by the server's count. */
  const leftOf = (t: T, id: number) =>
    t.db
      .prepare(
        `SELECT initial_g + adjust_g - (SELECT COALESCE(SUM(grams + COALESCE(given_g, 0)), 0)
           FROM meal_items WHERE ready_dish_id = d.id) FROM ready_dishes d WHERE id = ?`,
      )
      .pluck()
      .get(id) as number;
  const ended = async (t: T) => (await t.bob.sync()).settings!.fridgeEnded;

  /** Bob added four items and three dishes, Ann one of each; portions were eaten by all three. */
  async function filled() {
    const t = await setup();
    const annsRecipe = await t.recipe(t.ann, 'Ann’s');
    const bobsRecipe = await t.recipe(t.bob, 'Bob’s');
    const kept = await t.add(
      t.bob,
      milk({
        barcode: '4006381333931',
        per100: { kcal: 60, proteinG: 3, fatG: 3, carbsG: 5 },
      }),
      t.q,
    );
    const empty = await t.add(t.bob, milk({ name: 'Empty', qty: 0 }), t.q);
    const removed = await t.add(t.bob, milk({ name: 'Removed' }), t.q);
    await t.bob.call('DELETE', `/fridge/items/${removed.id}${t.q}`);
    const anns = await t.add(t.ann, milk({ name: 'Ann’s' }));
    const carls = await t.add(
      t.carl,
      milk({ name: 'Carl’s' }),
      `?person=${t.ids.carlToAnn}`,
    );
    const dish = await t.keep(t.bob, bobsRecipe.id, t.q);
    const eaten = await t.keep(t.bob, bobsRecipe.id, t.q);
    const discarded = await t.keep(t.bob, bobsRecipe.id, t.q);
    await t.bob.call('PATCH', `/ready-dishes/${discarded.id}${t.q}`, {
      discarded: true,
    });
    const annsDish = await t.keep(t.ann, annsRecipe.id);
    await eat(t.ann, dish, 300);
    await eat(t.carl, dish, 100);
    const meal = await eat(t.bob, dish, 400);
    await eat(t.bob, eaten, 1300);
    await eat(t.bob, annsDish, 200);
    return {
      ...t,
      items: { kept, empty, removed, anns, carls },
      dishes: { dish, eaten, discarded, annsDish },
      bobsRecipe,
      meal,
    };
  }

  it.each(ways.slice(0, 4))(
    'gives the other person a copy of what they added: %s (AC-C.25, C.26, E.1)',
    async (_, end) => {
      const t = await filled();
      // Their own fridge is full: nothing may be lost to the limit.
      t.db
        .prepare(
          `WITH RECURSIVE k(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM k WHERE i < ?)
           INSERT INTO fridge_items (user_id, added_by, name, name_key, qty, unit, source, created_at, deleted_at, rev)
           SELECT ?, ?, 'x', 'x', 1, 'g', 'manual', 0, NULL, 0 FROM k`,
        )
        .run(FRIDGE_ITEMS_LIMIT, t.bob.id, t.bob.id);
      const item = stored(t, 'fridge_items', t.ann.id)[0]!;
      const dish = stored(t, 'ready_dishes', t.ann.id)[0]!;
      const since = (await t.bob.sync()).rev;
      expect((await end(t)) as { status: number }).toMatchObject({
        status: expect.toSatisfy((s: number) => s === 200 || s === 204),
      });
      const mine = { id: expect.any(Number), user_id: t.bob.id };
      expect(
        stored(t, 'fridge_items', t.bob.id).filter((i) => i.name !== 'x'),
      ).toEqual([{ ...item, ...mine, added_by: t.bob.id }]);
      // 1200 − 300 − 100 − 400, and nothing links it to the old portions.
      expect(stored(t, 'ready_dishes', t.bob.id)).toEqual([
        {
          ...dish,
          ...mine,
          added_by: t.bob.id,
          recipe_id: t.bobsRecipe.id,
          initial_g: 400,
          adjust_g: 0,
        },
      ]);
      expect(await ended(t)).toEqual({ items: 1, dishes: 1 });
      const now = await t.bob.sync(since);
      expect(now.fridgeItems).toMatchObject([
        { name: 'Milk', qty: 1000, addedBy: 'me' },
      ]);
      expect(now.readyDishes).toMatchObject([{ poolG: 400, addedBy: 'me' }]);
      // The diary is whole.
      expect(now.meals!.map((m) => m.items[0])).toMatchObject(
        [400, 1300, 200].map((grams) => ({ grams, readyDishId: null })),
      );
    },
  );

  it.each(ways.filter((_, i) => i !== 3))(
    'leaves the owner all of it: %s (AC-C.25, C.38, E.2)',
    async (_, end) => {
      const t = await filled();
      const ids = Object.values(t.dishes).map((d) => d.id);
      const items = stored(t, 'fridge_items', t.ann.id);
      const left = ids.map((id) => leftOf(t, id));
      expect(left).toEqual([400, -100, 1200, 1000]);
      const pools = async () =>
        (await t.ann.sync()).readyDishes!.map((d) => [d.id, d.poolG]).sort();
      const annPools = await pools();
      const carlSees = async () =>
        (await t.read(0, t.carl, t.ids.carlToAnn)).ready.map((d) => [
          d.id,
          d.poolG,
        ]);
      const carl = await carlSees();
      const since = (await t.ann.sync()).rev;
      await end(t);
      // Removed and empty ones too, now as the owner's; Carl's stays Carl's.
      expect(stored(t, 'fridge_items', t.ann.id)).toEqual(
        items.map((i) => ({
          ...i,
          added_by: i.added_by === t.carl.id ? t.carl.id : t.ann.id,
        })),
      );
      expect(ids.map((id) => leftOf(t, id))).toEqual(left);
      expect(await carlSees()).toEqual(carl);
      const now = await t.ann.sync();
      expect(await pools()).toEqual(annPools);
      expect(now.readyDishes!.every((d) => d.addedBy === 'me')).toBe(true);
      // Only what the owner sees is sent again.
      const sent = await t.ann.sync(since);
      expect(sent.fridgeItems!.map((i) => i.name).sort()).toEqual([
        'Empty',
        'Milk',
      ]);
      expect(sent.people).toBeDefined();
    },
  );

  it('stops counting what the other person does with those meals (AC-C.38)', async () => {
    const t = await filled();
    const { dish } = t.dishes;
    await turnOff(t);
    const since = (await t.ann.sync()).rev;
    // Sent with the revision and the link from before: no conflict, no link.
    const edit = await t.bob.call<Meal>('PATCH', `/meals/${t.meal.id}`, {
      baseRev: t.meal.editRev,
      items: [portion(dish, 50)],
    });
    expect(edit).toMatchObject({
      status: 200,
      body: { items: [{ grams: 50, readyDishId: null }] },
    });
    expect(leftOf(t, dish.id)).toBe(400);
    await t.bob.call('DELETE', `/meals/${t.meal.id}`);
    expect(leftOf(t, dish.id)).toBe(400);
    expect((await t.ann.sync(since)).readyDishes).toBeUndefined();
  });

  it('copies once: a repeat, and off, on, off (AC-C.27, E-3)', async () => {
    const t = await filled();
    await turnOff(t);
    const before = t.dump();
    const settings = (await t.bob.sync()).settings;
    await turnOff(t);
    await decline(t);
    expect(t.dump()).toEqual(before);
    expect((await t.bob.sync()).settings).toEqual(settings);

    await turnOn(t);
    // What was removed or discarded back then may come back: it is the owner's now.
    await t.ann.call('POST', `/fridge/items/${t.items.removed.id}/restore`);
    await t.ann.call('PATCH', `/ready-dishes/${t.dishes.discarded.id}`, {
      discarded: false,
    });
    const bobs = () => [
      stored(t, 'fridge_items', t.bob.id),
      stored(t, 'ready_dishes', t.bob.id),
    ];
    const copied = bobs();
    await turnOff(t);
    expect(bobs()).toEqual(copied);
    expect(await ended(t)).toEqual({ items: 1, dishes: 1 });
  });

  it('gives each their own when both were open and the link is removed', async () => {
    const t = await setup();
    t.db
      .prepare('UPDATE people SET share_fridge = 1 WHERE id = ?')
      .run(t.ids.bobToAnn);
    await t.add(t.bob, milk({ name: 'By Bob' }), t.q);
    await t.add(t.ann, milk({ name: 'By Ann' }), `?person=${t.ids.annToBob}`);
    await unlink(t);
    const names = async (who: T['ann']) =>
      (await who.sync()).fridgeItems!.map((i) => [i.name, i.addedBy]).sort();
    const both = [
      ['By Ann', 'me'],
      ['By Bob', 'me'],
    ];
    expect(await names(t.ann)).toEqual(both);
    expect(await names(t.bob)).toEqual(both);
    for (const who of [t.ann, t.bob])
      expect((await who.sync()).settings!.fridgeEnded).toEqual({
        items: 1,
        dishes: 0,
      });
  });

  it('moves the links of recipes to the copies and drops the rest (AC-C.28)', async () => {
    const t = await filled();
    const own = await t.add(t.bob, milk({ name: 'Own' }));
    const link = (recipeId: number, itemId: number) =>
      t.db
        .prepare(
          'UPDATE recipe_ingredients SET fridge_item_id = ? WHERE recipe_id = ?',
        )
        .run(itemId, recipeId);
    const linked = async (itemId: number) => {
      const { id } = await t.recipe(t.bob);
      link(id, itemId);
      return id;
    };
    const recipes = [
      await linked(t.items.kept.id),
      await linked(t.items.empty.id),
      await linked(t.items.anns.id),
      await linked(own.id),
    ];
    const annsOwn = (await t.recipe(t.ann)).id;
    link(annsOwn, t.items.kept.id);
    const since = (await t.bob.sync()).rev;
    await turnOff(t);
    const itemOf = (recipeId: number) =>
      t.db
        .prepare(
          'SELECT fridge_item_id FROM recipe_ingredients WHERE recipe_id = ?',
        )
        .pluck()
        .get(recipeId);
    const copy = (await t.bob.sync(since)).fridgeItems![0]!;
    expect(recipes.map(itemOf)).toEqual([copy.id, null, null, own.id]);
    expect(itemOf(annsOwn)).toBe(t.items.kept.id);
    expect((await t.bob.sync(since)).recipes!.map((r) => r.id).sort()).toEqual(
      recipes.slice(0, 3).sort(),
    );
  });

  it('settles a split portion whole, and undoing the split keeps it so (ADR-0082)', async () => {
    for (const reopen of [false, true]) {
      const t = await setup();
      const dish = await t.keep(t.ann, (await t.recipe(t.ann)).id);
      const meal = await eat(t.bob, dish, 400);
      t.db.prepare('UPDATE people SET share_dishes = 1').run();
      const bobToEve = t.db
        .prepare('SELECT id FROM people WHERE user_id = ? AND person_id = ?')
        .pluck()
        .get(t.bob.id, t.eve.id) as number;
      const sent = await t.bob.call<{ split: { id: number } }>(
        'POST',
        '/splits',
        {
          clientId: randomUUID(),
          personId: bobToEve,
          mealClientId: meal.clientId,
          baseRev: meal.editRev,
          parts: 2,
          mine: 1,
          withPhoto: false,
        },
      );
      expect(sent.status).toBe(201);
      await turnOff(t);
      // 200 eaten and 200 given.
      expect(leftOf(t, dish.id)).toBe(800);
      if (reopen) await turnOn(t);
      const back = await t.bob.call<{ meal: Meal }>(
        'POST',
        `/splits/${sent.body.split.id}/recall`,
        { restore: true },
      );
      expect(back.body.meal.items).toHaveLength(1);
      expect(back.body.meal.items).toMatchObject([
        { grams: 400, givenG: null, readyDishId: null },
      ]);
      expect(leftOf(t, dish.id)).toBe(800);
    }
  });

  it.each(ways)('changes nothing when it fails midway: %s', async (_, end) => {
    const t = await filled();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // One of the last writes.
    t.db.exec(
      `CREATE TRIGGER fail BEFORE UPDATE OF fridge_ended ON users WHEN NEW.fridge_ended IS NOT NULL
       BEGIN SELECT RAISE(ABORT, 'disk'); END`,
    );
    const all = () => [
      t.dump(),
      ...['people', 'meals', 'meal_items', 'users'].map((table) =>
        t.db
          .prepare(
            `SELECT * FROM ${table}${table === 'users' ? ` WHERE id <> ${t.eve.id}` : ''}`,
          )
          .all(),
      ),
    ];
    const before = all();
    expect(((await end(t)) as { status: number }).status).toBe(500);
    expect(all()).toEqual(before);
    expect((await t.read()).items).not.toHaveLength(0);
  });

  it('tells the other person until they dismiss it, and no one else (ADR-0082)', async () => {
    const t = await setup();
    const patch = (body: object) =>
      t.bob.call('PATCH', '/account/settings', body);
    expect(await ended(t)).toBeNull();
    // Nothing to copy: they still learn that it ended.
    await turnOff(t);
    expect(await ended(t)).toEqual({ items: 0, dishes: 0 });
    await turnOn(t);
    await t.add(t.bob, milk(), t.q);
    await turnOff(t);
    await turnOn(t);
    await t.add(t.bob, milk(), t.q);
    const editedAt = Date.now();
    const { rev } = await t.bob.sync();
    await decline(t);
    expect((await t.bob.sync(rev)).settings!.fridgeEnded).toEqual({
      items: 2,
      dishes: 0,
    });
    // An edit made offline before the end still counts.
    expect(await patch({ theme: 'dark', editedAt })).toMatchObject({
      status: 200,
      body: { theme: 'dark', fridgeEnded: { items: 2, dishes: 0 } },
    });
    expect((await t.ann.sync()).settings!.fridgeEnded).toBeNull();

    // Neither in the export nor in API v1 or MCP.
    const { token } = (
      await t.bob.call<{ token: string }>('POST', '/tokens', {
        name: 'v1',
        scope: 'read',
      })
    ).body;
    for (const path of [
      '/export?format=json&tz=UTC',
      '/v1/profile',
      '/v1/day',
    ]) {
      const res = await t.bob.call('GET', path, undefined, {
        authorization: `Bearer ${token}`,
      });
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toMatch(/fridge_?ended/i);
    }
    for (const name of ['get_day', 'get_kitchen', 'get_profile']) {
      const res = await mcp(t, t.bob, name);
      expect(res.isError).toBeFalsy();
      expect(JSON.stringify(res)).not.toMatch(/fridge_?ended/i);
    }

    expect((await patch({ fridgeEnded: { items: 0, dishes: 0 } })).status).toBe(
      400,
    );
    // Not subject to «last edit wins».
    expect(await patch({ fridgeEnded: null, editedAt: 1 })).toMatchObject({
      status: 200,
      body: { fridgeEnded: null, theme: 'dark' },
    });
    expect(await ended(t)).toBeNull();
  });

  describe('opened again: the message goes by itself (ADR-0082)', () => {
    const nothing = { items: 0, dishes: 0 };
    /** Carl opens or closes his fridge to Bob; they are linked on the first call. */
    const carls = async (t: T) => {
      const link = t.db
        .prepare(
          'INSERT INTO people (user_id, person_id, created_at) VALUES (?, ?, 0) RETURNING id',
        )
        .pluck();
      const id = link.get(t.carl.id, t.bob.id) as number;
      link.get(t.bob.id, t.carl.id);
      return (shareFridge: boolean) =>
        t.carl.call('PATCH', `/people/${id}`, { shareFridge });
    };

    it('comes with a usual sync; a repeat changes nothing', async () => {
      const t = await setup();
      await turnOff(t);
      const { rev, settings } = await t.bob.sync();
      // Exactly: whose fridge it was is not told.
      expect(settings!.fridgeEnded).toEqual(nothing);
      await turnOn(t);
      const page = await t.bob.sync(rev);
      expect(page.settings!.fridgeEnded).toBeNull();
      expect(
        page.people!.find((p) => p.id === t.ids.bobToAnn)!.sharesWithMe.fridge,
      ).toBe(true);
      await turnOn(t);
      expect((await t.bob.sync()).rev).toBe(page.rev);
    });

    it('stays when it lists copies', async () => {
      const t = await setup();
      await t.add(t.bob, milk(), t.q);
      await turnOff(t);
      await turnOn(t);
      expect(await ended(t)).toEqual({ items: 1, dishes: 0 });
      await t.bob.call('PATCH', '/account/settings', { fridgeEnded: null });
      expect(await ended(t)).toBeNull();
    });

    it('stays when another person opens theirs, goes when everyone it is about did', async () => {
      const t = await setup();
      const carl = await carls(t);
      await turnOff(t);
      await carl(true);
      expect(await ended(t)).toEqual(nothing);
      await carl(false);
      await turnOn(t);
      const { rev, settings } = await t.bob.sync();
      expect(settings!.fridgeEnded).toEqual(nothing);
      await carl(true);
      expect((await t.bob.sync(rev)).settings!.fridgeEnded).toBeNull();
    });

    it('two endings by one person need one opening', async () => {
      const t = await setup();
      await turnOff(t);
      // Past the route, so the first message is still there at the second ending.
      t.share(true);
      await turnOff(t);
      await turnOn(t);
      expect(await ended(t)).toBeNull();
    });

    it('goes after the link was removed and made again', async () => {
      const t = await setup();
      await unlink(t);
      expect(await ended(t)).toEqual(nothing);
      const link = t.db
        .prepare(
          'INSERT INTO people (user_id, person_id, created_at) VALUES (?, ?, 0) RETURNING id',
        )
        .pluck();
      const id = link.get(t.ann.id, t.bob.id) as number;
      link.get(t.bob.id, t.ann.id);
      await t.ann.call('PATCH', `/people/${id}`, { shareFridge: true });
      expect(await ended(t)).toBeNull();
    });

    it('a message from before the update stays, also with a new ending over it', async () => {
      const t = await setup();
      t.share(false);
      t.db
        .prepare('UPDATE users SET fridge_ended = ? WHERE id = ?')
        .run(JSON.stringify(nothing), t.bob.id);
      await turnOn(t);
      expect(await ended(t)).toEqual(nothing);
      await turnOff(t);
      await turnOn(t);
      expect(await ended(t)).toEqual(nothing);
    });
  });
});

describe('moving one’s own fridge to a shared one', () => {
  type Moved = { status: number; body: { items: number; dishes: number } };
  const move = (t: T, clientId: string, q = t.q, who = t.bob) =>
    who.call('POST', `/fridge/transfer${q}`, { clientId }) as Promise<Moved>;
  const undo = (t: T, clientId: string, q = t.q, who = t.bob) =>
    who.call('POST', `/fridge/transfer/undo${q}`, {
      clientId,
    }) as Promise<Moved>;
  const answer = (items: number, dishes: number) => ({
    status: 200,
    body: { items, dishes },
  });
  const FULL = { status: 409, body: { error: { code: 'limit_reached' } } };
  /** Live items as `who`'s app gets them, by id. */
  const items = async (who: T['ann']) =>
    ((await who.sync()).fridgeItems ?? [])
      .filter((i) => i.deletedAt === null)
      .sort((a, b) => a.id - b.id);
  /** Ready dishes with what is left after everyone's portions. */
  const dishes = (t: T, who: T['ann']) =>
    t.db
      .prepare(
        `SELECT d.id, d.name, d.added_by AS addedBy, d.recipe_id AS recipeId, d.cooked_at AS cookedAt,
           ROUND(d.initial_g + d.adjust_g - (SELECT COALESCE(SUM(grams + COALESCE(given_g, 0)), 0)
             FROM meal_items WHERE ready_dish_id = d.id), 6) AS leftG
         FROM ready_dishes d WHERE d.user_id = ? AND d.discarded_at IS NULL ORDER BY d.id`,
      )
      .all(who.id) as {
      id: number;
      name: string;
      addedBy: number;
      recipeId: number;
      cookedAt: number;
      leftG: number;
    }[];
  const linkOf = (t: T, recipeId: number) =>
    t.db
      .prepare(
        'SELECT fridge_item_id FROM recipe_ingredients WHERE recipe_id = ?',
      )
      .pluck()
      .get(recipeId);
  const setLink = (t: T, recipeId: number, itemId: number) =>
    t.db
      .prepare(
        'UPDATE recipe_ingredients SET fridge_item_id = ? WHERE recipe_id = ?',
      )
      .run(itemId, recipeId);
  const fill = (t: T, userId: number, n: number) =>
    t.db
      .prepare(
        `WITH RECURSIVE k(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM k WHERE i < ?)
         INSERT INTO fridge_items (user_id, added_by, name, name_key, qty, unit, source, created_at, rev)
         SELECT ?, ?, 'x', 'x', 1, 'g', 'manual', 0, 0 FROM k`,
      )
      .run(n, userId, userId);

  /** Bob's own: milk twice, an empty item, a dish with 700 g left; Ann has the same milk. */
  async function filled() {
    const t = await setup();
    const anns = await t.add(t.ann);
    const own = [
      await t.add(
        t.bob,
        milk({
          barcode: '4006381333931',
          per100: { kcal: 60, proteinG: 3, fatG: 3, carbsG: 5 },
        }),
      ),
      await t.add(t.bob, milk({ qty: 200 })),
      await t.add(
        t.bob,
        milk({ name: 'Eggs', qty: 0, unit: 'pcs', pieceG: 55 }),
      ),
    ];
    const recipe = await t.recipe(t.bob, 'Bob’s');
    setLink(t, recipe.id, own[2]!.id);
    const dish = await t.keep(t.bob, recipe.id);
    const meal = await eat(t.bob, dish, 500);
    return { ...t, anns, own, recipeId: recipe.id, dish, meal };
  }
  const editPortion = async (t: T, meal: Meal, dish: ReadyDish, g: number) =>
    expect(
      await t.bob.call('PATCH', `/meals/${meal.id}`, {
        baseRev: meal.editRev,
        items: [portion(dish, g)],
      }),
    ).toMatchObject({ status: 200 });

  it('moves items and dishes as they are, links of one’s recipes too (AC-C.12, C.13)', async () => {
    const t = await filled();
    const annsRecipe = await t.recipe(t.ann);
    setLink(t, annsRecipe.id, t.anns.id);
    const [was] = dishes(t, t.bob);
    const since = (await t.bob.sync()).rev;
    expect(await move(t, randomUUID())).toEqual(answer(3, 1));

    expect(await items(t.bob)).toEqual([]);
    expect(dishes(t, t.bob)).toEqual([]);
    const [first, ...moved] = await items(t.ann);
    // The same product stays a row of its own, and what was there is as it was.
    expect(first).toEqual(t.anns);
    expect(moved).toEqual(
      t.own.map((i) => ({
        ...i,
        id: expect.any(Number),
        createdAt: expect.any(String),
        fridgeRev: expect.any(Number),
        addedBy: t.ids.annToBob,
      })),
    );
    const seen = await t.read();
    expect(seen.items.map((i) => i.addedBy)).toEqual([
      t.ids.bobToAnn,
      'me',
      'me',
      'me',
    ]);
    expect(seen.ready).toMatchObject([{ poolG: 700, addedBy: 'me' }]);
    expect(dishes(t, t.ann)).toEqual([
      { ...was, id: expect.any(Number), addedBy: t.bob.id, leftG: 700 },
    ]);
    expect(linkOf(t, t.recipeId)).toBe(moved[2]!.id);
    expect(linkOf(t, annsRecipe.id)).toBe(t.anns.id);
    // Bob's other devices are told of everything.
    const sent = await t.bob.sync(since);
    expect(sent.fridgeItems!.every((i) => i.deletedAt !== null)).toBe(true);
    expect(sent.fridgeItems).toHaveLength(3);
    expect(sent.readyDishes).toMatchObject([
      { discardedAt: expect.any(String) },
    ]);
    expect(sent.recipes!.map((r) => r.id)).toEqual([t.recipeId]);
  });

  it('loses no column of an item', async () => {
    const t = await setup();
    const { id } = await t.add(
      t.bob,
      milk({
        unit: 'pcs',
        pieceG: 55,
        per100: { kcal: 60, proteinG: 3, fatG: 2, carbsG: 5 },
        source: 'food',
        foodId: 'usda:171265',
        barcode: '4006381333931',
      }),
    );
    const row = (where: string, param: number) =>
      t.db
        .prepare(`SELECT ${COLS} FROM fridge_items WHERE ${where}`)
        .get(param) as Record<string, unknown>;
    const was = row('id = ?', id);
    // A new column must get a value above, or the comparison below proves nothing for it.
    expect(Object.keys(was).filter((c) => was[c] === null)).toEqual([]);
    expect(await move(t, randomUUID())).toEqual(answer(1, 0));
    expect(row('user_id = ?', t.ann.id)).toEqual(was);
  });

  it('keeps the order items were added in', async () => {
    const t = await setup();
    const late = await t.add(t.bob, milk({ name: 'Late' }));
    await t.add(t.bob, milk({ name: 'Early' }));
    t.db
      .prepare(
        'UPDATE fridge_items SET created_at = created_at + 60000 WHERE id = ?',
      )
      .run(late.id);
    await move(t, randomUUID());
    expect((await items(t.ann)).map((i) => i.name)).toEqual(['Early', 'Late']);
  });

  it('leaves dishes that are eaten up or older than 30 days', async () => {
    const t = await setup();
    const { id } = await t.recipe(t.bob);
    const eaten = await t.keep(t.bob, id);
    const old = await t.keep(t.bob, id);
    t.db
      .prepare('UPDATE ready_dishes SET initial_g = 0.8 WHERE id = ?')
      .run(eaten.id);
    // 0.8 − (0.7 + 0.1) is a bit over zero in floats.
    for (const g of [0.7, 0.1]) await eat(t.bob, eaten, g);
    t.db
      .prepare('UPDATE ready_dishes SET cooked_at = ? WHERE id = ?')
      .run(Date.now() - 31 * DAY, old.id);
    expect(await move(t, randomUUID())).toEqual(answer(0, 0));
    expect(dishes(t, t.ann)).toEqual([]);
    expect(dishes(t, t.bob).map((d) => d.id)).toEqual([eaten.id, old.id]);
  });

  it('all or nothing: the limit of either fridge, a failure (AC-C.11)', async () => {
    const t = await filled();
    fill(t, t.ann.id, FRIDGE_ITEMS_LIMIT - 3);
    let before = t.dump();
    const id = randomUUID();
    expect(await move(t, id)).toMatchObject(FULL);
    expect(t.dump()).toEqual(before);
    await t.ann.call('DELETE', `/fridge/items/${t.anns.id}`);

    // The last write of each: a failure there takes everything back.
    const failing = async (act: () => Promise<Moved>) => {
      t.db.exec(
        `CREATE TRIGGER fail BEFORE UPDATE OF rev ON recipes BEGIN SELECT RAISE(ABORT, 'x'); END`,
      );
      const before = t.dump();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      expect((await act()).status).toBe(500);
      expect(t.dump()).toEqual(before);
      t.db.exec('DROP TRIGGER fail');
    };
    await failing(() => move(t, id));
    expect(await move(t, id)).toEqual(answer(3, 1));

    fill(t, t.bob.id, FRIDGE_ITEMS_LIMIT - 2);
    before = t.dump();
    expect(await undo(t, id)).toMatchObject(FULL);
    expect(t.dump()).toEqual(before);
    t.db
      .prepare(
        "DELETE FROM fridge_items WHERE id = (SELECT MAX(id) FROM fridge_items WHERE user_id = ? AND name = 'x')",
      )
      .run(t.bob.id);
    await failing(() => undo(t, id));
    expect(await undo(t, id)).toEqual(answer(3, 1));
  });

  it('undo brings back what is there now, and only that', async () => {
    const t = await filled();
    // One of Bob's was put there by Carl: it stays Carl's.
    t.db
      .prepare('UPDATE fridge_items SET added_by = ? WHERE id = ?')
      .run(t.carl.id, t.own[0]!.id);
    const id = randomUUID();
    await move(t, id);
    const [, first, second, eggs] = await items(t.ann);
    const [dish] = dishes(t, t.ann);
    await t.ann.call('PUT', `/fridge/items/${first!.id}`, {
      name: 'Milk 1%',
      qty: 3,
      unit: 'pcs',
      pieceG: 900,
      source: 'manual',
    });
    await t.ann.call('DELETE', `/fridge/items/${second!.id}`);
    await eat(t.ann, { ...t.dish, id: dish!.id }, 150);
    await eat(t.bob, { ...t.dish, id: dish!.id }, 50);

    expect(await undo(t, id)).toEqual(answer(2, 1));
    expect(await items(t.bob)).toMatchObject([
      {
        id: t.own[0]!.id,
        name: 'Milk 1%',
        qty: 3,
        unit: 'pcs',
        pieceG: 900,
        per100: null,
        barcode: null,
        createdAt: t.own[0]!.createdAt,
        addedBy: null,
      },
      { id: t.own[2]!.id, name: 'Eggs', qty: 0, addedBy: 'me' },
    ]);
    // Portions of the old dish are counted still: 1200 − 500 and then − 150 − 50.
    expect(dishes(t, t.bob)).toMatchObject([{ id: t.dish.id, leftG: 500 }]);
    expect(await items(t.ann)).toEqual([t.anns]);
    expect(dishes(t, t.ann)).toEqual([]);
    expect(linkOf(t, t.recipeId)).toBe(t.own[2]!.id);
    expect(eggs!.id).not.toBe(t.own[2]!.id);
  });

  it('undo leaves a dish the owner discarded or ate up', async () => {
    const t = await setup();
    const { id: recipeId } = await t.recipe(t.bob);
    await t.keep(t.bob, recipeId);
    const second = await t.keep(t.bob, recipeId);
    const id = randomUUID();
    expect(await move(t, id)).toEqual(answer(0, 2));
    const [a, b] = dishes(t, t.ann);
    await t.ann.call('PATCH', `/ready-dishes/${a!.id}`, { discarded: true });
    await eat(t.ann, { ...second, id: b!.id }, 1200);
    expect(await undo(t, id)).toEqual(answer(0, 0));
    expect(dishes(t, t.bob)).toEqual([]);
  });

  it('undo skips what was brought back by hand before it', async () => {
    const t = await filled();
    const id = randomUUID();
    await move(t, id);
    await t.bob.call('POST', `/fridge/items/${t.own[0]!.id}/restore`);
    await t.bob.call('POST', `/fridge/items/${t.own[0]!.id}/add`, { qty: 5 });
    await t.bob.call('PATCH', `/ready-dishes/${t.dish.id}`, {
      discarded: false,
    });
    await t.bob.call('PATCH', `/ready-dishes/${t.dish.id}`, { leftG: 10 });
    expect(await undo(t, id)).toEqual(answer(2, 0));
    expect((await items(t.bob)).map((i) => i.qty)).toEqual([1005, 200, 0]);
    expect(dishes(t, t.bob)).toMatchObject([{ leftG: 10 }]);
    expect(await items(t.ann)).toHaveLength(2);
    expect(dishes(t, t.ann)).toMatchObject([{ leftG: 700 }]);
  });

  it('repeats change nothing, also after the owner restored something', async () => {
    const t = await filled();
    const id = randomUUID();
    await move(t, id);
    let before = t.dump();
    expect(await move(t, id)).toEqual(answer(3, 1));
    expect(t.dump()).toEqual(before);

    // Removed before the undo, so it did not come back; restored after it.
    const [, first, second] = await items(t.ann);
    await t.ann.call('DELETE', `/fridge/items/${first!.id}`);
    expect(await undo(t, id)).toEqual(answer(2, 1));
    for (const i of [first!, second!])
      await t.ann.call('POST', `/fridge/items/${i.id}/restore`);
    before = t.dump();
    expect(await undo(t, id)).toEqual(answer(0, 0));
    expect(await move(t, id)).toEqual(answer(3, 1));
    expect(t.dump()).toEqual(before);
  });

  it('is 404 without the access and through another person; nothing changes (E-4)', async () => {
    const t = await filled();
    const id = randomUUID();
    const refused = async (who: T['ann'], q: string, clientId = id) => {
      const before = t.dump();
      for (const act of [move, undo]) {
        const res = await act(t, clientId, q, who);
        expect([res.status, res.body]).toEqual(NOT_FOUND);
      }
      expect(t.dump()).toEqual(before);
    };
    t.share(false);
    await refused(t.bob, t.q);
    t.share(true);
    // A `clientId` never sent, or of another action.
    expect((await undo(t, id)).status).toBe(404);
    const other = randomUUID();
    await t.bob.call('POST', '/fridge/items', {
      items: [milk()],
      clientId: other,
    });
    await refused(t.bob, t.q, other);
    expect((await move(t, id, '')).status).toBe(400);

    await move(t, id);
    for (const person of [t.ids.eveToAnn, t.ids.bobToAnn, 9999])
      await refused(t.eve, `?person=${person}`);
    // Eve opens hers to Bob: the transfer was not there.
    t.db
      .prepare(
        'UPDATE people SET share_fridge = 1 WHERE user_id = ? AND person_id = ?',
      )
      .run(t.eve.id, t.bob.id);
    const toEve = t.db
      .prepare('SELECT id FROM people WHERE user_id = ? AND person_id = ?')
      .pluck()
      .get(t.bob.id, t.eve.id) as number;
    await refused(t.bob, `?person=${toEve}`);
    t.share(false);
    await refused(t.bob, t.q);
  });

  it('a portion from before does not change what is left of the new dish', async () => {
    const t = await filled();
    const id = randomUUID();
    await move(t, id);
    await editPortion(t, t.meal, t.dish, 100);
    expect(dishes(t, t.ann)).toMatchObject([{ leftG: 700 }]);
    await t.bob.call('DELETE', `/meals/${t.meal.id}`);
    expect(dishes(t, t.ann)).toMatchObject([{ leftG: 700 }]);
    await undo(t, id);
    expect(dishes(t, t.bob)).toMatchObject([{ leftG: 700 }]);
  });

  it('after the access ended and began again there is nothing to undo', async () => {
    const t = await filled();
    const id = randomUUID();
    await move(t, id);
    for (const shareFridge of [false, true])
      await t.ann.call('PATCH', `/people/${t.ids.annToBob}`, { shareFridge });
    const before = [
      await items(t.ann),
      await items(t.bob),
      dishes(t, t.ann),
      dishes(t, t.bob),
    ];
    // The copies of the access that ended: the items with something left, and the dish.
    expect(before.map((x) => x.length)).toEqual([4, 2, 1, 1]);
    expect(await undo(t, id)).toEqual(answer(0, 0));
    expect([
      await items(t.ann),
      await items(t.bob),
      dishes(t, t.ann),
      dishes(t, t.bob),
    ]).toEqual(before);
  });
});

/** A new column goes to the shared list, or here if a copy must not take it as it is. */
it.each([
  [
    'fridge_items',
    COLS,
    'id, user_id, added_by, created_at, deleted_at, rev, fridge_rev',
  ],
  [
    'ready_dishes',
    DISH_COLS,
    'id, user_id, added_by, recipe_id, initial_g, adjust_g, discarded_at, rev',
  ],
])(
  'every column of %s is copied or left out on purpose',
  (table, cols, out) => {
    const { db } = testApp();
    const all = db
      .prepare('SELECT name FROM pragma_table_info(?)')
      .pluck()
      .all(table);
    expect(all.sort()).toEqual(`${cols}, ${out}`.split(', ').sort());
  },
);
