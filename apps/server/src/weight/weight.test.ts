import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addDays, type Profile, type ProfileResponse } from '@oct/shared';
import { ensureAdmin } from '../auth/admin.js';
import { hashPassword } from '../auth/password.js';
import { migrate } from '../db/migrate.js';
import { openDb } from '../db/open.js';
import { serverToday } from '../profile/routes.js';
import { importWeighing } from './store.js';
import { setCookie, testApp } from '../test/app.js';

const PASSWORD = 'Correct-horse-battery-9';
const TODAY = serverToday();
const EMPTY: Profile = {
  sex: null,
  birthDate: null,
  heightCm: null,
  weightKg: null,
  activity: null,
  goal: null,
  targetWeightKg: null,
  deadline: null,
};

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
  const weigh = (date: string, weightKg: number, as = cookie) =>
    call('PUT', `/weighings/${date}`, { weightKg }, as);
  const unweigh = (date: string, as = cookie) =>
    call('DELETE', `/weighings/${date}`, undefined, as);
  const profile = async (as = cookie) =>
    (await (
      await call('GET', '/profile', undefined, as)
    ).json()) as ProfileResponse;
  const rows = () =>
    t.db
      .prepare('SELECT user_id, date, weight_kg FROM weighings ORDER BY date')
      .all();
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
  return { ...t, call, weigh, unweigh, profile, rows, addUser };
}

