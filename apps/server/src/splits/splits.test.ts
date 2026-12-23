import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  uuid,
  type Meal,
  type MealItemInput,
  type NewPeopleInvite,
  type Person,
  type ReadyDish,
  type Split,
  type SplitResult,
  type SyncResponse,
} from '@oct/shared';
import { createSession } from '../auth/session.js';
import { photoPath, savePhoto } from '../photos/store.js';
import { sweepPhotos } from '../photos/sweep.js';
import { testApp } from '../test/app.js';

const DAY = 86_400_000;
const dirs: string[] = [];

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await Promise.all(
    dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })),
  );
});

const pizza: MealItemInput = {
  name: 'Secret pizza',
  grams: 301,
  unit: 'g',
  kcal: 800,
  proteinG: 33,
  fatG: 30,
  carbsG: 95,
  micros: { fiberG: 7 },
  source: 'ai',
  aiGrams: 300,
};
const tea: MealItemInput = {
  name: 'Tea',
  grams: 200,
  unit: 'ml',
  kcal: 2,
  proteinG: 0,
  fatG: 0,
  carbsG: 0,
  source: 'manual',
};
const quick: MealItemInput = {
  source: 'quick',
  name: 'Cake',
  kcal: 501,
  proteinG: 5,
  fatG: 6,
  carbsG: 7,
};

