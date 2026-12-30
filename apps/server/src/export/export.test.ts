import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { octExportSchema, type MealInput, type OctExport } from '@oct/shared';
import { sweepPhotos } from '../photos/sweep.js';
import { aiSetup } from '../test/ai.js';
import { csvField } from './build.js';
import { writeZip, zipSize, type ZipEntry } from './zip.js';

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(cleanups.splice(0).map((f) => f()));
});

async function readAll(gen: AsyncIterable<Uint8Array>) {
  const parts: Uint8Array[] = [];
  for await (const p of gen) parts.push(p);
  return Buffer.concat(parts);
}

/** Runs `unzip` on the archive: `-t` tests it, `-p` with a name prints that entry. */
async function unzip(zip: Buffer, flag: '-t' | '-p', name?: string) {
  const dir = await mkdtemp(join(tmpdir(), 'oct-zip-'));
  cleanups.push(() => rm(dir, { recursive: true }));
  const file = join(dir, 'a.zip');
  await writeFile(file, zip);
  return execFileSync('unzip', [flag, file, ...(name ? [name] : [])], {
    encoding: 'utf8',
  });
}
const entry = (zip: Buffer, name: string) => unzip(zip, '-p', name);

describe('writeZip', () => {
  it('writes an archive unzip accepts, of exactly zipSize bytes', async () => {
    const big = Buffer.alloc(200_000, 7);
    const entries: ZipEntry[] = [
      { name: 'a.txt', size: 5, data: () => [Buffer.from('hello')] },
      { name: 'empty', size: 0, data: () => [] },
      {
        name: 'photos/b.jpg',
        size: big.length,
        data: () => [big.subarray(0, 1000), big.subarray(1000)],
      },
    ];
    const zip = await readAll(
      writeZip(entries, new Date('2026-11-21T10:00:00Z')),
    );
    expect(zip.length).toBe(zipSize(entries));
    expect(await unzip(zip, '-t')).toContain('No errors detected');
  });

  it('breaks off when an entry has another size than announced', async () => {
    const gen = writeZip(
      [{ name: 'a', size: 3, data: () => [Buffer.from('abcd')] }],
      new Date(),
    );
    await expect(readAll(gen)).rejects.toThrow('changed size');
  });
});

