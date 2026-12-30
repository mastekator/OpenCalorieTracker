import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { addDays, type Drink, type DrinkEntry } from '@oct/shared';
import { ensureAdmin } from '../auth/admin.js';
import { hashPassword } from '../auth/password.js';
import { photoPath } from '../photos/store.js';
import { serverToday } from '../profile/routes.js';
import { setCookie, testApp } from '../test/app.js';

const PASSWORD = 'Correct-horse-battery-9';
const TODAY = serverToday();
const LATTE = {
  name: 'Latte',
  illustration: 'coffee',
  kcal: 50,
  proteinG: 3,
  fatG: 2,
  carbsG: 5,
  countsWater: false,
};

/** A recipe body; a photo another record has is a 400 there. */
const recipe = (fields: object) => ({
  name: 'Tea',
  cookedG: null,
  servings: null,
  note: null,
  ingredients: [],
  steps: [],
  per100: { kcal: 1 },
  servingG: null,
  ...fields,
});

async function setup() {
  const t = testApp();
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
  const call = (method: string, path: string, body?: unknown, as = cookie) =>
    t.app.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie: as },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const log = (fields: Record<string, unknown>, as = cookie) =>
    call(
      'POST',
      '/drink-entries',
      {
        clientId: randomUUID(),
        date: TODAY,
        takenAt: new Date().toISOString(),
        ml: 250,
        ...fields,
      },
      as,
    );
  const addUser = async (email: string) => {
    const { lastInsertRowid } = t.db
      .prepare(
        "INSERT INTO users (email, role, webauthn_user_id, created_at) VALUES (?, 'user', randomblob(16), 0)",
      )
      .run(email);
    t.db
      .prepare(
        'INSERT INTO passwords (user_id, hash, updated_at) VALUES (?, ?, 0)',
      )
      .run(lastInsertRowid, await hashPassword(PASSWORD));
    return { id: Number(lastInsertRowid), cookie: await signIn(email) };
  };
  const syncRev = () =>
    t.db.prepare('SELECT sync_rev FROM users WHERE id = 1').pluck().get();
  const upload = async (as = cookie) => {
    const img = await sharp({
      create: { width: 64, height: 48, channels: 3, background: '#a52' },
    })
      .jpeg()
      .toBuffer();
    const res = await t.app.request('/api/photos', {
      method: 'POST',
      headers: { 'content-type': 'image/jpeg', cookie: as },
      body: new Uint8Array(img),
    });
    return ((await res.json()) as { photoId: string }).photoId;
  };
  /** Both files of the admin's photo exist. */
  const stored = (photoId: string) =>
    (['full', 'preview'] as const).every((s) =>
      existsSync(photoPath(t.config.dataDir, 1, photoId, s)!),
    );
  return { ...t, call, log, addUser, syncRev, upload, stored };
}

