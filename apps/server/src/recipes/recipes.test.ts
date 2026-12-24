import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import {
  SYNC_PAGE_SIZE,
  per100,
  type Cook,
  type FridgeItem,
  type FridgeItemInput,
  readyLeftG,
  type Meal,
  type MealInput,
  type ReadyDish,
  type Recipe,
  type RecipeInput,
  type SyncResponse,
} from '@oct/shared';
import { ensureAdmin } from '../auth/admin.js';
import { hashPassword } from '../auth/password.js';
import { fridgeStore } from '../fridge/routes.js';
import { photoPath } from '../photos/store.js';
import { setCookie, testApp } from '../test/app.js';
import { readyRows, toDish, touchReady } from './ready.js';

const PASSWORD = 'Correct-horse-battery-9';
const dirs: string[] = [];

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true })));
});

async function setup() {
  const dataDir = await mkdtemp(join(tmpdir(), 'oct-recipes-'));
  dirs.push(dataDir);
  const t = testApp({ DATA_DIR: dataDir });
  await ensureAdmin(t.config, t.db);
  const signIn = async (email: string) => {
    const res = await t.app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: PASSWORD }),
    });
    expect(res.status).toBe(200);
    return setCookie(res, 'oct_session')!.split(';')[0]!;
  };
  const cookie = await signIn('admin@example.com');
  const call = async (
    method: string,
    path: string,
    body?: unknown,
    c = cookie,
  ) => {
    const res = await t.app.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie: c },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return {
      status: res.status,
      body: res.status === 204 ? null : await res.json(),
    };
  };
  /** PUT from the stored version, as an up-to-date client does. */
  const put = (id: number | string, body: RecipeInput, c = cookie) => {
    const at = t.db
      .prepare('SELECT updated_at FROM recipes WHERE id = ?')
      .pluck()
      .get(Number(id)) as number | undefined;
    const updatedAt = new Date(at ?? 0).toISOString();
    return call('PUT', `/recipes/${id}`, { ...body, updatedAt }, c);
  };
  const upload = async (c = cookie) => {
    const img = await sharp({
      create: { width: 64, height: 48, channels: 3, background: '#a52' },
    })
      .jpeg()
      .toBuffer();
    const res = await t.app.request('/api/photos', {
      method: 'POST',
      headers: { 'content-type': 'image/jpeg', cookie: c },
      body: new Uint8Array(img),
    });
    return ((await res.json()) as { photoId: string }).photoId;
  };
  const addUser = async (email: string) => {
    const id = t.db
      .prepare(
        "INSERT INTO users (email, role, webauthn_user_id, created_at) VALUES (?, 'user', randomblob(16), 0) RETURNING id",
      )
      .pluck()
      .get(email) as number;
    t.db
      .prepare(
        'INSERT INTO passwords (user_id, hash, updated_at) VALUES (?, ?, 0)',
      )
      .run(id, await hashPassword(PASSWORD));
    return { id, cookie: await signIn(email) };
  };
  const adminId = t.db
    .prepare("SELECT id FROM users WHERE email = 'admin@example.com'")
    .pluck()
    .get() as number;
  const files = (photoId: string, userId = adminId) =>
    (['full', 'preview'] as const).map((s) =>
      existsSync(photoPath(dataDir, userId, photoId, s)!),
    );
  const sync = async (since: number, c = cookie) =>
    (await call('GET', `/sync?since=${since}`, undefined, c))
      .body as SyncResponse;
  const count = (table: string) =>
    t.db.prepare(`SELECT COUNT(*) FROM ${table}`).pluck().get();
  return {
    ...t,
    cookie,
    call,
    put,
    upload,
    addUser,
    adminId,
    files,
    sync,
    count,
  };
}

const input = (patch: Partial<RecipeInput> = {}): RecipeInput => ({
  name: '  Плов домашний ',
  cookedG: 2100,
  servings: 6,
  note: null,
  photoId: null,
  ingredients: [
    {
      name: 'Рис',
      grams: 500,
      kcal: 1750,
      proteinG: 35,
      fatG: 5,
      carbsG: 390,
      source: 'manual',
    },
    {
      name: 'Соль',
      grams: 0,
      kcal: 0,
      proteinG: 0,
      fatG: 0,
      carbsG: 0,
      source: 'manual',
    },
  ],
  steps: [{ text: 'Промыть рис', photoId: null }],
  per100: null,
  servingG: null,
  ...patch,
});
/** A recipe without ingredients (ADR-0035). */
const typedInput = (patch: Partial<RecipeInput> = {}) =>
  input({
    name: 'Мой чизкейк',
    cookedG: null,
    servings: null,
    ingredients: [],
    per100: { kcal: 321, proteinG: 6, fatG: 22, carbsG: 25 },
    servingG: 120,
    ...patch,
  });
/** The five per-100-g columns of a recipe as stored. */
const per100Row = (t: { db: import('better-sqlite3').Database }, id: number) =>
  t.db
    .prepare(
      'SELECT per100_kcal, per100_protein_g, per100_fat_g, per100_carbs_g, serving_g FROM recipes WHERE id = ?',
    )
    .get(id);