describe('PUT/DELETE /api/weighings/:date', () => {
  it('replaces a repeat weighing of the day and returns the profile', async () => {
    const t = await setup();
    expect((await t.weigh(TODAY, 80)).status).toBe(200);
    const res = await t.weigh(TODAY, 79.5);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      weighing: {
        date: TODAY,
        weightKg: 79.5,
        bodyFatPct: null,
        healthId: null,
        healthEdited: false,
        rev: expect.any(Number),
        updatedAt: expect.any(String),
      },
      profile: await t.profile(),
    });
    expect(body.profile.profile.weightKg).toBe(79.5);
    expect(t.rows()).toHaveLength(1);
  });

  it('keeps body fat % without the key, clears it on null and on delete (ADR-0065 §2)', async () => {
    const t = await setup();
    const put = (body: object) => t.call('PUT', `/weighings/${TODAY}`, body);
    const fat = () =>
      t.db
        .prepare('SELECT body_fat_pct, import_id FROM weighings WHERE date = ?')
        .get(TODAY);
    expect(
      (await (await put({ weightKg: 80, bodyFatPct: 23.6 })).json()).weighing,
    ).toMatchObject({
      date: TODAY,
      weightKg: 80,
      bodyFatPct: 23.6,
      healthId: null,
      healthEdited: false,
      rev: expect.any(Number),
      updatedAt: expect.any(String),
    });
    // A write of the user is no longer the import's.
    t.db.exec(
      "INSERT INTO imports (id, user_id, source, file_sha256, status, created_at) VALUES (7, 1, 'csv', 'x', 'done', 0)",
    );
    t.db.exec('UPDATE weighings SET import_id = 7');
    expect(
      (await (await put({ weightKg: 79.5 })).json()).weighing,
    ).toMatchObject({ bodyFatPct: 23.6 });
    expect(fat()).toEqual({ body_fat_pct: 23.6, import_id: null });
    // Saving the weight from the profile keeps the day's body fat.
    await t.call('PUT', '/profile', {
      profile: { ...EMPTY, weightKg: 79 },
      manual: null,
    });
    expect(fat()).toEqual({ body_fat_pct: 23.6, import_id: null });
    const res = await t.call('GET', '/sync?since=0');
    expect((await res.json()).weighings).toEqual([
      {
        date: TODAY,
        weightKg: 79,
        bodyFatPct: 23.6,
        healthId: null,
        healthEdited: false,
        rev: expect.any(Number),
        updatedAt: expect.any(String),
      },
    ]);
    await put({ weightKg: 79, bodyFatPct: null });
    expect(fat()).toEqual({ body_fat_pct: null, import_id: null });
    for (const bodyFatPct of [2.9, 60.1, 23.65])
      expect((await put({ weightKg: 79, bodyFatPct })).status).toBe(400);
    await put({ weightKg: 79, bodyFatPct: 60 });
    await t.unweigh(TODAY);
    expect(fat()).toEqual({ body_fat_pct: null, import_id: null });
  });

  it('leaves the profile alone for a back-dated weighing', async () => {
    const t = await setup();
    await t.weigh(TODAY, 80);
    const { rev } = await t.profile();
    await t.weigh(addDays(TODAY, -3), 85);
    expect(await t.profile()).toMatchObject({
      profile: { weightKg: 80 },
      rev,
    });
  });

  it('moves the profile when the latest weighing is edited or deleted', async () => {
    const t = await setup();
    await t.weigh(addDays(TODAY, -1), 81);
    await t.weigh(TODAY, 80);
    await t.weigh(TODAY, 79);
    expect((await t.profile()).profile.weightKg).toBe(79);

    const res = await t.unweigh(TODAY);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ profile: await t.profile() });
    expect((await t.profile()).profile.weightKg).toBe(81);
    // Kept as a NULL row so the deletion syncs.
    expect(t.rows()).toContainEqual(
      expect.objectContaining({ date: TODAY, weight_kg: null }),
    );
  });

  it('keeps the profile weight when the last weighing is deleted (E-9.7)', async () => {
    const t = await setup();
    await t.weigh(TODAY, 80);
    await t.unweigh(TODAY);
    const after = await t.profile();
    expect(after.profile.weightKg).toBe(80);
    // Idempotent: a second delete changes nothing, not even the rev.
    const sync = () =>
      t.db.prepare('SELECT sync_rev FROM users WHERE id = 1').pluck().get();
    const before = sync();
    expect((await t.unweigh(TODAY)).status).toBe(200);
    expect((await t.unweigh(addDays(TODAY, -9))).status).toBe(200);
    expect(sync()).toBe(before);
    expect(await t.profile()).toEqual(after);
  });

  it('rejects a future date, a date before birth and a weight out of range', async () => {
    const t = await setup();
    // Today + 1 is allowed for devices ahead of the server.
    expect((await t.weigh(addDays(TODAY, 1), 80)).status).toBe(200);
    const future = await t.weigh(addDays(TODAY, 2), 80);
    expect(future.status).toBe(400);
    expect(await future.json()).toEqual({
      error: {
        code: 'validation_failed',
        details: [{ path: ['date'], code: 'weighing_date_in_future' }],
      },
    });

    await t.call('PUT', '/profile', {
      profile: { ...EMPTY, birthDate: '1990-05-10' },
      manual: null,
    });
    const early = await t.weigh('1990-05-09', 80);
    expect(early.status).toBe(400);
    expect((await early.json()).error.details).toEqual([
      { path: ['date'], code: 'weighing_date_before_birth' },
    ]);
    expect((await t.weigh('1990-05-10', 80)).status).toBe(200);

    for (const kg of [29.9, 300.1])
      expect((await t.weigh(TODAY, kg)).status).toBe(400);
    expect((await t.weigh('2026-02-30', 80)).status).toBe(400);
    expect((await t.unweigh('soon')).status).toBe(400);
  });

  it('needs a session', async () => {
    const t = await setup();
    expect((await t.weigh(TODAY, 80, '')).status).toBe(401);
    expect((await t.unweigh(TODAY, '')).status).toBe(401);
  });

  it('keeps users apart and deletes weighings with the user', async () => {
    const t = await setup();
    const other = await t.addUser('b@example.com');
    await t.weigh(TODAY, 80);
    await t.weigh(TODAY, 60, other.cookie);
    await t.unweigh(TODAY, other.cookie);
    expect((await t.profile()).profile.weightKg).toBe(80);
    expect(t.rows()).toContainEqual({
      user_id: 1,
      date: TODAY,
      weight_kg: 80,
    });

    t.db.prepare('DELETE FROM users WHERE id = ?').run(other.id);
    expect(t.rows()).toEqual([{ user_id: 1, date: TODAY, weight_kg: 80 }]);
  });
});