describe('/api/drinks', () => {
  it('creates, edits and deletes an own drink, deletion idempotent', async () => {
    const t = await setup();
    const res = await t.call('POST', '/drinks', LATTE);
    expect(res.status).toBe(201);
    const drink = (await res.json()) as Drink;
    expect(drink).toEqual({
      id: drink.id,
      ...LATTE,
      photoId: null,
      defaultMl: null,
      deleted: false,
      updatedAt: expect.any(Number),
    });

    const edited = await t.call('PATCH', `/drinks/${drink.id}`, {
      ...LATTE,
      name: 'Flat white',
    });
    expect(await edited.json()).toMatchObject({ name: 'Flat white' });

    expect((await t.call('DELETE', `/drinks/${drink.id}`)).status).toBe(204);
    const rev = t.syncRev();
    expect((await t.call('DELETE', `/drinks/${drink.id}`)).status).toBe(204);
    expect(t.syncRev()).toBe(rev);
    expect((await t.call('PATCH', `/drinks/${drink.id}`, LATTE)).status).toBe(
      404,
    );
  });

  it('keeps a photo and a default volume; replacing, removing and deleting drop the files', async () => {
    const t = await setup();
    const first = await t.upload();
    const res = await t.call('POST', '/drinks', {
      ...LATTE,
      photoId: first,
      defaultMl: 330,
    });
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as Drink;
    // An older client's edit without the new fields keeps them.
    expect(
      await (await t.call('PATCH', `/drinks/${id}`, LATTE)).json(),
    ).toMatchObject({
      photoId: first,
      defaultMl: 330,
    });

    const second = await t.upload();
    const replaced = await t.call('PATCH', `/drinks/${id}`, {
      ...LATTE,
      photoId: second,
      defaultMl: null,
    });
    expect(await replaced.json()).toMatchObject({
      photoId: second,
      defaultMl: null,
    });
    expect([t.stored(first), t.stored(second)]).toEqual([false, true]);

    const removed = await t.call('PATCH', `/drinks/${id}`, {
      ...LATTE,
      photoId: null,
    });
    expect(await removed.json()).toMatchObject({ photoId: null });
    expect(t.stored(second)).toBe(false);

    const third = await t.upload();
    await t.call('PATCH', `/drinks/${id}`, { ...LATTE, photoId: third });
    expect((await t.call('DELETE', `/drinks/${id}`)).status).toBe(204);
    expect(t.stored(third)).toBe(false);
    expect(
      t.db.prepare('SELECT photo_id FROM drinks WHERE id = ?').pluck().get(id),
    ).toBeNull();
  });

  it("refuses a missing, another user's or a taken photo", async () => {
    const t = await setup();
    const other = await t.addUser('other@example.com');
    const theirs = await t.upload(other.cookie);
    for (const photoId of ['x'.repeat(22), theirs, '../etc'])
      expect(
        (await t.call('POST', '/drinks', { ...LATTE, photoId })).status,
      ).toBe(404);

    const photoId = await t.upload();
    const { id } = (await (
      await t.call('POST', '/drinks', { ...LATTE, photoId })
    ).json()) as Drink;
    const taken = await t.call('POST', '/drinks', {
      ...LATTE,
      name: 'Mocha',
      photoId,
    });
    expect(taken.status).toBe(409);
    expect(await taken.json()).toEqual({ error: { code: 'photo_in_use' } });
    // Its own photo is not "taken" by itself.
    expect(
      (await t.call('PATCH', `/drinks/${id}`, { ...LATTE, photoId })).status,
    ).toBe(200);
    // Nor can a recipe take a drink's photo; the same recipe without it is fine.
    expect((await t.call('POST', '/recipes', recipe({ photoId }))).status).toBe(
      400,
    );
    expect(
      (await t.call('POST', '/recipes', recipe({ photoId: null }))).status,
    ).toBe(201);
    expect(t.stored(photoId)).toBe(true);
  });

  it('refuses a name another own drink has, on create and on rename', async () => {
    const t = await setup();
    const other = await t.addUser('other@example.com');
    await t.call('POST', '/drinks', { ...LATTE, name: 'Квас' }, other.cookie);
    const make = async (name: string) =>
      (await (
        await t.call('POST', '/drinks', { ...LATTE, name })
      ).json()) as Drink;
    const latte = await make('Flat  White');
    const kvass = await make('Квас'); // the other user's is not in the way
    expect(kvass.id).toBeTruthy();
    const rev = t.syncRev();
    for (const name of [' flat white', 'FLAT   WHITE', 'квас ', 'КВАС']) {
      const res = await t.call('POST', '/drinks', { ...LATTE, name });
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: { code: 'drink_name_taken' } });
    }
    const rename = await t.call('PATCH', `/drinks/${latte.id}`, {
      ...LATTE,
      name: 'КВАС',
    });
    expect(rename.status).toBe(409);
    expect(await rename.json()).toEqual({
      error: { code: 'drink_name_taken' },
    });
    expect(t.syncRev()).toBe(rev);
    // Its own name in another case is not taken; a deleted drink's name is free.
    const own = { ...LATTE, name: 'flat white' };
    expect((await t.call('PATCH', `/drinks/${latte.id}`, own)).status).toBe(
      200,
    );
    await t.call('DELETE', `/drinks/${kvass.id}`);
    expect(
      (await t.call('POST', '/drinks', { ...LATTE, name: 'Квас' })).status,
    ).toBe(201);
  });

  it('answers the same save sent again with the drink it made, with a photo too', async () => {
    const t = await setup();
    for (const body of [
      LATTE,
      {
        ...LATTE,
        name: 'Mocha',
        kcal: 0.1,
        photoId: await t.upload(),
        defaultMl: 330,
      },
    ]) {
      const first = await t.call('POST', '/drinks', body);
      expect(first.status).toBe(201);
      const rev = t.syncRev();
      const again = await t.call('POST', '/drinks', body);
      expect(again.status).toBe(200);
      expect(await again.json()).toEqual(await first.json());
      expect(t.syncRev()).toBe(rev);
      expect(
        (await t.call('POST', '/drinks', { ...body, kcal: 51 })).status,
      ).toBe(409);
    }
  });

  it('edits and deletes duplicates made before the rule while the name stays', async () => {
    const t = await setup();
    const { id } = (await (
      await t.call('POST', '/drinks', LATTE)
    ).json()) as Drink;
    t.db.exec(
      `INSERT INTO drinks (user_id, name, illustration, kcal, protein_g, fat_g, carbs_g, counts_water, rev, created_at, updated_at)
       SELECT user_id, 'LATTE', illustration, kcal, protein_g, fat_g, carbs_g, counts_water, 99, 0, 0 FROM drinks WHERE id = ${id}`,
    );
    expect(
      (await t.call('PATCH', `/drinks/${id}`, { ...LATTE, kcal: 60 })).status,
    ).toBe(200);
    expect((await t.call('DELETE', `/drinks/${id}`)).status).toBe(204);
  });

  it("hides another user's drinks", async () => {
    const t = await setup();
    const other = await t.addUser('other@example.com');
    const { id } = (await (
      await t.call('POST', '/drinks', LATTE, other.cookie)
    ).json()) as Drink;
    expect((await t.call('PATCH', `/drinks/${id}`, LATTE)).status).toBe(404);
    expect((await t.call('DELETE', `/drinks/${id}`)).status).toBe(404);
    expect((await t.log({ drinkKey: `custom:${id}` })).status).toBe(404);
  });
});