describe('recipes', () => {
  it('creates, replaces and deletes a recipe', async () => {
    const t = await setup();
    const created = await t.call('POST', '/recipes', input());
    expect(created.status).toBe(201);
    const recipe = created.body as Recipe;
    expect(recipe).toMatchObject({
      name: 'Плов домашний',
      cookedG: 2100,
      servings: 6,
      note: null,
      photoId: null,
      lastLoggedAt: null,
      steps: [{ text: 'Промыть рис', photoId: null }],
    });
    expect(recipe.ingredients.map((i) => i.name)).toEqual(['Рис', 'Соль']);
    expect(t.db.prepare('SELECT name_key FROM recipes').pluck().get()).toBe(
      'плов домашний',
    );

    const put = await t.put(
      recipe.id,
      input({
        name: 'Плов',
        cookedG: null,
        servings: null,
        note: 'С зирой',
        ingredients: [input().ingredients[0]!],
        steps: [],
      }),
    );
    expect(put.status).toBe(200);
    expect(put.body).toMatchObject({
      id: recipe.id,
      name: 'Плов',
      cookedG: null,
      servings: null,
      note: 'С зирой',
      steps: [],
    });
    expect((put.body as Recipe).ingredients).toHaveLength(1);
    expect([t.count('recipe_ingredients'), t.count('recipe_steps')]).toEqual([
      1, 0,
    ]);

    expect((await t.call('DELETE', `/recipes/${recipe.id}`)).status).toBe(204);
    expect((await t.call('DELETE', `/recipes/${recipe.id}`)).status).toBe(204);
    expect([t.count('recipes'), t.count('recipe_ingredients')]).toEqual([0, 0]);
    expect(t.count('recipe_tombstones')).toBe(1);
    expect((await t.put(recipe.id, input())).status).toBe(404);
  });

  it('stores the ingredient unit, g when omitted (ADR-0038 §1)', async () => {
    const t = await setup();
    const [rice, salt] = input().ingredients;
    const milk = { ...rice!, name: 'Молоко', grams: 300, unit: 'ml' as const };
    const created = await t.call(
      'POST',
      '/recipes',
      input({ ingredients: [rice!, milk, salt!] }),
    );
    expect(created.status).toBe(201);
    const units = (r: unknown) => (r as Recipe).ingredients.map((i) => i.unit);
    expect(units(created.body)).toEqual(['g', 'ml', 'g']);
    const sync = await t.call('GET', '/sync?since=0');
    expect(units((sync.body as { recipes: Recipe[] }).recipes[0])).toEqual([
      'g',
      'ml',
      'g',
    ]);
    const bad = input({ ingredients: [{ ...milk, unit: 'l' as 'ml' }] });
    expect((await t.call('POST', '/recipes', bad)).status).toBe(400);
  });

  it('saves, reads and syncs a food ingredient with its foodId (ADR-0042 §5)', async () => {
    const [rice] = input().ingredients;
    const t = await setup();
    const food = { ...rice!, source: 'food' as const, foodId: 'usda:171688' };
    const bad = input({ ingredients: [{ ...rice!, foodId: 'usda:171688' }] });
    expect((await t.call('POST', '/recipes', bad)).status).toBe(400);
    const created = await t.call(
      'POST',
      '/recipes',
      input({ ingredients: [food, rice!] }),
    );
    expect(created.status).toBe(201);
    const ids = (r: unknown) => (r as Recipe).ingredients.map((i) => i.foodId);
    expect(ids(created.body)).toEqual(['usda:171688', null]);
    const sync = await t.call('GET', '/sync?since=0');
    expect(ids((sync.body as { recipes: Recipe[] }).recipes[0])).toEqual([
      'usda:171688',
      null,
    ]);
    expect(
      t.db
        .prepare(
          "SELECT amount_mode, amount_value FROM product_prefs WHERE code = 'usda:171688'",
        )
        .get(),
    ).toEqual({ amount_mode: 'weight', amount_value: rice!.grams });
  });

  it("saves, reads and syncs an ingredient's micros, an empty object as none (ADR-0053 §3)", async () => {
    const [rice] = input().ingredients;
    const t = await setup();
    const micros = { fiberG: 1.5, ironMg: 0.8 };
    const created = await t.call(
      'POST',
      '/recipes',
      input({
        ingredients: [{ ...rice!, micros }, { ...rice!, micros: {} }, rice!],
      }),
    );
    expect(created.status).toBe(201);
    const got = (r: unknown) => (r as Recipe).ingredients.map((i) => i.micros);
    expect(got(created.body)).toEqual([micros, undefined, undefined]);
    const sync = await t.call('GET', '/sync?since=0');
    expect(got((sync.body as { recipes: Recipe[] }).recipes[0])).toEqual([
      micros,
      undefined,
      undefined,
    ]);
    const bad = input({
      ingredients: [{ ...rice!, micros: { fiberG: -1 } }],
    });
    expect((await t.call('POST', '/recipes', bad)).status).toBe(400);
  });

  it('saves, reads and syncs a barcode ingredient (ADR-0040 §2)', async () => {
    const t = await setup();
    const [rice, salt] = input().ingredients;
    const created = await t.call(
      'POST',
      '/recipes',
      input({ ingredients: [{ ...rice!, source: 'barcode' }, salt!] }),
    );
    expect(created.status).toBe(201);
    const sources = (r: unknown) =>
      (r as Recipe).ingredients.map((i) => i.source);
    expect(sources(created.body)).toEqual(['barcode', 'manual']);
    expect(sources((await t.sync(0)).recipes![0])).toEqual([
      'barcode',
      'manual',
    ]);
  });

  it("remembers an ingredient's product, pack and edible share on POST and PUT (AC-A4, AC-A5)", async () => {
    const t = await setup();
    const [rice, salt] = input().ingredients;
    const code = '4000000000006';
    const ingredient = {
      ...rice!,
      barcode: code,
      pack: { packG: 900, amount: { mode: 'weight' as const, value: 500 } },
      edible: { key: 'banana', pct: 64 },
    };
    expect(
      (
        await t.call(
          'POST',
          '/recipes',
          input({ ingredients: [ingredient, salt!] }),
        )
      ).status,
    ).toBe(201);
    // A non-multiple-of-5 share (banana 64 %) saves the whole recipe.
    expect(
      ((await t.sync(0)).recipes![0] as Recipe).ingredients.map((i) => i.name),
    ).toEqual([rice!.name, salt!.name]);
    const look = async () =>
      (await t.call('GET', `/barcodes/${code}`)).body as {
        from: string;
        product: { kcal100: number; packG: number; last: unknown };
      };
    expect(await look()).toMatchObject({
      from: 'mine',
      product: {
        kcal100: 350,
        packG: 900,
        last: { mode: 'weight', value: 500 },
      },
    });
    expect(t.db.prepare('SELECT key, pct FROM edible_prefs').all()).toEqual([
      { key: 'banana', pct: 64 },
    ]);
    // Stored nowhere in the recipe.
    expect(
      Object.keys(
        t.db.prepare('SELECT * FROM recipe_ingredients').get() as object,
      ),
    ).not.toContain('barcode');

    const id = t.db.prepare('SELECT id FROM recipes').pluck().get() as number;
    const edited = await t.put(
      id,
      input({
        ingredients: [
          { ...ingredient, pack: { amount: { mode: 'pack', value: 1 } } },
        ],
      }),
    );
    expect(edited.status).toBe(200);
    expect((await look()).product).toMatchObject({
      packG: 900,
      last: { mode: 'pack', value: 1 },
    });

    const noCode = input({
      ingredients: [{ ...rice!, pack: { packG: 900 } }],
    });
    expect((await t.call('POST', '/recipes', noCode)).status).toBe(400);
    const badCode = input({ ingredients: [{ ...rice!, barcode: '123' }] });
    expect((await t.call('POST', '/recipes', badCode)).status).toBe(400);
  });

  it("hides another user's recipe: 404 on PUT, 204 on DELETE without a change", async () => {
    const t = await setup();
    const other = await t.addUser('b@example.com');
    const { id } = (await t.call('POST', '/recipes', input(), other.cookie))
      .body as Recipe;
    const rev = t.db
      .prepare('SELECT sync_rev FROM users WHERE id = ?')
      .pluck()
      .get(t.adminId);
    expect((await t.put(id, input())).status).toBe(404);
    expect((await t.put('abc', input())).status).toBe(404);
    expect((await t.call('DELETE', `/recipes/${id}`)).status).toBe(204);
    expect((await t.call('DELETE', '/recipes/999')).status).toBe(204);
    expect(t.count('recipes')).toBe(1);
    expect(t.count('recipe_tombstones')).toBe(0);
    expect(
      t.db
        .prepare('SELECT sync_rev FROM users WHERE id = ?')
        .pluck()
        .get(t.adminId),
    ).toBe(rev);
  });

  it('validates the limits from shared', async () => {
    const t = await setup();
    const ingredient = input().ingredients[0]!;
    for (const bad of [
      input({ name: ' ' }),
      input({ name: 'x'.repeat(81) }),
      input({ cookedG: 0 }),
      input({ servings: 1.5 }),
      input({ ingredients: [] }),
      input({ ingredients: Array(51).fill(ingredient) }),
      input({ ingredients: [{ ...ingredient, grams: -1 }] }),
      input({ ingredients: [{ ...ingredient, source: 'recipe' as 'ai' }] }),
      input({ steps: Array(31).fill({ text: 'a', photoId: null }) }),
      input({ note: 'x'.repeat(2001) }),
    ]) {
      const res = await t.call('POST', '/recipes', bad);
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ error: { code: 'validation_failed' } });
    }
    expect(t.count('recipes')).toBe(0);
  });

  it('refuses a foreign, missing, taken or repeated photo with 400', async () => {
    const t = await setup();
    const other = await t.addUser('b@example.com');
    const foreign = await t.upload(other.cookie);
    const mine = await t.upload();
    const mealPhoto = await t.upload();
    await t.call('POST', '/meals', {
      clientId: randomUUID(),
      eatenAt: new Date().toISOString(),
      tzOffsetMin: 0,
      localDate: new Date().toISOString().slice(0, 10),
      mealType: 'lunch',
      photoId: mealPhoto,
      items: [input().ingredients[0]],
    });
    const { id } = (await t.call('POST', '/recipes', input({ photoId: mine })))
      .body as Recipe;
    for (const bad of [
      input({ photoId: foreign }),
      input({ photoId: 'A'.repeat(22) }),
      input({ photoId: 'bad id' }),
      input({ photoId: mealPhoto }),
      input({ photoId: mine }),
      input({ steps: [{ text: 'a', photoId: mine }] }),
    ]) {
      const res = await t.call('POST', '/recipes', bad);
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ error: { code: 'validation_failed' } });
    }
    const twice = await t.upload();
    const res = await t.put(
      id,
      input({ photoId: twice, steps: [{ text: 'a', photoId: twice }] }),
    );
    expect(res.body).toEqual({
      error: {
        code: 'validation_failed',
        details: [{ path: ['steps', 0, 'photoId'], code: 'custom' }],
      },
    });
    // Keeping its own photo on PUT is fine.
    expect((await t.put(id, input({ photoId: mine }))).status).toBe(200);
  });

  it('a meal cannot take a recipe photo', async () => {
    const t = await setup();
    const photo = await t.upload();
    await t.call('POST', '/recipes', input({ photoId: photo }));
    const res = await t.call('POST', '/meals', {
      clientId: randomUUID(),
      eatenAt: new Date().toISOString(),
      tzOffsetMin: 0,
      localDate: new Date().toISOString().slice(0, 10),
      mealType: 'lunch',
      photoId: photo,
      items: [input().ingredients[0]],
    });
    expect(res.body).toEqual({ error: { code: 'photo_in_use' } });
  });

  it('deletes replaced photos after PUT, keeps one moved to a step, and all on DELETE', async () => {
    const t = await setup();
    const [hero, step, spare] = [
      await t.upload(),
      await t.upload(),
      await t.upload(),
    ];
    const { id } = (
      await t.call(
        'POST',
        '/recipes',
        input({ photoId: hero, steps: [{ text: 'a', photoId: step }] }),
      )
    ).body as Recipe;
    // The hero photo moves to the step, the step photo is dropped.
    const put = await t.put(
      id,
      input({ photoId: spare, steps: [{ text: 'a', photoId: hero }] }),
    );
    expect(put.body).toMatchObject({
      photoId: spare,
      steps: [{ photoId: hero }],
    });
    expect(t.files(hero)).toEqual([true, true]);
    expect(t.files(step)).toEqual([false, false]);
    expect(t.files(spare)).toEqual([true, true]);
    // And back: from the step to the hero.
    await t.put(
      id,
      input({ photoId: hero, steps: [{ text: 'a', photoId: null }] }),
    );
    expect(t.files(hero)).toEqual([true, true]);
    expect(t.files(spare)).toEqual([false, false]);

    await t.call('DELETE', `/recipes/${id}`);
    expect(t.files(hero)).toEqual([false, false]);
  });

  it('refuses a PUT from an older version with 409, changing nothing', async () => {
    const t = await setup();
    const step = await t.upload();
    const { id, updatedAt } = (await t.call('POST', '/recipes', input()))
      .body as Recipe;
    // Another device adds a step photo.
    await t.put(id, input({ steps: [{ text: 'a', photoId: step }] }));
    const before = t.db.prepare('SELECT * FROM recipes').get();
    const stale = await t.call('PUT', `/recipes/${id}`, {
      ...input({ note: 'Старая правка' }),
      updatedAt,
    });
    expect(stale).toEqual({
      status: 409,
      body: { error: { code: 'recipe_changed' } },
    });
    expect(t.db.prepare('SELECT * FROM recipes').get()).toEqual(before);
    expect(t.files(step)).toEqual([true, true]);
    // No version at all is a validation error.
    expect((await t.call('PUT', `/recipes/${id}`, input())).status).toBe(400);
    // Two saves in a row from the fresh version each move it forward.
    expect((await t.put(id, input())).status).toBe(200);
    expect((await t.put(id, input())).status).toBe(200);
  });

  it("deletes a user's recipes with the user", async () => {
    const t = await setup();
    const other = await t.addUser('b@example.com');
    await t.call('POST', '/recipes', input(), other.cookie);
    await t.call('DELETE', `/recipes/1`, undefined, other.cookie);
    await t.call('POST', '/recipes', input(), other.cookie);
    t.db.prepare('DELETE FROM users WHERE id = ?').run(other.id);
    expect(
      [
        'recipes',
        'recipe_ingredients',
        'recipe_steps',
        'recipe_tombstones',
      ].map(t.count),
    ).toEqual([0, 0, 0, 0]);
  });

  it('marks a drink recipe: false by default, kept when an older client omits it, synced (ADR-0046 §1)', async () => {
    const t = await setup();
    const plain = (await t.call('POST', '/recipes', input())).body as Recipe;
    expect(plain.isDrink).toBe(false);
    const drink = (
      await t.call('POST', '/recipes', input({ name: 'Морс', isDrink: true }))
    ).body as Recipe;
    expect(drink.isDrink).toBe(true);
    expect((await t.put(drink.id, input({ name: 'Морс' }))).body).toMatchObject(
      { isDrink: true },
    );
    expect((await t.sync(0)).recipes?.map((r) => r.isDrink)).toEqual([
      false,
      true,
    ]);
    expect(
      (await t.put(drink.id, input({ name: 'Морс', isDrink: false }))).body,
    ).toMatchObject({ isDrink: false });
  });

  it('syncs created, edited and deleted recipes by rev', async () => {
    const t = await setup();
    const first = await t.sync(0);
    expect(first.recipes).toBeUndefined();
    expect(first.deletedRecipeIds).toBeUndefined();

    const a = (await t.call('POST', '/recipes', input())).body as Recipe;
    const b = (await t.call('POST', '/recipes', input({ name: 'Суп' })))
      .body as Recipe;
    const all = await t.sync(first.rev);
    expect(all.recipes).toEqual([a, b]);

    await t.put(a.id, input({ name: 'Плов 2' }));
    await t.call('DELETE', `/recipes/${b.id}`);
    const next = await t.sync(all.rev);
    expect(next.recipes?.map((r) => r.name)).toEqual(['Плов 2']);
    expect(next.recipes?.[0]?.ingredients).toHaveLength(2);
    expect(next.deletedRecipeIds).toEqual([b.id]);

    const none = await t.sync(next.rev);
    expect([none.recipes, none.deletedRecipeIds]).toEqual([
      undefined,
      undefined,
    ]);
  });

  it('saves a recipe without ingredients, blank macros as 0, and syncs it', async () => {
    const t = await setup();
    const first = await t.sync(0);
    const created = await t.call(
      'POST',
      '/recipes',
      // Blank macros may come as null or be left out (ADR-0035 §2).
      {
        ...typedInput(),
        per100: { kcal: 321, proteinG: null },
        servingG: null,
      },
    );
    expect(created.status).toBe(201);
    const r = created.body as Recipe;
    expect(r).toMatchObject({
      ingredients: [],
      per100: { kcal: 321, proteinG: 0, fatG: 0, carbsG: 0 },
      servingG: null,
    });
    expect((await t.sync(first.rev)).recipes).toEqual([r]);
    expect(
      (await t.call('POST', '/recipes', { ...typedInput(), per100: null }))
        .status,
    ).toBe(400);
  });

  it('PUT switches between ingredients and per 100 g both ways', async () => {
    const t = await setup();
    const { id } = (await t.call('POST', '/recipes', input())).body as Recipe;
    expect(per100Row(t, id)).toEqual({
      per100_kcal: null,
      per100_protein_g: null,
      per100_fat_g: null,
      per100_carbs_g: null,
      serving_g: null,
    });

    const typed = await t.put(id, typedInput());
    expect(typed.status).toBe(200);
    expect(typed.body).toMatchObject({
      ingredients: [],
      cookedG: null,
      servings: null,
      per100: { kcal: 321, proteinG: 6, fatG: 22, carbsG: 25 },
      servingG: 120,
    });
    expect(t.count('recipe_ingredients')).toBe(0);
    const synced = await t.sync(0);
    expect(synced.recipes).toEqual([typed.body]);

    const back = await t.put(id, input());
    expect(back.status).toBe(200);
    expect(back.body).toMatchObject({ per100: null, servingG: null });
    expect((back.body as Recipe).ingredients).toHaveLength(2);
    expect(per100Row(t, id)).toEqual({
      per100_kcal: null,
      per100_protein_g: null,
      per100_fat_g: null,
      per100_carbs_g: null,
      serving_g: null,
    });
  });

  it('is 401 without a session', async () => {
    const t = await setup();
    expect((await t.call('POST', '/recipes', input(), '')).status).toBe(401);
  });
});

