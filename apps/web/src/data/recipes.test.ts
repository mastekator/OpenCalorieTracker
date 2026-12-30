import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDB } from 'idb';
import type { Meal, Recipe, RecipeInput, SyncResponse } from '@oct/shared';
import { PILAF, SALAD, SHAKE } from '../features/kitchen/fixtures';
import {
  byLastLogged,
  deleteRecipe,
  findHistoryDishes,
  frequentHistoryDishes,
  saveRecipe,
} from './DataContext';
import { dbName, openUserDb, type Db } from './db';
import { pull } from './sync';
import { photoIds } from './thumbs';
import { clearLocal } from './user';

const page = (p: Partial<SyncResponse>): SyncResponse => ({
  rev: 1,
  more: false,
  meals: [],
  deletedMealClientIds: [],
  ...p,
});

let db: Db | undefined;
afterEach(async () => {
  vi.unstubAllGlobals();
  db?.close();
  db = undefined;
  await clearLocal(7);
});

describe('recipes in the local copy (ADR-0023 §4)', () => {
  it('a pull stores recipes and drops tombstoned ones', async () => {
    db = await openUserDb(7);
    const pages = [
      page({ rev: 1, recipes: [PILAF, SALAD] }),
      page({
        rev: 2,
        recipes: [{ ...SALAD, name: 'Salad' }],
        deletedRecipeIds: [PILAF.id],
      }),
    ];
    vi.stubGlobal('fetch', async () => Response.json(pages.shift()));
    await pull(db);
    expect(await db.getAllKeys('recipes')).toEqual([1, 2]);
    await pull(db);
    expect(await db.getAll('recipes')).toEqual([{ ...SALAD, name: 'Salad' }]);
  });

  it('upgrading from version 2 keeps meals and weighings', async () => {
    const old = await openDB(dbName(7), 2, {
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
      },
    });
    await old.put('meals', { clientId: 'a', localDate: '2026-11-19' });
    await old.put('weighings', { date: '2026-11-19', weightKg: 80 });
    old.close();
    db = await openUserDb(7);
    expect(await db.getAllKeys('meals')).toEqual(['a']);
    expect(await db.getAllKeys('weighings')).toEqual(['2026-11-19']);
    expect(await db.getAll('recipes')).toEqual([]);
  });
});

describe('deleteRecipe', () => {
  const answer = (status: number) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        status === 204
          ? new Response(null, { status })
          : Response.json(
              { error: { code: status === 404 ? 'not_found' : 'internal' } },
              { status },
            ),
      ),
    );

  it('sends DELETE and drops the recipe from the copy', async () => {
    db = await openUserDb(7);
    await db.put('recipes', PILAF);
    answer(204);
    await deleteRecipe(db, PILAF.id);
    expect(vi.mocked(fetch).mock.calls[0]).toMatchObject([
      '/api/recipes/1',
      { method: 'DELETE' },
    ]);
    expect(await db.get('recipes', PILAF.id)).toBeUndefined();
  });

  it('404: already gone elsewhere, dropped here too', async () => {
    db = await openUserDb(7);
    await db.put('recipes', PILAF);
    answer(404);
    await deleteRecipe(db, PILAF.id);
    expect(await db.get('recipes', PILAF.id)).toBeUndefined();
  });

  it('any other failure keeps the copy and throws', async () => {
    db = await openUserDb(7);
    await db.put('recipes', PILAF);
    answer(500);
    await expect(deleteRecipe(db, PILAF.id)).rejects.toThrow();
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
    await expect(deleteRecipe(db, PILAF.id)).rejects.toThrow();
    expect(await db.get('recipes', PILAF.id)).toEqual(PILAF);
  });
});