describe('weighings from Health (ADR-0066 §1)', () => {
  const D1 = addDays(TODAY, -2);
  const D2 = addDays(TODAY, -1);
  const health = (
    t: Awaited<ReturnType<typeof setup>>,
    date: string,
    weightKg: number,
    healthId: string,
  ) => t.call('PUT', `/weighings/${date}`, { weightKg, healthId });
  const row = (t: Awaited<ReturnType<typeof setup>>, date: string) =>
    t.db
      .prepare(
        'SELECT weight_kg AS kg, health_id AS id, health_edited AS edited, rev FROM weighings WHERE date = ?',
      )
      .get(date) as {
      kg: number | null;
      id: string | null;
      edited: number;
      rev: number;
    };

  it('keeps a typed weighing and answers with it (AC 1)', async () => {
    const t = await setup();
    await t.weigh(TODAY, 80);
    const rev = row(t, TODAY).rev;
    const res = await health(t, TODAY, 70, 'hk:a');
    expect(res.status).toBe(200);
    expect((await res.json()).weighing).toEqual({
      date: TODAY,
      weightKg: 80,
      bodyFatPct: null,
      healthId: null,
      healthEdited: false,
      rev: expect.any(Number),
      updatedAt: expect.any(String),
    });
    expect(row(t, TODAY)).toMatchObject({ kg: 80, id: null, rev });
    expect((await t.profile()).profile.weightKg).toBe(80);
  });

  it('writes a Health weighing and follows the profile; a deleted one does not return, another does (AC 2)', async () => {
    const t = await setup();
    const res = await health(t, TODAY, 70, 'hk:a');
    expect((await res.json()).weighing).toEqual({
      date: TODAY,
      weightKg: 70,
      bodyFatPct: null,
      healthId: 'hk:a',
      healthEdited: false,
      rev: expect.any(Number),
      updatedAt: expect.any(String),
    });
    expect((await t.profile()).profile.weightKg).toBe(70);
    await t.unweigh(TODAY);
    expect(row(t, TODAY)).toMatchObject({ kg: null, id: 'hk:a' });
    const rev = row(t, TODAY).rev;
    expect(
      (await (await health(t, TODAY, 70, 'hk:a')).json()).weighing,
    ).toBeNull();
    expect(row(t, TODAY)).toMatchObject({ kg: null, rev });
    await health(t, TODAY, 71, 'hk:b');
    expect(row(t, TODAY)).toMatchObject({ kg: 71, id: 'hk:b', edited: 0 });
  });

  it('replaces an unedited Health weighing with another sample, and fills a typed day the user deleted', async () => {
    const t = await setup();
    await health(t, D1, 70, 'hk:a');
    await health(t, D1, 69, 'hk:b');
    expect(row(t, D1)).toMatchObject({ kg: 69, id: 'hk:b' });
    await t.weigh(D2, 80);
    await t.unweigh(D2);
    await health(t, D2, 72, 'hk:c');
    expect(row(t, D2)).toMatchObject({ kg: 72, id: 'hk:c', edited: 0 });
  });

  it('typed over a deleted Health weighing is the user’s own, and Health does not overwrite it (OCT-1161)', async () => {
    const t = await setup();
    await health(t, TODAY, 70, 'hk:a');
    await t.unweigh(TODAY);
    const res = await t.weigh(TODAY, 72);
    expect((await res.json()).weighing).toMatchObject({
      weightKg: 72,
      healthId: null,
      healthEdited: false,
    });
    expect(row(t, TODAY)).toMatchObject({ kg: 72, id: null, edited: 0 });
    await health(t, TODAY, 70, 'hk:a');
    await health(t, TODAY, 71, 'hk:b');
    expect(row(t, TODAY)).toMatchObject({ kg: 72, id: null, edited: 0 });
  });

  it('marks an edited Health weighing, which Health no longer touches (AC 3)', async () => {
    const t = await setup();
    await health(t, TODAY, 70, 'hc:a');
    const res = await t.weigh(TODAY, 69.5);
    expect((await res.json()).weighing).toMatchObject({
      healthId: 'hc:a',
      healthEdited: true,
      rev: expect.any(Number),
      updatedAt: expect.any(String),
    });
    await health(t, TODAY, 75, 'hc:a');
    await health(t, TODAY, 75, 'hc:b');
    expect(row(t, TODAY)).toMatchObject({ kg: 69.5, id: 'hc:a', edited: 1 });
    const sync = await (await t.call('GET', '/sync?since=0')).json();
    expect(sync.weighings).toEqual([
      {
        date: TODAY,
        weightKg: 69.5,
        bodyFatPct: null,
        healthId: 'hc:a',
        healthEdited: true,
        rev: expect.any(Number),
        updatedAt: expect.any(String),
      },
    ]);
  });

  it('deletes in Health only an unedited weighing of that sample, freeing the day (AC 4)', async () => {
    const t = await setup();
    await health(t, D1, 70, 'hk:a');
    await t.weigh(D1, 70.5);
    await health(t, D2, 71, 'hk:b');
    await t.weigh(TODAY, 72);
    for (const [date, id] of [
      [D1, 'hk:a'],
      [D2, 'hk:x'],
      [TODAY, 'hk:a'],
    ]) {
      const res = await t.call('DELETE', `/weighings/${date}?healthId=${id}`);
      expect(res.status).toBe(200);
    }
    expect([row(t, D1).kg, row(t, D2).kg, row(t, TODAY).kg]).toEqual([
      70.5, 71, 72,
    ]);
    await t.call('DELETE', `/weighings/${D2}?healthId=hk:b`);
    expect(row(t, D2)).toMatchObject({ kg: null, id: 'hk:b' });
    // A late repeat of that sample from another device stays out (OCT-1172).
    await health(t, D2, 71, 'hk:b');
    expect(row(t, D2).kg).toBe(null);
    await health(t, D2, 71.2, 'hk:y');
    expect(row(t, D2)).toMatchObject({ kg: 71.2, id: 'hk:y' });
    expect(
      (await t.call('DELETE', `/weighings/${D2}?healthId=nope`)).status,
    ).toBe(400);
  });

  it('typed over a weighing deleted in Health is the user’s own; the late sample stays out (OCT-1172)', async () => {
    const t = await setup();
    await health(t, TODAY, 70, 'hk:a');
    await t.call('DELETE', `/weighings/${TODAY}?healthId=hk:a`);
    await t.weigh(TODAY, 72);
    expect(row(t, TODAY)).toMatchObject({ kg: 72, id: null, edited: 0 });
    await health(t, TODAY, 70, 'hk:a');
    expect(row(t, TODAY)).toMatchObject({ kg: 72, id: null, edited: 0 });
  });

  it('deletes all unedited weighings from Health and follows the profile (AC 5)', async () => {
    const t = await setup();
    await t.weigh(D1, 80);
    await health(t, D2, 70, 'hk:a');
    await health(t, TODAY, 71, 'hk:b');
    await t.weigh(TODAY, 71.5);
    await health(t, addDays(TODAY, -3), 60, 'hk:c');
    expect((await t.call('DELETE', '/weighings?source=health')).status).toBe(
      200,
    );
    expect([
      row(t, addDays(TODAY, -3)).kg,
      row(t, D1).kg,
      row(t, D2).kg,
      row(t, TODAY).kg,
    ]).toEqual([null, 80, null, 71.5]);
    await t.unweigh(TODAY);
    await t.call('DELETE', '/weighings?source=health');
    expect((await t.profile()).profile.weightKg).toBe(80);
    expect((await t.call('DELETE', '/weighings')).status).toBe(400);
  });

  it('a CSV weighing on a day deleted from Health is not from Health', async () => {
    const t = await setup();
    await health(t, TODAY, 70, 'hk:a');
    await t.unweigh(TODAY);
    t.db.exec(
      "INSERT INTO imports (id, user_id, source, file_sha256, status, created_at) VALUES (7, 1, 'weighings', 'x', 'done', 0)",
    );
    t.db.transaction(() => importWeighing(t.db, 1, 7, TODAY, 72, null))();
    expect(row(t, TODAY)).toMatchObject({ kg: 72, id: null, edited: 0 });
  });

  it('rejects a bad healthId', async () => {
    const t = await setup();
    for (const healthId of ['x:1', 'hk:' + 'a'.repeat(98), 5])
      expect(
        (await t.call('PUT', `/weighings/${TODAY}`, { weightKg: 70, healthId }))
          .status,
      ).toBe(400);
  });
});