/** Totals an own drink had on the client when the entry was logged. */
const SNAP = {
  name: 'Shake',
  illustration: 'dairy',
  kcal: 150,
  proteinG: 10,
  fatG: 2.5,
  carbsG: 20,
  countsWater: false,
};

describe('/api/drink-entries', () => {
  it('snapshots a built-in drink without a name; a replay returns the same entry', async () => {
    const t = await setup();
    const body = {
      clientId: randomUUID(),
      date: TODAY,
      takenAt: '2026-01-01T08:00:00.000Z',
      ml: 200,
      drinkKey: 'milk',
    };
    const res = await t.call('POST', '/drink-entries', body);
    expect(res.status).toBe(201);
    const entry = (await res.json()) as DrinkEntry;
    expect(entry).toEqual({
      clientId: body.clientId,
      date: TODAY,
      takenAt: body.takenAt,
      drinkKey: 'milk',
      illustration: 'dairy',
      ml: 200,
      countsWater: true,
      kcal: 104,
      proteinG: 5.6,
      fatG: 5,
      carbsG: 9.4,
      photo: null,
      deleted: false,
    });
    const rev = t.syncRev();
    const again = await t.call('POST', '/drink-entries', { ...body, ml: 500 });
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual(entry);
    expect(t.syncRev()).toBe(rev);
  });

  it('keeps the snapshot after the own drink is edited or deleted', async () => {
    const t = await setup();
    const { id } = (await (
      await t.call('POST', '/drinks', LATTE)
    ).json()) as Drink;
    const entry = (await (
      await t.log({ drinkKey: `custom:${id}`, ml: 300 })
    ).json()) as DrinkEntry;
    expect(entry).toMatchObject({
      name: 'Latte',
      kcal: 150,
      countsWater: false,
    });
    await t.call('PATCH', `/drinks/${id}`, { ...LATTE, name: 'X', kcal: 0 });
    await t.call('DELETE', `/drinks/${id}`);
    const stored = await t.call('POST', '/drink-entries', {
      clientId: entry.clientId,
      date: TODAY,
      takenAt: entry.takenAt,
      ml: 300,
      drinkKey: `custom:${id}`,
    });
    expect(await stored.json()).toEqual(entry);
    // An entry queued before the delete still lands, with the snapshot the client saw.
    const late = await t.log({
      drinkKey: `custom:${id}`,
      ml: 250,
      snapshot: SNAP,
    });
    expect(late.status).toBe(201);
    expect(await late.json()).toMatchObject({
      ...SNAP,
      ml: 250,
      deleted: false,
    });
    // An older client sends no snapshot: the row's current values, still not a 404.
    const bare = await t.log({ drinkKey: `custom:${id}`, ml: 100 });
    expect(bare.status).toBe(201);
    expect(await bare.json()).toMatchObject({ name: 'X', kcal: 0 });
  });

  it('ignores a snapshot sent with a built-in drink', async () => {
    const t = await setup();
    const res = await t.log({ drinkKey: 'milk', ml: 200, snapshot: SNAP });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({
      illustration: 'dairy',
      kcal: 104,
    });
  });

  it("refuses a snapshot for a missing or another user's drink", async () => {
    const t = await setup();
    const other = await t.addUser('other@example.com');
    const { id } = (await (
      await t.call('POST', '/drinks', LATTE, other.cookie)
    ).json()) as Drink;
    for (const key of [`custom:${id}`, 'custom:999'])
      expect((await t.log({ drinkKey: key, snapshot: SNAP })).status).toBe(404);
  });

  it('needs a snapshot for a recipe key and never reads the recipe (ADR-0046 §3)', async () => {
    const t = await setup();
    const bare = await t.log({ drinkKey: 'recipe:5' });
    expect(bare.status).toBe(400);
    expect(await bare.json()).toMatchObject({
      error: { code: 'validation_failed' },
    });
    // Recipe 5 does not exist (deleted while the entry was queued): the snapshot stays.
    const res = await t.log({ drinkKey: 'recipe:5', snapshot: SNAP });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({
      drinkKey: 'recipe:5',
      ...SNAP,
      ml: 250,
    });
  });

  it('stores a photo snapshot as sent', async () => {
    const t = await setup();
    const photo = {
      name: 'Smoothie',
      illustration: 'drinks',
      kcal: 120,
      proteinG: 2,
      fatG: 1,
      carbsG: 25,
      countsWater: true,
    };
    expect(await (await t.log({ photo })).json()).toMatchObject({
      ...photo,
      drinkKey: null,
    });
  });

  it('accepts tomorrow, refuses the day after', async () => {
    const t = await setup();
    expect(
      (await t.log({ drinkKey: 'water', date: addDays(TODAY, 1) })).status,
    ).toBe(201);
    const res = await t.log({ drinkKey: 'water', date: addDays(TODAY, 2) });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: { code: 'validation_failed' },
    });
  });

  it("deletes idempotently and hides another user's entries", async () => {
    const t = await setup();
    const other = await t.addUser('other@example.com');
    const { clientId } = (await (
      await t.log({ drinkKey: 'water' })
    ).json()) as DrinkEntry;
    expect(
      (
        await t.call(
          'DELETE',
          `/drink-entries/${clientId}`,
          undefined,
          other.cookie,
        )
      ).status,
    ).toBe(404);
    expect((await t.call('DELETE', `/drink-entries/${clientId}`)).status).toBe(
      204,
    );
    const rev = t.syncRev();
    expect((await t.call('DELETE', `/drink-entries/${clientId}`)).status).toBe(
      204,
    );
    expect(t.syncRev()).toBe(rev);
    expect(
      t.db
        .prepare('SELECT deleted FROM drink_entries WHERE client_id = ?')
        .pluck()
        .get(clientId),
    ).toBe(1);
  });
});