/** Ann (admin), Bob and Eve; Ann and Bob are linked. */
async function setup() {
  const dataDir = await mkdtemp(join(tmpdir(), 'oct-splits-'));
  dirs.push(dataDir);
  const t = testApp({ DATA_DIR: dataDir });
  const addUser = (name: string, role = 'user') => {
    const id = t.db
      .prepare(
        'INSERT INTO users (email, name, role, webauthn_user_id, created_at) VALUES (?, ?, ?, randomblob(16), 0) RETURNING id',
      )
      .pluck()
      .get(`${name.toLowerCase()}@example.com`, name, role) as number;
    const token = createSession(
      { req: { header: () => undefined } } as unknown as Parameters<
        typeof createSession
      >[0],
      t.db,
      id,
    );
    const raw = (method: string, path: string, body?: unknown) =>
      t.app.request(`/api${path}`, {
        method,
        headers: {
          'content-type': 'application/json',
          origin: 'http://localhost:3000',
          cookie: `oct_session=${token}`,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    const call = async <T = unknown>(
      method: string,
      path: string,
      body?: unknown,
    ) => {
      const res = await raw(method, path, body);
      const text = await res.text();
      return {
        status: res.status,
        body: (text ? JSON.parse(text) : null) as T,
      };
    };
    const sync = async (since = 0) =>
      (await call<SyncResponse>('GET', `/sync?since=${since}`)).body;
    const files = () =>
      readdir(join(dataDir, 'photos', String(id))).catch(() => []);
    return { id, raw, call, sync, files };
  };
  const ann = addUser('Ann', 'admin');
  const bob = addUser('Bob');
  const eve = addUser('Eve');
  const link = async () => {
    const { code } = (
      await ann.call<NewPeopleInvite>('POST', '/people/invites')
    ).body;
    const res = await bob.call<Person>('POST', '/people/invites/accept', {
      code,
    });
    return { anns: (await ann.sync()).people![0]!.id, bobs: res.body.id };
  };
  const { anns: personId, bobs } = await link();

  const photo = async () =>
    savePhoto(
      dataDir,
      ann.id,
      await sharp({
        create: { width: 40, height: 30, channels: 3, background: '#a33' },
      })
        .withExif({ IFD0: { Copyright: 'Ann' } })
        .jpeg()
        .toBuffer(),
    );
  const addMeal = async (items: MealItemInput[], withPhoto = false) => {
    const res = await ann.call<Meal>('POST', '/meals', {
      clientId: uuid(),
      eatenAt: '2026-05-01T12:00:00.000Z',
      tzOffsetMin: 0,
      localDate: '2026-05-01',
      mealType: 'lunch',
      ...(withPhoto && { photoId: await photo() }),
      items,
    });
    expect(res.status).toBe(201);
    return res.body;
  };
  const input = (meal: Meal, over: object = {}) => ({
    clientId: uuid(),
    personId,
    mealClientId: meal.clientId,
    baseRev: meal.editRev,
    parts: 2,
    mine: 1,
    withPhoto: meal.photo !== null,
    ...over,
  });
  const send = async (meal: Meal, over: object = {}) => {
    const res = await ann.call<SplitResult>(
      'POST',
      '/splits',
      input(meal, over),
    );
    expect(res.status).toBe(201);
    return { split: res.body.split, meal: res.body.meal! };
  };
  const readMeal = async (id: number) =>
    (await ann.call<Meal>('GET', `/meals/${id}`)).body;
  const act = (id: number, action: string, body?: object) =>
    ann.call<SplitResult>('POST', `/splits/${id}/${action}`, body);
  const copyId = (id: number) =>
    t.db
      .prepare('SELECT photo_id FROM splits WHERE id = ?')
      .pluck()
      .get(id) as string;
  const count = () =>
    t.db.prepare('SELECT COUNT(*) FROM splits').pluck().get() as number;
  return {
    ...t,
    dataDir,
    ann,
    bob,
    eve,
    link,
    personId,
    bobs,
    addMeal,
    input,
    send,
    readMeal,
    act,
    copyId,
    count,
  };
}

const code = (c: string) => ({ error: { code: c } });
/** What a person ate, without server marks. */
const dishes = (m: Meal) =>
  m.items.map(({ name, grams, kcal, proteinG, micros, givenG }) => ({
    name,
    grams,
    kcal,
    proteinG,
    micros,
    givenG,
  }));

describe('sending', () => {
  it('splits the meal and offers the rest in one go (AC-B.4, AC-B.7)', async () => {
    const t = await setup();
    const meal = await t.addMeal([pizza, quick], true);
    const { split, meal: mine } = await t.send(meal);
    expect(split).toEqual({
      id: split.id,
      mealClientId: meal.clientId,
      toName: 'Bob',
      status: 'pending',
      parts: 2,
      mine: 1,
      expiresAt: split.expiresAt,
      restored: false,
      seen: false,
    });
    expect(Date.parse(split.expiresAt) - Date.now()).toBeGreaterThan(
      7 * DAY - 60_000,
    );
    expect(mine).toMatchObject({ split: true, recognized: true });
    expect(mine.items[0]).toMatchObject({ grams: 150.5, givenG: 150.5 });
    expect(mine.items[1]).toMatchObject({ grams: null, kcal: 251 });
    const row = t.db.prepare('SELECT * FROM splits').get() as {
      items: string;
      prev_day: number;
    };
    const [p, q] = JSON.parse(row.items) as { given: MealItemInput }[];
    expect(p!.given).toMatchObject({ grams: 150.5 });
    expect(p!.given.kcal + mine.items[0]!.kcal).toBe(800);
    expect(q!.given).toMatchObject({ kcal: 250 });
    expect(row.prev_day).toBe(0);

    const { splits, people } = await t.ann.sync();
    expect(splits).toEqual([split]);
    expect(people![0]!.lastSharedAt).not.toBeNull();
    // Nothing reaches the recipient's diary, nor the third user.
    expect((await t.bob.sync()).meals).toEqual([]);
    expect((await t.bob.sync()).splits).toBeUndefined();
  });

  it('splits one dish and leaves the others', async () => {
    const t = await setup();
    const meal = await t.addMeal([pizza, tea]);
    const { meal: mine } = await t.send(meal, { dish: 0, parts: 4 });
    expect(mine.items[0]!.givenG).toBeCloseTo(225.7, 5);
    expect(dishes(mine)[1]).toEqual(dishes(meal)[1]);
    const bad = await t.ann.call('POST', '/splits', t.input(mine, { dish: 2 }));
    expect(bad.status).toBe(400);
  });

  it('answers a repeat with the first result, also of a parallel request', async () => {
    const t = await setup();
    const meal = await t.addMeal([pizza], true);
    const body = t.input(meal);
    const both = await Promise.all([
      t.ann.call<SplitResult>('POST', '/splits', body),
      t.ann.call<SplitResult>('POST', '/splits', body),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(both[0]!.body).toEqual(both[1]!.body);
    // Before any other check: the link may be gone by the repeat.
    await t.ann.call('DELETE', `/people/${t.personId}`);
    const late = await t.ann.call<SplitResult>('POST', '/splits', body);
    expect(late.status).toBe(200);
    expect(late.body.split.status).toBe('canceled');
    expect(t.count()).toBe(1);
    expect((await t.readMeal(meal.id)).items[0]!.grams).toBe(150.5);
  });

  it('leaves one copy of the photo after a parallel repeat', async () => {
    const t = await setup();
    const body = t.input(await t.addMeal([pizza], true));
    await Promise.all([
      t.ann.call('POST', '/splits', body),
      t.ann.call('POST', '/splits', body),
    ]);
    expect(await t.bob.files()).toHaveLength(2);
  });

  it('refuses before anything is copied or changed (AC-A.11, E-2, E-9)', async () => {
    const t = await setup();
    const meal = await t.addMeal([pizza], true);
    const refused = async (over: object, status: number, c: string) => {
      const res = await t.ann.call('POST', '/splits', t.input(meal, over));
      expect(res.status).toBe(status);
      expect(res.body).toMatchObject(code(c));
    };
    await refused({ baseRev: meal.editRev! - 1 }, 409, 'edit_conflict');
    // Eve is not linked, and the number of Bob's own row is not Ann's.
    await refused({ personId: t.bobs }, 409, 'split_not_allowed');
    await refused({ personId: 999 }, 409, 'split_not_allowed');
    await refused({ mealClientId: uuid() }, 404, 'not_found');
    await refused({ mine: 2 }, 400, 'validation_failed');
    await refused({ parts: 13 }, 400, 'validation_failed');
    await t.ann.call('PATCH', `/people/${t.personId}`, { shareDishes: false });
    await refused({}, 409, 'split_not_allowed');
    await t.ann.call('PATCH', `/people/${t.personId}`, { shareDishes: true });
    // The other side's switch does not matter.
    await t.bob.call('PATCH', `/people/${t.bobs}`, { shareDishes: false });

    const crumb = await t.addMeal([{ ...tea, grams: 0.1 }]);
    const small = await t.ann.call('POST', '/splits', t.input(crumb));
    expect(small).toMatchObject({ status: 400, body: code('split_too_small') });

    expect(await t.bob.files()).toEqual([]);
    expect(existsSync(join(t.dataDir, 'photos', String(t.bob.id)))).toBe(false);
    expect(await t.readMeal(meal.id)).toEqual(meal);

    let last = await t.addMeal([{ ...tea, grams: 5000 }]);
    for (let i = 0; i < 20; i++)
      last = (await t.send(last, { parts: 12, mine: 11 })).meal;
    await refused({}, 409, 'split_limit');
    // Overdue ones do not count, swept or not.
    t.db.prepare('UPDATE splits SET expires_at = 1').run();
    await t.send(meal);
  });

  it('changes nothing when the photo cannot be copied (E-10)', async () => {
    const t = await setup();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const meal = await t.addMeal([pizza], true);
    // The preview is copied first, then the full photo is missing.
    await rm(photoPath(t.dataDir, t.ann.id, meal.photo!.id, 'full')!);
    const body = t.input(meal);
    const res = await t.ann.call('POST', '/splits', body);
    expect(res).toMatchObject({ status: 500, body: code('photo_copy_failed') });
    expect(await t.readMeal(meal.id)).toEqual(meal);
    expect(t.count()).toBe(0);
    expect(await t.bob.files()).toEqual([]);
    expect(JSON.stringify(log.mock.calls)).not.toContain('Secret');
    // The same request without the photo goes through.
    expect(
      (await t.ann.call('POST', '/splits', { ...body, withPhoto: false }))
        .status,
    ).toBe(201);

    const bare = await t.addMeal([tea]);
    expect(
      await t.ann.call('POST', '/splits', t.input(bare, { withPhoto: true })),
    ).toMatchObject({ status: 500, body: code('photo_copy_failed') });
  });

  it('stays out of the export, API v1 and MCP; the webhook is a plain update (AC-I.4)', async () => {
    const t = await setup();
    t.db
      .prepare(
        `INSERT INTO webhooks (user_id, name, url, secret_enc, events, created_at)
         VALUES (?, 'x', 'https://example.com', 'x', '["meal.saved"]', 0)`,
      )
      .run(t.ann.id);
    const meal = await t.addMeal([pizza]);
    t.db.prepare('DELETE FROM webhook_outbox').run();
    await t.send(meal);
    const sent = t.db
      .prepare('SELECT body FROM webhook_outbox')
      .pluck()
      .all() as string[];
    expect(sent).toHaveLength(1);
    expect(JSON.parse(sent[0]!)).toMatchObject({ data: { action: 'updated' } });
    expect(sent[0]).not.toContain('Bob');
    const file = await (await t.ann.raw('GET', '/export')).text();
    expect(file).toContain('Secret pizza');
    expect(file).not.toMatch(/Bob|"splits"/);
    for (const path of ['/v1/splits', '/splits'])
      expect((await t.ann.raw('GET', path)).status).not.toBe(200);
  });
});

describe('getting the whole back', () => {
  const total = (m: Meal) => m.items.reduce((s, i) => s + (i.grams ?? 0), 0);

  it('returns an untouched meal exactly to its values, once (AC-B.8, AC-D.6)', async () => {
    const t = await setup();
    // Two identical dishes: each is matched once.
    const meal = await t.addMeal([pizza, quick, tea, tea]);
    const { split } = await t.send(meal, { parts: 7, mine: 3 });
    const res = await t.act(split.id, 'recall', { restore: true });
    expect(res.status).toBe(200);
    expect(res.body.split).toMatchObject({
      status: 'recalled',
      restored: true,
    });
    expect(dishes(res.body.meal!)).toEqual(dishes(meal));
    expect(res.body.meal!.split).toBe(false);
    expect(t.db.prepare('SELECT items FROM splits').pluck().get()).toBeNull();
    for (const [action, body] of [
      ['restore', undefined],
      ['recall', { restore: true }],
    ] as const)
      expect(await t.act(split.id, action, body)).toMatchObject({
        status: 409,
        body: {
          error: {
            code: 'split_closed',
            details: { status: 'recalled', restored: true },
          },
        },
      });
    expect((await t.readMeal(meal.id)).items).toHaveLength(4);
  });

  it('adds the given part as a dish when the dish was edited or deleted', async () => {
    const t = await setup();
    const meal = await t.addMeal([pizza, tea]);
    const { split, meal: mine } = await t.send(meal);
    await t.ann.call('PATCH', `/meals/${meal.id}`, {
      items: [{ ...pizza, grams: 100, aiGrams: undefined, givenG: 150.5 }],
    });
    await t.act(split.id, 'recall', { restore: false });
    const { meal: back } = (await t.act(split.id, 'restore')).body;
    expect(back!.items.map((i) => [i.name, i.grams, i.givenG])).toEqual([
      ['Secret pizza', 100, null],
      ['Secret pizza', 150.5, null],
      ['Tea', 100, null],
    ]);
    // Edited since the split: the mark stays.
    expect(back!.split).toBe(true);
    expect(mine.items).toHaveLength(2);
  });

  it.each([
    ['first, then second', [0, 1]],
    ['second, then first', [1, 0]],
  ])('undoes two splits of a ready dish: %s', async (_, order) => {
    const t = await setup();
    const recipe = await t.ann.call<{ id: number }>('POST', '/recipes', {
      name: 'Stew',
      cookedG: 1000,
      servings: 4,
      note: null,
      photoId: null,
      ingredients: [
        {
          name: 'Beef',
          grams: 1000,
          kcal: 1500,
          proteinG: 200,
          fatG: 80,
          carbsG: 0,
          source: 'manual',
        },
      ],
      steps: [],
      per100: null,
      servingG: null,
    });
    expect(recipe.status).toBe(201);
    const ready = (
      await t.ann.call<ReadyDish>('POST', '/ready-dishes', {
        recipeId: recipe.body.id,
        cookedG: 1000,
      })
    ).body;
    const meal = await t.addMeal([
      {
        name: 'Stew',
        grams: 400,
        unit: 'g',
        kcal: 600,
        proteinG: 80,
        fatG: 32,
        carbsG: 0,
        source: 'recipe',
        recipeId: recipe.body.id,
        readyDishId: ready.id,
      },
    ]);
    const taken = (m: Meal) =>
      m.items.reduce(
        (s, i) =>
          i.readyDishId === ready.id ? s + i.grams! + (i.givenG ?? 0) : s,
        0,
      );
    const a = await t.send(meal);
    const b = await t.send(a.meal);
    expect(taken(b.meal)).toBe(400);
    let now = b.meal;
    for (const n of order) {
      const res = await t.act([a, b][n]!.split.id, 'recall', { restore: true });
      expect(res.status).toBe(200);
      now = res.body.meal!;
      expect(taken(now)).toBe(400);
    }
    expect(total(now)).toBe(400);
    expect(now.kcal).toBeCloseTo(600, 6);
    expect(now.items.every((i) => i.givenG === null)).toBe(true);
  });

  it('refuses without the meal and leaves the offer waiting', async () => {
    const t = await setup();
    const meal = await t.addMeal([pizza], true);
    const { split } = await t.send(meal);
    await t.ann.call('DELETE', `/meals/${meal.id}`);
    expect(await t.act(split.id, 'recall', { restore: true })).toMatchObject({
      status: 409,
      body: code('split_meal_gone'),
    });
    expect((await t.ann.sync()).splits![0]!.status).toBe('pending');
    // E-1: the offer and its photo outlive the sender's meal.
    expect(await t.bob.files()).toHaveLength(2);
    expect(await t.act(split.id, 'recall', { restore: false })).toMatchObject({
      status: 200,
      body: { split: { status: 'recalled', restored: false }, meal: null },
    });
  });

  it('keeps an accepted part given (AC-D.7)', async () => {
    const t = await setup();
    const { split } = await t.send(await t.addMeal([pizza]));
    t.db.prepare("UPDATE splits SET status = 'accepted'").run();
    for (const [action, body] of [
      ['restore', undefined],
      ['recall', { restore: false }],
    ] as const)
      expect(await t.act(split.id, action, body)).toMatchObject({
        status: 409,
        body: { error: { details: { status: 'accepted' } } },
      });
  });

  it('closes an overdue offer first: recall says so, restore works', async () => {
    const t = await setup();
    const meal = await t.addMeal([pizza], true);
    const { split } = await t.send(meal);
    t.db.prepare('UPDATE splits SET expires_at = 1').run();
    expect(await t.act(split.id, 'recall', { restore: true })).toMatchObject({
      status: 409,
      body: { error: { code: 'split_closed', details: { status: 'expired' } } },
    });
    expect(await t.bob.files()).toEqual([]);
    const res = await t.act(split.id, 'restore');
    expect(res.body.split).toMatchObject({ status: 'expired', restored: true });
    expect(dishes(res.body.meal!)).toEqual(dishes(meal));
  });

  it('marks the news as seen once closed, for all devices', async () => {
    const t = await setup();
    const { split } = await t.send(await t.addMeal([pizza]));
    expect((await t.act(split.id, 'seen')).body.split.seen).toBe(false);
    await t.act(split.id, 'recall', { restore: false });
    const { rev } = await t.ann.sync();
    expect((await t.act(split.id, 'seen')).body.split.seen).toBe(true);
    expect((await t.ann.sync(rev)).splits).toMatchObject([{ seen: true }]);
    const after = (await t.ann.sync()).rev;
    await t.act(split.id, 'seen');
    expect((await t.ann.sync(after)).splits).toBeUndefined();
  });

  it('answers 404 to anyone but the sender (AC-H.5)', async () => {
    const t = await setup();
    const { split } = await t.send(await t.addMeal([pizza]));
    for (const user of [t.bob, t.eve])
      for (const [action, body] of [
        ['recall', { restore: false }],
        ['restore', undefined],
        ['seen', undefined],
      ] as const)
        expect(
          (await user.call('POST', `/splits/${split.id}/${action}`, body))
            .status,
        ).toBe(404);
  });
});

describe('the photo of an offer', () => {
  const get = (
    u: { raw: (m: string, p: string) => Response | Promise<Response> },
    id: string,
  ) => u.raw('GET', `/photos/${id}?size=full`);

  it('is a copy without metadata, readable only by the recipient and never cached (AC-H.2)', async () => {
    const t = await setup();
    const { split } = await t.send(await t.addMeal([pizza], true));
    const id = t.copyId(split.id);
    const res = await get(t.bob, id);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect((await sharp(await res.arrayBuffer()).metadata()).exif).toBe(
      undefined,
    );
    expect((await get(t.ann, id)).status).toBe(404);
    expect((await get(t.eve, id)).status).toBe(404);
    // Nor can it be put into a meal while it is only offered.
    const meal = {
      clientId: uuid(),
      eatenAt: '2026-05-01T12:00:00.000Z',
      tzOffsetMin: 0,
      localDate: '2026-05-01',
      mealType: 'lunch',
      photoId: id,
      items: [tea],
    };
    expect((await t.bob.call('POST', '/meals', meal)).body).toMatchObject(
      code('photo_in_use'),
    );
    // Accepted: an ordinary photo of the recipient's.
    t.db.prepare("UPDATE splits SET status = 'accepted'").run();
    expect((await get(t.bob, id)).headers.get('cache-control')).toContain(
      'immutable',
    );
    expect((await t.bob.call('POST', '/meals', meal)).status).toBe(201);
  });

  it('is only a preview when the sender has only that', async () => {
    const t = await setup();
    const meal = await t.addMeal([pizza], true);
    t.db.prepare('UPDATE meals SET photo_full = 0').run();
    await t.send(meal);
    expect(await t.bob.files()).toEqual([expect.stringMatching(/\.webp$/)]);
  });

  it.each([
    [
      'recall',
      async (t: Awaited<ReturnType<typeof setup>>, s: Split) => {
        await t.act(s.id, 'recall', { restore: false });
      },
    ],
    [
      'expiry',
      async (t: Awaited<ReturnType<typeof setup>>) => {
        await sweepPhotos(t.db, t.dataDir, Date.now() + 7 * DAY + 1000);
      },
    ],
    [
      'removal of the link by the recipient',
      async (t: Awaited<ReturnType<typeof setup>>) => {
        await t.bob.call('DELETE', `/people/${t.bobs}`);
      },
    ],
  ])('is gone after %s (AC-H.6)', async (_, close) => {
    const t = await setup();
    const { split } = await t.send(await t.addMeal([pizza], true));
    const id = t.copyId(split.id);
    const { rev } = await t.ann.sync();
    await close(t, split);
    expect((await get(t.bob, id)).status).toBe(404);
    expect(await t.bob.files()).toEqual([]);
    // The sender's own photo stays (the sweep may leave only its preview).
    expect(await t.ann.files()).not.toEqual([]);
    expect((await t.ann.sync(rev)).splits).toHaveLength(1);
  });

  it('is closed at once, and a file that stayed goes with the next sweep', async () => {
    const t = await setup();
    const { split } = await t.send(await t.addMeal([pizza], true));
    const id = t.copyId(split.id);
    // Overdue, not swept yet.
    t.db.prepare('UPDATE splits SET expires_at = 1').run();
    expect((await get(t.bob, id)).status).toBe(404);
    // As if the removal after the recall had failed.
    t.db.prepare("UPDATE splits SET status = 'recalled'").run();
    expect(await t.bob.files()).toHaveLength(2);
    await sweepPhotos(t.db, t.dataDir, Date.now());
    expect(await t.bob.files()).toEqual([]);
  });

  it('outlives the sweep while the offer waits', async () => {
    const t = await setup();
    await t.send(await t.addMeal([pizza], true));
    // Older than an abandoned upload may be.
    t.db.prepare('UPDATE splits SET expires_at = ?').run(Date.now() + 90 * DAY);
    await sweepPhotos(t.db, t.dataDir, Date.now() + 40 * DAY);
    expect(await t.bob.files()).toHaveLength(2);
  });
});

it('drops a closed offer 30 days later only without its meal', async () => {
  const t = await setup();
  const kept = await t.addMeal([pizza]);
  const gone = await t.addMeal([pizza]);
  await t.send(kept);
  await t.send(gone);
  await t.ann.call('DELETE', `/meals/${gone.id}`);
  await sweepPhotos(t.db, t.dataDir, Date.now() + 8 * DAY);
  expect(t.count()).toBe(2);
  await sweepPhotos(t.db, t.dataDir, Date.now() + 38 * DAY);
  expect((await t.ann.sync()).splits).toMatchObject([
    { mealClientId: kept.clientId, status: 'expired' },
  ]);
});

describe('a deleted account (AC-H.7)', () => {
  it('of the recipient: the offer is canceled, the name forgotten, the whole can be restored', async () => {
    const t = await setup();
    const old = await t.addMeal([tea]);
    const { split: before } = await t.send(old);
    // Closed long ago, over an older link.
    await t.ann.call('DELETE', `/people/${t.personId}`);
    const { anns } = await t.link();
    const meal = await t.addMeal([pizza], true);
    const { split } = await t.send(meal, { personId: anns });
    const res = await t.ann.call('DELETE', `/admin/users/${t.bob.id}`);
    expect(res.status).toBe(204);
    expect((await t.ann.sync()).splits).toMatchObject([
      { id: before.id, toName: null, status: 'canceled' },
      { id: split.id, toName: null, status: 'canceled' },
    ]);
    expect(await t.bob.files()).toEqual([]);
    const back = await t.act(split.id, 'restore');
    expect(dishes(back.body.meal!)).toEqual(dishes(meal));
  });

  it('of the sender: waiting photos go, the photo of an accepted part stays', async () => {
    const t = await setup();
    const taken = await t.send(await t.addMeal([pizza], true));
    t.db.prepare("UPDATE splits SET status = 'accepted'").run();
    const kept = t.copyId(taken.split.id);
    await t.send(await t.addMeal([pizza], true));
    expect(await t.bob.files()).toHaveLength(4);
    t.db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(t.eve.id);
    await t.eve.call('DELETE', `/admin/users/${t.ann.id}`);
    expect(t.count()).toBe(0);
    expect((await t.bob.files()).sort()).toEqual([
      `${kept}.jpg`,
      `${kept}.webp`,
    ]);
    expect(
      (await readFile(photoPath(t.dataDir, t.bob.id, kept, 'full')!)).length,
    ).toBeGreaterThan(0);
  });
});
