import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  inputItem,
  readyLeftG,
  uuid,
  type Meal,
  type MealItemInput,
  type Micros,
  type NewPeopleInvite,
  type Offer,
  type Person,
  type ReadyDish,
  type Split,
  type SplitResult,
  type SplitsRestoreResult,
  type SyncResponse,
} from '@oct/shared';
import { saveDayMicros, type DayDish } from '../ai/dayMicros.js';
import { createSession } from '../auth/session.js';
import { commitMeals } from '../imports/commit.js';
import { reportInput } from '../reports/routes.js';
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

const part = (
  name: string,
  grams: number,
  id = 'plate',
  whole = 'Rice plate',
): MealItemInput => ({
  name,
  grams,
  unit: 'g',
  kcal: grams * 2,
  proteinG: grams / 10,
  fatG: grams / 20,
  carbsG: grams / 5,
  source: 'manual',
  partOf: { id, name: whole },
});
/** A dish with three parts. */
const plate = [part('Rice', 200), part('Chicken', 120), part('Sauce', 30.5)];
const groups = (m: { items: Meal['items'] | Offer['items'] }) =>
  m.items.map((i) => [i.name, i.grams, i.partOf?.name ?? null]);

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

/** A ready dish of Ann's. */
async function cookStew(t: Awaited<ReturnType<typeof setup>>, cookedG = 1000) {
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
      cookedG,
    })
  ).body;
  return { recipeId: recipe.body.id, ready };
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
      dishName: null,
      status: 'pending',
      parts: 2,
      mine: 1,
      expiresAt: split.expiresAt,
      restored: false,
      seen: false,
      given: [
        { name: 'Secret pizza', kcal: expect.closeTo(400, 6) },
        { name: 'Cake', kcal: 250 },
      ],
      hidden: false,
      whole: false,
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
    const { split, meal: mine } = await t.send(meal, { dish: 0, parts: 4 });
    // Which dish it was, for the sender only.
    expect(split.dishName).toBe(pizza.name);
    expect((await t.ann.sync()).splits).toEqual([split]);
    expect(JSON.stringify((await t.bob.sync()).offers)).not.toContain(
      'dishName',
    );
    expect(mine.items[0]!.givenG).toBeCloseTo(225.7, 5);
    expect(dishes(mine)[1]).toEqual(dishes(meal)[1]);
    const bad = await t.ann.call('POST', '/splits', t.input(mine, { dish: 2 }));
    expect(bad.status).toBe(400);
  });

  it('splits a dish with all its parts by one share (ADR-0084 §8)', async () => {
    const t = await setup();
    // The parts need not stand together.
    const meal = await t.addMeal([plate[0]!, tea, plate[1]!, plate[2]!]);
    const { split, meal: mine } = await t.send(meal, {
      dish: { partOfId: 'plate' },
      parts: 4,
    });
    expect(split.dishName).toBe('Rice plate');
    expect(mine.items.map((i) => [i.name, i.grams, i.givenG])).toEqual([
      ['Rice', 50, 150],
      ['Tea', 200, null],
      ['Chicken', 30, 90],
      ['Sauce', 7.6, 22.9],
    ]);
    expect(mine.items.map((i) => i.partOf?.id)).toEqual([
      'plate',
      undefined,
      'plate',
      'plate',
    ]);
  });

  it('names the part that is too small, and refuses an unknown dish', async () => {
    const t = await setup();
    const meal = await t.addMeal([tea, plate[0]!, part('Salt', 0.1)]);
    const refused = async (partOfId: string) =>
      t.ann.call('POST', '/splits', t.input(meal, { dish: { partOfId } }));
    expect(await refused('plate')).toEqual({
      status: 400,
      body: { error: { code: 'split_too_small', details: { name: 'Salt' } } },
    });
    expect(await refused('other')).toMatchObject({
      status: 400,
      body: code('validation_failed'),
    });
    expect(await t.readMeal(meal.id)).toEqual(meal);
    expect(t.count()).toBe(0);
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
    await refused({ mealClientId: 'import:999:1' }, 404, 'not_found');
    await refused({ mealClientId: 'import:1:x' }, 400, 'validation_failed');
    await refused({ mealClientId: 'gone:1' }, 400, 'validation_failed');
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

  it('is a new revision of the same meal each time: Health writes over its entry (AC-I.1)', async () => {
    const t = await setup();
    const meal = await t.addMeal([pizza]);
    const { split, meal: part } = await t.send(meal);
    const { meal: back } = (await t.act(split.id, 'recall', { restore: true }))
      .body;
    for (const [before, after] of [
      [meal, part],
      [part, back!],
    ] as const) {
      expect(after.clientId).toBe(meal.clientId);
      expect(after.editRev).toBeGreaterThan(before.editRev!);
    }
    const synced = (await t.ann.sync()).meals;
    expect(synced).toMatchObject([{ editRev: back!.editRev }]);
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

  describe('of a dish with parts (ADR-0084 §8)', () => {
    const wholePlate = plate.map((i) => [
      i.name,
      i.source === 'quick' ? null : i.grams,
      'Rice plate',
    ]);
    const dish = { partOfId: 'plate' };
    const patch = async (t: Setup, meal: Meal, items: MealItemInput[]) => {
      const res = await t.ann.call<Meal>('PATCH', `/meals/${meal.id}`, {
        items,
      });
      expect(res.status).toBe(200);
      return res.body;
    };
    const undo = async (t: Setup, id: number) => {
      const res = await t.act(id, 'recall', { restore: true });
      expect(res.status).toBe(200);
      return res.body.meal!;
    };

    it('untouched: exactly as it was', async () => {
      const t = await setup();
      const meal = await t.addMeal([...plate, tea]);
      const { split } = await t.send(meal, { dish, parts: 7, mine: 3 });
      const back = await undo(t, split.id);
      expect(back.items).toEqual(meal.items);
    });

    it('taken apart: whole weights, the rows stay separate', async () => {
      const t = await setup();
      const meal = await t.addMeal(plate);
      const { split, meal: mine } = await t.send(meal, { dish });
      await patch(
        t,
        meal,
        mine.items.map((i) => ({ ...inputItem(i), partOf: null })),
      );
      const back = await undo(t, split.id);
      expect(dishes(back)).toEqual(dishes(meal));
      expect(back.items.map((i) => i.partOf)).toEqual([null, null, null]);
    });

    it('renamed: whole weights under the new name', async () => {
      const t = await setup();
      const meal = await t.addMeal(plate);
      const { split, meal: mine } = await t.send(meal, { dish });
      await patch(
        t,
        meal,
        mine.items.map((i) => ({
          ...inputItem(i),
          partOf: { id: 'plate', name: 'Lunch box' },
        })),
      );
      const back = await undo(t, split.id);
      expect(dishes(back)).toEqual(dishes(meal));
      expect(back.items.map((i) => i.partOf?.name)).toEqual(
        Array(3).fill('Lunch box'),
      );
    });

    it('deleted: the given parts come back as the dish', async () => {
      const t = await setup();
      const meal = await t.addMeal([...plate, tea]);
      const { split } = await t.send(meal, { dish });
      await patch(t, meal, [tea]);
      expect(groups(await undo(t, split.id))).toEqual([
        ['Tea', 200, null],
        ['Rice', 100, 'Rice plate'],
        ['Chicken', 60, 'Rice plate'],
        ['Sauce', 15.2, 'Rice plate'],
      ]);
    });

    it('one part of three deleted: its given share joins the dish', async () => {
      const t = await setup();
      const meal = await t.addMeal(plate);
      const { split, meal: mine } = await t.send(meal, { dish });
      await patch(t, meal, mine.items.slice(0, 2).map(inputItem));
      expect(groups(await undo(t, split.id))).toEqual([
        ['Rice', 200, 'Rice plate'],
        ['Chicken', 120, 'Rice plate'],
        ['Sauce', 15.2, 'Rice plate'],
      ]);
    });

    it('one part split and deleted: it returns to its dish', async () => {
      const t = await setup();
      const meal = await t.addMeal(plate);
      const { split, meal: mine } = await t.send(meal, { dish: 1 });
      await patch(t, meal, [mine.items[0]!, mine.items[2]!].map(inputItem));
      expect(groups(await undo(t, split.id))).toEqual([
        ['Rice', 200, 'Rice plate'],
        ['Sauce', 30.5, 'Rice plate'],
        ['Chicken', 60, 'Rice plate'],
      ]);
    });

    it('two identical dishes: the one that was split', async () => {
      const t = await setup();
      const second = plate.map((i) => ({
        ...i,
        partOf: { id: 'second', name: 'Rice plate' },
      }));
      const a = await t.send(await t.addMeal([...plate, ...second]), { dish });
      const b = await t.send(a.meal, { dish: { partOfId: 'second' } });
      const back = await undo(t, b.split.id);
      expect(back.items.map((i) => i.grams)).toEqual([
        100, 60, 15.3, 200, 120, 30.5,
      ]);
    });

    it.each([
      ['an equal part', 200],
      ['a part of another weight', 300],
    ])('a changed part leaves %s of another dish alone', async (_, grams) => {
      const t = await setup();
      const first = [part('Rice', grams, 'first'), part('Egg', 50, 'first')];
      const a = await t.send(await t.addMeal([...first, ...plate]), {
        dish: { partOfId: 'first' },
      });
      const b = await t.send(a.meal, { dish });
      const items = b.meal.items.map(inputItem);
      await patch(
        t,
        b.meal,
        items.map((i, n) => (n === 2 ? { ...i, kcal: 1 } : i)),
      );
      const back = await undo(t, b.split.id);
      expect(back.items[0]).toMatchObject({
        grams: grams / 2,
        givenG: grams / 2,
      });
      expect(back.items[2]).toMatchObject({ kcal: 1, givenG: null });
      expect(groups(back).slice(2)).toEqual([
        ['Rice', 100, 'Rice plate'],
        ['Chicken', 120, 'Rice plate'],
        ['Sauce', 30.5, 'Rice plate'],
        ['Rice', 100, 'Rice plate'],
      ]);
    });

    it('a snapshot from before parts keeps the dish the rows are in now', async () => {
      const t = await setup();
      const meal = await t.addMeal(plate);
      const { split } = await t.send(meal, { dish });
      const items = JSON.parse(
        t.db.prepare('SELECT items FROM splits').pluck().get() as string,
      ) as Record<string, MealItemInput>[];
      for (const d of items)
        for (const k of ['before', 'mine', 'given'])
          delete (d[k] as { partOf?: unknown }).partOf;
      t.db.prepare('UPDATE splits SET items = ?').run(JSON.stringify(items));
      expect(groups(await undo(t, split.id))).toEqual(wholePlate);
    });
  });

  it.each([
    ['first, then second', [0, 1]],
    ['second, then first', [1, 0]],
  ])('undoes two splits of a ready dish: %s', async (_, order) => {
    const t = await setup();
    const { recipeId, ready } = await cookStew(t);
    const meal = await t.addMeal([stew(recipeId, ready.id)]);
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

  type Setup = Awaited<ReturnType<typeof setup>>;
  const aiTea: MealItemInput = { ...tea, source: 'ai' };
  const stew = (recipeId: number, readyDishId: number): MealItemInput => ({
    name: 'Stew',
    grams: 400,
    unit: 'g',
    kcal: 600,
    proteinG: 80,
    fatG: 32,
    carbsG: 0,
    source: 'recipe',
    recipeId,
    readyDishId,
  });

  describe('of a portion linked to leftovers or unlinked since the split (ADR-0095 §4)', () => {
    /** 534.5 g of a 3400 g dish, a third given: 356.3 g kept. */
    const portion = async (linked: boolean) => {
      const t = await setup();
      const { recipeId, ready } = await cookStew(t, 3400);
      const whole: MealItemInput = {
        ...stew(recipeId, ready.id),
        grams: 534.5,
        kcal: 801.75,
        micros: { fiberG: 5 },
        ...(!linked && { readyDishId: undefined }),
      };
      const meal = await t.addMeal([whole, tea]);
      const left = async () =>
        readyLeftG(
          ready,
          (await t.ann.sync()).meals.flatMap((m) => m.items),
        );
      /** Saves the meal as the app does, with the first row changed. */
      const edit = async (now: Meal, over: object) => {
        const i = now.items[0]!;
        const res = await t.ann.call<Meal>('PATCH', `/meals/${meal.id}`, {
          items: [
            {
              ...whole,
              grams: i.grams,
              kcal: i.kcal,
              proteinG: i.proteinG,
              fatG: i.fatG,
              carbsG: i.carbsG,
              micros: i.micros,
              givenG: i.givenG ?? undefined,
              readyDishId: i.readyDishId ?? undefined,
              ...over,
            },
            tea,
          ],
        });
        expect(res.status).toBe(200);
        return res.body;
      };
      const third = { dish: 0, parts: 3, mine: 2 };
      const undo = async (id: number) => {
        const res = await t.act(id, 'recall', { restore: true });
        expect(res.status).toBe(200);
        return res.body.meal!;
      };
      return { t, ready, meal, left, edit, third, undo };
    };
    const stews = (m: Meal) => m.items.filter((i) => i.name === 'Stew');
    const sum = (m: Meal, of: (i: Meal['items'][number]) => number | null) =>
      stews(m).reduce((s, i) => s + (of(i) ?? 0), 0);

    it.each(['recall', 'decline'])(
      'untouched: the leftovers never move, after %s too',
      async (how) => {
        const { t, meal, left, third } = await portion(true);
        expect(await left()).toBe(2865.5);
        const { split } = await t.send(meal, third);
        expect(await left()).toBe(2865.5);
        if (how === 'recall')
          await t.act(split.id, 'recall', { restore: false });
        else {
          const offer = (await t.bob.sync()).offers![0]!;
          expect(
            (await t.bob.call('POST', `/offers/${offer.id}/decline`)).status,
          ).toBe(204);
        }
        expect(await left()).toBe(2865.5);
        expect((await t.act(split.id, 'restore')).status).toBe(200);
        expect(await left()).toBe(2865.5);
        await t.ann.call('DELETE', `/meals/${meal.id}`);
        expect(await left()).toBe(3400);
      },
    );

    it('linked: the part comes from the leftovers too, with the values of the row', async () => {
      const { t, ready, meal, left, edit, third, undo } = await portion(false);
      const { split, meal: mine } = await t.send(meal, third);
      expect(await left()).toBe(3400);
      // The ready dish has twice the calories of the recipe.
      const kcal = mine.items[0]!.kcal * 2;
      await edit(mine, { readyDishId: ready.id, kcal });
      expect(await left()).toBe(2865.5);
      const back = await undo(split.id);
      expect(await left()).toBe(2865.5);
      expect(stews(back).map((i) => [i.readyDishId, i.givenG])).toEqual([
        [ready.id, null],
        [ready.id, null],
      ]);
      expect(sum(back, (i) => i.grams)).toBeCloseTo(534.5, 6);
      expect(Math.abs(sum(back, (i) => i.kcal) - 1603.5)).toBeLessThan(1);
      expect(sum(back, (i) => i.micros?.fiberG ?? 0)).toBeCloseTo(5, 1);
      await t.ann.call('DELETE', `/meals/${meal.id}`);
      expect(await left()).toBe(3400);
    });

    it('unlinked: nothing is taken from the leftovers', async () => {
      const { t, meal, left, edit, third, undo } = await portion(true);
      const { split, meal: mine } = await t.send(meal, third);
      await edit(mine, { readyDishId: undefined });
      expect(await left()).toBe(3400);
      const back = await undo(split.id);
      expect(await left()).toBe(3400);
      expect(stews(back).map((i) => i.readyDishId)).toEqual([null, null]);
      expect(sum(back, (i) => i.grams)).toBeCloseTo(534.5, 6);
    });

    it('deleted: the part keeps the link it was given with', async () => {
      const { t, ready, meal, left, third, undo } = await portion(true);
      const { split } = await t.send(meal, third);
      await t.ann.call('PATCH', `/meals/${meal.id}`, { items: [tea] });
      const [part, ...rest] = stews(await undo(split.id));
      expect(rest).toEqual([]);
      expect(part!.readyDishId).toBe(ready.id);
      expect(await left()).toBeCloseTo(3400 - part!.grams!, 6);
    });

    it.each([
      ['linked', 'first', false, [0, 1]],
      ['linked', 'second', false, [1, 0]],
      ['unlinked', 'first', true, [0, 1]],
      ['unlinked', 'second', true, [1, 0]],
    ])(
      '%s between two splits, the %s undone first',
      async (_, __, linked, order) => {
        const { t, ready, meal, left, edit, third, undo } =
          await portion(linked);
        const a = await t.send(meal, third);
        const b = await t.send(
          await edit(a.meal, { readyDishId: linked ? undefined : ready.id }),
          third,
        );
        const expected = linked ? 3400 : 2865.5;
        let now = b.meal;
        for (const n of order) {
          now = await undo([a, b][n]!.split.id);
          expect(await left()).toBe(expected);
        }
        expect(sum(now, (i) => i.grams)).toBeCloseTo(534.5, 6);
        expect(now.items.every((i) => i.givenG === null)).toBe(true);
      },
    );
  });

  /** Saves an estimate for the first dish of the day; a recipe portion is never asked about, so all dishes are read here. */
  const estimate = (t: Setup, micros: Micros) => {
    const day = t.db
      .prepare(
        `SELECT i.id, i.meal_id AS mealId, m.edit_rev AS editRev, i.name, i.grams, i.unit, i.kcal, NULL AS micros
         FROM meal_items i JOIN meals m ON m.id = i.meal_id ORDER BY i.position`,
      )
      .all() as DayDish[];
    expect(
      saveDayMicros(t.db, t.ann.id, day, new Map([[day[0]!.id, micros]]))
        .estimated,
    ).toBe(1);
  };

  it.each([
    ['none before', undefined, { sodiumMg: 10, known: { sodiumMg: 0.5 } }],
    ['fiber before', { fiberG: 2 }, { fiberG: 1, sodiumMg: 10 }],
  ])(
    'micros estimated since the split do not make the dish edited: %s',
    async (_, micros, added) => {
      const t = await setup();
      const meal = await t.addMeal([{ ...aiTea, micros }]);
      const { split } = await t.send(meal);
      estimate(t, added);
      const back = (await t.act(split.id, 'recall', { restore: true })).body
        .meal!;
      expect(dishes(back)).toEqual([
        {
          ...dishes(meal)[0]!,
          micros: { ...added, ...micros, sodiumMg: 20 },
        },
      ]);
    },
  );

  it.each([
    { grams: 90 },
    { name: 'Green tea' },
    { kcal: 5 },
    { proteinG: 1 },
    { fatG: 1 },
    { carbsG: 1 },
  ])('still counts %o as an edit', async (edit) => {
    const t = await setup();
    const { split, meal } = await t.send(await t.addMeal([aiTea]));
    estimate(t, { sodiumMg: 10 });
    const { name, grams, kcal, proteinG, fatG, carbsG } = meal.items[0]!;
    const res = await t.ann.call('PATCH', `/meals/${meal.id}`, {
      items: [
        {
          ...aiTea,
          name,
          grams,
          kcal,
          proteinG,
          fatG,
          carbsG,
          givenG: 100,
          micros: { sodiumMg: 10 },
          ...edit,
        },
      ],
    });
    expect(res.status).toBe(200);
    const back = (await t.act(split.id, 'recall', { restore: true })).body
      .meal!;
    expect(back.items).toHaveLength(2);
    expect(back.items[0]).toMatchObject(edit);
    expect(back.items[1]).toMatchObject({ name: 'Tea', grams: 100 });
  });

  it('two identical dishes, one of them estimated: both are whole, the estimate stays', async () => {
    const t = await setup();
    const { split } = await t.send(await t.addMeal([aiTea, aiTea]));
    estimate(t, { sodiumMg: 10 });
    const back = (await t.act(split.id, 'recall', { restore: true })).body
      .meal!;
    expect(back.items.map((i) => [i.grams, i.givenG, i.micros])).toEqual([
      [200, null, { sodiumMg: 20 }],
      [200, null, null],
    ]);
  });

  it.each([
    ['between, second first', 'between', [1, 0]],
    ['between, first first', 'between', [0, 1]],
    ['after, second first', 'after', [1, 0]],
    ['after, first first', 'after', [0, 1]],
  ])(
    'undoes two splits of a ready dish estimated %s',
    async (_, when, order) => {
      const t = await setup();
      const { recipeId, ready } = await cookStew(t);
      const a = await t.send(await t.addMeal([stew(recipeId, ready.id)]));
      if (when === 'between') estimate(t, { sodiumMg: 100 });
      const b = await t.send(await t.readMeal(a.meal.id));
      if (when === 'after') estimate(t, { sodiumMg: 50 });
      const left = async () =>
        readyLeftG(ready, (await t.readMeal(a.meal.id)).items);
      expect(await left()).toBe(600);
      for (const n of order) {
        const res = await t.act([a, b][n]!.split.id, 'recall', {
          restore: true,
        });
        expect(res.status).toBe(200);
        expect(await left()).toBe(600);
      }
      const now = await t.readMeal(a.meal.id);
      expect(total(now)).toBe(400);
      expect(now.kcal).toBeCloseTo(600, 6);
      if (order[0] === 1) {
        expect(now.items).toHaveLength(1);
        expect(now.items[0]!.micros).toEqual({ sodiumMg: 200 });
      }
    },
  );

  it('refuses to grow the meal over 50 dishes and changes nothing', async () => {
    const t = await setup();
    const meal = await t.addMeal(Array(50).fill(tea), true);
    const { split } = await t.send(meal);
    const edited = { ...tea, grams: 90 };
    const patch = (n: number) =>
      t.ann.call('PATCH', `/meals/${meal.id}`, {
        items: Array(n).fill(edited),
      });
    expect((await patch(50)).status).toBe(200);
    const state = async () => ({
      meal: await t.readMeal(meal.id),
      row: t.db.prepare('SELECT * FROM splits').get(),
      files: await t.bob.files(),
    });
    const refused = async (action: string, body?: object) => {
      const before = await state();
      expect(await t.act(split.id, action, body)).toMatchObject({
        status: 409,
        body: code('split_meal_full'),
      });
      expect(await state()).toEqual(before);
    };
    await refused('recall', { restore: true });
    expect((await t.ann.sync()).splits![0]!.status).toBe('pending');
    expect(await t.bob.files()).toHaveLength(2);
    await t.act(split.id, 'recall', { restore: false });
    await refused('restore');
    // The 50 given parts need a place each, so no room is left for an edited dish.
    await patch(1);
    await refused('restore');
  });

  it('restores 50 untouched dishes, and an edited meal once there is room', async () => {
    const t = await setup();
    const meal = await t.addMeal(Array(50).fill(tea));
    const { split } = await t.send(meal);
    const res = await t.act(split.id, 'recall', { restore: true });
    expect(dishes(res.body.meal!)).toEqual(dishes(meal));

    const full = await t.addMeal([
      pizza,
      ...Array<MealItemInput>(49).fill(tea),
    ]);
    const one = await t.send(full, { dish: 0 });
    const patch = (n: number) =>
      t.ann.call('PATCH', `/meals/${full.id}`, { items: Array(n).fill(tea) });
    await patch(50);
    expect(
      (await t.act(one.split.id, 'recall', { restore: true })).status,
    ).toBe(409);
    await patch(49);
    const back = await t.act(one.split.id, 'recall', { restore: true });
    expect(back.status).toBe(200);
    expect(back.body.meal!.items).toHaveLength(50);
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

  it('marks an offer that expired a minute ago, before the hourly sweep', async () => {
    const t = await setup();
    const { split, meal } = await t.send(await t.addMeal([pizza], true));
    const { rev } = await t.ann.sync();
    t.db.prepare('UPDATE splits SET expires_at = ?').run(Date.now() - 60_000);
    const res = await t.act(split.id, 'seen');
    expect(res.body.split).toMatchObject({ status: 'expired', seen: true });
    expect(res.body.meal).toEqual(meal);
    expect(await t.bob.files()).toEqual([]);
    expect((await t.ann.sync(rev)).splits).toMatchObject([
      { status: 'expired', seen: true },
    ]);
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

describe('splitting again (ADR-0093)', () => {
  type T = Awaited<ReturnType<typeof setup>>;
  const soup: MealItemInput = { ...tea, name: 'Soup', grams: 400, kcal: 288 };
  const quarter = { dish: 0, parts: 4 };
  const kcal = (m: Meal | null) => m!.items.map((i) => i.kcal);
  const decline = async (t: T, id: number) =>
    expect((await t.bob.call('POST', `/offers/${id}/decline`)).status).toBe(
      204,
    );
  const accept = async (t: T, id: number) => {
    const res = await t.bob.call<Meal>('POST', `/offers/${id}/accept`, {
      eatenAt: '2026-05-01T12:00:00.000Z',
      tzOffsetMin: 0,
      localDate: '2026-05-01',
      mealType: 'lunch',
    });
    expect(res.status).toBe(201);
    return res.body;
  };
  const restoreAll = (t: T, ids: number[], who = t.ann) =>
    who.call<SplitsRestoreResult>('POST', '/splits/restore', { ids });
  /** 288 → 72 → 18, both offers declined. */
  const twice = async (t: T, items = [soup]) => {
    const first = await t.send(await t.addMeal(items), quarter);
    await decline(t, first.split.id);
    // Nothing asked for the whole back: what is left is split.
    expect(first.meal.items[0]!.kcal).toBe(72);
    const second = await t.send(first.meal, quarter);
    await decline(t, second.split.id);
    expect(second.meal.items[0]!.kcal).toBe(18);
    return { ids: [first.split.id, second.split.id], meal: second.meal };
  };
  const state = async (t: T, mealId: number) => ({
    meal: await t.readMeal(mealId),
    splits: t.db.prepare('SELECT * FROM splits ORDER BY id').all(),
    hooks: t.db.prepare('SELECT * FROM webhook_outbox').all(),
  });

  it.each(['declined', 'expired', 'recalled', 'canceled'])(
    '%s, restored, split again and accepted: 72 and 216, one row each',
    async (status) => {
      const t = await setup();
      let { personId } = t;
      const { split } = await t.send(await t.addMeal([soup]), quarter);
      if (status === 'declined') await decline(t, split.id);
      if (status === 'expired')
        t.db.prepare('UPDATE splits SET expires_at = 1').run();
      if (status === 'recalled')
        await t.act(split.id, 'recall', { restore: false });
      if (status === 'canceled') {
        await t.ann.call('DELETE', `/people/${personId}`);
        personId = (await t.link()).anns;
      }
      const back = await restoreAll(t, [split.id]);
      expect(back).toMatchObject({
        status: 200,
        body: { splits: [{ status, restored: true, given: [] }] },
      });
      expect(kcal(back.body.meal)).toEqual([288]);
      const again = await t.send(back.body.meal!, { ...quarter, personId });
      const theirs = await accept(t, again.split.id);
      expect(kcal(await t.readMeal(again.meal.id))).toEqual([72]);
      expect(kcal(theirs)).toEqual([216]);
    },
  );

  it.each([
    ['oldest first', (ids: number[]) => ids],
    ['newest first', (ids: number[]) => [...ids].reverse()],
    ['with repeats', (ids: number[]) => [...ids, ...ids]],
  ])('brings both back as one whole row, %s', async (_, order) => {
    const t = await setup();
    const { ids } = await twice(t);
    const { status, body } = await restoreAll(t, order(ids));
    expect(status).toBe(200);
    expect(dishes(body.meal!)).toEqual([
      expect.objectContaining({ name: 'Soup', grams: 400, kcal: 288 }),
    ]);
    expect(body.meal!.items[0]!.givenG).toBeNull();
    expect(body.splits.map((s) => [s.id, s.restored])).toEqual([
      [ids[1], true],
      [ids[0], true],
    ]);
  });

  it('changes nothing when one of them cannot come back', async () => {
    const t = await setup();
    t.db
      .prepare(
        `INSERT INTO webhooks (user_id, name, url, secret_enc, events, created_at)
         VALUES (?, 'x', 'https://example.com', 'x', '["meal.saved"]', 0)`,
      )
      .run(t.ann.id);
    const { ids, meal } = await twice(t);
    const refused = async (error: string) => {
      const before = await state(t, meal.id);
      expect(before.hooks).not.toEqual([]);
      expect(await restoreAll(t, ids)).toMatchObject({
        status: 409,
        body: code(error),
      });
      expect(await state(t, meal.id)).toEqual(before);
    };
    // The older one is reached last, after the newer has been put back.
    const set = t.db.prepare('UPDATE splits SET status = ? WHERE id = ?');
    set.run('accepted', ids[0]);
    await refused('split_closed');
    set.run('declined', ids[0]);
    // Both rows come back as new dishes, and there is room for one.
    await t.ann.call('PATCH', `/meals/${meal.id}`, {
      items: Array(49).fill(tea),
    });
    await refused('split_meal_full');
    await t.ann.call('DELETE', `/meals/${meal.id}`);
    await refused('split_meal_gone');
  });

  describe('the meal recognized again: what was given never comes back (§7)', () => {
    const borscht = { ...soup, name: 'Borscht' };
    const rescan = async (t: T, meal: Meal, items = [borscht]) => {
      const res = await t.ann.call<Meal>('PATCH', `/meals/${meal.id}`, {
        baseRev: meal.editRev,
        items,
        split: false,
      });
      expect(res.status).toBe(200);
      return res.body;
    };
    const names = (m: Meal | null) => m!.items.map((i) => [i.name, i.kcal]);
    const whole = (status = 'declined') => ({
      status: 409,
      body: {
        error: {
          code: 'split_closed',
          details: { status, restored: false, whole: true },
        },
      },
    });
    /** Given 3/4, declined, recognized again. */
    const start = async (t: T) => {
      const first = await t.send(await t.addMeal([soup]), quarter);
      await decline(t, first.split.id);
      return { id: first.split.id, meal: await rescan(t, first.meal) };
    };

    it.each([false, true])(
      'neither one by one nor together, split again: %s',
      async (again) => {
        const t = await setup();
        const { id, meal: rescanned } = await start(t);
        const meal = again
          ? (await t.send(rescanned, quarter)).meal
          : rescanned;
        const before = await state(t, meal.id);
        expect(await t.ann.call('POST', `/splits/${id}/restore`)).toMatchObject(
          whole(),
        );
        expect(await restoreAll(t, [id])).toMatchObject(whole());
        expect(await state(t, meal.id)).toEqual(before);
        const removed = await t.act(id, 'hide', { restore: true });
        expect(removed).toMatchObject({
          status: 200,
          body: { split: { hidden: true, restored: false } },
        });
        expect(names(await t.readMeal(meal.id))).toEqual([
          ['Borscht', again ? 72 : 288],
        ]);
      },
    );

    it('together with a later offer: only that one comes back', async () => {
      const t = await setup();
      const { id, meal } = await start(t);
      const second = await t.send(meal, quarter);
      await decline(t, second.split.id);
      const { status, body } = await restoreAll(t, [id, second.split.id]);
      expect(status).toBe(200);
      expect(names(body.meal)).toEqual([['Borscht', 288]]);
      expect(body.splits).toMatchObject([
        { id: second.split.id, restored: true, whole: false },
        { id, restored: false, whole: true },
      ]);
    });

    it('a waiting offer is withdrawn, accepted or declined as before', async () => {
      const t = await setup();
      const sent = async () => {
        const { split, meal } = await t.send(await t.addMeal([soup]), quarter);
        return { id: split.id, meal: await rescan(t, meal) };
      };
      const recalled = await sent();
      expect(
        await t.act(recalled.id, 'recall', { restore: true }),
      ).toMatchObject({
        status: 200,
        body: { split: { status: 'recalled', restored: false } },
      });
      const accepted = await sent();
      expect(names(await accept(t, accepted.id))).toEqual([['Soup', 216]]);
      const declined = await sent();
      await decline(t, declined.id);
      for (const { meal } of [recalled, accepted, declined])
        expect(names(await t.readMeal(meal.id))).toEqual([['Borscht', 288]]);
    });

    it('the mark reaches every device, each offer with its own rev', async () => {
      const t = await setup();
      const { ids, meal } = await twice(t);
      const { rev } = await t.ann.sync();
      await rescan(t, meal);
      const { splits } = await t.ann.sync(rev);
      expect(splits!.map((s) => [s.id, s.whole])).toEqual(
        ids.map((id) => [id, true]),
      );
      expect(
        new Set(t.db.prepare('SELECT rev FROM splits').pluck().all()).size,
      ).toBe(2);
    });

    it('an edit of a part and a restore mark nothing', async () => {
      const t = await setup();
      const first = await t.send(await t.addMeal([soup, tea]), quarter);
      await decline(t, first.split.id);
      const edit = await t.ann.call<Meal>('PATCH', `/meals/${first.meal.id}`, {
        baseRev: first.meal.editRev,
        items: first.meal.items.map(inputItem),
        split: true,
      });
      expect(edit.status).toBe(200);
      const second = await t.send(edit.body, { dish: 1 });
      await t.act(second.split.id, 'recall', { restore: true });
      await t.ann.call('POST', `/splits/${first.split.id}/restore`);
      expect((await t.ann.sync()).splits!.map((s) => s.whole)).toEqual([
        false,
        false,
      ]);
      expect(kcal(await t.readMeal(first.meal.id))).toEqual([288, 2]);
    });
  });

  it('refuses offers of others and of different meals', async () => {
    const t = await setup();
    const { ids, meal } = await twice(t);
    const other = await t.send(await t.addMeal([soup]));
    await decline(t, other.split.id);
    const before = await state(t, meal.id);
    expect((await restoreAll(t, ids, t.bob)).status).toBe(404);
    expect((await restoreAll(t, [...ids, 999])).status).toBe(404);
    expect((await restoreAll(t, [...ids, other.split.id])).status).toBe(400);
    expect((await restoreAll(t, [])).status).toBe(400);
    expect(await state(t, meal.id)).toEqual(before);
  });

  it('tells the sender what was given, and never the whole or the kept part', async () => {
    const t = await setup();
    const { split } = await t.send(await t.addMeal(plate), { parts: 4 });
    expect(split.given).toEqual([
      { name: 'Rice', partOfId: 'plate', kcal: 300 },
      { name: 'Chicken', partOfId: 'plate', kcal: 180 },
      { name: 'Sauce', partOfId: 'plate', kcal: expect.any(Number) },
    ]);
    expect(Object.keys(split).sort()).toEqual(
      [
        ...['id', 'mealClientId', 'toName', 'dishName', 'status', 'parts'],
        ...[
          'mine',
          'expiresAt',
          'restored',
          'seen',
          'given',
          'hidden',
          'whole',
        ],
      ].sort(),
    );
    expect((await t.ann.sync()).splits).toEqual([split]);
  });

  describe('removing the row', () => {
    const hide = (t: T, id: number, restore: boolean) =>
      t.act(id, 'hide', { restore });

    it('refuses a waiting offer, closes an overdue one first', async () => {
      const t = await setup();
      const { split, meal } = await t.send(await t.addMeal([soup], true));
      const before = await state(t, meal.id);
      expect(await hide(t, split.id, false)).toMatchObject({
        status: 409,
        body: {
          error: { code: 'split_closed', details: { status: 'pending' } },
        },
      });
      expect(await state(t, meal.id)).toEqual(before);
      t.db.prepare('UPDATE splits SET expires_at = 1').run();
      expect((await hide(t, split.id, false)).body.split).toMatchObject({
        status: 'expired',
        hidden: true,
      });
      expect(await t.bob.files()).toEqual([]);
    });

    it('keeps the calories without `restore`, for good', async () => {
      const t = await setup();
      const { split, meal } = await t.send(await t.addMeal([soup]), quarter);
      await decline(t, split.id);
      const { rev } = await t.ann.sync();
      const res = await hide(t, split.id, false);
      expect(res.body).toMatchObject({
        split: { hidden: true, seen: true, restored: false, given: [] },
        meal: { editRev: meal.editRev, items: [{ kcal: 72 }] },
      });
      expect((await t.ann.sync(rev)).splits).toEqual([res.body.split]);
      const before = await state(t, meal.id);
      // A repeat succeeds and changes nothing, whatever it asks for.
      for (const restore of [false, true])
        expect(await hide(t, split.id, restore)).toEqual(res);
      expect((await t.act(split.id, 'restore')).status).toBe(409);
      expect((await restoreAll(t, [split.id])).status).toBe(409);
      expect(await state(t, meal.id)).toEqual(before);
    });

    it('brings the whole back with `restore`; the row stays when that fails', async () => {
      const t = await setup();
      const { split, meal } = await t.send(await t.addMeal([soup]), quarter);
      await decline(t, split.id);
      const patch = (items: MealItemInput[]) =>
        t.ann.call('PATCH', `/meals/${meal.id}`, { items });
      await patch(Array<MealItemInput>(50).fill(tea));
      const before = await state(t, meal.id);
      expect(await hide(t, split.id, true)).toMatchObject({
        status: 409,
        body: code('split_meal_full'),
      });
      expect(await state(t, meal.id)).toEqual(before);
      await patch(meal.items.map(inputItem));
      const res = await hide(t, split.id, true);
      expect(res.body.split).toMatchObject({ hidden: true, restored: true });
      expect(kcal(res.body.meal)).toEqual([288]);
    });

    it('of a restored offer changes no calories', async () => {
      const t = await setup();
      const { split } = await t.send(await t.addMeal([soup]), quarter);
      await t.act(split.id, 'recall', { restore: true });
      const res = await hide(t, split.id, true);
      expect(res.body.split).toMatchObject({ hidden: true, restored: true });
      expect(kcal(res.body.meal)).toEqual([288]);
    });

    it("of an accepted offer leaves both people's entries alone", async () => {
      const t = await setup();
      const { split, meal } = await t.send(await t.addMeal([soup]), quarter);
      await accept(t, split.id);
      const theirs = await t.bob.sync();
      expect(await hide(t, split.id, true)).toMatchObject({
        status: 409,
        body: { error: { details: { status: 'accepted' } } },
      });
      const res = await hide(t, split.id, false);
      expect(res.body).toMatchObject({
        split: { status: 'accepted', hidden: true },
        meal: { editRev: meal.editRev, items: [{ kcal: 72 }] },
      });
      expect(await hide(t, split.id, true)).toEqual(res);
      expect(await t.bob.sync()).toEqual(theirs);
    });

    it('is only for the sender', async () => {
      const t = await setup();
      const { split } = await t.send(await t.addMeal([soup]));
      await decline(t, split.id);
      expect(
        (
          await t.bob.call('POST', `/splits/${split.id}/hide`, {
            restore: false,
          })
        ).status,
      ).toBe(404);
    });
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

describe('the recipient', () => {
  const when = {
    eatenAt: '2026-05-01T12:00:00.000Z',
    tzOffsetMin: 0,
    localDate: '2026-05-01',
    mealType: 'dinner',
  };
  type T = Awaited<ReturnType<typeof setup>>;
  const offers = async (t: T) => (await t.bob.sync()).offers!;
  const accept = (t: T, id: number, over: object = {}, who = t.bob) =>
    who.call<Meal>('POST', `/offers/${id}/accept`, { ...when, ...over });
  const decline = (t: T, id: number, who = t.bob) =>
    who.call('POST', `/offers/${id}/decline`);
  const closed = (status: string) => ({
    status: 409,
    body: { error: { code: 'offer_closed', details: { status } } },
  });
  const retention = (t: T, days: number | null) =>
    t.db
      .prepare('UPDATE users SET photo_retention_days = ? WHERE id = ?')
      .run(days, t.bob.id);
  const hook = (t: T) =>
    t.db
      .prepare(
        `INSERT INTO webhooks (user_id, name, url, secret_enc, events, created_at)
         VALUES (?, 'x', 'https://example.com', 'x', '["meal.saved"]', 0)`,
      )
      .run(t.bob.id);
  const hooked = (t: T) =>
    (
      t.db.prepare('SELECT body FROM webhook_outbox').pluck().all() as string[]
    ).map((b) => JSON.parse(b) as { data: { action: string } });

  /** Everything the sender's diary can know about a dish. */
  const rich = async (t: T) => {
    const { recipeId, ready } = await cookStew(t);
    return t.addMeal(
      [
        {
          ...pizza,
          confidence: 0.7,
          mayContain: { items: ['gluten'], allergy: false },
          micros: {
            fiberG: 7,
            photo: { items: [{ name: 'Hidden', grams: 301, known: true }] },
          },
        },
        {
          ...tea,
          source: 'barcode',
          barcode: '4006381333931',
          micros: { sodiumMg: 10, label: ['sodiumMg'] },
        },
        {
          ...tea,
          name: 'Stew',
          source: 'recipe',
          recipeId,
          readyDishId: ready.id,
        },
        quick,
      ],
      true,
    );
  };

  it('gets exactly the listed fields (AC-E.2, H.1, H.3, H.4)', async () => {
    const t = await setup();
    const { split } = await t.send(await rich(t), { parts: 4 });
    const list = await offers(t);
    expect(list).toEqual([
      {
        id: split.id,
        fromName: 'Ann',
        eatenAt: when.eatenAt,
        mealType: 'lunch',
        prevDay: false,
        photo: { id: t.copyId(split.id), full: true },
        expiresAt: split.expiresAt,
        items: [
          {
            name: 'Secret pizza',
            grams: 225.7,
            unit: 'g',
            kcal: expect.closeTo((800 * 225.7) / 301, 6),
            proteinG: expect.closeTo((33 * 225.7) / 301, 6),
            fatG: expect.closeTo((30 * 225.7) / 301, 6),
            carbsG: expect.closeTo((95 * 225.7) / 301, 6),
            micros: {
              fiberG: expect.closeTo((7 * 225.7) / 301, 6),
              photo: {},
            },
            illustration: 'pizza',
            estimated: true,
          },
          {
            name: 'Tea',
            grams: 150,
            unit: 'ml',
            kcal: 1.5,
            proteinG: 0,
            fatG: 0,
            carbsG: 0,
            micros: { sodiumMg: 7.5, label: ['sodiumMg'] },
            illustration: expect.any(String),
            estimated: false,
          },
          {
            name: 'Stew',
            grams: 150,
            unit: 'ml',
            kcal: 1.5,
            proteinG: 0,
            fatG: 0,
            carbsG: 0,
            micros: null,
            illustration: expect.any(String),
            estimated: false,
          },
          {
            name: 'Cake',
            grams: null,
            unit: null,
            kcal: 375,
            proteinG: 3.75,
            fatG: 4.5,
            carbsG: 5.25,
            micros: null,
            illustration: 'quick',
            estimated: false,
          },
        ],
      } satisfies Offer,
    ]);
    // Nobody else has it, the sender included.
    expect((await t.ann.sync()).offers).toEqual([]);
    expect((await t.eve.sync()).offers).toEqual([]);

    const { body: meal } = await accept(t, split.id);
    expect(meal.items.map((i) => i.source)).toEqual([
      'ai',
      'manual',
      'manual',
      'quick',
    ]);
    expect(meal.items[0]).toMatchObject({
      aiProvider: null,
      aiModel: null,
      confidence: null,
      aiGrams: null,
      mayContain: null,
      givenG: null,
      illustrationManual: false,
      micros: { photo: {} },
    });
    expect(meal.items[1]!.barcode).toBeNull();
    expect(meal.items[2]).toMatchObject({ recipeId: null, readyDishId: null });
    expect(JSON.stringify(meal)).not.toContain('Hidden');
  });

  it('is not told of a photo that was not sent (AC-H.2)', async () => {
    const t = await setup();
    const { split } = await t.send(await t.addMeal([pizza], true), {
      withPhoto: false,
    });
    expect((await offers(t))[0]!.photo).toBeNull();
    expect((await accept(t, split.id)).body.photo).toBeNull();
  });

  it("sees the sender's picture and keeps it, own choices untouched", async () => {
    const t = await setup();
    await t.ann.call('PUT', '/illustrations/choices', {
      name: 'Tea',
      illustration: 'soup',
    });
    const { split } = await t.send(
      await t.addMeal([tea, { ...pizza, illustration: 'coffee' }]),
    );
    expect((await offers(t))[0]!.items.map((i) => i.illustration)).toEqual([
      'soup',
      'coffee',
    ]);
    const { body } = await accept(t, split.id);
    expect(body.items).toMatchObject([
      { illustration: 'soup', illustrationManual: true },
      { illustration: 'coffee', illustrationManual: true },
    ]);
    expect((await t.bob.sync()).illustrationChoices).toBeUndefined();
  });

  it('gets a dish with its parts, also inside a whole meal (ADR-0084 §8)', async () => {
    const t = await setup();
    const { split } = await t.send(await t.addMeal([...plate, tea]));
    const expected = [
      ['Rice', 100, 'Rice plate'],
      ['Chicken', 60, 'Rice plate'],
      ['Sauce', 15.2, 'Rice plate'],
      ['Tea', 100, null],
    ];
    const [offer] = await offers(t);
    expect(groups(offer!)).toEqual(expected);
    expect(offer!.items[3]).not.toHaveProperty('partOf');
    const { body } = await accept(t, split.id);
    expect(groups(body)).toEqual(expected);
    expect(new Set(body.items.map((i) => i.partOf?.id)).size).toBe(2);
    // The picture was automatic and stays so.
    expect(body.items[0]!.partOf).toMatchObject({
      illustration: offer!.items[0]!.partOf!.illustration,
      illustrationManual: false,
    });
  });

  it('gets one part of a dish as an ordinary row', async () => {
    const t = await setup();
    const { split, meal } = await t.send(await t.addMeal(plate), { dish: 1 });
    expect(split.dishName).toBe('Chicken');
    expect(groups(meal)[1]).toEqual(['Chicken', 60, 'Rice plate']);
    expect(groups((await offers(t))[0]!)).toEqual([['Chicken', 60, null]]);
    expect(groups((await accept(t, split.id)).body)).toEqual([
      ['Chicken', 60, null],
    ]);
  });

  it.each([
    ['chosen for the dish', 'coffee', 'coffee'],
    ['remembered for its name', undefined, 'soup'],
  ] as const)(
    "sees and keeps the sender's picture %s",
    async (_, picked, illustration) => {
      const t = await setup();
      await t.ann.call('PUT', '/illustrations/choices', {
        name: 'Rice plate',
        illustration: 'soup',
      });
      const { split } = await t.send(
        await t.addMeal(
          plate.map((i) => ({
            ...i,
            partOf: {
              id: 'plate',
              name: 'Rice plate',
              ...(picked && { illustration: picked }),
            },
          })),
        ),
        { dish: { partOfId: 'plate' } },
      );
      expect((await offers(t))[0]!.items[0]!.partOf).toEqual({
        id: 'plate',
        name: 'Rice plate',
        illustration,
      });
      expect((await accept(t, split.id)).body.items[0]!.partOf).toMatchObject({
        illustration,
        illustrationManual: true,
      });
    },
  );

  it('has nothing in the diary before accepting, an ordinary entry after (AC-E.4, I.4, I.6)', async () => {
    const t = await setup();
    hook(t);
    const { split } = await t.send(await t.addMeal([pizza], true));
    const before = await t.bob.sync();
    expect(before.meals).toEqual([]);
    expect(before.awards).toBeUndefined();
    expect(hooked(t)).toEqual([]);
    expect(await (await t.bob.raw('GET', '/export')).text()).not.toContain(
      'Secret pizza',
    );

    const sent = (await t.ann.sync()).rev;
    const res = await accept(t, split.id);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      mealType: 'dinner',
      localDate: '2026-05-01',
      split: true,
      recognized: false,
      aiSource: null,
      byAssistant: false,
    });
    expect(hooked(t).map((h) => h.data.action)).toEqual(['created']);
    const after = await t.bob.sync(before.rev);
    expect(after.offers).toEqual([]);
    expect(after.meals).toEqual([res.body]);
    expect((await t.ann.sync(sent)).splits).toMatchObject([
      { id: split.id, status: 'accepted' },
    ]);
    expect(t.db.prepare('SELECT items FROM splits').pluck().get()).toBeNull();
    // Editing it later does not make it a meal logged by photo either.
    const edited = await t.bob.call<Meal>('PATCH', `/meals/${res.body.id}`, {
      items: [pizza],
    });
    expect(edited.body.recognized).toBe(false);
  });

  it('puts it on the day of their own clock (AC-F.1-F.3)', async () => {
    const t = await setup();
    const night = {
      eatenAt: '2026-05-01T17:30:00.000Z',
      tzOffsetMin: 480,
      localDate: '2026-05-01',
    };
    // 01:30 on May 2 at the sender's, logged on the day before.
    const meal = await t.addMeal([tea]);
    const moved = await t.ann.call<Meal>('PATCH', `/meals/${meal.id}`, night);
    const { split } = await t.send(moved.body);
    expect(await offers(t)).toMatchObject([
      { eatenAt: night.eatenAt, prevDay: true },
    ]);
    // 20:30 on May 1 at the recipient's.
    const own = { ...night, tzOffsetMin: 180 };
    expect((await accept(t, split.id, own)).body).toMatchObject(own);
  });

  it('refuses a wrong day whole: the offer and its photo go on waiting', async () => {
    const t = await setup();
    const { split } = await t.send(await t.addMeal([pizza], true));
    const before = await t.bob.sync();
    for (const over of [
      { localDate: '2026-05-03' },
      { eatenAt: '2099-05-01T12:00:00.000Z', localDate: '2099-05-01' },
      { mealType: 'brunch' },
    ])
      expect(await accept(t, split.id, over)).toMatchObject({
        status: 400,
        body: code('validation_failed'),
      });
    expect(await t.bob.sync()).toEqual(before);
    expect(await t.bob.files()).toHaveLength(2);
    expect((await accept(t, split.id)).status).toBe(201);
  });

  it('gets one meal from two devices and a repeat (AC-E.6)', async () => {
    const t = await setup();
    const { split } = await t.send(await t.addMeal([pizza], true));
    const both = await Promise.all([accept(t, split.id), accept(t, split.id)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(both[0]!.body).toEqual(both[1]!.body);
    // The day of the first answer stays.
    const late = await accept(t, split.id, { mealType: 'snack' });
    expect(late).toEqual({ status: 200, body: both[0]!.body });
    expect((await t.bob.sync()).meals).toHaveLength(1);
    // Deleted since: a late repeat does not bring it back.
    await t.bob.call('DELETE', `/meals/${late.body.id}`);
    expect(await accept(t, split.id)).toMatchObject(closed('accepted'));
    expect((await t.bob.sync()).meals).toEqual([]);
  });

  it('keeps an own meal that already has the number the sender chose', async () => {
    const t = await setup();
    const clientId = uuid();
    const own = await t.bob.call<Meal>('POST', '/meals', {
      ...when,
      clientId,
      items: [tea],
    });
    const { split } = await t.send(await t.addMeal([pizza], true), {
      clientId,
    });
    expect((await accept(t, split.id)).status).toBe(400);
    expect((await t.bob.sync()).meals).toEqual([own.body]);
    expect(await offers(t)).toHaveLength(1);
    expect(await t.bob.files()).toHaveLength(2);
  });

  it.each(['recall', 'accept'])(
    'and the sender agree on the outcome when %s comes first (E-8)',
    async (first) => {
      const t = await setup();
      const { split } = await t.send(await t.addMeal([pizza], true));
      const recall = () => t.act(split.id, 'recall', { restore: true });
      const [a, r] =
        first === 'accept'
          ? await Promise.all([accept(t, split.id), recall()])
          : await Promise.all([recall(), accept(t, split.id)]).then(
              ([r, a]) => [a, r] as const,
            );
      const { status } = (await t.ann.sync()).splits![0]!;
      if (status === 'accepted') {
        expect(a.status).toBe(201);
        expect(r).toMatchObject({
          status: 409,
          body: { error: { details: { status } } },
        });
      } else {
        expect(r.status).toBe(200);
        expect(a).toMatchObject(closed('recalled'));
      }
      const taken = status === 'accepted';
      expect((await t.bob.sync()).meals).toHaveLength(taken ? 1 : 0);
      expect(await t.bob.files()).toHaveLength(taken ? 1 : 0);
      expect(await offers(t)).toEqual([]);
    },
  );

  it('is told how a closed offer ended (AC-E.7)', async () => {
    const t = await setup();
    const { split } = await t.send(await t.addMeal([pizza], true));
    t.db.prepare('UPDATE splits SET expires_at = 1').run();
    // Overdue, not swept yet.
    expect(await offers(t)).toEqual([]);
    expect(await accept(t, split.id)).toMatchObject(closed('expired'));
    expect(await decline(t, split.id)).toMatchObject(closed('expired'));
    expect(await t.bob.files()).toEqual([]);
    const next = await t.send(await t.addMeal([pizza]));
    await t.act(next.split.id, 'recall', { restore: false });
    expect(await accept(t, next.split.id)).toMatchObject(closed('recalled'));
    expect(await decline(t, next.split.id)).toMatchObject(closed('recalled'));
  });

  it('is the only one who can answer (AC-H.5)', async () => {
    const t = await setup();
    const { split } = await t.send(await t.addMeal([pizza]));
    for (const who of [t.ann, t.eve]) {
      expect((await accept(t, split.id, {}, who)).status).toBe(404);
      expect((await decline(t, split.id, who)).status).toBe(404);
    }
    expect((await t.bob.call('POST', '/offers/x/decline')).status).toBe(404);
    expect(await offers(t)).toHaveLength(1);
  });

  it('declines: the photo is gone, the sender knows and can take it back (AC-H.6)', async () => {
    const t = await setup();
    const meal = await t.addMeal([pizza], true);
    const { split } = await t.send(meal);
    const id = t.copyId(split.id);
    const { rev } = await t.bob.sync();
    expect((await decline(t, split.id)).status).toBe(204);
    expect((await t.bob.raw('GET', `/photos/${id}`)).status).toBe(404);
    expect(await t.bob.files()).toEqual([]);
    expect(await t.bob.sync(rev)).toMatchObject({ meals: [], offers: [] });
    expect(await decline(t, split.id)).toMatchObject(closed('declined'));
    expect(await accept(t, split.id)).toMatchObject(closed('declined'));
    const back = await t.act(split.id, 'restore');
    expect(dishes(back.body.meal!)).toEqual(dishes(meal));
  });

  it("keeps the photo after the sender's meal and account are deleted (AC-E.8, H.7)", async () => {
    const t = await setup();
    retention(t, null);
    const meal = await t.addMeal([pizza], true);
    const { split } = await t.send(meal);
    const { body } = await accept(t, split.id);
    expect(body.photo).toEqual({ id: t.copyId(split.id), full: true });
    await t.ann.call('DELETE', `/meals/${meal.id}`);
    t.db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(t.eve.id);
    await t.eve.call('DELETE', `/admin/users/${t.ann.id}`);
    await sweepPhotos(t.db, t.dataDir, Date.now() + 90 * DAY);
    expect((await t.bob.sync()).meals).toEqual([
      { ...body, from: { name: null, personId: null } },
    ]);
    const photo = await t.bob.raw('GET', `/photos/${body.photo!.id}?size=full`);
    expect(photo.status).toBe(200);
  });

  // Eaten on 2026-05-01: ten days are over, ten thousand are not (AC-E.9).
  it.each([
    [null, true, true],
    [10_000, true, true],
    [10, true, false],
    [0, true, false],
    [null, false, false],
  ])(
    'keeps the photo for %s days, sent full: %s -> full: %s',
    async (days, sentFull, full) => {
      const t = await setup();
      retention(t, days);
      const meal = await t.addMeal([pizza], true);
      if (!sentFull) t.db.prepare('UPDATE meals SET photo_full = 0').run();
      const { split } = await t.send(meal);
      expect((await accept(t, split.id)).body.photo).toMatchObject({ full });
      expect(await t.bob.files()).toHaveLength(full ? 2 : 1);
      expect(
        t.db
          .prepare('SELECT photo_expires_at FROM meals WHERE user_id = ?')
          .pluck()
          .get(t.bob.id),
      ).toBe(full && days ? Date.parse(when.eatenAt) + days * DAY : null);
    },
  );

  it('can accept when the photo is lost from the disk', async () => {
    const t = await setup();
    const { split } = await t.send(await t.addMeal([pizza], true));
    await rm(join(t.dataDir, 'photos', String(t.bob.id)), { recursive: true });
    const res = await accept(t, split.id);
    expect(res.status).toBe(201);
    expect(res.body.photo).toBeNull();
  });

  describe('sees who the meal came from (ADR-0094)', () => {
    const take = async (t: T, over: object = {}) => {
      const { split } = await t.send(await t.addMeal([pizza]), over);
      return (await accept(t, split.id)).body;
    };
    const synced = async (t: T, id: number, who = t.bob) =>
      (await who.sync()).meals.find((m) => m.id === id);
    /** Creates the meal again from what the device holds, as after a delete elsewhere. */
    const again = async (t: T, m: Meal, over: object = {}) =>
      (
        await t.bob.call<Meal>('POST', '/meals', {
          clientId: m.clientId,
          ...when,
          split: true,
          items: m.items.map((i) => inputItem(i)),
          ...over,
        })
      ).body;

    it('in the answer, a repeat and the sync of another device; exactly the listed fields', async () => {
      const t = await setup();
      const { split } = await t.send(await t.addMeal([pizza], true));
      const first = await accept(t, split.id);
      const from = { name: 'Ann', personId: t.bobs };
      expect(first.body.from).toEqual(from);
      expect((await accept(t, split.id)).body.from).toEqual(from);
      expect((await synced(t, first.body.id))!.from).toEqual(from);
      // Nothing of the sender's account, the shares or the whole (AC-E.2, AC-H.1).
      for (const path of ['/sync?since=0', `/meals/${first.body.id}`]) {
        const text = await (await t.bob.raw('GET', path)).text();
        expect(text).not.toMatch(
          /from_?user|from_?name"|"received"|"parts"|"mine"|"before"/i,
        );
      }
    });

    it('after an edit, a recount from the photo and a move to another day', async () => {
      const t = await setup();
      const meal = await take(t);
      for (const patch of [
        { items: [tea] },
        { items: [pizza], recalcOffer: false, split: false },
        {
          eatenAt: '2026-04-30T12:00:00.000Z',
          tzOffsetMin: 0,
          localDate: '2026-04-30',
        },
      ]) {
        const res = await t.bob.call<Meal>('PATCH', `/meals/${meal.id}`, patch);
        expect(res.status).toBe(200);
        expect(res.body.from).toEqual(meal.from);
      }
    });

    it('not in own meals and copies, whatever the client sends', async () => {
      const t = await setup();
      const meal = await take(t);
      const from = { name: 'Eve', personId: 1 };
      const copy = await again(t, meal, { clientId: uuid(), from });
      expect(copy.from).toBeNull();
      // With a new time the unknown field is dropped, without it refused; never stored.
      const { eatenAt, tzOffsetMin, localDate } = when;
      for (const patch of [
        { mealType: 'snack', from },
        { eatenAt, tzOffsetMin, localDate, from },
      ])
        for (const m of [copy, meal]) {
          await t.bob.call('PATCH', `/meals/${m.id}`, patch);
          expect((await synced(t, m.id))!.from).toEqual(m.from);
        }
      // The sender's own meal is not marked either.
      expect((await t.ann.sync()).meals.map((m) => m.from)).toEqual([null]);
    });

    it('when it is deleted and created again, while the offer is kept', async () => {
      const t = await setup();
      const meal = await take(t);
      await t.bob.call('DELETE', `/meals/${meal.id}`);
      const back = await again(t, meal);
      expect(back.from).toEqual(meal.from);
      await t.bob.call('DELETE', `/meals/${back.id}`);
      t.db.prepare('DELETE FROM splits').run();
      expect((await again(t, meal)).from).toBeNull();
    });

    it('by the name of that day, and by the link there is now', async () => {
      const t = await setup();
      const meal = await take(t);
      // The other way round, and one from a third person: the new link is not theirs.
      const mine = (
        await t.bob.call<Meal>('POST', '/meals', {
          clientId: uuid(),
          ...when,
          items: [tea],
        })
      ).body;
      const sent = await t.bob.call<SplitResult>(
        'POST',
        '/splits',
        t.input(mine, { personId: t.bobs }),
      );
      expect(sent.status).toBe(201);
      const theirs = (await accept(t, sent.body.split.id, {}, t.ann)).body;
      expect(theirs.from).toEqual({ name: 'Bob', personId: t.personId });
      const other = await take(t);
      t.db
        .prepare('UPDATE meals SET from_user = ? WHERE id = ?')
        .run(t.eve.id, other.id);

      t.db.prepare("UPDATE users SET name = 'Anna' WHERE id = ?").run(t.ann.id);
      await t.ann.call('DELETE', `/people/${t.personId}`);
      expect((await synced(t, meal.id))!.from).toEqual({
        name: 'Ann',
        personId: null,
      });
      const bobRev = (await t.bob.sync()).rev;
      const annRev = (await t.ann.sync()).rev;
      const { anns, bobs } = await t.link();
      expect(bobs).not.toBe(t.bobs);
      expect((await t.bob.sync(bobRev)).meals).toEqual([
        { ...meal, from: { name: 'Ann', personId: bobs } },
      ]);
      expect((await t.ann.sync(annRev)).meals).toEqual([
        { ...theirs, from: { name: 'Bob', personId: anns } },
      ]);
      // An edit made before the link came back is not a conflict.
      const edit = await t.bob.call<Meal>('PATCH', `/meals/${meal.id}`, {
        items: [tea],
        baseRev: meal.editRev,
      });
      expect(edit.status).toBe(200);
    });

    it.each([false, true])(
      "without the name once the sender's account is deleted (unlinked before: %s)",
      async (unlinked) => {
        const t = await setup();
        const { code: invite } = (
          await t.ann.call<NewPeopleInvite>('POST', '/people/invites')
        ).body;
        await t.eve.call('POST', '/people/invites/accept', { code: invite });
        const eves = (await t.ann.sync()).people!.find(
          (p) => p.name === 'Eve',
        )!.id;
        const two = [await take(t), await take(t)];
        const { split } = await t.send(await t.addMeal([pizza]), {
          personId: eves,
        });
        const one = (await accept(t, split.id, {}, t.eve)).body;
        if (unlinked) await t.ann.call('DELETE', `/people/${t.personId}`);
        const bobRev = (await t.bob.sync()).rev;
        const eveRev = (await t.eve.sync()).rev;
        t.db
          .prepare("UPDATE users SET role = 'admin' WHERE id = ?")
          .run(t.eve.id);
        expect(
          (await t.eve.call('DELETE', `/admin/users/${t.ann.id}`)).status,
        ).toBe(204);
        const from = { name: null, personId: null };
        expect((await t.bob.sync(bobRev)).meals).toEqual(
          two.map((m) => ({ ...m, from })),
        );
        expect((await t.eve.sync(eveRev)).meals).toEqual([{ ...one, from }]);
        // Every meal has its own rev: a page of sync ends between two.
        const revs = t.db
          .prepare('SELECT rev FROM meals WHERE user_id = ?')
          .pluck()
          .all(t.bob.id);
        expect(new Set(revs).size).toBe(2);
        const edit = await t.bob.call('PATCH', `/meals/${two[0]!.id}`, {
          items: [tea],
          baseRev: two[0]!.editRev,
        });
        expect(edit.status).toBe(200);
      },
    );

    it("and it goes with the recipient's account", async () => {
      const t = await setup();
      await take(t);
      const res = await t.ann.call('DELETE', `/admin/users/${t.bob.id}`);
      expect(res.status).toBe(204);
      expect(
        t.db
          .prepare('SELECT COUNT(*) FROM meals WHERE received = 1')
          .pluck()
          .get(),
      ).toBe(0);
    });

    it('only in the app: not in MCP, API v1, the export, webhooks and reports', async () => {
      const t = await setup();
      hook(t);
      t.db
        .prepare("UPDATE users SET name = 'Zyxanna' WHERE id = ?")
        .run(t.ann.id);
      const meal = await take(t);
      expect(meal.from!.name).toBe('Zyxanna');
      await t.bob.call('PATCH', '/account/settings', {
        mcpEnabled: true,
        mcpWrite: true,
      });
      const { token } = (
        await t.bob.call<{ token: string }>('POST', '/tokens', {
          name: 'x',
          scope: 'write',
        })
      ).body;
      const headers = {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      };
      const tool = async (name: string, args: object) => {
        const res = await t.app.request('/mcp', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'tools/call',
            params: { name, arguments: args },
          }),
        });
        return res.text();
      };
      const v1 = async (path: string) =>
        (await t.app.request(`/api/v1${path}`, { headers })).text();
      const day = when.localDate;
      const outputs = {
        getDay: await tool('get_day', { date: day }),
        listMeals: await tool('list_meals', { from: day, to: day }),
        editMeal: await tool('edit_meal', {
          id: meal.clientId,
          rev: meal.editRev,
          mealType: 'snack',
        }),
        v1Day: await v1(`/day?date=${day}`),
        v1Meals: await v1(`/meals?from=${day}&to=${day}`),
        export: await (await t.bob.raw('GET', '/export')).text(),
        webhook: JSON.stringify(hooked(t)),
        report: JSON.stringify(reportInput(t.db, t.bob.id, day, day, day)),
      };
      for (const [name, text] of Object.entries(outputs)) {
        // The meal is there, so the check looks at something.
        expect(text, name).toContain(
          /Day$/.test(name) ? '"kcal":400' : 'pizza',
        );
        expect(text, name).not.toMatch(
          /Zyxanna|personId|received|from_?(user|name)|\\?"from\\?":\s*(\{|null)/i,
        );
      }
    });
  });
});

describe('an imported meal', () => {
  type T = Awaited<ReturnType<typeof setup>>;

  /** Exports a meal of Ann's with these dishes and imports it back in place of the original. */
  const importMeal = async (t: T, items: MealItemInput[]) => {
    const own = await t.addMeal(items);
    const file = (await t.ann.call('GET', '/export?format=json')).body;
    await t.ann.call('DELETE', `/meals/${own.id}`);
    const draft = await t.ann.call<{ id: number }>(
      'POST',
      '/imports?source=oct',
      file,
    );
    const importId = draft.body.id;
    expect(
      await t.ann.call('POST', `/imports/${importId}/commit`, {}),
    ).toMatchObject({ status: 200, body: { records: items.length } });
    const meal = (await t.ann.sync()).meals.find(
      (m) => m.clientId === `import:${importId}:1`,
    )!;
    return { importId, meal };
  };
  const accept = (t: T, id: number) =>
    t.bob.call<Meal>('POST', `/offers/${id}/accept`, {
      eatenAt: '2026-05-01T19:00:00.000Z',
      tzOffsetMin: 0,
      localDate: '2026-05-01',
      mealType: 'dinner',
    });

  it.each([
    ['whole', {}, ['Secret pizza', 'Tea']],
    ['one dish', { dish: 0 }, ['Secret pizza']],
  ])('is split like any other: %s', async (_, over, given) => {
    const t = await setup();
    const { meal } = await importMeal(t, [pizza, tea]);
    const first = await t.send(meal, over);
    const taken = await t.act(first.split.id, 'recall', { restore: true });
    expect(taken.status).toBe(200);
    expect(dishes(taken.body.meal!)).toEqual(dishes(meal));

    const second = await t.send(taken.body.meal!, over);
    const accepted = await accept(t, second.split.id);
    expect(accepted.status).toBe(201);
    expect(accepted.body.items.map((i) => i.name)).toEqual(given);
  });

  it("is not another person's to split", async () => {
    const t = await setup();
    const { meal } = await importMeal(t, [pizza]);
    const res = await t.bob.call(
      'POST',
      '/splits',
      t.input(meal, { personId: t.bobs }),
    );
    expect(res).toMatchObject({ status: 404, body: code('not_found') });
  });

  it('is left alone by offers of a deleted import that had its number', async () => {
    const t = await setup();
    const old = await importMeal(t, [pizza]);
    const declined = await t.send(old.meal);
    await t.bob.call('POST', `/offers/${declined.split.id}/decline`);
    const waiting = await t.send(declined.meal);
    await t.ann.call('DELETE', `/imports/${old.importId}`);
    const { rev } = await t.ann.sync();

    const next = await importMeal(t, [tea]);
    expect(next.meal.clientId).toBe(old.meal.clientId);
    // The sender's devices learn that the offers are not of this meal.
    expect(
      (await t.ann.sync(rev)).splits!.map((s) => [s.id, s.mealClientId]),
    ).toEqual(
      [declined, waiting].map(({ split }) => [split.id, `gone:${split.id}`]),
    );
    const gone = { status: 409, body: code('split_meal_gone') };
    expect(await t.act(declined.split.id, 'restore')).toMatchObject(gone);
    expect(
      await t.act(waiting.split.id, 'recall', { restore: true }),
    ).toMatchObject(gone);
    expect(await t.readMeal(next.meal.id)).toEqual(next.meal);

    const accepted = await accept(t, waiting.split.id);
    expect(accepted.status).toBe(201);
    expect(accepted.body.items.map((i) => i.name)).toEqual(['Secret pizza']);
  });

  it('keeps its offer when the same import is written again', async () => {
    const t = await setup();
    const { importId, meal } = await importMeal(t, [pizza]);
    const { split } = await t.send(meal);
    const again = {
      localDate: meal.localDate,
      eatenAt: Date.parse(meal.eatenAt),
      tzOffsetMin: 0,
      mealType: meal.mealType,
      dishes: [{ ...tea, grams: 200, unit: 'ml' as const }],
    };
    await commitMeals(t.db, t.ann.id, importId, [again], true);
    const res = await t.act(split.id, 'recall', { restore: true });
    expect(res.status).toBe(200);
    expect(dishes(res.body.meal!)).toEqual(dishes(meal));
  });
});