describe('PATCH /api/drink-entries/:clientId', () => {
  it('edits in place with a new rev, seen by /api/sync; the date stays', async () => {
    const t = await setup();
    const entry = (await (
      await t.log({ drinkKey: 'juice', ml: 250 })
    ).json()) as DrinkEntry;
    const rev = t.syncRev() as number;
    const takenAt = new Date(
      Date.parse(entry.takenAt) - 3600_000,
    ).toISOString();
    const res = await t.call('PATCH', `/drink-entries/${entry.clientId}`, {
      ml: 500,
      takenAt,
      countsWater: false,
    });
    expect(res.status).toBe(200);
    const edited = {
      ...entry,
      ml: 500,
      takenAt,
      countsWater: false,
      kcal: 225,
      proteinG: 2.6,
      fatG: 0.6,
      carbsG: 52,
    };
    expect(await res.json()).toEqual(edited);
    expect(t.syncRev()).toBe(rev + 1);
    const sync = (await (await t.call('GET', `/sync?since=${rev}`)).json()) as {
      drinkEntries: DrinkEntry[];
    };
    expect(sync.drinkEntries).toEqual([{ ...edited, rev: rev + 1 }]);
  });

  it('changes the drink to an own one, keeping ml', async () => {
    const t = await setup();
    const { id } = (await (
      await t.call('POST', '/drinks', LATTE)
    ).json()) as Drink;
    const entry = (await (
      await t.log({ drinkKey: 'water', ml: 300 })
    ).json()) as DrinkEntry;
    const res = await t.call('PATCH', `/drink-entries/${entry.clientId}`, {
      drinkKey: `custom:${id}`,
    });
    expect(await res.json()).toMatchObject({
      drinkKey: `custom:${id}`,
      name: 'Latte',
      ml: 300,
      kcal: 150,
      countsWater: false,
    });
  });

  it("is 404 for another user's, a deleted or a missing entry", async () => {
    const t = await setup();
    const other = await t.addUser('other@example.com');
    const { clientId } = (await (
      await t.log({ drinkKey: 'water' })
    ).json()) as DrinkEntry;
    const patch = (as?: string, id = clientId) =>
      t.call('PATCH', `/drink-entries/${id}`, { ml: 300 }, as);
    expect((await patch(other.cookie)).status).toBe(404);
    expect((await patch(undefined, randomUUID())).status).toBe(404);
    await t.call('DELETE', `/drink-entries/${clientId}`);
    const res = await patch();
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: 'not_found' } });
  });

  it('is drink_gone for a deleted own drink, snapshot or not', async () => {
    const t = await setup();
    const { id } = (await (
      await t.call('POST', '/drinks', LATTE)
    ).json()) as Drink;
    await t.call('DELETE', `/drinks/${id}`);
    const { clientId } = (await (
      await t.log({ drinkKey: 'water' })
    ).json()) as DrinkEntry;
    for (const body of [
      { drinkKey: `custom:${id}` },
      { drinkKey: `custom:${id}`, snapshot: SNAP },
      { drinkKey: 'custom:999' },
    ]) {
      const res = await t.call('PATCH', `/drink-entries/${clientId}`, body);
      expect(res.status).toBe(404);
      expect(await res.json()).toMatchObject({
        error: { code: 'not_found', details: { reason: 'drink_gone' } },
      });
    }
  });

  it('keeps micros and barcode, scales micros with ml, drops them on a new drink (ADR-0064 §4)', async () => {
    const t = await setup();
    const rev = t.syncRev() as number;
    const res = await t.log({
      drinkKey: 'juice',
      micros: { vitCMg: 40, label: ['vitCMg'] },
      barcode: '4006381333931',
    });
    expect(res.status).toBe(201);
    const entry = (await res.json()) as DrinkEntry;
    expect(entry).toMatchObject({
      micros: { vitCMg: 40, label: ['vitCMg'] },
      barcode: '4006381333931',
    });
    const sync = (await (await t.call('GET', `/sync?since=${rev}`)).json()) as {
      drinkEntries: DrinkEntry[];
    };
    // The rev only in /api/sync: the version of the copy written to Health (ADR-0066 §2).
    expect(sync.drinkEntries).toEqual([{ ...entry, rev: expect.any(Number) }]);
    const patch = (body: object) =>
      t.call('PATCH', `/drink-entries/${entry.clientId}`, body);
    expect(await (await patch({ ml: 500 })).json()).toMatchObject({
      micros: { vitCMg: 80, label: ['vitCMg'] },
      barcode: '4006381333931',
    });
    expect(await (await patch({ micros: null })).json()).not.toHaveProperty(
      'micros',
    );
    expect((await patch({ barcode: 'nope' })).status).toBe(400);
    await patch({ micros: { vitCMg: 10 } });
    const water = await (await patch({ drinkKey: 'water' })).json();
    expect(water).not.toHaveProperty('micros');
    expect(water).not.toHaveProperty('barcode');
  });

  it('remembers label micros per 100 ml by barcode, on create and edit (ADR-0064 §3)', async () => {
    const t = await setup();
    const remembered = () =>
      JSON.parse(
        t.db
          .prepare('SELECT micros_100 FROM user_product_micros')
          .pluck()
          .get() as string,
      );
    const entry = (await (
      await t.log({
        drinkKey: 'juice',
        ml: 250,
        micros: { vitCMg: 40, calciumMg: 5, label: ['vitCMg'] },
        barcode: '4006381333931',
      })
    ).json()) as DrinkEntry;
    expect(remembered()).toEqual({ vitCMg: 16 });
    await t.call('PATCH', `/drink-entries/${entry.clientId}`, {
      micros: {
        vitCMg: 50,
        potassiumMg: 500,
        label: ['vitCMg', 'potassiumMg'],
      },
    });
    expect(remembered()).toEqual({ vitCMg: 20, potassiumMg: 200 });
  });

  it('a volume edit of an older entry keeps a newer label value (OCT-1114)', async () => {
    const t = await setup();
    const remembered = () =>
      JSON.parse(
        t.db
          .prepare('SELECT micros_100 FROM user_product_micros')
          .pluck()
          .get() as string,
      );
    const log = async (vitCMg: number) =>
      (await (
        await t.log({
          drinkKey: 'juice',
          ml: 100,
          micros: { vitCMg, label: ['vitCMg'] },
          barcode: '4006381333931',
        })
      ).json()) as DrinkEntry;
    const monday = await log(40);
    await log(30);
    expect(remembered()).toEqual({ vitCMg: 30 });
    // The app re-sends the old values scaled to the new volume.
    await t.call('PATCH', `/drink-entries/${monday.clientId}`, {
      ml: 330,
      micros: { vitCMg: 132, label: ['vitCMg'] },
    });
    await t.call('PATCH', `/drink-entries/${monday.clientId}`, { ml: 250 });
    expect(remembered()).toEqual({ vitCMg: 30 });
  });

  it('remembers a scanned drink OFF does not know, found again with its label (OCT-1116)', async () => {
    const t = await setup();
    const code = '4006381333931';
    await t.log({
      photo: SNAP,
      ml: 250,
      micros: { vitCMg: 40, label: ['vitCMg'] },
      barcode: code,
    });
    const own = {
      code,
      name: 'Shake',
      kcal100: 60,
      protein100: 4,
      fat100: 1,
      carbs100: 8,
      per: 'ml',
      micros: { vitCMg: 16, label: ['vitCMg'] },
    };
    expect(
      await (await t.call('GET', `/barcodes/${code}`)).json(),
    ).toMatchObject({ product: own, from: 'mine' });
    const mine = (await (await t.call('GET', '/products/mine')).json()) as {
      products: unknown[];
    };
    expect(mine.products).toEqual([expect.objectContaining(own)]);

    // A drink from the list or one OFF knows stays as it is.
    await t.log({ drinkKey: 'juice', barcode: '5000112637922' });
    t.db
      .prepare(
        `INSERT INTO food_products (code, status, names, kcal_100, per, fetched_at)
         VALUES ('96385074', 'found', '{"default":"Cola"}', 42, 'ml', 0)`,
      )
      .run();
    await t.log({ photo: SNAP, barcode: '96385074' });
    expect(
      t.db.prepare('SELECT code FROM user_products').pluck().all(),
    ).toEqual([code]);
  });

  it('checks micros against the volume (OCT-1114)', async () => {
    const t = await setup();
    const over = { vitDMcg: 12_500 };
    expect(
      (await t.log({ drinkKey: 'juice', ml: 50, micros: over })).status,
    ).toBe(400);
    const entry = (await (
      await t.log({ drinkKey: 'juice', ml: 50 })
    ).json()) as DrinkEntry;
    const patch = (body: object) =>
      t.call('PATCH', `/drink-entries/${entry.clientId}`, body);
    // Without `ml` the stored volume counts.
    expect((await patch({ micros: over })).status).toBe(400);
    expect((await patch({ ml: 60, micros: over })).status).toBe(400);
    expect((await patch({ micros: { vitDMcg: 5 } })).status).toBe(200);
  });

  it('keeps an entry without micros as before', async () => {
    const t = await setup();
    const entry = await (await t.log({ drinkKey: 'juice' })).json();
    expect(entry).not.toHaveProperty('micros');
    expect(entry).not.toHaveProperty('barcode');
    const edited = await (
      await t.call('PATCH', `/drink-entries/${entry.clientId}`, { ml: 500 })
    ).json();
    expect(edited).not.toHaveProperty('micros');
  });

  it('refuses an empty patch', async () => {
    const t = await setup();
    const { clientId } = (await (
      await t.log({ drinkKey: 'water' })
    ).json()) as DrinkEntry;
    expect(
      (await t.call('PATCH', `/drink-entries/${clientId}`, {})).status,
    ).toBe(400);
  });

  it('POST keeps countsWater from the body over the drink', async () => {
    const t = await setup();
    const res = await t.log({ drinkKey: 'water', countsWater: false });
    expect(await res.json()).toMatchObject({ countsWater: false });
  });
});

