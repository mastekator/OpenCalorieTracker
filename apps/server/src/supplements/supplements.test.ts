import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  SUPPLEMENTS_LIMIT,
  type Dose,
  type Supplement,
  type SyncResponse,
} from '@oct/shared';
import { ensureAdmin } from '../auth/admin.js';
import { hashPassword } from '../auth/password.js';
import { serverToday } from '../profile/routes.js';
import { setCookie, testApp } from '../test/app.js';

const PASSWORD = 'Correct-horse-battery-9';
const TODAY = serverToday();
const D3 = {
  name: 'Vitamin D3',
  doseAmount: 2000,
  doseUnit: 'iu',
  timesPerDay: 1,
  note: null,
  date: TODAY,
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
  const call = async (
    method: string,
    path: string,
    body?: unknown,
    as = cookie,
  ) => {
    const res = await t.app.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie: as },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return {
      status: res.status,
      body: res.status === 204 ? null : ((await res.json()) as unknown),
    };
  };
  const add = async (fields: object = {}, as = cookie) =>
    (await call('POST', '/supplements', { ...D3, ...fields }, as))
      .body as Supplement;
  const take = (supplementId: number, clientId = randomUUID(), as = cookie) =>
    call(
      'POST',
      '/supplement-doses',
      {
        clientId,
        supplementId,
        date: TODAY,
        takenAt: '2026-12-03T08:00:00.000Z',
      },
      as,
    );
  const sync = async (since = 0) =>
    (await call('GET', `/sync?since=${since}`)).body as SyncResponse;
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
  const count = (table: string) =>
    t.db.prepare(`SELECT count(*) FROM ${table}`).pluck().get() as number;
  return { ...t, call, add, take, sync, addUser, count };
}