describe('saveRecipe', () => {
  const input: RecipeInput = {
    name: SALAD.name,
    cookedG: null,
    servings: null,
    note: null,
    photoId: null,
    ingredients: SALAD.ingredients,
    steps: [],
    per100: null,
    servingG: null,
  };

  it('POST for a new one, PUT for a saved one; the answer goes into the copy', async () => {
    db = await openUserDb(7);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ ...SALAD, id: 9 }, { status: 201 })),
    );
    await saveRecipe(db, input);
    expect(vi.mocked(fetch).mock.calls[0]).toMatchObject([
      '/api/recipes',
      { method: 'POST' },
    ]);
    expect(await db.get('recipes', 9)).toEqual({ ...SALAD, id: 9 });
    await saveRecipe(db, input, { id: 9, updatedAt: SALAD.updatedAt });
    expect(vi.mocked(fetch).mock.calls[1]).toMatchObject([
      '/api/recipes/9',
      { method: 'PUT' },
    ]);
    // The version the edit started from goes with the PUT.
    expect(
      JSON.parse(vi.mocked(fetch).mock.calls[1]![1]!.body as string),
    ).toEqual({ ...input, updatedAt: SALAD.updatedAt });
  });

  it('409 recipe_changed pulls the newer version and throws', async () => {
    db = await openUserDb(7);
    await db.put('recipes', SALAD);
    const fresh = { ...SALAD, note: 'From another device' };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.startsWith('/api/sync')
          ? Response.json(page({ recipes: [fresh] }))
          : Response.json(
              { error: { code: 'recipe_changed' } },
              { status: 409 },
            ),
      ),
    );
    await expect(saveRecipe(db, input, SALAD)).rejects.toMatchObject({
      code: 'recipe_changed',
    });
    expect(await db.get('recipes', SALAD.id)).toEqual(fresh);
  });

  it('a 4xx / 5xx throws and writes nothing', async () => {
    db = await openUserDb(7);
    await db.put('recipes', SALAD);
    for (const status of [400, 500]) {
      vi.stubGlobal('fetch', async () =>
        Response.json({ error: { code: 'internal' } }, { status }),
      );
      await expect(
        saveRecipe(db, { ...input, name: 'Changed' }, SALAD),
      ).rejects.toThrow();
    }
    expect(await db.getAll('recipes')).toEqual([SALAD]);
  });
});

it('findHistoryDishes: by part of the name, the latest per name, no 0 g', async () => {
  db = await openUserDb(7);
  const meal = (clientId: string, eatenAt: string, items: object[]) =>
    ({ clientId, eatenAt, localDate: eatenAt.slice(0, 10), items }) as Meal;
  const dish = (name: string, grams: number, kcal: number) => ({
    name,
    grams,
    kcal,
    proteinG: 1,
    fatG: 1,
    carbsG: 1,
  });
  await db.put(
    'meals',
    meal('a', '2026-11-01T12:00:00.000Z', [
      dish('Carrots', 100, 35),
      dish('Rice', 200, 260),
    ]),
  );
  await db.put(
    'meals',
    meal('b', '2026-11-03T12:00:00.000Z', [
      dish('carrots', 150, 50),
      dish('Korean carrot salad', 0, 0),
    ]),
  );
  const found = await findHistoryDishes(db, ' CARROT');
  expect(found).toEqual([
    { ...dish('carrots', 150, 50), eatenAt: '2026-11-03T12:00:00.000Z' },
  ]);
  expect(await findHistoryDishes(db, '')).toEqual([]);
});

it('byLastLogged: recently logged first, then never logged by last edit', () => {
  const r = (id: number, lastLoggedAt: string | null, updatedAt: string) =>
    ({ id, lastLoggedAt, updatedAt }) as Recipe;
  const list = [
    r(1, null, '2026-11-01T00:00:00Z'),
    r(2, '2026-11-10T00:00:00Z', '2026-11-01T00:00:00Z'),
    r(3, null, '2026-11-05T00:00:00Z'),
    r(4, '2026-11-18T00:00:00Z', '2026-11-01T00:00:00Z'),
  ];
  expect(list.sort(byLastLogged).map((x) => x.id)).toEqual([4, 2, 3, 1]);
});

it('photoIds: meal, recipe and step photos', () => {
  expect(photoIds([], [PILAF, SALAD])).toEqual(['pilaf.jpg', 'spaghetti.jpg']);
  expect(
    photoIds([], [], [{ photoId: 'beer.jpg' }, { photoId: null }] as never),
  ).toEqual(['beer.jpg']);
  const shot = { photo: { id: 'shot', full: true } };
  expect(
    photoIds([], [], [], [shot, shot, { photo: null }, {}] as never),
  ).toEqual(['shot']);
});

it('findHistoryDishes: a saved database dish comes back with its foodId, ё = е', async () => {
  db = await openUserDb(7);
  await db.put('meals', {
    clientId: 'f',
    eatenAt: '2026-11-03T12:00:00.000Z',
    localDate: '2026-11-03',
    items: [
      {
        name: 'Творог 5%',
        grams: 150,
        kcal: 182,
        proteinG: 25,
        fatG: 8,
        carbsG: 3,
        source: 'food',
        foodId: 'usda:1',
      },
      {
        name: 'Ёжики',
        grams: 100,
        kcal: 200,
        proteinG: 1,
        fatG: 1,
        carbsG: 1,
        source: 'manual',
      },
    ],
  } as Meal);
  expect((await findHistoryDishes(db, 'творог'))[0]!.foodId).toBe('usda:1');
  expect((await findHistoryDishes(db, 'ежик'))[0]!.foodId).toBeUndefined();
});