describe('PUT /api/water/goal', () => {
  it('replaces the row of the day; null resets to the reference', async () => {
    const t = await setup();
    const put = (date: string, goalMl: number | null) =>
      t.call('PUT', '/water/goal', { date, goalMl });
    expect((await put(TODAY, 2500)).status).toBe(204);
    expect((await put(TODAY, null)).status).toBe(204);
    expect((await put(addDays(TODAY, -3), 1800)).status).toBe(204);
    expect((await put(TODAY, 100)).status).toBe(400);
    expect(
      t.db
        .prepare(
          'SELECT from_date, goal_ml FROM water_goals ORDER BY from_date',
        )
        .all(),
    ).toEqual([
      { from_date: addDays(TODAY, -3), goal_ml: 1800 },
      { from_date: TODAY, goal_ml: null },
    ]);
  });
});

it("deletes the user's drinks, entries and goals with the user", async () => {
  const t = await setup();
  const other = await t.addUser('other@example.com');
  await t.call('POST', '/drinks', LATTE, other.cookie);
  await t.log({ drinkKey: 'water' }, other.cookie);
  await t.call(
    'PUT',
    '/water/goal',
    { date: TODAY, goalMl: 2000 },
    other.cookie,
  );
  await t.log({ drinkKey: 'water' });
  t.db.prepare('DELETE FROM users WHERE id = ?').run(other.id);
  const count = (table: string) =>
    t.db.prepare(`SELECT COUNT(*) FROM ${table}`).pluck().get();
  expect([
    count('drinks'),
    count('drink_entries'),
    count('water_goals'),
  ]).toEqual([0, 1, 0]);
});

