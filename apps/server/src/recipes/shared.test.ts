import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SHARED_PAGE_SIZE,
  type FridgeItem,
  type Person,
  type Recipe,
  type RecipeInput,
  type SharedResponse,
  type SyncResponse,
} from '@oct/shared';
import { createSession } from '../auth/session.js';
import { photoPath, savePhoto } from '../photos/store.js';
import { testApp } from '../test/app.js';
import { recipeNames } from './read.js';
import { bumpShared } from './shared.js';

const dirs: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true })));
});

const NOT_FOUND = [404, { error: { code: 'not_found' } }];

const input = (patch: Partial<RecipeInput> = {}): RecipeInput => ({
  name: 'Stew',
  cookedG: 900,
  servings: 3,
  note: 'Slowly',
  photoId: null,
  ingredients: [
    {
      name: 'Beans',
      grams: 500,
      kcal: 600,
      proteinG: 40,
      fatG: 5,
      carbsG: 90,
      micros: { fiberG: 30, vitCMg: 5 },
      source: 'manual',
    },
  ],
  steps: [{ text: 'Boil', photoId: null }],
  per100: null,
  servingG: null,
  ...patch,
});

/** Ann owns the recipes, Bob is linked to her, Eve is linked to Bob only. */
async function setup() {
  const dataDir = await mkdtemp(join(tmpdir(), 'oct-shared-'));
  dirs.push(dataDir);
  const t = testApp({ DATA_DIR: dataDir });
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
    const raw = (path: string, init: RequestInit = {}) =>
      t.app.request(`/api${path}`, {
        ...init,
        headers: {
          'content-type': 'application/json',
          origin: 'http://localhost:3000',
          cookie: `oct_session=${token}`,
          ...(init.headers as Record<string, string>),
        },
      });
    const call = async (method: string, path: string, body?: unknown) => {
      const res = await raw(path, {
        method,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await res.text();
      return { status: res.status, body: text ? JSON.parse(text) : null };
    };
    const sync = async (since = 0) =>
      (await call('GET', `/sync?since=${since}`)).body as SyncResponse;
    return { id, raw, call, sync };
  };
  const ann = addUser('Ann');
  const bob = addUser('Bob');
  const eve = addUser('Eve');
  const link = (a: number, b: number) =>
    t.db
      .prepare(
        'INSERT INTO people (user_id, person_id, created_at) VALUES (?, ?, 0) RETURNING id',
      )
      .pluck()
      .get(a, b) as number;
  /** Bob's link to Ann and hers to him. */
  const annId = link(bob.id, ann.id);
  const bobId = link(ann.id, bob.id);
  link(eve.id, bob.id);
  link(bob.id, eve.id);
  const share = (on = true) =>
    ann.call('PATCH', `/people/${bobId}`, { shareRecipes: on });
  const create = async (patch?: Partial<RecipeInput>) =>
    (await ann.call('POST', '/recipes', input(patch))).body as Recipe;
  const hide = (id: number, hidden = true) =>
    ann.call('PUT', `/recipes/${id}/hidden`, { hidden });
  const shared = (cursor = 0) =>
    bob.call('GET', `/people/${annId}/shared?recipes=${cursor}`);
  const read = async (cursor = 0) => {
    const res = await shared(cursor);
    expect(res.status).toBe(200);
    return (res.body as SharedResponse).recipes;
  };
  const upload = async () =>
    savePhoto(
      dataDir,
      ann.id,
      await sharp({
        create: { width: 64, height: 48, channels: 3, background: '#a52' },
      })
        .jpeg()
        .toBuffer(),
    );
  const photo = (id: string, headers?: Record<string, string>, query = '') =>
    bob.raw(`/people/${annId}/photos/${id}${query}`, { headers });
  return {
    ...t,
    dataDir,
    ann,
    bob,
    eve,
    annId,
    bobId,
    share,
    create,
    hide,
    shared,
    read,
    upload,
    photo,
  };
}

const update = (r: Recipe, patch: Partial<RecipeInput> = {}) => ({
  ...input(patch),
  updatedAt: r.updatedAt,
});

const meal = (recipeId: number) => ({
  clientId: randomUUID(),
  eatenAt: '2026-01-10T12:00:00.000Z',
  tzOffsetMin: 0,
  localDate: '2026-01-10',
  mealType: 'lunch',
  items: [
    {
      name: 'Stew',
      grams: 300,
      kcal: 200,
      proteinG: 13,
      fatG: 2,
      carbsG: 30,
      source: 'recipe',
      recipeId,
    },
  ],
});

describe('access to the recipes', () => {
  it('is off by default, one-way, and changed by its owner only (AC-A.2)', async () => {
    const t = await setup();
    await t.create();
    const [anns] = (await t.ann.sync()).people!;
    expect(anns).toMatchObject({
      shares: { dishes: true, recipes: false },
      sharesWithMe: { dishes: true, recipes: false },
    });
    const off = await t.shared();
    expect([off.status, off.body]).toEqual(NOT_FOUND);

    const { rev } = await t.bob.sync();
    const on = await t.share();
    expect(on.status).toBe(200);
    // The other access is left alone.
    expect(on.body.shares).toEqual({ dishes: true, recipes: true });
    expect(on.body.sharesWithMe.recipes).toBe(false);
    const seen = (await t.bob.sync(rev)).people!.find((p) => p.id === t.annId)!;
    expect(seen.sharesWithMe.recipes).toBe(true);
    expect((await t.read()).ids).toHaveLength(1);
    const back = await t.ann.call('GET', `/people/${t.bobId}/shared?recipes=0`);
    expect([back.status, back.body]).toEqual(NOT_FOUND);

    // An older client's request keeps the recipes open.
    const old = await t.ann.call('PATCH', `/people/${t.bobId}`, {
      shareDishes: false,
    });
    expect(old.body.shares).toEqual({ dishes: false, recipes: true });
    expect((await t.ann.call('PATCH', `/people/${t.bobId}`, {})).status).toBe(
      400,
    );
  });

  it('can be declined by the recipient; again changes nothing (AC-A.7)', async () => {
    const t = await setup();
    await t.create();
    await t.share();
    const { rev } = await t.ann.sync();
    const decline = () =>
      t.bob.call('POST', `/people/${t.annId}/decline`, { kind: 'recipes' });
    const first = await decline();
    expect(first.status).toBe(200);
    expect((first.body as Person).sharesWithMe).toEqual({
      dishes: true,
      recipes: false,
    });
    expect((await t.shared()).status).toBe(404);
    const after = await t.ann.sync(rev);
    expect(after.people![0]!.shares.recipes).toBe(false);
    expect((await decline()).body).toEqual(first.body);
    expect((await t.ann.sync(after.rev)).people).toBeUndefined();
    expect(
      (await t.bob.call('POST', `/people/${t.annId}/decline`, { kind: 'x' }))
        .status,
    ).toBe(400);
  });

  it('answers a third user trying every id like a missing one (AC-A.8, D.2)', async () => {
    const t = await setup();
    const photoId = await t.upload();
    const { id } = await t.create({ photoId });
    await t.share();
    for (let n = 0; n <= 6; n++)
      for (const res of [
        await t.eve.call('GET', `/people/${n}/shared?recipes=0`),
        await t.eve.call('GET', `/people/${n}/photos/${photoId}`),
        await t.eve.call('PUT', `/recipes/${n}/hidden`, { hidden: true }),
      ])
        expect([res.status, res.body]).toEqual(NOT_FOUND);
    // Only Eve's own link answers: she may decline what she was never given.
    for (const n of [0, t.annId, t.bobId, 99, 'x']) {
      const res = await t.eve.call('POST', `/people/${n}/decline`, {
        kind: 'recipes',
      });
      expect([res.status, res.body]).toEqual(NOT_FOUND);
    }
    expect((await t.read()).ids).toEqual([id]);
    expect((await t.photo(photoId)).status).toBe(200);
  });

  it('ends with the link and with the account', async () => {
    for (const end of ['link', 'account']) {
      const t = await setup();
      await t.create();
      await t.share();
      if (end === 'link') await t.bob.call('DELETE', `/people/${t.annId}`);
      else t.db.prepare('DELETE FROM users WHERE id = ?').run(t.ann.id);
      const res = await t.shared();
      expect([res.status, res.body]).toEqual(NOT_FOUND);
    }
  });
});

describe('shared recipes', () => {
  it('have exactly the listed fields (AC-B.11)', async () => {
    const t = await setup();
    await t.create();
    await t.share();
    const [r] = (await t.read()).changed;
    expect(r).toEqual({
      id: expect.any(Number),
      name: 'Stew',
      cookedG: 900,
      servings: 3,
      servingG: null,
      note: 'Slowly',
      photoId: null,
      isDrink: false,
      per100: null,
      steps: [{ text: 'Boil', photoId: null }],
      ingredients: [
        {
          name: 'Beans',
          grams: 500,
          unit: 'g',
          kcal: 600,
          proteinG: 40,
          fatG: 5,
          carbsG: 90,
          micros: { fiberG: 30, vitCMg: 5 },
          source: 'manual',
          foodId: null,
        },
      ],
    });
  });

  it('do not show a serving, a fridge link or an edit of a hidden recipe', async () => {
    const t = await setup();
    const open = await t.create();
    const secret = await t.create({ name: 'Secret' });
    await t.hide(secret.id);
    await t.share();
    const before = await t.read();
    const same = async () => {
      expect(await t.read()).toEqual(before);
      expect((await t.read(before.cursor)).changed).toEqual([]);
    };
    expect(before.ids).toEqual([open.id]);

    expect((await t.ann.call('POST', '/meals', meal(open.id))).status).toBe(
      201,
    );
    await same();

    const [item] = (
      await t.ann.call('POST', '/fridge/items', {
        items: [{ name: 'Beans', qty: 900, unit: 'g', source: 'manual' }],
      })
    ).body as [FridgeItem];
    const cook = await t.ann.call('POST', '/cooks', {
      recipeId: open.id,
      times: 1,
      writeoffs: [{ fridgeItemId: item.id, qty: 1, ingredientIndex: 0 }],
    });
    expect(cook.status).toBe(201);
    await same();

    // The editor saves the link with a plain PUT, here removing it and then setting it.
    let now = (await t.ann.sync()).recipes!.find((r) => r.id === open.id)!;
    expect(now.ingredients[0]!.fridgeItemId).toBe(item.id);
    for (const fridgeItemId of [null, item.id]) {
      const put = await t.ann.call(
        'PUT',
        `/recipes/${open.id}`,
        update(now, {
          ingredients: [{ ...input().ingredients[0]!, fridgeItemId }],
        }),
      );
      expect(put.status).toBe(200);
      now = put.body as Recipe;
      expect(now.ingredients[0]!.fridgeItemId).toBe(fridgeItemId);
      await same();
    }

    const hidden = (await t.ann.sync()).recipes!.find(
      (r) => r.id === secret.id,
    )!;
    const edit = await t.ann.call(
      'PUT',
      `/recipes/${secret.id}`,
      update(hidden, { name: 'Secret 2' }),
    );
    expect(edit.status).toBe(200);
    expect((edit.body as Recipe).hidden).toBe(true);
    await same();
  });

  it('show an edit and a recipe that is no longer hidden', async () => {
    const t = await setup();
    const a = await t.create();
    const b = await t.create({ name: 'Soup' });
    await t.hide(b.id);
    await t.share();
    const one = await t.read();
    await t.ann.call('PUT', `/recipes/${a.id}`, update(a, { note: 'Fast' }));
    const two = await t.read(one.cursor);
    expect(two.changed.map((r) => [r.id, r.note])).toEqual([[a.id, 'Fast']]);
    await t.hide(b.id, false);
    const three = await t.read(two.cursor);
    expect(three.changed.map((r) => r.name)).toEqual(['Soup']);
    expect(three.ids).toEqual([a.id, b.id]);
  });

  it('look the same when deleted and hidden; closed ones answer 404 (AC-A.5)', async () => {
    const answers = [];
    for (const how of ['delete', 'hide'] as const) {
      const t = await setup();
      await t.create();
      const { id } = await t.create({ name: 'Gone' });
      await t.share();
      const { cursor } = await t.read();
      if (how === 'delete') await t.ann.call('DELETE', `/recipes/${id}`);
      else await t.hide(id);
      answers.push([await t.read(cursor), await t.read()]);
      await t.share(false);
      const closed = await t.shared(cursor);
      expect([closed.status, closed.body]).toEqual(NOT_FOUND);
    }
    expect(answers[0]).toEqual(answers[1]);
  });

  it('come in pages without losing one changed last (by share_rev, not id)', async () => {
    const t = await setup();
    const first = await t.create();
    t.db.transaction(() => {
      const add = t.db.prepare(
        "INSERT INTO recipes (user_id, name, name_key, per100_kcal, rev, created_at, updated_at) VALUES (?, 'R', 'r', 1, 0, 0, 0)",
      );
      for (let i = 0; i < SHARED_PAGE_SIZE; i++)
        bumpShared(t.db, t.ann.id, Number(add.run(t.ann.id).lastInsertRowid));
    })();
    await t.ann.call(
      'PUT',
      `/recipes/${first.id}`,
      update(first, { note: '!' }),
    );
    await t.share();
    const one = await t.read();
    expect([one.more, one.changed.length]).toEqual([true, SHARED_PAGE_SIZE]);
    expect(one.ids).toHaveLength(SHARED_PAGE_SIZE + 1);
    const ids = one.changed.map((r) => r.id);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
    const two = await t.read(one.cursor);
    expect([two.more, two.changed.map((r) => r.id)]).toEqual([
      false,
      [first.id],
    ]);
    expect((await t.read(two.cursor)).changed).toEqual([]);
  });

  it('start over when the cursor is ahead of the server; a bad one is 400', async () => {
    const t = await setup();
    await t.create();
    await t.share();
    expect(await t.read(1000)).toEqual(await t.read(0));
    for (const q of ['', '?recipes=', '?recipes=-1', '?recipes=x'])
      expect(
        (await t.bob.call('GET', `/people/${t.annId}/shared${q}`)).status,
      ).toBe(400);
  });

  it('cannot be edited, hidden, deleted or linked to a serving (AC-B.3, B.4)', async () => {
    const t = await setup();
    const r = await t.create();
    await t.share();
    const before = await t.ann.sync();
    for (const [path, body] of [
      ['', update(r, { name: 'Mine' })],
      ['/hidden', { hidden: true }],
    ] as const) {
      const res = await t.bob.call('PUT', `/recipes/${r.id}${path}`, body);
      expect([res.status, res.body]).toEqual(NOT_FOUND);
    }
    await t.bob.call('DELETE', `/recipes/${r.id}`);
    const logged = await t.bob.call('POST', '/meals', meal(r.id));
    expect(logged.status).toBe(201);
    expect(
      t.db.prepare('SELECT recipe_id FROM meal_items').pluck().all(),
    ).toEqual([null]);
    expect(await t.ann.sync()).toEqual(before);
  });

  it('stay out of the recipient’s sync, AI, export and API v1 (AC-B.8, E.3, E.4)', async () => {
    const t = await setup();
    await t.create({ name: 'Zebra stew' });
    await t.share();
    expect(JSON.stringify(await t.bob.sync())).not.toContain('Zebra');
    expect(recipeNames(t.db, t.bob.id)).toEqual([]);
    const file = await t.bob.raw('/export?format=json');
    expect(file.status).toBe(200);
    expect(await file.text()).not.toContain('Zebra');
    const { token } = (
      await t.bob.call('POST', '/tokens', {
        name: 'x',
        scope: 'write',
        expiresInDays: null,
      })
    ).body as { token: string };
    const headers = { authorization: `Bearer ${token}` };
    const path = `people/${t.annId}/shared?recipes=0`;
    expect((await t.app.request(`/api/${path}`, { headers })).status).toBe(401);
    expect((await t.app.request(`/api/v1/${path}`, { headers })).status).toBe(
      404,
    );
  });
});

describe('hiding a recipe', () => {
  it('reaches the owner’s devices and keeps an open edit valid', async () => {
    const t = await setup();
    const r = await t.create();
    expect(r.hidden).toBe(false);
    const { rev } = await t.ann.sync();
    const res = await t.hide(r.id);
    expect(res.body).toEqual({ ...r, hidden: true });
    const after = await t.ann.sync(rev);
    expect(after.recipes).toEqual([res.body]);
    await t.hide(r.id);
    expect((await t.ann.sync()).rev).toBe(after.rev);
    // An older client does not know the flag: its edit neither fails nor resets it.
    const put = await t.ann.call('PUT', `/recipes/${r.id}`, update(r));
    expect([put.status, put.body.hidden]).toEqual([200, true]);
  });
});

describe('photos of shared recipes', () => {
  it('open for the recipe and its steps, asked again every time', async () => {
    const t = await setup();
    const [cover, step] = [await t.upload(), await t.upload()];
    await t.create({
      photoId: cover,
      steps: [{ text: 'Boil', photoId: step }],
    });
    await t.share();
    for (const id of [cover, step]) {
      const res = await t.photo(id);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('image/webp');
      expect(res.headers.get('cache-control')).toBe('private, no-cache');
      const etag = res.headers.get('etag')!;
      const again = await t.photo(id, { 'if-none-match': etag });
      expect(again.status).toBe(304);
      expect(again.headers.get('cache-control')).toBe('private, no-cache');
      const full = await t.photo(id, { 'if-none-match': etag }, '?size=full');
      expect(full.status).toBe(200);
      expect(full.headers.get('content-type')).toBe('image/jpeg');
    }
    expect((await t.photo(cover, {}, '?size=x')).status).toBe(400);
  });

  it('are 404 at the old address once hidden or closed (AC-A.5, B.9)', async () => {
    const t = await setup();
    const [cover, step] = [await t.upload(), await t.upload()];
    const { id } = await t.create({
      photoId: cover,
      steps: [{ text: 'Boil', photoId: step }],
    });
    await t.share();
    const etag = (await t.photo(cover)).headers.get('etag')!;
    const gone = async () => {
      for (const p of [cover, step])
        for (const headers of [
          {},
          { 'if-none-match': etag },
          { 'if-none-match': '*' },
        ]) {
          const res = await t.photo(p, headers as Record<string, string>);
          expect([res.status, await res.json()]).toEqual(NOT_FOUND);
        }
    };
    await t.hide(id);
    await gone();
    await t.hide(id, false);
    expect((await t.photo(step)).status).toBe(200);
    await t.share(false);
    await gone();
  });

  it('do not open the owner’s other photos', async () => {
    const t = await setup();
    await t.create();
    await t.share();
    const other = await t.upload();
    expect(existsSync(photoPath(t.dataDir, t.ann.id, other, 'preview')!)).toBe(
      true,
    );
    const { status } = await t.ann.call('POST', '/meals', {
      ...meal(0),
      items: [{ ...meal(0).items[0]!, source: 'manual', recipeId: undefined }],
      photoId: other,
    });
    expect(status).toBe(201);
    for (const id of [other, 'x', '..%2F..%2Fx', 'A'.repeat(22)])
      expect((await t.photo(id)).status).toBe(404);
  });
});