describe('PUT /api/profile', () => {
  it("makes a new weight today's weighing (AC-9.10)", async () => {
    const t = await setup();
    const put = (weightKg: number | null) =>
      t.call('PUT', '/profile', {
        profile: { ...EMPTY, weightKg },
        manual: null,
      });
    expect((await put(80)).status).toBe(200);
    expect(t.rows()).toEqual([{ user_id: 1, date: TODAY, weight_kg: 80 }]);
    // An unchanged weight does not touch the diary.
    await t.unweigh(TODAY);
    await put(80);
    expect(t.rows()).toEqual([{ user_id: 1, date: TODAY, weight_kg: null }]);
  });

  it('keeps the profile on the latest weighing whatever the body says', async () => {
    const t = await setup();
    await t.weigh(TODAY, 80);
    const res = await t.call('PUT', '/profile', {
      profile: { ...EMPTY, weightKg: null },
      manual: null,
    });
    expect(((await res.json()) as ProfileResponse).profile.weightKg).toBe(80);
    expect((await t.profile()).profile.weightKg).toBe(80);
  });
});

describe('migration 0009', () => {
  it("moves the profile weight to a weighing on the profile's save date", () => {
    const db = openDb(':memory:');
    const dir = new URL('../db/migrations/', import.meta.url);
    for (const f of readdirSync(dir)
      .filter((f) => /^\d{4}_\w+\.sql$/.test(f))
      .sort()
      .filter((f) => f < '0009'))
      db.exec(readFileSync(new URL(f, dir), 'utf8'));
    db.pragma('user_version = 8');
    for (const id of [1, 2])
      db.prepare(
        "INSERT INTO users (id, email, role, webauthn_user_id, created_at, sync_rev) VALUES (?, ?, 'user', randomblob(16), 0, 5)",
      ).run(id, `${id}@b.c`);
    const savedAt = new Date(2026, 9, 3, 23, 30).getTime();
    db.prepare(
      'INSERT INTO profiles (user_id, weight_kg, updated_at) VALUES (1, 72.5, ?), (2, NULL, ?)',
    ).run(savedAt, savedAt);

    migrate(db);
    expect(
      db
        .prepare(
          'SELECT user_id, date, weight_kg, rev, updated_at FROM weighings',
        )
        .all(),
    ).toEqual([
      {
        user_id: 1,
        date: '2026-10-03',
        weight_kg: 72.5,
        rev: 6,
        updated_at: savedAt,
      },
    ]);
    expect(
      db.prepare('SELECT sync_rev FROM users ORDER BY id').pluck().all(),
    ).toEqual([6, 5]);
  });
});