it('findHistoryDishes: a drink recipe’s serving logged as a meal stays out of «Earlier» (ADR-0046 §5)', async () => {
  db = await openUserDb(7);
  await db.put('recipes', { ...SHAKE, isDrink: true });
  await db.put('recipes', PILAF);
  const portion = (name: string, recipeId: number) => ({
    name,
    grams: 350,
    kcal: 300,
    proteinG: 1,
    fatG: 1,
    carbsG: 1,
    source: 'recipe',
    recipeId,
  });
  await db.put('meals', {
    clientId: 'a',
    eatenAt: '2026-11-01T12:00:00.000Z',
    localDate: '2026-11-01',
    items: [portion('Protein shake', 4), portion('Homemade pilaf', 1)],
  } as unknown as Meal);
  expect((await findHistoryDishes(db, 'o')).map((d) => d.name)).toEqual([
    'Homemade pilaf',
  ]);
});

it('frequentHistoryDishes: most eaten first with the latest values, only since the window, counted per meal, no drink servings', async () => {
  db = await openUserDb(7);
  await db.put('recipes', { ...SHAKE, isDrink: true });
  const dish = (name: string, grams: number, extra: object = {}) => ({
    name,
    grams,
    kcal: grams,
    proteinG: 1,
    fatG: 1,
    carbsG: 1,
    ...extra,
  });
  const meals: [string, string, object[]][] = [
    ['old', '2026-09-01T12:00:00.000Z', [dish('Toast', 50), dish('Toast', 50)]],
    ['a', '2026-11-01T12:00:00.000Z', [dish('Rice', 200), dish('Soup', 300)]],
    ['b', '2026-11-02T12:00:00.000Z', [dish('rice', 150), dish('Toast', 60)]],
    [
      'c',
      '2026-11-03T12:00:00.000Z',
      [dish('Protein shake', 350, { source: 'recipe', recipeId: 4 })],
    ],
  ];
  for (const [clientId, eatenAt, items] of meals)
    await db.put('meals', {
      clientId,
      eatenAt,
      mealType: clientId === 'b' ? 'dinner' : 'lunch',
      localDate: eatenAt.slice(0, 10),
      items,
    } as Meal);
  const found = await frequentHistoryDishes(db, '2026-10-01T00:00:00.000Z');
  expect(found.map((d) => [d.name, d.grams, d.times, d.byMeal])).toEqual([
    ['rice', 150, 2, { dinner: 1, lunch: 1 }],
    ['Toast', 60, 1, { dinner: 1 }],
    ['Soup', 300, 1, { lunch: 1 }],
  ]);
});

it('OCT-1495: an old AI fiber estimate from the history stays an estimate, one from the label exact', async () => {
  db = await openUserDb(7);
  const dish = (name: string, micros: object) => ({
    name,
    grams: 100,
    kcal: 100,
    proteinG: 1,
    fatG: 1,
    carbsG: 1,
    source: 'ai',
    micros,
  });
  const label = { fiberG: 3, label: ['fiberG'] };
  await db.put('meals', {
    clientId: 'a',
    eatenAt: '2026-11-01T12:00:00.000Z',
    mealType: 'lunch',
    localDate: '2026-11-01',
    items: [dish('Oat soup', { fiberG: 3 }), dish('Oat bar', label)],
  } as unknown as Meal);
  const expected = [{ fiberG: 3, photo: {} }, label];
  expect((await findHistoryDishes(db, 'oat')).map((d) => d.micros)).toEqual(
    expected,
  );
  expect(
    (await frequentHistoryDishes(db, '2026-10-01T00:00:00.000Z')).map(
      (d) => d.micros,
    ),
  ).toEqual(expected);
});

it('a dish with parts: once in frequentHistoryDishes, its parts in findHistoryDishes (ADR-0084 §9)', async () => {
  db = await openUserDb(7);
  const part = (name: string, grams: number, id: string) => ({
    name,
    grams,
    kcal: grams,
    proteinG: 1,
    fatG: 1,
    carbsG: 1,
    source: 'manual',
    partOf: { id, name: 'Siomay', illustration: 'plate' },
  });
  for (const [clientId, day] of [
    ['a', '01'],
    ['b', '02'],
  ] as const)
    await db.put('meals', {
      clientId,
      eatenAt: `2026-11-${day}T12:00:00.000Z`,
      mealType: 'lunch',
      localDate: `2026-11-${day}`,
      items: [part('Tofu', 100, clientId), part('Sauce', 30, clientId)],
    } as unknown as Meal);
  const found = await frequentHistoryDishes(db, '2026-10-01T00:00:00.000Z');
  expect(found).toHaveLength(1);
  expect(found[0]).toMatchObject({
    name: 'Siomay',
    grams: 130,
    kcal: 130,
    times: 2,
    parts: [{ name: 'Tofu' }, { name: 'Sauce' }],
  });
  expect((await findHistoryDishes(db, 'tofu')).map((d) => d.name)).toEqual([
    'Tofu',
  ]);
  expect(await findHistoryDishes(db, 'siomay')).toEqual([]);
});