describe('supplements (ADR-0025 §3)', () => {
  it('creates at the end of the list, active from the device day, and syncs', async () => {
    const t = await setup();
    const a = await t.add();
    const b = await t.add({
      name: 'Omega-3',
      doseAmount: null,
      doseUnit: null,
    });
    expect(a).toMatchObject({
      name: 'Vitamin D3',
      doseAmount: 2000,
      doseUnit: 'iu',
      position: 0,
      activeFrom: TODAY,
      stoppedOn: null,
    });
    expect(b.position).toBe(1);
    expect((await t.sync()).supplements?.map((s) => s.id)).toEqual([
      a.id,
      b.id,
    ]);
    expect(
      (await t.call('POST', '/supplements', { ...D3, doseUnit: null })).status,
    ).toBe(400);
    expect(
      (await t.call('POST', '/supplements', { ...D3, date: addDays(TODAY, 2) }))
        .status,
    ).toBe(400);
  });

  it('edits fields, checks the dose pair on the merged row', async () => {
    const t = await setup();
    const a = await t.add();
    const res = await t.call('PATCH', `/supplements/${a.id}`, {
      name: 'D3 + K2',
      date: TODAY,
    });
    expect(res.body).toMatchObject({ name: 'D3 + K2', doseAmount: 2000 });
    expect(
      (
        await t.call('PATCH', `/supplements/${a.id}`, {
          doseAmount: null,
          date: TODAY,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await t.call('PATCH', `/supplements/${a.id}`, {
          doseAmount: null,
          doseUnit: null,
          date: TODAY,
        })
      ).body,
    ).toMatchObject({ doseAmount: null, doseUnit: null });
  });

  it('stores the barcode normalized, keeps it on other edits, clears it with null', async () => {
    const t = await setup();
    expect((await t.add()).barcode).toBeNull();
    const a = await t.add({ barcode: ' 4006381333931 ' });
    expect(a.barcode).toBe('4006381333931');
    const kept = await t.call('PATCH', `/supplements/${a.id}`, {
      name: 'D3',
      date: TODAY,
    });
    expect(kept.body).toMatchObject({ barcode: '4006381333931' });
    expect(
      (
        await t.call('PATCH', `/supplements/${a.id}`, {
          barcode: '123',
          date: TODAY,
        })
      ).status,
    ).toBe(400);
    const cleared = await t.call('PATCH', `/supplements/${a.id}`, {
      barcode: null,
      date: TODAY,
    });
    expect(cleared.body).toMatchObject({ barcode: null });
  });

  it('keeps 30 active: the 31st and taking one again over the limit get 409', async () => {
    const t = await setup();
    const all: Supplement[] = [];
    for (let i = 0; i < SUPPLEMENTS_LIMIT; i++)
      all.push(await t.add({ name: `S${i}` }));
    expect((await t.call('POST', '/supplements', D3)).body).toEqual({
      error: { code: 'limit_reached' },
    });
    const first = all[0]!;
    const stopped = await t.call('PATCH', `/supplements/${first.id}`, {
      stopped: true,
      date: TODAY,
    });
    expect(stopped.body).toMatchObject({ stoppedOn: TODAY });
    const other = await t.add({ name: 'Other' });
    expect(other.position).toBe(SUPPLEMENTS_LIMIT);
    const again = await t.call('PATCH', `/supplements/${first.id}`, {
      stopped: false,
      date: TODAY,
    });
    expect(again.status).toBe(409);
    await t.call('DELETE', `/supplements/${other.id}`);
    const resumed = await t.call('PATCH', `/supplements/${first.id}`, {
      stopped: false,
      date: addDays(TODAY, 1),
    });
    expect(resumed.body).toMatchObject({
      stoppedOn: null,
      activeFrom: addDays(TODAY, 1),
      position: SUPPLEMENTS_LIMIT,
    });
  });

  it('undoing a stop the same day keeps the start and the place', async () => {
    const t = await setup();
    const a = await t.add({ date: addDays(TODAY, -30) });
    await t.add({ name: 'Other' });
    await t.call('PATCH', `/supplements/${a.id}`, {
      stopped: true,
      date: TODAY,
    });
    expect(
      (
        await t.call('PATCH', `/supplements/${a.id}`, {
          stopped: false,
          date: TODAY,
        })
      ).body,
    ).toMatchObject({
      stoppedOn: null,
      activeFrom: addDays(TODAY, -30),
      position: a.position,
    });
  });

  it('orders the active ones only, all of them', async () => {
    const t = await setup();
    const [a, b, c] = [await t.add(), await t.add(), await t.add()];
    await t.call('PATCH', `/supplements/${c!.id}`, {
      stopped: true,
      date: TODAY,
    });
    const order = (ids: number[]) =>
      t.call('PUT', '/supplements/order', { ids });
    expect((await order([b!.id, a!.id, c!.id])).status).toBe(400);
    expect((await order([b!.id])).status).toBe(400);
    expect((await order([b!.id, b!.id])).status).toBe(400);
    expect((await order([b!.id, a!.id])).status).toBe(204);
    const synced = (await t.sync()).supplements!;
    expect(
      synced.filter((s) => !s.stoppedOn).map((s) => [s.id, s.position]),
    ).toEqual([
      [b!.id, 0],
      [a!.id, 1],
    ]);
  });

  it("does not show or change another user's supplements and doses", async () => {
    const t = await setup();
    const other = await t.addUser('b@example.com');
    const theirs = await t.add({}, other.cookie);
    const clientId = randomUUID();
    await t.take(theirs.id, clientId, other.cookie);
    expect(
      (
        await t.call('PATCH', `/supplements/${theirs.id}`, {
          name: 'Mine',
          date: TODAY,
        })
      ).status,
    ).toBe(404);
    expect((await t.take(theirs.id)).status).toBe(404);
    expect(
      (await t.call('PUT', '/supplements/order', { ids: [theirs.id] })).status,
    ).toBe(400);
    expect((await t.call('DELETE', `/supplements/${theirs.id}`)).status).toBe(
      204,
    );
    expect(
      (await t.call('DELETE', `/supplement-doses/${clientId}`)).status,
    ).toBe(204);
    // A replay with someone else's clientId is a new mark, not theirs.
    expect((await t.take(theirs.id, clientId)).status).toBe(404);
    expect([t.count('supplements'), t.count('supplement_tombstones')]).toEqual([
      1, 0,
    ]);
    expect(
      t.db.prepare('SELECT deleted FROM supplement_doses').pluck().all(),
    ).toEqual([0]);
    const mine = await t.sync();
    expect([mine.supplements, mine.supplementDoses]).toEqual([
      undefined,
      undefined,
    ]);
  });
});

describe('supplement doses (ADR-0025 §3)', () => {
  it('copies the dose, replays by clientId, keeps the snapshot after an edit', async () => {
    const t = await setup();
    const a = await t.add();
    const clientId = randomUUID();
    const first = await t.take(a.id, clientId);
    expect(first.status).toBe(201);
    expect(first.body).toEqual({
      clientId,
      supplementId: a.id,
      date: TODAY,
      takenAt: '2026-12-03T08:00:00.000Z',
      doseAmount: 2000,
      doseUnit: 'iu',
      composition: null,
      deleted: false,
    } satisfies Dose);
    await t.call('PATCH', `/supplements/${a.id}`, {
      doseAmount: 1000,
      date: TODAY,
    });
    const replay = await t.take(a.id, clientId);
    expect(replay).toEqual({ status: 200, body: first.body });
    expect((await t.sync()).supplementDoses).toEqual([first.body]);
  });

  it('keeps the dose the client sent, falls back to the current one without it', async () => {
    const t = await setup();
    const a = await t.add();
    await t.call('PATCH', `/supplements/${a.id}`, {
      doseAmount: 1000,
      date: TODAY,
    });
    const mark = (dose: object) =>
      t.call('POST', '/supplement-doses', {
        clientId: randomUUID(),
        supplementId: a.id,
        date: TODAY,
        takenAt: '2026-12-03T08:00:00.000Z',
        ...dose,
      });
    // Marked offline at 2000 IU, sent after the change to 1000.
    expect(
      (await mark({ doseAmount: 2000, doseUnit: 'iu' })).body,
    ).toMatchObject({ doseAmount: 2000, doseUnit: 'iu' });
    expect(
      (await mark({ doseAmount: null, doseUnit: null })).body,
    ).toMatchObject({ doseAmount: null, doseUnit: null });
    expect((await mark({})).body).toMatchObject({
      doseAmount: 1000,
      doseUnit: 'iu',
    });
    expect((await mark({ doseAmount: 5 })).status).toBe(400);
    expect((await mark({ doseAmount: 5, doseUnit: null })).status).toBe(400);
  });

  it('takes marks for a stopped supplement, refuses a missing one and a future day', async () => {
    const t = await setup();
    const a = await t.add();
    await t.call('PATCH', `/supplements/${a.id}`, {
      stopped: true,
      date: TODAY,
    });
    expect((await t.take(a.id)).status).toBe(201);
    expect((await t.take(a.id + 100)).status).toBe(404);
    const future = await t.call('POST', '/supplement-doses', {
      clientId: randomUUID(),
      supplementId: a.id,
      date: addDays(TODAY, 2),
      takenAt: new Date().toISOString(),
    });
    expect(future.status).toBe(400);
  });

  it('deletes a mark once, idempotently, and syncs it as deleted', async () => {
    const t = await setup();
    const a = await t.add();
    const clientId = randomUUID();
    await t.take(a.id, clientId);
    const { rev } = await t.sync();
    expect(
      (await t.call('DELETE', `/supplement-doses/${clientId}`)).status,
    ).toBe(204);
    const after = await t.sync(rev);
    expect(after.supplementDoses).toMatchObject([{ clientId, deleted: true }]);
    expect(
      (await t.call('DELETE', `/supplement-doses/${clientId}`)).status,
    ).toBe(204);
    expect((await t.sync(after.rev)).supplementDoses).toBeUndefined();
  });

  it('deleting a supplement drops its doses and leaves a tombstone in sync', async () => {
    const t = await setup();
    const a = await t.add();
    const b = await t.add();
    await t.take(a.id);
    await t.take(b.id);
    const { rev } = await t.sync();
    expect((await t.call('DELETE', `/supplements/${a.id}`)).status).toBe(204);
    expect((await t.call('DELETE', `/supplements/${a.id}`)).status).toBe(204);
    expect([t.count('supplements'), t.count('supplement_doses')]).toEqual([
      1, 1,
    ]);
    const after = await t.sync(rev);
    expect(after.deletedSupplementIds).toEqual([a.id]);
    // A new one never reuses the deleted id.
    expect((await t.add()).id).toBeGreaterThan(b.id);
  });

  it("deletes a user's supplements, doses and tombstones with the user", async () => {
    const t = await setup();
    const other = await t.addUser('b@example.com');
    const a = await t.add({}, other.cookie);
    const b = await t.add({}, other.cookie);
    await t.take(a.id, randomUUID(), other.cookie);
    await t.call('DELETE', `/supplements/${b.id}`, undefined, other.cookie);
    t.db.prepare('DELETE FROM users WHERE id = ?').run(other.id);
    expect(
      ['supplements', 'supplement_doses', 'supplement_tombstones'].map(t.count),
    ).toEqual([0, 0, 0]);
  });
});

describe('supplement composition (ADR-0060 §3, §4)', () => {
  const D = { key: 'vitDMcg', amount: 50, unit: 'mcg' } as const;
  const ZINC = { key: 'zincMg', amount: 10, unit: 'mg' } as const;
  const LUTEIN = { name: 'Lutein', amount: 6, unit: 'mg' } as const;
  const MULTI = { name: 'Multi', doseAmount: 2, doseUnit: 'tablet' } as const;
  const mark = (
    t: Awaited<ReturnType<typeof setup>>,
    supplementId: number,
    dose: object = {},
  ) =>
    t
      .call('POST', '/supplement-doses', {
        clientId: randomUUID(),
        supplementId,
        date: TODAY,
        takenAt: '2026-12-03T08:00:00.000Z',
        ...dose,
      })
      .then((r) => r.body as Dose);

  it('stores it on create and edit, [] as none, and refuses a bad one', async () => {
    const t = await setup();
    const a = await t.add({ ...MULTI, composition: [D, LUTEIN] });
    expect(a.composition).toEqual([D, LUTEIN]);
    expect((await t.add()).composition).toBeNull();
    const patch = (body: object) =>
      t.call('PATCH', `/supplements/${a.id}`, { date: TODAY, ...body });
    expect((await patch({ name: 'Multi+' })).body).toMatchObject({
      composition: [D, LUTEIN],
    });
    expect((await patch({ composition: [] })).body).toMatchObject({
      composition: null,
    });
    expect((await t.sync()).supplements?.[0]?.composition).toBeNull();
    for (const composition of [
      [{ ...D, extra: 1 }],
      [{ ...D, amount: 3000 }],
      [D, { ...D, amount: 1 }],
      Array.from({ length: 41 }, (_, i) => ({ ...LUTEIN, name: `S${i}` })),
    ]) {
      expect(
        (await t.call('POST', '/supplements', { ...D3, composition })).status,
      ).toBe(400);
      expect((await patch({ composition })).status).toBe(400);
    }
  });

  it('snapshots it × servings on the mark; edits change only later marks', async () => {
    const t = await setup();
    const a = await t.add({ ...MULTI, composition: [D, ZINC] });
    const half = await mark(t, a.id, { doseAmount: 1, doseUnit: 'tablet' });
    expect(half.composition).toEqual([
      { ...D, amount: 25 },
      { ...ZINC, amount: 5 },
    ]);
    // Units that cannot be compared: one serving.
    expect(
      (await mark(t, a.id, { doseAmount: 5, doseUnit: 'g' })).composition,
    ).toEqual([D, ZINC]);
    await t.call('PATCH', `/supplements/${a.id}`, {
      composition: [LUTEIN],
      date: TODAY,
    });
    const after = await mark(t, a.id);
    expect(after.composition).toEqual([LUTEIN]);
    const doses = (await t.sync()).supplementDoses!;
    expect(
      doses.find((d) => d.clientId === half.clientId)?.composition,
    ).toEqual(half.composition);
    expect(
      doses.find((d) => d.clientId === after.clientId)?.composition,
    ).toEqual([LUTEIN]);
    // No composition on the supplement → none on the mark.
    expect((await mark(t, (await t.add()).id)).composition).toBeNull();
  });

  it('does not take a composition from the client', async () => {
    const t = await setup();
    const a = await t.add({ ...MULTI, composition: [D] });
    const res = await t.call('POST', '/supplement-doses', {
      clientId: randomUUID(),
      supplementId: a.id,
      date: TODAY,
      takenAt: '2026-12-03T08:00:00.000Z',
      composition: [{ ...D, amount: 2000 }],
    });
    expect(res.status).toBe(400);
    expect(t.count('supplement_doses')).toBe(0);
  });
});