describe('csvField', () => {
  it('quotes by RFC 4180', () => {
    expect(csvField('Soup, "hot"\nbowl')).toBe('"Soup, ""hot""\nbowl"');
    expect(csvField('Tea')).toBe('Tea');
    expect(csvField(183.4)).toBe('183.4');
  });

  it('guards text that a spreadsheet would run as a formula', () => {
    expect(csvField('=1+1')).toBe("'=1+1");
    expect(csvField('+7')).toBe("'+7");
    expect(csvField('-x')).toBe("'-x");
    expect(csvField('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvField('\tTea')).toBe("'\tTea");
    expect(csvField('=A1,B1')).toBe(`"'=A1,B1"`);
    expect(csvField(-12.5)).toBe('-12.5');
  });
});

const meal = (patch: Partial<MealInput> = {}): MealInput => ({
  clientId: randomUUID(),
  eatenAt: '2026-11-20T08:15:00.000Z',
  tzOffsetMin: 180,
  localDate: '2026-11-20',
  mealType: 'breakfast',
  items: [
    {
      name: 'Soup, "hot"\nbowl',
      grams: 183.4,
      kcal: 250.37,
      proteinG: 8.1,
      fatG: 4.4,
      carbsG: 44.12,
      source: 'manual',
    },
    {
      name: 'Milk',
      grams: 200,
      unit: 'ml',
      kcal: 104,
      proteinG: 6,
      fatG: 5,
      carbsG: 9.4,
      source: 'manual',
    },
  ],
  ...patch,
});

async function setup() {
  const t = await aiSetup(null);
  cleanups.push(t.cleanup);
  const get = (path: string, cookie = t.cookie) =>
    t.app.request(`/api${path}`, { headers: { cookie } });
  const post = (body: unknown, cookie = t.cookie) =>
    t.app.request('/api/meals', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(body),
    });
  const download = async (path: string) => {
    const res = await get(path);
    expect(res.status).toBe(200);
    const body = Buffer.from(await res.arrayBuffer());
    expect(Number(res.headers.get('content-length'))).toBe(body.length);
    return { res, body };
  };
  return { ...t, get, post, download };
}

describe('GET /api/export', () => {
  it('exports JSON that passes the schema, by period and without others’ meals', async () => {
    const t = await setup();
    expect((await t.post(meal())).status).toBe(201);
    await t.post(
      meal({ localDate: '2026-10-01', eatenAt: '2026-10-01T08:00:00.000Z' }),
    );
    const other = await t.signIn('b@example.com');
    await t.post(meal({ mealType: 'dinner' }), other);
    await t.app.request('/api/weighings/2026-11-20', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie: t.cookie },
      body: JSON.stringify({ weightKg: 62.4, bodyFatPct: 24.1 }),
    });
    // Energy: in the period, out of it, and another user's.
    const energy = (days: unknown, cookie = t.cookie) =>
      t.app.request('/api/energy', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ days }),
      });
    await energy([
      { date: '2026-11-20', activeKcal: 412, final: true },
      { date: '2026-10-01', activeKcal: 300 },
    ]);
    await energy([{ date: '2026-11-21', activeKcal: 999 }], other);
    const norm = {
      kcal: 1900,
      proteinPct: 25,
      fatPct: 30,
      carbsPct: 45,
      adaptiveAt: '2026-11-20',
    };
    const profile = await t.get('/profile');
    await t.app.request('/api/profile', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie: t.cookie },
      body: JSON.stringify({
        profile: { ...(await profile.json()).profile, targetFatPct: 15.5 },
        manual: norm,
      }),
    });

    // The "may contain" mark stays internal (ADR-0049 §3).
    t.db.exec(
      `UPDATE meal_items SET may_contain = '{"items":["ham"],"allergy":false}'`,
    );

    const { res, body } = await t.download(
      '/export?from=2026-11-01&to=2026-11-30',
    );
    expect(body.toString()).not.toContain('ham');
    expect(res.headers.get('content-type')).toBe('application/json');
    expect(res.headers.get('content-disposition')).toMatch(
      /^attachment; filename="oct-export-\d{4}-\d{2}-\d{2}\.json"$/,
    );
    const file = octExportSchema.parse(JSON.parse(body.toString()));
    expect(file.period).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(file.norm).toEqual(norm);
    expect(file.profile.targetFatPct).toBe(15.5);
    expect(file.meals).toHaveLength(1);
    expect(file.energyDays).toEqual([
      { date: '2026-11-20', activeKcal: 412, final: true },
    ]);
    expect(file.weighings).toEqual([
      { date: '2026-11-20', weightKg: 62.4, bodyFatPct: 24.1 },
    ]);
    expect(file.meals[0]).toMatchObject({
      mealType: 'breakfast',
      localDate: '2026-11-20',
    });
    expect(file.meals[0]!.dishes.map((d) => d.unit)).toEqual(['g', 'ml']);
    expect(file.meals[0]).not.toHaveProperty('photo');

    const all = JSON.parse(
      (await t.download('/export')).body.toString(),
    ) as OctExport;
    expect(all.period).toBeNull();
    expect(all.meals).toHaveLength(2);
    expect(all.energyDays).toHaveLength(2);

    const csv = (await t.download('/export?format=csv')).body;
    expect(await entry(csv, 'energy.csv')).toBe(
      '\ufeffdate,active_kcal\r\n2026-10-01,300\r\n2026-11-20,412\r\n',
    );
    expect(await entry(csv, 'weighings.csv')).toBe(
      '\ufeffdate,weight_kg,body_fat_pct\r\n2026-11-20,62.4,24.1\r\n',
    );
    // Deleted energy leaves the export.
    await t.app.request('/api/energy', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json', cookie: t.cookie },
    });
    expect(
      (JSON.parse((await t.download('/export')).body.toString()) as OctExport)
        .energyDays,
    ).toEqual([]);

    expect(await (await t.get('/integrations')).json()).toMatchObject({
      export: { lastAt: expect.any(String), lastFormat: 'json' },
    });
  });

  it('names the file by today in the user zone', async () => {
    const t = await setup();
    vi.useFakeTimers({
      toFake: ['Date'],
      now: Date.parse('2027-01-01T23:30:00Z'),
    });
    const name = async (zone: string) => {
      t.db
        .prepare(
          "UPDATE users SET time_zone = ? WHERE email = 'admin@example.com'",
        )
        .run(zone);
      const { res } = await t.download('/export?from=2027-01-01&to=2027-01-02');
      return res.headers.get('content-disposition');
    };
    expect(await name('UTC')).toContain('oct-export-2027-01-01.json');
    expect(await name('Pacific/Kiritimati')).toContain(
      // UTC+14
      'oct-export-2027-01-02.json',
    );
  });

  it('exports CSV in a ZIP: BOM, RFC 4180 quoting, local time', async () => {
    const t = await setup();
    await t.post(meal());
    const { res, body } = await t.download('/export?format=csv');
    expect(res.headers.get('content-type')).toBe('application/zip');
    expect(await unzip(body, '-t')).toContain('No errors detected');
    const csv = await entry(body, 'meals.csv');
    expect(csv).toBe(
      '\ufeffdate,time,meal,name,grams,unit,kcal,protein_g,fat_g,carbs_g,source,photo,part_of\r\n' +
        '2026-11-20,11:15,breakfast,"Soup, ""hot""\nbowl",183.4,g,250.37,8.1,4.4,44.12,manual,,\r\n' +
        '2026-11-20,11:15,breakfast,Milk,200,ml,104,6,5,9.4,manual,,\r\n',
    );
    expect(await entry(body, 'weighings.csv')).toBe(
      '\ufeffdate,weight_kg,body_fat_pct\r\n',
    );
    expect(await (await t.get('/integrations')).json()).toMatchObject({
      export: { lastFormat: 'csv' },
    });
  });

  it('exports drink entries, own drinks and water goals; the day total matches /api/days', async () => {
    const t = await setup();
    t.db
      .prepare(
        "UPDATE users SET time_zone = 'UTC' WHERE email = 'admin@example.com'",
      )
      .run();
    const call = (method: string, path: string, body: unknown) =>
      t.app.request(`/api${path}`, {
        method,
        headers: { 'content-type': 'application/json', cookie: t.cookie },
        body: JSON.stringify(body),
      });
    const log = (fields: Record<string, unknown>) =>
      call('POST', '/drink-entries', {
        clientId: randomUUID(),
        date: '2026-11-20',
        takenAt: '2026-11-20T09:30:00.000Z',
        ml: 250,
        ...fields,
      });
    await t.post(meal());
    const latte = (await (
      await call('POST', '/drinks', {
        name: 'Latte',
        illustration: 'coffee',
        kcal: 50,
        proteinG: 3,
        fatG: 2,
        carbsG: 5,
        countsWater: false,
      })
    ).json()) as { id: number };
    const gone = (await (
      await call('POST', '/drinks', {
        name: 'Gone',
        illustration: 'drinks',
        kcal: 1,
        proteinG: 0,
        fatG: 0,
        carbsG: 0,
        countsWater: true,
      })
    ).json()) as { id: number };
    expect((await call('DELETE', `/drinks/${gone.id}`, undefined)).status).toBe(
      204,
    );
    expect((await log({ drinkKey: `custom:${latte.id}` })).status).toBe(201);
    expect(
      (
        await log({
          drinkKey: 'juice',
          ml: 200,
          micros: { vitCMg: 40, photo: {} },
          barcode: '4006381333931',
          clientId: 'hc:juice',
          healthId: 'hc:juice',
        })
      ).status,
    ).toBe(201);
    const deleted = randomUUID();
    await log({ clientId: deleted, drinkKey: 'milk' });
    expect(
      (await call('DELETE', `/drink-entries/${deleted}`, undefined)).status,
    ).toBe(204);
    await log({ drinkKey: 'water', date: '2026-10-01' });
    await call('PUT', '/water/goal', { date: '2026-10-01', goalMl: 2500 });

    const raw = (
      await t.download('/export?from=2026-11-01&to=2026-11-30')
    ).body.toString();
    // Where an entry came from stays out of the file (ADR-0066 §1).
    expect(raw).not.toContain('health');
    const file = octExportSchema.parse(JSON.parse(raw));
    expect(file.drinkEntries!.map((e) => [e.drinkKey, e.name])).toEqual([
      [`custom:${latte.id}`, 'Latte'],
      ['juice', undefined],
    ]);
    // The file keeps the entry's micros and barcode (ADR-0064 §4).
    expect(file.drinkEntries![1]).toMatchObject({
      micros: { vitCMg: 40, photo: {} },
      barcode: '4006381333931',
    });
    expect(file.drinkEntries![0]).not.toHaveProperty('micros');
    expect(file.drinks).toEqual([
      expect.objectContaining({ key: `custom:${latte.id}`, name: 'Latte' }),
    ]);
    expect(file.drinks![0]).not.toHaveProperty('updatedAt');
    // Whole history: the October goal is still the goal of November.
    expect(file.waterGoals).toEqual([{ fromDate: '2026-10-01', goalMl: 2500 }]);
    expect(file.settings).toMatchObject({ hiddenDrinks: [] });

    const sum = (xs: { kcal: number }[]) => xs.reduce((a, x) => a + x.kcal, 0);
    const day = (await (await t.get('/days/2026-11-20')).json()) as {
      total: { kcal: number };
    };
    expect(
      sum(file.meals.flatMap((m) => m.dishes)) + sum(file.drinkEntries!),
    ).toBeCloseTo(day.total.kcal, 6);
    expect(
      (
        await (
          await t.get('/export/summary?from=2026-10-01&to=2026-10-31')
        ).json()
      ).days,
    ).toBe(1);

    const zip = (await t.download('/export?format=csv')).body;
    expect(await entry(zip, 'drinks.csv')).toBe(
      '\ufeffdate,time,drink,ml,kcal,protein_g,fat_g,carbs_g,photo\r\n' +
        '2026-10-01,09:30,water,250,0,0,0,0,\r\n' +
        '2026-11-20,09:30,Latte,250,125,7.5,5,12.5,\r\n' +
        '2026-11-20,09:30,juice,200,90,1,0.2,20.8,\r\n',
    );
  });

  it('exports the composition and a mark snapshot above the per-serving limit, and reads it back (ADR-0060 §8)', async () => {
    const t = await setup();
    const call = async (path: string, body: unknown) => {
      const res = await t.app.request(`/api${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: t.cookie },
        body: JSON.stringify(body),
      });
      expect(res.status).toBe(201);
      return (await res.json()) as { id: number };
    };
    const D = { key: 'vitDMcg', amount: 2000, unit: 'mcg' } as const;
    const { id } = await call('/supplements', {
      name: 'D3 weekly',
      doseAmount: 1,
      doseUnit: 'tablet',
      timesPerDay: null,
      note: null,
      date: '2026-11-01',
      composition: [D],
    });
    await call('/supplement-doses', {
      clientId: randomUUID(),
      supplementId: id,
      date: '2026-11-20',
      takenAt: '2026-11-20T08:05:00.000Z',
      doseAmount: 10,
      doseUnit: 'tablet',
    });
    const file = octExportSchema.parse(
      JSON.parse((await t.download('/export')).body.toString()),
    );
    expect(file.supplements?.[0]?.composition).toEqual([D]);
    expect(file.supplementDoses?.[0]?.composition).toEqual([
      { ...D, amount: 20000 },
    ]);
  });

  it('exports supplements with stopped ones and the marks of the period, only own (OCT-757)', async () => {
    const t = await setup();
    t.db
      .prepare(
        "UPDATE users SET time_zone = 'UTC' WHERE email = 'admin@example.com'",
      )
      .run();
    const other = await t.signIn('b@example.com');
    const call = (
      method: string,
      path: string,
      body: unknown,
      cookie = t.cookie,
    ) =>
      t.app.request(`/api${path}`, {
        method,
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify(body),
      });
    const add = async (fields: Record<string, unknown>, cookie = t.cookie) => {
      const res = await call(
        'POST',
        '/supplements',
        {
          doseAmount: null,
          doseUnit: null,
          timesPerDay: 1,
          note: null,
          date: '2026-11-01',
          ...fields,
        },
        cookie,
      );
      expect(res.status).toBe(201);
      return ((await res.json()) as { id: number }).id;
    };
    const mark = async (
      supplementId: number,
      date: string,
      cookie = t.cookie,
    ) => {
      const clientId = randomUUID();
      const res = await call(
        'POST',
        '/supplement-doses',
        { clientId, supplementId, date, takenAt: `${date}T08:05:00.000Z` },
        cookie,
      );
      expect(res.status).toBe(201);
      return clientId;
    };
    const d3 = await add({
      name: 'Vitamin D3, "drops"',
      doseAmount: 2000,
      doseUnit: 'iu',
      note: 'with food',
      barcode: '4006381333931',
    });
    const iron = await add({ name: 'Iron', timesPerDay: null });
    expect(
      (
        await call('PATCH', `/supplements/${iron}`, {
          stopped: true,
          date: '2026-11-25',
        })
      ).status,
    ).toBe(200);
    await mark(d3, '2026-11-20');
    await mark(iron, '2026-11-21');
    await mark(d3, '2026-10-01');
    const gone = await mark(d3, '2026-11-22');
    expect(
      (await call('DELETE', `/supplement-doses/${gone}`, undefined)).status,
    ).toBe(204);
    await mark(await add({ name: 'Theirs' }, other), '2026-11-20', other);

    // Round trip: import reads the file by this schema.
    const file = octExportSchema.parse(
      JSON.parse(
        (
          await t.download('/export?from=2026-11-01&to=2026-11-30')
        ).body.toString(),
      ),
    );
    expect(file.supplements).toEqual([
      {
        id: d3,
        name: 'Vitamin D3, "drops"',
        doseAmount: 2000,
        doseUnit: 'iu',
        timesPerDay: 1,
        note: 'with food',
        barcode: '4006381333931',
        composition: null,
        position: 0,
        activeFrom: '2026-11-01',
        stoppedOn: null,
      },
      expect.objectContaining({
        id: iron,
        timesPerDay: null,
        stoppedOn: '2026-11-25',
      }),
    ]);
    expect(file.supplementDoses).toEqual([
      {
        supplementId: d3,
        date: '2026-11-20',
        takenAt: '2026-11-20T08:05:00.000Z',
        doseAmount: 2000,
        doseUnit: 'iu',
        composition: null,
      },
      {
        supplementId: iron,
        date: '2026-11-21',
        takenAt: '2026-11-21T08:05:00.000Z',
        doseAmount: null,
        doseUnit: null,
        composition: null,
      },
    ]);

    const zip = (await t.download('/export?format=csv')).body;
    expect(await entry(zip, 'supplements.csv')).toBe(
      '﻿name,dose,unit,times_per_day,active_from,stopped_on,note\r\n' +
        '"Vitamin D3, ""drops""",2000,iu,1,2026-11-01,,with food\r\n' +
        'Iron,,,,2026-11-01,2026-11-25,\r\n',
    );
    expect(await entry(zip, 'supplement_doses.csv')).toBe(
      '﻿date,time,supplement,dose_amount,unit\r\n' +
        '2026-10-01,08:05,"Vitamin D3, ""drops""",2000,iu\r\n' +
        '2026-11-20,08:05,"Vitamin D3, ""drops""",2000,iu\r\n' +
        '2026-11-21,08:05,Iron,,\r\n',
    );
  });

  it("exports an own drink's default volume and photo, and recipe keys of entries (ADR-0046 §6)", async () => {
    const t = await setup();
    const call = (path: string, body: unknown) =>
      t.app.request(`/api${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: t.cookie },
        body: JSON.stringify(body),
      });
    const photoId = await t.upload();
    expect(
      (
        await call('/drinks', {
          name: 'Kvass',
          illustration: 'drinks',
          kcal: 27,
          proteinG: 0,
          fatG: 0,
          carbsG: 5,
          countsWater: true,
          photoId,
          defaultMl: 330,
        })
      ).status,
    ).toBe(201);
    const snapshot = {
      name: 'Lemonade',
      illustration: 'drinks',
      kcal: 100,
      proteinG: 0,
      fatG: 0,
      carbsG: 25,
      countsWater: true,
    };
    expect(
      (
        await call('/drink-entries', {
          clientId: randomUUID(),
          date: '2026-11-20',
          takenAt: '2026-11-20T09:30:00.000Z',
          ml: 250,
          drinkKey: 'recipe:7',
          snapshot,
        })
      ).status,
    ).toBe(201);

    const { body } = await t.download('/export?photos=1');
    const file = octExportSchema.parse(
      JSON.parse(await entry(body, 'oct-export.json')),
    );
    expect(file.drinks).toEqual([
      expect.objectContaining({
        name: 'Kvass',
        defaultMl: 330,
        photo: `photos/${photoId}.jpg`,
      }),
    ]);
    expect(file.drinks![0]).not.toHaveProperty('photoId');
    expect(file.drinkEntries!.map((e) => e.drinkKey)).toEqual(['recipe:7']);
    expect(await unzip(body, '-t')).toContain(`photos/${photoId}.jpg`);

    const plain = JSON.parse((await t.download('/export')).body.toString()) as {
      drinks: object[];
    };
    expect(plain.drinks[0]).not.toHaveProperty('photo');
  });

  it('exports a shot shared by drinks once, with its path at every entry (ADR-0091 §6)', async () => {
    const t = await setup();
    t.db.prepare('UPDATE users SET photo_retention_days = NULL').run();
    const photoId = await t.upload();
    for (const date of ['2026-11-19', '2026-11-20', '2026-11-20'])
      expect(
        (
          await t.app.request('/api/drink-entries', {
            method: 'POST',
            headers: { 'content-type': 'application/json', cookie: t.cookie },
            body: JSON.stringify({
              clientId: randomUUID(),
              date,
              takenAt: `${date}T09:30:00.000Z`,
              ml: 250,
              drinkKey: 'water',
              photoId,
            }),
          })
        ).status,
      ).toBe(201);
    const path = `photos/${photoId}.jpg`;
    const read = async (query: string) => {
      const { body } = await t.download(`/export?photos=1${query}`);
      const summary = await (
        await t.get(`/export/summary?photos=1${query}`)
      ).json();
      expect(summary).toMatchObject({ photos: 1, bytes: body.length });
      expect((await unzip(body, '-t')).split(photoId)).toHaveLength(2);
      return octExportSchema
        .parse(JSON.parse(await entry(body, 'oct-export.json')))
        .drinkEntries!.map((e) => e.photo);
    };
    expect(await read('')).toEqual([path, path, path]);
    const csv = await entry(
      (await t.download('/export?photos=1&format=csv')).body,
      'drinks.csv',
    );
    expect(csv.split(`,${path}\r\n`)).toHaveLength(4);

    // Entries outside the period keep the full photo too: the first day alone would be over.
    const days = (Date.now() - Date.parse('2026-11-20T00:00:00Z')) / 86_400_000;
    t.db.prepare('UPDATE users SET photo_retention_days = ?').run(days);
    expect(await read('&from=2026-11-19&to=2026-11-19')).toEqual([path]);
    // Over, not swept yet: the preview.
    t.db.prepare('UPDATE users SET photo_retention_days = 1').run();
    expect(await read('')).toEqual(Array(3).fill(`photos/${photoId}.webp`));

    const plain = (await t.download('/export')).body.toString();
    expect(plain).not.toContain('photo');
  });

  it('counts photos always, adds them only when asked: the full one, else the preview', async () => {
    const t = await setup();
    const full = await t.upload();
    const expiring = await t.upload();
    await t.post(meal({ photoId: full }));
    await t.post(meal({ photoId: expiring, mealType: 'lunch' }));
    t.db
      .prepare('UPDATE meals SET photo_expires_at = 1 WHERE photo_id = ?')
      .run(expiring);
    // Retention counts from the fixture's fixed date, so the full photo would run out as time goes by.
    t.db
      .prepare('UPDATE meals SET photo_expires_at = NULL WHERE photo_id = ?')
      .run(full);
    await sweepPhotos(t.db, t.dataDir, Date.now());

    const summary = await (await t.get('/export/summary?photos=1')).json();
    const { res, body } = await t.download('/export?photos=1');
    expect(res.headers.get('content-type')).toBe('application/zip');
    expect(summary).toEqual({
      days: 1,
      dishes: 4,
      photos: 2,
      bytes: body.length,
    });
    const list = await unzip(body, '-t');
    expect(list).toContain('No errors detected');
    const file = octExportSchema.parse(
      JSON.parse(await entry(body, 'oct-export.json')),
    );
    expect(file.meals.map((m) => m.photo)).toEqual([
      `photos/${full}.jpg`,
      `photos/${expiring}.webp`,
    ]);
    expect(list).toContain(`photos/${full}.jpg`);
    expect(list).toContain(`photos/${expiring}.webp`);

    const csv = (
      await entry(
        (await t.download('/export?format=csv&photos=1')).body,
        'meals.csv',
      )
    ).toString();
    expect(csv).toContain(`,photos/${full}.jpg,\r\n`);

    // Counted without photos=1 too, but neither zipped nor linked.
    const plain = await t.download('/export');
    expect(await (await t.get('/export/summary')).json()).toEqual({
      days: 1,
      dishes: 4,
      photos: 2,
      bytes: plain.body.length,
    });
    expect(plain.body.toString()).not.toContain('photos/');
  });

  it('exports live fridge items, ready dishes and module settings, only own (OCT-886)', async () => {
    const t = await setup();
    await t.signIn('b@example.com');
    const id = (email: string) =>
      (
        t.db.prepare('SELECT id FROM users WHERE email = ?').get(email) as {
          id: number;
        }
      ).id;
    const me = id('admin@example.com');
    const them = id('b@example.com');
    t.db
      .prepare(
        `UPDATE users SET micros_enabled = 1, supplements_enabled = 1, favorite_drinks = '["coffee"]', checkin_explain_enabled = 0 WHERE id = ?`,
      )
      .run(me);
    t.db
      .prepare(
        `INSERT INTO checkin_explanations (user_id, week, status, text, fingerprint, locale, use_profile, created_at, updated_at, rev)
         VALUES (?, '2026-12-07', 'ready', '{"happened":"secret-happened","toTry":"t"}', 'fp', 'en', 1, 0, 0, 1)`,
      )
      .run(me);
    const addItem = t.db.prepare(
      `INSERT INTO fridge_items (user_id, name, name_key, qty, unit, piece_g, kcal_100, protein_100, fat_100, carbs_100, source, created_at, deleted_at, rev)
       VALUES (?, ?, ?, ?, 'pcs', 60, 155, 13, 11, 1, 'manual', 1764600000000, ?, 1)`,
    );
    addItem.run(me, 'Eggs', 'eggs', 6, null);
    addItem.run(me, 'Gone', 'gone', 1, 1764600000000);
    addItem.run(them, 'Theirs', 'theirs', 1, null);
    const addDish = t.db.prepare(
      `INSERT INTO ready_dishes (user_id, name, kcal_100, protein_100, fat_100, carbs_100, initial_g, adjust_g, cooked_at, discarded_at, rev)
       VALUES (?, ?, 120, 5, 4, 15, 900, -100, 1764600000000, ?, 1)`,
    );
    addDish.run(me, 'Borscht', null);
    addDish.run(me, 'Old stew', 1764700000000);
    addDish.run(them, 'Their soup', null);

    // Another person's portion of my dish counts as taken (ADR-0075 §5).
    t.db
      .prepare(
        `INSERT INTO meals (id, user_id, client_id, eaten_at, tz_offset_min, local_date, meal_type, created_at, updated_at)
         VALUES (900, ?, 'theirs', 0, 0, '2024-01-01', 'lunch', 0, 0)`,
      )
      .run(them);
    t.db
      .prepare(
        `INSERT INTO meal_items (meal_id, position, name, name_key, grams, given_g, kcal, protein_g, fat_g, carbs_g, source, ready_dish_id)
         SELECT 900, 0, 'x', 'x', 150, 50, 0, 0, 0, 0, 'recipe', id FROM ready_dishes WHERE name = 'Borscht'`,
      )
      .run();

    const raw = (await t.download('/export')).body.toString();
    // The explanation row is not exported (ADR-0058 §7), only its switch.
    expect(raw).not.toContain('secret-happened');
    const file = octExportSchema.parse(JSON.parse(raw));
    expect(file.settings).toMatchObject({
      checkinExplainEnabled: false,
      microsEnabled: true,
      supplementsEnabled: true,
      favoriteDrinks: ['coffee'],
    });
    expect(file.fridgeItems).toEqual([
      {
        id: expect.any(Number),
        name: 'Eggs',
        qty: 6,
        unit: 'pcs',
        pieceG: 60,
        per100: { kcal: 155, proteinG: 13, fatG: 11, carbsG: 1 },
        source: 'manual',
        foodId: null,
        barcode: null,
        createdAt: '2025-12-01T14:40:00.000Z',
      },
    ]);
    expect(file.readyDishes).toEqual([
      expect.objectContaining({
        name: 'Borscht',
        recipeId: null,
        initialG: 900,
        adjustG: -300,
        discardedAt: null,
      }),
      expect.objectContaining({
        name: 'Old stew',
        initialG: 900,
        adjustG: -100,
        discardedAt: '2025-12-02T18:26:40.000Z',
      }),
    ]);
  });

  it('still reads a file from before the fridge and module settings', () => {
    const old = {
      format: 'oct-export',
      version: 1,
      exportedAt: '2026-11-21T10:00:00.000Z',
      app: '0.6.1',
      period: null,
      profile: {
        sex: null,
        birthDate: null,
        heightCm: null,
        weightKg: null,
        activity: null,
        goal: null,
        targetWeightKg: null,
        deadline: null,
      },
      norm: null,
      settings: {
        locale: 'en',
        theme: 'system',
        units: 'metric',
        offEnabled: false,
      },
      meals: [],
      weighings: [],
    };
    expect(octExportSchema.safeParse(old).success).toBe(true);
  });

  it('rejects a half-open or reversed period and a request without a session', async () => {
    const t = await setup();
    expect((await t.get('/export?from=2026-11-01')).status).toBe(400);
    expect((await t.get('/export?from=2026-11-02&to=2026-11-01')).status).toBe(
      400,
    );
    expect((await t.get('/export?format=xml')).status).toBe(400);
    expect((await t.get('/export', '')).status).toBe(401);
    expect((await t.get('/export/summary', '')).status).toBe(401);
  });

  it('exports a year of 4 meals × 3 dishes a day in under 2 s', async () => {
    const t = await setup();
    const userId = t.db
      .prepare("SELECT id FROM users WHERE email = 'admin@example.com'")
      .pluck()
      .get();
    const addMeal = t.db.prepare(
      `INSERT INTO meals (user_id, client_id, eaten_at, tz_offset_min, local_date, meal_type, created_at, updated_at)
       VALUES (?, ?, ?, 0, ?, ?, 0, 0)`,
    );
    const addItem = t.db.prepare(
      `INSERT INTO meal_items (meal_id, position, name, name_key, grams, kcal, protein_g, fat_g, carbs_g, source)
       VALUES (?, ?, 'Dish', 'dish', 100, 200, 10, 5, 20, 'manual')`,
    );
    t.db.transaction(() => {
      const start = Date.parse('2025-01-01T00:00:00Z');
      for (let d = 0; d < 365; d++)
        for (const [i, type] of [
          'breakfast',
          'lunch',
          'dinner',
          'snack',
        ].entries()) {
          const at = start + d * 86_400_000 + i * 3_600_000;
          const id = addMeal.run(
            userId,
            randomUUID(),
            at,
            new Date(at).toISOString().slice(0, 10),
            type,
          ).lastInsertRowid;
          for (let p = 0; p < 3; p++) addItem.run(id, p);
        }
    })();

    for (const format of ['json', 'csv']) {
      const started = performance.now();
      await t.download(`/export?format=${format}`);
      expect(performance.now() - started).toBeLessThan(2000);
    }
    const file = JSON.parse(
      (await t.download('/export')).body.toString(),
    ) as OctExport;
    expect(file.meals).toHaveLength(365 * 4);
  });
});