describe('drink entries from Health (ADR-0066 §1)', () => {
  const HK = 'hk:2C1E5A3B-0000-4000-8000-000000000001';
  const fromHealth = (t: Awaited<ReturnType<typeof setup>>, id = HK) =>
    t.log({ drinkKey: 'water', clientId: id, healthId: id });
  const count = (t: Awaited<ReturnType<typeof setup>>) =>
    t.db.prepare('SELECT COUNT(*) FROM drink_entries').pluck().get();

  it('keeps the first entry of a sample and never brings a deleted one back', async () => {
    const t = await setup();
    const first = await fromHealth(t);
    expect(first.status).toBe(201);
    expect(await first.json()).toMatchObject({
      clientId: HK,
      healthId: HK,
      healthEdited: false,
    });
    expect((await fromHealth(t)).status).toBe(200);
    expect(count(t)).toBe(1);
    const page = (await (await t.call('GET', '/sync?since=0')).json()) as {
      drinkEntries: DrinkEntry[];
    };
    expect(page.drinkEntries).toEqual([
      expect.objectContaining({ healthId: HK, healthEdited: false }),
    ]);

    expect((await t.call('DELETE', `/drink-entries/${HK}`)).status).toBe(204);
    const again = await fromHealth(t);
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ deleted: true });
    expect(count(t)).toBe(1);
  });

  it('refuses a healthId that is not the clientId, and a non-uuid clientId without one', async () => {
    const t = await setup();
    expect(
      (await t.log({ drinkKey: 'water', clientId: HK, healthId: 'hk:x' }))
        .status,
    ).toBe(400);
    expect((await t.log({ drinkKey: 'water', healthId: HK })).status).toBe(400);
    expect((await t.log({ drinkKey: 'water', clientId: HK })).status).toBe(400);
    expect(
      (await t.log({ drinkKey: 'water', clientId: 'x:1', healthId: 'x:1' }))
        .status,
    ).toBe(400);
  });

  it('deletes by healthId only an unedited entry of that sample', async () => {
    const t = await setup();
    await fromHealth(t);
    const other = 'hc:other';
    await fromHealth(t, other);
    const deleted = () =>
      t.db
        .prepare(
          'SELECT client_id, deleted FROM drink_entries ORDER BY client_id',
        )
        .all();
    // Another sample's id, or an unknown entry: nothing changes.
    expect(
      (await t.call('DELETE', `/drink-entries/${HK}?healthId=${other}`)).status,
    ).toBe(204);
    expect(
      (await t.call('DELETE', `/drink-entries/nope?healthId=${HK}`)).status,
    ).toBe(204);
    expect(deleted()).toEqual([
      { client_id: other, deleted: 0 },
      { client_id: HK, deleted: 0 },
    ]);

    const patched = await t.call('PATCH', `/drink-entries/${HK}`, { ml: 300 });
    expect(await patched.json()).toMatchObject({
      ml: 300,
      healthEdited: true,
    });
    const rev = t.syncRev();
    expect(
      (await t.call('DELETE', `/drink-entries/${HK}?healthId=${HK}`)).status,
    ).toBe(204);
    expect(t.syncRev()).toBe(rev);

    expect(
      (await t.call('DELETE', `/drink-entries/${other}?healthId=${other}`))
        .status,
    ).toBe(204);
    expect(deleted()).toEqual([
      { client_id: other, deleted: 1 },
      { client_id: HK, deleted: 0 },
    ]);
    // The user still deletes an edited one by hand.
    expect((await t.call('DELETE', `/drink-entries/${HK}`)).status).toBe(204);
  });

  it('creates an entry edited before its send as edited, kept by a Health delete', async () => {
    const t = await setup();
    const res = await t.log({
      drinkKey: 'water',
      clientId: HK,
      healthId: HK,
      healthEdited: true,
    });
    expect(await res.json()).toMatchObject({ healthEdited: true });
    await t.call('DELETE', `/drink-entries/${HK}?healthId=${HK}`);
    expect(
      t.db.prepare('SELECT deleted FROM drink_entries').pluck().get(),
    ).toBe(0);
    // healthEdited only comes with a healthId.
    expect(
      (await t.log({ drinkKey: 'water', healthEdited: true })).status,
    ).toBe(400);
  });

  it('leaves entries logged in OCT as they were', async () => {
    const t = await setup();
    const entry = (await (
      await t.log({ drinkKey: 'water' })
    ).json()) as DrinkEntry;
    expect(entry).not.toHaveProperty('healthId');
    const patched = await (
      await t.call('PATCH', `/drink-entries/${entry.clientId}`, { ml: 300 })
    ).json();
    expect(patched).not.toHaveProperty('healthEdited');
    expect(
      t.db.prepare('SELECT health_edited FROM drink_entries').pluck().get(),
    ).toBe(0);
    expect(
      (
        await t.call(
          'DELETE',
          `/drink-entries/${entry.clientId}?healthId=${HK}`,
        )
      ).status,
    ).toBe(204);
    expect(
      t.db.prepare('SELECT deleted FROM drink_entries').pluck().get(),
    ).toBe(0);
  });
});