describe('portions logged from a recipe (ADR-0023 §5)', () => {
  const portion = (recipeId?: number) => ({
    name: 'Плов',
    grams: 300,
    kcal: 450,
    proteinG: 10,
    fatG: 12,
    carbsG: 70,
    source: 'recipe' as const,
    ...(recipeId === undefined ? {} : { recipeId }),
  });
  const meal = (
    items: MealInput['items'],
    eatenAt = '2026-01-10T12:00:00.000Z',
  ): MealInput => ({
    clientId: randomUUID(),
    eatenAt,
    tzOffsetMin: 0,
    localDate: eatenAt.slice(0, 10),
    mealType: 'lunch',
    items,
  });
  const recipeRow = (t: Awaited<ReturnType<typeof setup>>, id: number) =>
    t.db
      .prepare('SELECT last_logged_at AS at, rev FROM recipes WHERE id = ?')
      .get(id) as { at: number | null; rev: number };

  it('links the dish and moves last_logged_at and rev forward only, once per meal', async () => {
    const t = await setup();
    const { id } = (await t.call('POST', '/recipes', input())).body as Recipe;
    const before = recipeRow(t, id);
    const since = (await t.sync(0)).rev;

    const created = await t.call(
      'POST',
      '/meals',
      meal([portion(id), portion(id)]),
    );
    expect(created.status).toBe(201);
    const saved = created.body as Meal;
    expect(saved.items.map((i) => i.recipeId)).toEqual([id, id]);
    const after = recipeRow(t, id);
    expect(after.at).toBe(Date.parse('2026-01-10T12:00:00.000Z'));
    expect(after.rev).toBe(before.rev + 2); // the meal's rev, then one for the recipe

    const synced = await t.sync(since);
    expect(synced.meals[0]?.items[0]?.recipeId).toBe(id);
    expect(synced.recipes?.[0]?.lastLoggedAt).toBe('2026-01-10T12:00:00.000Z');

    // An earlier meal does not move it back nor touch the rev.
    await t.call(
      'POST',
      '/meals',
      meal([portion(id)], '2026-01-09T12:00:00.000Z'),
    );
    expect(recipeRow(t, id)).toEqual(after);

    // Moving the meal later without new items moves the recipe too.
    const later = '2026-01-11T08:00:00.000Z';
    const patched = await t.call('PATCH', `/meals/${saved.id}`, {
      eatenAt: later,
      tzOffsetMin: 0,
      localDate: '2026-01-11',
    });
    expect(patched.status).toBe(200);
    expect(recipeRow(t, id).at).toBe(Date.parse(later));

    // Replacing items keeps the link.
    const edited = await t.call('PATCH', `/meals/${saved.id}`, {
      items: [portion(id)],
    });
    expect((edited.body as Meal).items[0]?.recipeId).toBe(id);
  });

  it("saves a dish with another user's, a deleted or no recipe without a link", async () => {
    const t = await setup();
    const other = await t.addUser('b@example.com');
    const foreign = (await t.call('POST', '/recipes', input(), other.cookie))
      .body as Recipe;
    const gone = (await t.call('POST', '/recipes', input())).body as Recipe;
    await t.call('DELETE', `/recipes/${gone.id}`);

    const res = await t.call(
      'POST',
      '/meals',
      meal([portion(foreign.id), portion(gone.id), portion()]),
    );
    expect(res.status).toBe(201);
    expect((res.body as Meal).items.map((i) => i.recipeId)).toEqual([
      null,
      null,
      null,
    ]);
    expect(recipeRow(t, foreign.id).at).toBeNull();
  });

  it('keeps a logged dish as is after the recipe is edited or deleted (AC-4.4)', async () => {
    const t = await setup();
    const { id } = (await t.call('POST', '/recipes', input())).body as Recipe;
    const saved = (
      await t.call(
        'POST',
        '/meals',
        meal([{ ...portion(id), micros: { fiberG: 6 } }]),
      )
    ).body as Meal;
    expect(saved.items[0]!.micros).toEqual({ fiberG: 6 });

    const [rice] = input().ingredients;
    await t.put(
      id,
      input({
        name: 'Суп',
        cookedG: 900,
        ingredients: [{ ...rice!, micros: { fiberG: 1 } }],
      }),
    );
    const edited = (await t.call('GET', `/meals/${saved.id}`)).body as Meal;
    expect(edited).toEqual(saved);

    await t.call('DELETE', `/recipes/${id}`);
    const deleted = (await t.call('GET', `/meals/${saved.id}`)).body as Meal;
    expect(deleted).toEqual({
      ...saved,
      items: [{ ...saved.items[0], recipeId: null }],
    });
  });
});

describe('ready dishes (ADR-0047)', () => {
  const portion = (
    grams: number,
    readyDishId?: number,
  ): MealInput['items'][number] => ({
    name: 'Плов домашний',
    grams,
    kcal: 100,
    proteinG: 2,
    fatG: 3,
    carbsG: 15,
    source: 'recipe',
    ...(readyDishId === undefined ? {} : { readyDishId }),
  });
  const meal = (items: MealInput['items']): MealInput => ({
    clientId: randomUUID(),
    eatenAt: '2026-01-10T12:00:00.000Z',
    tzOffsetMin: 0,
    localDate: '2026-01-10',
    mealType: 'lunch',
    items,
  });
  const cook = async (
    t: Awaited<ReturnType<typeof setup>>,
    recipeId: number,
    cookedG = 1800,
  ) => t.call('POST', '/ready-dishes', { recipeId, cookedG });

  it('keeps a snapshot that outlives the recipe', async () => {
    const t = await setup();
    const recipe = (await t.call('POST', '/recipes', input())).body as Recipe;
    const res = await cook(t, recipe.id);
    expect(res.status).toBe(201);
    const dish = res.body as ReadyDish;
    expect(dish).toMatchObject({
      recipeId: recipe.id,
      name: 'Плов домашний',
      per100: per100(recipe),
      servingG: 300, // 1800 g cooked this time over 6 servings
      poolG: 1800,
      discardedAt: null,
    });
    expect(Date.parse(dish.cookedAt)).toBeGreaterThan(0);

    expect((await t.call('DELETE', `/recipes/${recipe.id}`)).status).toBe(204);
    const [kept] = (await t.sync(0)).readyDishes!;
    expect(kept).toEqual({ ...dish, recipeId: null });
  });

  it('keeps micros per 100 g when every ingredient has the key (ADR-0053)', async () => {
    const t = await setup();
    const base = input();
    const recipe = (
      await t.call(
        'POST',
        '/recipes',
        input({
          // 0 g salt holds 0 fiber (OCT-856).
          ingredients: base.ingredients.map((i, n) => ({
            ...i,
            micros: { fiberG: i.grams ? n + 1 : 0 },
          })),
        }),
      )
    ).body as Recipe;
    const dish = (await cook(t, recipe.id)).body as ReadyDish;
    expect(dish.per100.micros!.fiberG).toBeGreaterThan(0);
    expect(dish.per100).toEqual(per100(recipe));
    expect((await t.sync(0)).readyDishes![0]!.per100.micros).toEqual(
      dish.per100.micros,
    );

    const plain = (await t.call('POST', '/recipes', input())).body as Recipe;
    const none = (await cook(t, plain.id)).body as ReadyDish;
    expect(none.per100).not.toHaveProperty('micros');
    // A broken snapshot reads as unknown.
    t.db
      .prepare('UPDATE ready_dishes SET micros_100 = ? WHERE id = ?')
      .run('{"fiberG":-1}', dish.id);
    const broken = (await t.sync(0)).readyDishes!.find(
      (d) => d.id === dish.id,
    )!;
    expect(broken.per100).not.toHaveProperty('micros');
  });

  it('takes the serving weight of a recipe given per 100 g', async () => {
    const t = await setup();
    const recipe = (await t.call('POST', '/recipes', typedInput()))
      .body as Recipe;
    const dish = (await cook(t, recipe.id, 900)).body as ReadyDish;
    expect(dish).toMatchObject({ per100: recipe.per100, servingG: 120 });
    const noServings = (
      await t.call('POST', '/recipes', input({ servings: null }))
    ).body as Recipe;
    expect(
      ((await cook(t, noServings.id)).body as ReadyDish).servingG,
    ).toBeNull();
  });

  it('refuses a foreign or deleted recipe and a foreign dish with 404', async () => {
    const t = await setup();
    const other = await t.addUser('b@example.com');
    const foreign = (await t.call('POST', '/recipes', input(), other.cookie))
      .body as Recipe;
    const gone = (await t.call('POST', '/recipes', input())).body as Recipe;
    await t.call('DELETE', `/recipes/${gone.id}`);
    expect((await cook(t, foreign.id)).status).toBe(404);
    expect((await cook(t, gone.id)).status).toBe(404);
    expect((await cook(t, 999)).status).toBe(404);

    const theirs = (
      await t.call(
        'POST',
        '/ready-dishes',
        { recipeId: foreign.id, cookedG: 500 },
        other.cookie,
      )
    ).body as ReadyDish;
    for (const path of [
      `/ready-dishes/${theirs.id}`,
      '/ready-dishes/999',
      '/ready-dishes/x',
    ])
      expect((await t.call('PATCH', path, { discarded: true })).status).toBe(
        404,
      );
    expect(
      t.db
        .prepare('SELECT discarded_at FROM ready_dishes WHERE id = ?')
        .pluck()
        .get(theirs.id),
    ).toBeNull();
  });

  it('sets exactly the left grams over logged portions, and discards and restores', async () => {
    const t = await setup();
    const recipe = (await t.call('POST', '/recipes', input())).body as Recipe;
    const dish = (await cook(t, recipe.id)).body as ReadyDish;
    await t.call(
      'POST',
      '/meals',
      meal([portion(300, dish.id), portion(200, dish.id), portion(100)]),
    );
    const meals = (await t.sync(0)).meals;

    const left = (
      await t.call('PATCH', `/ready-dishes/${dish.id}`, { leftG: 900 })
    ).body as ReadyDish;
    expect(
      readyLeftG(
        left,
        meals.flatMap((m) => m.items),
      ),
    ).toBe(900);
    expect(left.poolG).toBe(1400);
    // More than cooked is fine: someone added to the pot.
    const more = (
      await t.call('PATCH', `/ready-dishes/${dish.id}`, { leftG: 2000 })
    ).body as ReadyDish;
    expect(
      readyLeftG(
        more,
        meals.flatMap((m) => m.items),
      ),
    ).toBe(2000);

    const gone = (
      await t.call('PATCH', `/ready-dishes/${dish.id}`, { discarded: true })
    ).body as ReadyDish;
    expect(gone.discardedAt).not.toBeNull();
    const back = (
      await t.call('PATCH', `/ready-dishes/${dish.id}`, { discarded: false })
    ).body as ReadyDish;
    expect(back.discardedAt).toBeNull();

    for (const bad of [{}, { leftG: 100, discarded: true }, { leftG: -1 }])
      expect(
        (await t.call('PATCH', `/ready-dishes/${dish.id}`, bad)).status,
      ).toBe(400);
  });

  it('counts what was given away as eaten: a split leaves the leftovers alone (ADR-0073 §2)', async () => {
    const t = await setup();
    const recipe = (await t.call('POST', '/recipes', input())).body as Recipe;
    const dish = (await cook(t, recipe.id)).body as ReadyDish;
    const saved = (
      await t.call('POST', '/meals', meal([portion(300, dish.id)]))
    ).body as Meal;
    const left = async (d: ReadyDish) =>
      readyLeftG(
        d,
        (await t.sync(0)).meals.flatMap((m) => m.items),
      );
    expect(await left(dish)).toBe(1500);
    await t.call('PATCH', `/meals/${saved.id}`, {
      split: true,
      items: [{ ...portion(100, dish.id), givenG: 200 }],
    });
    expect(await left(dish)).toBe(1500);
    const edited = (
      await t.call('PATCH', `/ready-dishes/${dish.id}`, { leftG: 900 })
    ).body as ReadyDish;
    expect(await left(edited)).toBe(900);
  });

  it('counts the portions of two people without telling whose they are (ADR-0075 §5)', async () => {
    const t = await setup();
    const other = await t.addUser('b@example.com');
    const me = t.adminId;
    const them = other.id;
    const recipe = (await t.call('POST', '/recipes', input())).body as Recipe;
    const { id } = (await cook(t, recipe.id, 1200)).body as ReadyDish;
    const mine = (await t.call('POST', '/meals', meal([portion(300, id)])))
      .body as Meal;
    // Another user's dish cannot be linked over the API yet, so the link is set in the database.
    const link = (mealId: number) =>
      t.db
        .prepare('UPDATE meal_items SET ready_dish_id = ? WHERE meal_id = ?')
        .run(id, mealId);
    const eats = async (grams: number) => {
      const saved = (
        await t.call('POST', '/meals', meal([portion(grams)]), other.cookie)
      ).body as Meal;
      link(saved.id);
      return saved;
    };
    const dishFor = (viewer: number) =>
      toDish(readyRows(t.db, viewer, 'd.id = ?', id)[0]!);
    const left = async () => {
      const of = async (viewer: number, cookie?: string) =>
        readyLeftG(
          dishFor(viewer),
          (await t.sync(0, cookie)).meals.flatMap((m) => m.items),
        );
      return [await of(me), await of(them, other.cookie)];
    };
    const theirs = await eats(400);
    expect(await left()).toEqual([500, 500]);

    // What the owner gets: one number, nothing about the other's portions (AC-C.34).
    const [sent] = (await t.sync(0)).readyDishes!;
    expect(sent!.poolG).toBe(800);
    expect(Object.keys(sent!).sort()).toEqual([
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

    // The other's edit drops the link for now, and the owner hears of it.
    let since = (await t.sync(0)).rev;
    await t.call(
      'PATCH',
      `/meals/${theirs.id}`,
      { items: [portion(250)] },
      other.cookie,
    );
    expect((await t.sync(since)).readyDishes).toMatchObject([{ poolG: 1200 }]);
    link(theirs.id);
    expect(await left()).toEqual([650, 650]);

    // So with a delete; put back, the portion counts again.
    since = (await t.sync(0)).rev;
    await t.call('DELETE', `/meals/${theirs.id}`, undefined, other.cookie);
    expect((await t.sync(since)).readyDishes).toMatchObject([{ poolG: 1200 }]);
    expect(await left()).toEqual([900, 900]);
    await eats(250);
    expect(await left()).toEqual([650, 650]);

    // «Left» set by the owner counts everybody's portions.
    await t.call('PATCH', `/ready-dishes/${id}`, { leftG: 500 });
    expect(await left()).toEqual([500, 500]);

    // Own portions do not send the dish again: the device counts them itself.
    since = (await t.sync(0)).rev;
    await t.call('PATCH', `/meals/${mine.id}`, { items: [portion(200, id)] });
    expect((await t.sync(since)).readyDishes).toBeUndefined();
    expect(await left()).toEqual([600, 600]);

    // Eaten more than there was: nothing left, the diary stays (AC-C.35).
    const big = await eats(3000);
    expect(dishFor(me).poolG).toBe(0);
    expect(await left()).toEqual([0, 0]);
    expect(
      (
        (await t.call('GET', `/meals/${big.id}`, undefined, other.cookie))
          .body as Meal
      ).items[0]!.grams,
    ).toBe(3000);
    expect(
      ((await t.call('GET', `/meals/${mine.id}`)).body as Meal).items[0]!.grams,
    ).toBe(200);
  });

  it('touchReady sends the dish to its owner once, unless the owner wrote', async () => {
    const t = await setup();
    const { id: them } = await t.addUser('b@example.com');
    const recipe = (await t.call('POST', '/recipes', input())).body as Recipe;
    const { id } = (await cook(t, recipe.id)).body as ReadyDish;
    const { rev } = await t.sync(0);
    touchReady(t.db, t.adminId, [id]);
    expect((await t.sync(0)).rev).toBe(rev);
    touchReady(t.db, them, [id, id, 999]);
    const after = await t.sync(rev);
    expect(after.rev).toBe(rev + 1);
    expect(after.readyDishes).toMatchObject([{ id }]);
  });

  it('links only own ready dishes, without an error otherwise', async () => {
    const t = await setup();
    const other = await t.addUser('b@example.com');
    const recipe = (await t.call('POST', '/recipes', input())).body as Recipe;
    const mine = (await cook(t, recipe.id)).body as ReadyDish;
    const foreignRecipe = (
      await t.call('POST', '/recipes', input(), other.cookie)
    ).body as Recipe;
    const theirs = (
      await t.call(
        'POST',
        '/ready-dishes',
        { recipeId: foreignRecipe.id, cookedG: 500 },
        other.cookie,
      )
    ).body as ReadyDish;
    await t.call('PATCH', `/ready-dishes/${mine.id}`, { discarded: true });

    const res = await t.call(
      'POST',
      '/meals',
      meal([
        portion(100, mine.id),
        portion(100, theirs.id),
        portion(100, 999),
        portion(100),
      ]),
    );
    expect(res.status).toBe(201);
    // A discarded dish still takes the link: the portion may have waited offline.
    expect((res.body as Meal).items.map((i) => i.readyDishId)).toEqual([
      mine.id,
      null,
      null,
      null,
    ]);
  });

  it('sends changed ready dishes in sync after since', async () => {
    const t = await setup();
    const recipe = (await t.call('POST', '/recipes', input())).body as Recipe;
    const a = (await cook(t, recipe.id)).body as ReadyDish;
    const since = (await t.sync(0)).rev;
    expect((await t.sync(since)).readyDishes).toBeUndefined();
    const b = (await cook(t, recipe.id, 900)).body as ReadyDish;
    const edited = (
      await t.call('PATCH', `/ready-dishes/${a.id}`, { leftG: 500 })
    ).body as ReadyDish;
    const synced = await t.sync(since);
    expect(synced.readyDishes).toEqual([b, edited]);
    expect((await t.sync(synced.rev)).readyDishes).toBeUndefined();
  });
});

describe('fridge items (ADR-0055)', () => {
  const item = (patch: Partial<FridgeItemInput> = {}): FridgeItemInput => ({
    name: 'Молоко',
    qty: 1000,
    unit: 'ml',
    source: 'manual',
    ...patch,
  });
  const add = async (
    t: Awaited<ReturnType<typeof setup>>,
    items: FridgeItemInput[],
    c = t.cookie,
  ) => {
    const res = await t.call('POST', '/fridge/items', { items }, c);
    expect(res.status).toBe(201);
    return res.body as FridgeItem[];
  };

  it('adds a batch in one go and validates it', async () => {
    const t = await setup();
    const [milk, eggs] = await add(t, [
      item(),
      item({
        name: 'Яйца',
        qty: 10,
        unit: 'pcs',
        pieceG: 55,
        per100: { kcal: 157, proteinG: 12.7, fatG: 11.5, carbsG: 0.7 },
        source: 'food',
        foodId: 'usda:171287',
      }),
    ]);
    expect(milk).toMatchObject({
      name: 'Молоко',
      qty: 1000,
      unit: 'ml',
      pieceG: null,
      per100: null,
      foodId: null,
      barcode: null,
      deletedAt: null,
    });
    expect(eggs).toMatchObject({
      unit: 'pcs',
      pieceG: 55,
      per100: { kcal: 157, proteinG: 12.7, fatG: 11.5, carbsG: 0.7 },
      source: 'food',
      foodId: 'usda:171287',
    });
    const tooMany = Array.from({ length: 51 }, () => item());
    for (const items of [[], tooMany, [item(), item({ qty: -1 })]])
      expect((await t.call('POST', '/fridge/items', { items })).status).toBe(
        400,
      );
    // A bad item fails the whole batch.
    expect(t.count('fridge_items')).toBe(2);
  });

  it('replaces and deletes an item; a repeated delete changes nothing', async () => {
    const t = await setup();
    const [milk] = await add(t, [item()]);
    const put = await t.call(
      'PUT',
      `/fridge/items/${milk!.id}`,
      item({ name: 'Кефир', qty: 0 }),
    );
    expect(put.status).toBe(200);
    expect(put.body).toEqual({
      ...milk,
      name: 'Кефир',
      qty: 0,
      fridgeRev: 2,
    });

    expect((await t.call('DELETE', `/fridge/items/${milk!.id}`)).status).toBe(
      204,
    );
    const rev = (await t.sync(0)).rev;
    expect((await t.call('DELETE', `/fridge/items/${milk!.id}`)).status).toBe(
      204,
    );
    expect((await t.sync(0)).rev).toBe(rev);
    // A deleted item can't be edited.
    expect(
      (await t.call('PUT', `/fridge/items/${milk!.id}`, item())).status,
    ).toBe(404);
  });

  it('keeps at most 1000 live items, deleted ones do not count (OCT-889)', async () => {
    const t = await setup();
    const [first] = await add(t, [item()]);
    t.db
      .prepare(
        `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 998)
       INSERT INTO fridge_items (user_id, name, name_key, qty, unit, source, created_at, rev)
       SELECT user_id, 'x' || i, 'x' || i, 1, 'g', 'manual', 0, 0 FROM n, fridge_items WHERE id = ?`,
      )
      .run(first!.id);
    // 999 live: a batch of two would make 1001.
    const two = await t.call('POST', '/fridge/items', {
      items: [item({ name: 'a' }), item({ name: 'b' })],
    });
    expect(two.status).toBe(409);
    expect(two.body).toEqual({ error: { code: 'limit_reached' } });
    await add(t, [item({ name: 'a' })]);
    expect(
      (await t.call('POST', '/fridge/items', { items: [item({ name: 'b' })] }))
        .status,
    ).toBe(409);
    await t.call('DELETE', `/fridge/items/${first!.id}`);
    await add(t, [item({ name: 'b' })]);
  });

  it('adds to what the server has, not to what the client saw (OCT-876)', async () => {
    const t = await setup();
    const [milk] = await add(t, [item({ qty: 300 })]);
    // Another device ran it out after this one last synced.
    await t.call('PUT', `/fridge/items/${milk!.id}`, item({ qty: 0 }));
    const rev = (await t.sync(0)).rev;
    const res = await t.call('POST', `/fridge/items/${milk!.id}/add`, {
      qty: 500,
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...milk, qty: 500, fridgeRev: 3 });
    expect((await t.sync(0)).rev).toBeGreaterThan(rev);
    // Capped at the item's maximum.
    await t.call('POST', `/fridge/items/${milk!.id}/add`, { qty: 99999 });
    expect((await t.sync(0)).fridgeItems!.at(-1)!.qty).toBe(100000);
    for (const qty of [0, -1, 100001])
      expect(
        (await t.call('POST', `/fridge/items/${milk!.id}/add`, { qty })).status,
      ).toBe(400);
    await t.call('DELETE', `/fridge/items/${milk!.id}`);
    expect(
      (await t.call('POST', `/fridge/items/${milk!.id}/add`, { qty: 1 }))
        .status,
    ).toBe(404);
  });

  it('a PUT without qty keeps the amount the server has (OCT-885)', async () => {
    const t = await setup();
    const [milk] = await add(t, [item({ qty: 1000 })]);
    // Another device changed the amount while this one edited the name.
    await t.call('POST', `/fridge/items/${milk!.id}/add`, { qty: 200 });
    const res = await t.call('PUT', `/fridge/items/${milk!.id}`, {
      ...item({ name: 'Кефир' }),
      qty: undefined,
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: 'Кефир', qty: 1200 });
    // An explicit amount still replaces it.
    const set = await t.call(
      'PUT',
      `/fridge/items/${milk!.id}`,
      item({ qty: 5 }),
    );
    expect(set.body).toMatchObject({ qty: 5 });
  });

  it("answers 404 for another user's or a missing item", async () => {
    const t = await setup();
    const other = await t.addUser('b@example.com');
    const [theirs] = await add(t, [item()], other.cookie);
    for (const id of [theirs!.id, 999, 'x']) {
      expect((await t.call('PUT', `/fridge/items/${id}`, item())).status).toBe(
        404,
      );
      expect((await t.call('DELETE', `/fridge/items/${id}`)).status).toBe(404);
      expect(
        (await t.call('POST', `/fridge/items/${id}/add`, { qty: 1 })).status,
      ).toBe(404);
    }
    expect(
      t.db.prepare('SELECT deleted_at FROM fridge_items').pluck().get(),
    ).toBeNull();
  });

  it('syncs items and deletions page by page', async () => {
    const t = await setup();
    const since = (await t.sync(0)).rev;
    for (let n = 0; n <= SYNC_PAGE_SIZE; n += 50)
      await add(
        t,
        Array.from({ length: 50 }, (_, i) => item({ name: `P${n + i}` })),
      );
    const ids = t.db
      .prepare('SELECT id FROM fridge_items ORDER BY id')
      .pluck()
      .all() as number[];
    await t.call('DELETE', `/fridge/items/${ids[0]}`);

    const p1 = await t.sync(since);
    expect(p1.more).toBe(true);
    const p2 = await t.sync(p1.rev);
    expect(p2.more).toBe(false);
    // The deleted item comes once, last, with its new rev.
    expect([...p1.fridgeItems!, ...p2.fridgeItems!].map((i) => i.id)).toEqual([
      ...ids.slice(1),
      ids[0],
    ]);
    expect(p2.fridgeItems!.at(-1)!.deletedAt).not.toBeNull();
    expect((await t.sync(p2.rev)).fridgeItems).toBeUndefined();
  });

  it('links an ingredient only to its own live item', async () => {
    const t = await setup();
    const other = await t.addUser('b@example.com');
    const [mine, gone] = await add(t, [item(), item({ name: 'Рис' })]);
    const [theirs] = await add(t, [item()], other.cookie);
    await t.call('DELETE', `/fridge/items/${gone!.id}`);
    const [rice, salt] = input().ingredients;
    const ingredients = [mine!.id, theirs!.id, gone!.id, 999].map(
      (fridgeItemId) => ({ ...rice!, fridgeItemId }),
    );
    const res = await t.call(
      'POST',
      '/recipes',
      input({ ingredients: [...ingredients, salt!] }),
    );
    expect(res.status).toBe(201);
    const links = (r: Recipe) => r.ingredients.map((i) => i.fridgeItemId);
    expect(links(res.body as Recipe)).toEqual([
      mine!.id,
      null,
      null,
      null,
      null,
    ]);
    expect(links((await t.sync(0)).recipes![0]!)).toEqual([
      mine!.id,
      null,
      null,
      null,
      null,
    ]);
  });
});

describe('cooks (ADR-0055)', () => {
  const DAY = 24 * 60 * 60 * 1000;
  afterEach(() => vi.useRealTimers());

  /** A recipe (rice, salt) and two fridge items: rice 300 g, milk 1000 ml. */
  const kitchen = async (
    t: Awaited<ReturnType<typeof setup>>,
    c = t.cookie,
  ) => {
    const recipe = (await t.call('POST', '/recipes', input(), c))
      .body as Recipe;
    const items = (
      await t.call(
        'POST',
        '/fridge/items',
        {
          items: [
            { name: 'Рис', qty: 300, unit: 'g', source: 'manual' },
            { name: 'Молоко', qty: 1000, unit: 'ml', source: 'manual' },
          ],
        },
        c,
      )
    ).body as FridgeItem[];
    return { recipe, rice: items[0]!, milk: items[1]! };
  };
  const qty = (t: Awaited<ReturnType<typeof setup>>, id: number) =>
    t.db.prepare('SELECT qty FROM fridge_items WHERE id = ?').pluck().get(id);
  const cook = (
    t: Awaited<ReturnType<typeof setup>>,
    body: unknown,
    c = t.cookie,
  ) => t.call('POST', '/cooks', body, c);

  it('writes off down to 0, the same item twice from what is left', async () => {
    const t = await setup();
    const { recipe, rice, milk } = await kitchen(t);
    const res = await cook(t, {
      recipeId: recipe.id,
      times: 1.5,
      writeoffs: [
        { fridgeItemId: rice.id, qty: 500 },
        { fridgeItemId: milk.id, qty: 600 },
        { fridgeItemId: milk.id, qty: 600 },
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      recipeId: recipe.id,
      name: 'Плов домашний',
      times: 1.5,
      undoneAt: null,
      writeoffs: 3,
    });
    expect([qty(t, rice.id), qty(t, milk.id)]).toEqual([0, 0]);
    expect(
      t.db
        .prepare('SELECT qty FROM cook_writeoffs ORDER BY rowid')
        .pluck()
        .all(),
    ).toEqual([300, 600, 400]);
    const synced = (await t.sync(0)).fridgeItems!;
    expect(synced.map((i) => i.qty)).toEqual([0, 0]);
  });

  it('validates times and the write-off list', async () => {
    const t = await setup();
    const { recipe, rice } = await kitchen(t);
    const w = [{ fridgeItemId: rice.id, qty: 1 }];
    for (const body of [
      { recipeId: recipe.id, times: 0.3, writeoffs: w },
      { recipeId: recipe.id, times: 21, writeoffs: w },
      { recipeId: recipe.id, times: 1, writeoffs: [] },
      { recipeId: recipe.id, times: 1, writeoffs: Array(51).fill(w[0]) },
    ])
      expect((await cook(t, body)).status).toBe(400);
    expect(t.count('cooks')).toBe(0);
  });

  it('remembers the chosen item for an ingredient of its own recipe', async () => {
    const t = await setup();
    const { recipe, rice, milk } = await kitchen(t);
    const rev = (await t.sync(0)).rev;
    const res = await cook(t, {
      recipeId: recipe.id,
      times: 1,
      writeoffs: [
        { fridgeItemId: rice.id, qty: 100, ingredientIndex: 0 },
        { fridgeItemId: milk.id, qty: 100, ingredientIndex: 9 },
      ],
    });
    expect(res.status).toBe(201);
    const synced = await t.sync(rev);
    expect(synced.recipes![0]!.ingredients.map((i) => i.fridgeItemId)).toEqual([
      rice.id,
      null,
    ]);
    // Undo keeps the remembered link.
    await t.call('POST', `/cooks/${(res.body as Cook).id}/undo`);
    expect(
      (await t.sync(0)).recipes![0]!.ingredients.map((i) => i.fridgeItemId),
    ).toEqual([rice.id, null]);
  });

  it('undoes within 7 days once, not after', async () => {
    const t = await setup();
    const { recipe, rice, milk } = await kitchen(t);
    vi.useFakeTimers({ toFake: ['Date'] });
    const start = Date.now();
    const body = {
      recipeId: recipe.id,
      times: 1,
      writeoffs: [
        { fridgeItemId: rice.id, qty: 500 },
        { fridgeItemId: milk.id, qty: 200 },
      ],
    };
    const a = (await cook(t, body)).body as Cook;
    await t.call('PUT', `/fridge/items/${rice.id}`, {
      name: 'Рис',
      qty: 50,
      unit: 'g',
      source: 'manual',
    });
    vi.setSystemTime(start + 7 * DAY);
    const undo = await t.call('POST', `/cooks/${a.id}/undo`);
    expect(undo.status).toBe(200);
    expect((undo.body as Cook).undoneAt).not.toBeNull();
    // Only what was actually written off comes back.
    expect([qty(t, rice.id), qty(t, milk.id)]).toEqual([350, 1000]);
    const again = await t.call('POST', `/cooks/${a.id}/undo`);
    expect(again).toEqual(undo);
    expect([qty(t, rice.id), qty(t, milk.id)]).toEqual([350, 1000]);

    vi.setSystemTime(start);
    const b = (await cook(t, body)).body as Cook;
    vi.setSystemTime(start + 7 * DAY + 1);
    const late = await t.call('POST', `/cooks/${b.id}/undo`);
    expect(late.status).toBe(409);
    expect(late.body).toEqual({ error: { code: 'cook_undo_expired' } });
    expect([qty(t, rice.id), qty(t, milk.id)]).toEqual([0, 800]);
  });

  it('caps an undone write-off at the item maximum (OCT-889)', async () => {
    const t = await setup();
    const { recipe, rice } = await kitchen(t);
    const a = (
      await cook(t, {
        recipeId: recipe.id,
        times: 1,
        writeoffs: [{ fridgeItemId: rice.id, qty: 200 }],
      })
    ).body as Cook;
    await t.call('POST', `/fridge/items/${rice.id}/add`, { qty: 100000 });
    expect((await t.call('POST', `/cooks/${a.id}/undo`)).status).toBe(200);
    expect(qty(t, rice.id)).toBe(100000);
  });

  it('skips a deleted item on undo', async () => {
    const t = await setup();
    const { recipe, rice, milk } = await kitchen(t);
    const a = (
      await cook(t, {
        recipeId: recipe.id,
        times: 1,
        writeoffs: [
          { fridgeItemId: rice.id, qty: 100 },
          { fridgeItemId: milk.id, qty: 100 },
        ],
      })
    ).body as Cook;
    await t.call('DELETE', `/fridge/items/${rice.id}`);
    expect((await t.call('POST', `/cooks/${a.id}/undo`)).status).toBe(200);
    expect([qty(t, rice.id), qty(t, milk.id)]).toEqual([200, 1000]);
  });

  it('skips an item whose unit changed on undo; rows from before the unit column return as before', async () => {
    const t = await setup();
    const { recipe, rice, milk } = await kitchen(t);
    const a = (
      await cook(t, {
        recipeId: recipe.id,
        times: 1,
        writeoffs: [
          { fridgeItemId: rice.id, qty: 200 },
          { fridgeItemId: milk.id, qty: 100 },
        ],
      })
    ).body as Cook;
    await t.call('PUT', `/fridge/items/${rice.id}`, {
      name: 'Рис',
      qty: 2,
      unit: 'pcs',
      source: 'manual',
    });
    // A pre-migration row carries no unit.
    t.db
      .prepare('UPDATE cook_writeoffs SET unit = NULL WHERE fridge_item_id = ?')
      .run(milk.id);
    expect((await t.call('POST', `/cooks/${a.id}/undo`)).status).toBe(200);
    expect([qty(t, rice.id), qty(t, milk.id)]).toEqual([2, 1000]);
  });

  it("404s on someone else's or deleted recipe, item and cook, writing nothing", async () => {
    const t = await setup();
    const other = await t.addUser('b@example.com');
    const mine = await kitchen(t);
    const theirs = await kitchen(t, other.cookie);
    const gone = (await t.call('POST', '/recipes', input())).body as Recipe;
    await t.call('DELETE', `/recipes/${gone.id}`);
    await t.call('DELETE', `/fridge/items/${mine.milk.id}`);
    const w = (fridgeItemId: number) => ({ fridgeItemId, qty: 10 });
    for (const body of [
      { recipeId: theirs.recipe.id, times: 1, writeoffs: [w(mine.rice.id)] },
      { recipeId: gone.id, times: 1, writeoffs: [w(mine.rice.id)] },
      {
        recipeId: mine.recipe.id,
        times: 1,
        writeoffs: [w(mine.rice.id), w(theirs.rice.id)],
      },
      {
        recipeId: mine.recipe.id,
        times: 1,
        writeoffs: [w(mine.rice.id), w(mine.milk.id)],
      },
    ])
      expect((await cook(t, body)).status).toBe(404);
    expect(t.count('cooks')).toBe(0);
    expect(qty(t, mine.rice.id)).toBe(300);

    const theirCook = (
      await cook(
        t,
        {
          recipeId: theirs.recipe.id,
          times: 1,
          writeoffs: [w(theirs.rice.id)],
        },
        other.cookie,
      )
    ).body as Cook;
    for (const id of [theirCook.id, 999, 'x'])
      expect((await t.call('POST', `/cooks/${id}/undo`)).status).toBe(404);
  });

  it('lists the last days of cooking, newest first', async () => {
    const t = await setup();
    const other = await t.addUser('b@example.com');
    const { recipe, rice } = await kitchen(t);
    const theirs = await kitchen(t, other.cookie);
    vi.useFakeTimers({ toFake: ['Date'] });
    const start = Date.now();
    const body = (times: number) => ({
      recipeId: recipe.id,
      times,
      writeoffs: [{ fridgeItemId: rice.id, qty: 1 }],
    });
    await cook(t, body(1));
    vi.setSystemTime(start + 2 * DAY);
    await cook(t, body(2));
    await cook(
      t,
      {
        recipeId: theirs.recipe.id,
        times: 1,
        writeoffs: [{ fridgeItemId: theirs.rice.id, qty: 1 }],
      },
      other.cookie,
    );
    vi.setSystemTime(start + 8 * DAY);
    const week = await t.call('GET', '/cooks');
    expect(week.status).toBe(200);
    expect((week.body as Cook[]).map((c) => c.times)).toEqual([2]);
    const month = (await t.call('GET', '/cooks?days=30')).body as Cook[];
    expect(month.map((c) => c.times)).toEqual([2, 1]);
    expect((await t.call('GET', '/cooks?days=31')).status).toBe(400);
  });
});

describe('fridge conflicts and repeats (ADR-0075 §4)', () => {
  type App = Awaited<ReturnType<typeof setup>>;
  const RICE: FridgeItemInput = {
    name: 'Рис',
    qty: 1000,
    unit: 'g',
    source: 'manual',
  };
  const addItem = async (t: App, patch: Partial<FridgeItemInput> = {}) =>
    (await t.call('POST', '/fridge/items', { items: [{ ...RICE, ...patch }] }))
      .body[0] as FridgeItem;
  const stored = async (t: App, id: number) =>
    (await t.sync(0)).fridgeItems!.find((i) => i.id === id)!;
  const cookOf = async (t: App) => {
    const recipe = (await t.call('POST', '/recipes', input())).body as Recipe;
    return (writeoffs: unknown[], more: object = {}) =>
      t.call('POST', '/cooks', {
        recipeId: recipe.id,
        times: 1,
        writeoffs,
        ...more,
      });
  };

  it('write-offs add up on the server: 1000 − 200 − 300 = 500; never below 0', async () => {
    const t = await setup();
    const rice = await addItem(t);
    const cook = await cookOf(t);
    const w = (qty: number) => ({ fridgeItemId: rice.id, qty, unit: 'g' });
    await cook([w(200)]);
    await cook([w(300)]);
    expect((await stored(t, rice.id)).qty).toBe(500);
    const over = await cook([w(800)]);
    expect(over.body.items).toEqual([
      { fridgeItemId: rice.id, status: 'done', qty: 500 },
    ]);
    expect((await stored(t, rice.id)).qty).toBe(0);
  });

  it('an edit from an old copy is refused with the current item and nothing about who changed it', async () => {
    const t = await setup();
    const rice = await addItem(t);
    expect(rice.fridgeRev).toBe(1);
    const path = `/fridge/items/${rice.id}`;
    const first = await t.call('PUT', path, { ...RICE, qty: 700, baseRev: 1 });
    expect(first).toMatchObject({
      status: 200,
      body: { qty: 700, fridgeRev: 2 },
    });
    const late = await t.call('PUT', path, { ...RICE, qty: 900, baseRev: 1 });
    expect(late.status).toBe(409);
    expect(late.body).toEqual({
      error: { code: 'fridge_conflict', details: first.body },
    });
    expect(Object.keys(late.body.error.details).sort()).toEqual(
      [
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
      ].sort(),
    );
    expect(await stored(t, rice.id)).toEqual(first.body);
    // The same result, a lost answer included, is not a conflict and changes nothing.
    expect(
      await t.call('PUT', path, { ...RICE, qty: 700, baseRev: 1 }),
    ).toEqual(first);
    // Older apps send no baseRev: the last write wins, as before.
    expect((await t.call('PUT', path, { ...RICE, qty: 900 })).body.qty).toBe(
      900,
    );
  });

  it('every other change of an item makes an old copy old', async () => {
    const t = await setup();
    const rice = await addItem(t);
    const cook = await cookOf(t);
    const path = `/fridge/items/${rice.id}`;
    const store = fridgeStore(t.db);
    const { id: userId } = t.db
      .prepare('SELECT user_id AS id FROM fridge_items WHERE id = ?')
      .get(rice.id) as { id: number };
    let cookId = 0;
    for (const change of [
      () => t.call('POST', `${path}/add`, { qty: 1 }),
      async () => {
        cookId = (await cook([{ fridgeItemId: rice.id, qty: 5 }])).body.id;
      },
      () => t.call('POST', `/cooks/${cookId}/undo`),
      () => t.call('DELETE', path),
      () => t.call('POST', `${path}/restore`),
      // MCP `update_fridge` sets the amount without a base, the app's edit must still see it.
      () => store.setFridgeQty(userId, rice.id, 1),
    ]) {
      const before = (await stored(t, rice.id)).fridgeRev!;
      await change();
      expect((await stored(t, rice.id)).fridgeRev).toBe(before + 1);
    }
    expect(
      (await t.call('PUT', path, { ...RICE, qty: 2, baseRev: rice.fridgeRev }))
        .status,
    ).toBe(409);
  });

  it('a repeated add and top-up change nothing, also after the item is removed', async () => {
    const t = await setup();
    const create = { items: [RICE, { ...RICE, name: 'Соль' }] };
    const clientId = randomUUID();
    const first = await t.call('POST', '/fridge/items', {
      ...create,
      clientId,
    });
    expect(first.status).toBe(201);
    expect(
      await t.call('POST', '/fridge/items', { ...create, clientId }),
    ).toEqual({ status: 200, body: first.body });
    expect(t.count('fridge_items')).toBe(2);

    const path = `/fridge/items/${first.body[0].id}`;
    const more = { qty: 100, clientId: randomUUID() };
    const added = await t.call('POST', `${path}/add`, more);
    expect(added.body.qty).toBe(1100);
    expect(await t.call('POST', `${path}/add`, more)).toEqual(added);
    await t.call('DELETE', path);
    const gone = await t.call('POST', `${path}/add`, more);
    expect(gone).toMatchObject({ status: 200, body: { qty: 1100 } });
    expect(gone.body.deletedAt).not.toBeNull();

    // Another user's request with the same number is their own.
    const other = await t.addUser('b@example.com');
    const theirs = await t.call(
      'POST',
      '/fridge/items',
      { ...create, clientId },
      other.cookie,
    );
    expect(theirs.status).toBe(201);
    // Names stay out of what is kept for a repeat.
    const kept = t.db.prepare('SELECT result FROM client_ops').pluck().all();
    expect(kept.join()).not.toContain('Рис');
  });

  it('a refused add keeps no answer: the retry goes through once there is room', async () => {
    const t = await setup();
    const rice = await addItem(t);
    const path = `/fridge/items/${rice.id}`;
    await t.call('DELETE', path);
    const more = { qty: 1, clientId: randomUUID() };
    expect((await t.call('POST', `${path}/add`, more)).status).toBe(404);
    await t.call('POST', `${path}/restore`);
    expect((await t.call('POST', `${path}/add`, more)).body.qty).toBe(1001);
  });

  it('a removed item, another unit and a foreign id do not stop the rest', async () => {
    const t = await setup();
    const other = await t.addUser('b@example.com');
    const cook = await cookOf(t);
    const [rice, milk, eggs] = [
      await addItem(t),
      await addItem(t, { name: 'Молоко', unit: 'ml' }),
      await addItem(t, { name: 'Яйца' }),
    ];
    const theirs = (
      await t.call('POST', '/fridge/items', { items: [RICE] }, other.cookie)
    ).body[0] as FridgeItem;
    await t.call('DELETE', `/fridge/items/${milk.id}`);
    await t.call('PUT', `/fridge/items/${eggs.id}`, {
      ...RICE,
      name: 'Яйца',
      qty: 10,
      unit: 'pcs',
    });
    const rows = [milk, eggs, theirs, rice].map((i) => ({
      fridgeItemId: i.id,
      qty: 100,
      unit: i.unit,
      ingredientIndex: 0,
    }));
    const clientId = randomUUID();
    const res = await cook(rows, { clientId });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      writeoffs: 1,
      items: [
        { fridgeItemId: milk.id, status: 'gone', qty: 0 },
        { fridgeItemId: eggs.id, status: 'unit_changed', qty: 0 },
        { fridgeItemId: theirs.id, status: 'gone', qty: 0 },
        { fridgeItemId: rice.id, status: 'done', qty: 100 },
      ],
    });
    expect((await stored(t, rice.id)).qty).toBe(900);
    expect((await stored(t, eggs.id)).qty).toBe(10);
    // Only the written-off item is kept and linked: the other ids may be anyone's.
    expect(
      t.db.prepare('SELECT fridge_item_id FROM cook_writeoffs').pluck().all(),
    ).toEqual([rice.id]);
    const recipe = (await t.sync(0)).recipes![0]!;
    expect(recipe.ingredients[0]!.fridgeItemId).toBe(rice.id);

    // The repeat, even after the recipe is deleted, answers the same rows and writes nothing off.
    await t.call('DELETE', `/recipes/${recipe.id}`);
    expect(await cook(rows, { clientId })).toEqual({
      status: 200,
      body: { ...res.body, recipeId: null },
    });
    expect((await stored(t, rice.id)).qty).toBe(900);
    expect(t.count('cooks')).toBe(1);
  });

  it('a cook that wrote nothing off is not in the history', async () => {
    const t = await setup();
    const rice = await addItem(t);
    const cook = await cookOf(t);
    await t.call('DELETE', `/fridge/items/${rice.id}`);
    const res = await cook([{ fridgeItemId: rice.id, qty: 1, unit: 'g' }]);
    expect(res).toMatchObject({ status: 201, body: { writeoffs: 0 } });
    expect((await t.call('GET', '/cooks')).body).toEqual([]);
  });

  it('restores a removed item as it was, once, within the limit', async () => {
    const t = await setup();
    const other = await t.addUser('b@example.com');
    const rice = await addItem(t, { qty: 420 });
    const path = `/fridge/items/${rice.id}`;
    await t.call('DELETE', path);
    for (const [p, c] of [
      [path, other.cookie],
      ['/fridge/items/999', t.cookie],
      ['/fridge/items/x', t.cookie],
    ] as const)
      expect((await t.call('POST', `${p}/restore`, undefined, c)).status).toBe(
        404,
      );
    const back = await t.call('POST', `${path}/restore`);
    expect(back).toEqual({ status: 200, body: { ...rice, fridgeRev: 3 } });
    expect(await t.call('POST', `${path}/restore`)).toEqual(back);

    await t.call('DELETE', path);
    for (let i = 0; i < 20; i++)
      await t.call('POST', '/fridge/items', { items: Array(50).fill(RICE) });
    expect(await t.call('POST', `${path}/restore`)).toMatchObject({
      status: 409,
      body: { error: { code: 'limit_reached' } },
    });
  });

  it('«Left» from an old pool is refused; own portions and 0.01 g are not a conflict', async () => {
    const t = await setup();
    const recipe = (await t.call('POST', '/recipes', input())).body as Recipe;
    const keep = {
      recipeId: recipe.id,
      cookedG: 1000,
      clientId: randomUUID(),
    };
    const kept = await t.call('POST', '/ready-dishes', keep);
    expect(kept.status).toBe(201);
    const dish = kept.body as ReadyDish;
    // A repeat makes no second pot, also when the recipe is gone.
    await t.call('DELETE', `/recipes/${recipe.id}`);
    expect(await t.call('POST', '/ready-dishes', keep)).toEqual({
      status: 200,
      body: { ...dish, recipeId: null },
    });
    expect(t.count('ready_dishes')).toBe(1);

    const left = (leftG: number, basePoolG?: number) =>
      t.call('PATCH', `/ready-dishes/${dish.id}`, { leftG, basePoolG });
    // The user's own portion between opening and saving.
    const mealId = t.db
      .prepare(
        `INSERT INTO meals (user_id, client_id, eaten_at, tz_offset_min, local_date, meal_type, rev, created_at, updated_at)
         SELECT user_id, 'm', 0, 0, '2026-12-01', 'lunch', 1, 0, 0 FROM ready_dishes RETURNING id`,
      )
      .pluck()
      .get();
    t.db
      .prepare(
        `INSERT INTO meal_items (meal_id, position, name, name_key, grams, kcal, protein_g, fat_g, carbs_g, source, ready_dish_id)
         VALUES (?, 0, 'x', 'x', 300, 0, 0, 0, 0, 'recipe', ?)`,
      )
      .run(mealId, dish.id);
    expect((await left(500, 1000)).body.poolG).toBe(800);
    // The answer was lost, the same edit again.
    expect((await left(500, 1000)).status).toBe(200);
    expect((await left(400, 800.009)).body.poolG).toBe(700);
    const late = await left(100, 800);
    expect(late.status).toBe(409);
    expect(late.body.error).toEqual({
      code: 'fridge_conflict',
      details: { ...dish, recipeId: null, poolG: 700 },
    });
    // Older apps send no base.
    expect((await left(100)).body.poolG).toBe(400);
  });
});