describe('photo of a drink entry (ADR-0091)', () => {
  type T = Awaited<ReturnType<typeof setup>>;
  const coffee = async (t: T, photoId: string, fields = {}) => {
    const res = await t.log({ drinkKey: 'coffee', photoId, ...fields });
    expect(res.status).toBe(201);
    return (await res.json()) as DrinkEntry;
  };
  const remove = async (t: T, e: DrinkEntry) =>
    expect(
      (await t.call('DELETE', `/drink-entries/${e.clientId}`)).status,
    ).toBe(204);
  const file = (t: T, photoId: string, size: 'full' | 'preview') =>
    existsSync(photoPath(t.config.dataDir, 1, photoId, size)!);

  it('is one file for the entries of a shot, gone with the last of them (AC-2.2)', async () => {
    const t = await setup();
    const photoId = await t.upload();
    const a = await coffee(t, photoId);
    const b = await coffee(t, photoId);
    expect([a.photo, b.photo]).toEqual([
      { id: photoId, full: true },
      { id: photoId, full: true },
    ]);
    await remove(t, a);
    expect(t.stored(photoId)).toBe(true);
    await remove(t, b);
    expect(file(t, photoId, 'full')).toBe(false);
    expect(file(t, photoId, 'preview')).toBe(false);
    // The replay of a deleted entry answers it, never the photo again.
    const again = await t.log({
      drinkKey: 'coffee',
      photoId,
      clientId: b.clientId,
    });
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ deleted: true, photo: null });
  });

  it('stays through an edit, and an entry without one says null (AC-1.5)', async () => {
    const t = await setup();
    const photoId = await t.upload();
    const e = await coffee(t, photoId);
    const patched = await t.call('PATCH', `/drink-entries/${e.clientId}`, {
      ml: 300,
      drinkKey: 'tea',
    });
    expect(await patched.json()).toMatchObject({
      drinkKey: 'tea',
      photo: { id: photoId, full: true },
    });
    expect(
      (await t.call('PATCH', `/drink-entries/${e.clientId}`, { photoId }))
        .status,
    ).toBe(400);
    expect(await (await t.log({ drinkKey: 'water' })).json()).toMatchObject({
      photo: null,
    });
  });

  it('keeps only the preview with retention 0, for the next entry of the shot too', async () => {
    const t = await setup();
    t.db.prepare('UPDATE users SET photo_retention_days = 0').run();
    const photoId = await t.upload();
    const e = await coffee(t, photoId);
    expect(e.photo).toEqual({ id: photoId, full: false });
    expect(file(t, photoId, 'full')).toBe(false);
    expect(file(t, photoId, 'preview')).toBe(true);
    t.db.prepare('UPDATE users SET photo_retention_days = 30').run();
    expect((await coffee(t, photoId)).photo).toEqual(e.photo);
  });

  it("saves the entry without a missing or another user's photo (AC-4.1)", async () => {
    const t = await setup();
    const other = await t.addUser('other@example.com');
    const theirs = await t.upload(other.cookie);
    for (const photoId of ['x'.repeat(22), theirs, '../etc'])
      expect((await coffee(t, photoId)).photo).toBeNull();
    // The other user can still use it.
    expect(
      await (
        await t.log({ drinkKey: 'tea', photoId: theirs }, other.cookie)
      ).json(),
    ).toMatchObject({ photo: { id: theirs } });
  });

  it('refuses the photo of a meal, a recipe, an own drink or an offer, and saves nothing', async () => {
    const t = await setup();
    const owners = [
      `INSERT INTO meals (user_id, client_id, eaten_at, tz_offset_min, local_date, meal_type, photo_id, created_at, updated_at)
       VALUES (1, 'm', 0, 0, '2026-01-01', 'lunch', ?, 0, 0)`,
      `INSERT INTO drinks (user_id, name, illustration, kcal, protein_g, fat_g, carbs_g, counts_water, photo_id, rev, created_at, updated_at)
       VALUES (1, 'Latte', 'coffee', 50, 3, 2, 5, 0, ?, 1, 0, 0)`,
      `INSERT INTO splits (client_id, from_user, to_user, meal_client_id, eaten_at, meal_type, prev_day, parts, mine, was_split, after_rev, photo_id, expires_at, created_at, rev)
       VALUES ('s', 1, 1, 'm', 0, 'lunch', 0, 2, 1, 0, 1, ?, 0, 0, 1)`,
    ];
    const taken: string[] = [];
    for (const sql of owners) {
      const photoId = await t.upload();
      t.db.prepare(sql).run(photoId);
      taken.push(photoId);
    }
    const inRecipe = await t.upload();
    expect(
      (await t.call('POST', '/recipes', recipe({ photoId: inRecipe }))).status,
    ).toBe(201);
    for (const photoId of [...taken, inRecipe]) {
      const res = await t.log({ drinkKey: 'coffee', photoId });
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: { code: 'photo_in_use' } });
      expect(t.stored(photoId)).toBe(true);
    }
    expect(
      t.db.prepare('SELECT COUNT(*) FROM drink_entries').pluck().get(),
    ).toBe(0);
  });

  it('cannot be taken by a meal, a recipe or an own drink', async () => {
    const t = await setup();
    const photoId = await t.upload();
    await coffee(t, photoId);
    const meal = {
      clientId: randomUUID(),
      eatenAt: new Date().toISOString(),
      tzOffsetMin: 0,
      localDate: new Date().toISOString().slice(0, 10),
      mealType: 'lunch',
      photoId,
      items: [
        {
          name: 'Soup',
          grams: 300,
          kcal: 100,
          proteinG: 1,
          fatG: 1,
          carbsG: 1,
          source: 'manual',
        },
      ],
    };
    for (const [path, body, status] of [
      ['/meals', meal, 409],
      ['/recipes', recipe({ photoId }), 400],
      ['/drinks', { ...LATTE, photoId }, 409],
    ] as const) {
      const res = await t.call('POST', path, body);
      expect([path, res.status]).toEqual([path, status]);
    }
    expect(t.stored(photoId)).toBe(true);
  });

  it('is refused together with a healthId', async () => {
    const t = await setup();
    const healthId = 'hk:2C1E5A3B-0000-4000-8000-000000000001';
    expect(
      (
        await t.log({
          drinkKey: 'water',
          clientId: healthId,
          healthId,
          photoId: await t.upload(),
        })
      ).status,
    ).toBe(400);
  });
});
