import { afterEach, describe, expect, it } from 'vitest';
import type { SyncResponse } from '@oct/shared';
import { commitEnergy } from '../imports/commit.js';
import { aiSetup } from '../test/ai.js';

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c();
});

async function setup() {
  const t = await aiSetup(null);
  cleanups.push(t.cleanup);
  const call = (method: string, body?: unknown, cookie = t.cookie) =>
    t.app.request('/api/energy', {
      method,
      headers: { 'content-type': 'application/json', cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const put = (days: unknown, cookie = t.cookie) =>
    call('PUT', { days }, cookie);
  const sync = async (since: number, cookie = t.cookie) =>
    (await (
      await t.app.request(`/api/sync?since=${since}`, { headers: { cookie } })
    ).json()) as SyncResponse;
  const rows = () =>
    t.db
      .prepare(
        'SELECT date, active_kcal AS activeKcal FROM energy_days ORDER BY date',
      )
      .all();
  return { ...t, call, put, sync, rows };
}

const day = (n: number) => `2026-11-${String(n).padStart(2, '0')}`;
const dayAfter = (n: number) =>
  new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

describe('PUT/DELETE /api/energy', () => {
  it('rejects a bad body', async () => {
    const t = await setup();
    const ok = { date: day(1), activeKcal: 400 };
    for (const days of [
      [],
      Array.from({ length: 32 }, (_, i) => ({ ...ok, date: day(i + 1) })),
      [{ ...ok, activeKcal: 400.5 }],
      [{ ...ok, activeKcal: -1 }],
      [{ ...ok, activeKcal: 10001 }],
      [{ ...ok, date: '2026-02-30' }],
      [{ ...ok, date: '20.11.2026' }],
      [{ ...ok, date: '1999-12-31' }],
      [{ ...ok, date: dayAfter(2) }],
    ])
      expect((await t.put(days)).status).toBe(400);
    expect((await t.call('PUT', {})).status).toBe(400);
    expect((await t.put([ok], '')).status).toBe(401);
    expect((await t.call('DELETE', undefined, '')).status).toBe(401);
    expect(t.rows()).toEqual([]);
  });

  it('takes days from 2000 up to tomorrow by UTC', async () => {
    const t = await setup();
    expect(
      (
        await t.put([
          { date: '2000-01-01', activeKcal: 1 },
          { date: dayAfter(1), activeKcal: 2 },
        ])
      ).status,
    ).toBe(204);
    expect(t.rows()).toHaveLength(2);
  });

  it('upserts a batch, the last entry of a date winning', async () => {
    const t = await setup();
    const full = Array.from({ length: 31 }, (_, i) => ({
      date: `2026-10-${String(i + 1).padStart(2, '0')}`,
      activeKcal: i === 0 ? 0 : 10000,
    }));
    expect((await t.put(full)).status).toBe(204);
    expect(t.rows()).toHaveLength(31);

    await t.put([
      { date: day(1), activeKcal: 300 },
      { date: day(2), activeKcal: 500 },
      { date: day(1), activeKcal: 350 },
    ]);
    await t.put([{ date: day(2), activeKcal: 520 }]);
    expect(t.rows().slice(31)).toEqual([
      { date: day(1), activeKcal: 350 },
      { date: day(2), activeKcal: 520 },
    ]);
  });

  it('syncs days and their deletion; a repeated delete changes nothing', async () => {
    const t = await setup();
    // Nothing to delete: no error and no new rev.
    const { rev: start } = await t.sync(0);
    expect((await t.call('DELETE')).status).toBe(204);
    expect((await t.sync(0)).rev).toBe(start);

    await t.put([
      { date: day(1), activeKcal: 300 },
      { date: day(2), activeKcal: 500 },
    ]);
    const first = await t.sync(0);
    expect(first.energyDays).toEqual([
      {
        date: day(1),
        activeKcal: 300,
        final: false,
        updatedAt: expect.any(String),
      },
      {
        date: day(2),
        activeKcal: 500,
        final: false,
        updatedAt: expect.any(String),
      },
    ]);
    expect(Date.parse(first.energyDays![0]!.updatedAt)).not.toBeNaN();
    expect((await t.sync(first.rev)).energyDays).toBeUndefined();

    await t.put([{ date: day(2), activeKcal: 510 }]);
    const next = await t.sync(first.rev);
    expect(next.energyDays).toMatchObject([{ date: day(2), activeKcal: 510 }]);

    expect((await t.call('DELETE')).status).toBe(204);
    const gone = await t.sync(next.rev);
    expect(gone.energyDays).toMatchObject([
      { date: day(1), activeKcal: null },
      { date: day(2), activeKcal: null },
    ]);
    expect((await t.call('DELETE')).status).toBe(204);
    expect((await t.sync(0)).rev).toBe(gone.rev);

    // A day comes back after a deletion.
    await t.put([{ date: day(1), activeKcal: 120 }]);
    expect((await t.sync(gone.rev)).energyDays).toMatchObject([
      { date: day(1), activeKcal: 120 },
    ]);
  });

  it('takes a rev only for a changed day (OCT-1080)', async () => {
    const t = await setup();
    await t.put([
      { date: day(1), activeKcal: 300 },
      { date: day(2), activeKcal: 500 },
    ]);
    const { rev } = await t.sync(0);
    await t.put([
      { date: day(1), activeKcal: 300 },
      { date: day(2), activeKcal: 500 },
    ]);
    expect((await t.sync(0)).rev).toBe(rev);
    await t.put([
      { date: day(1), activeKcal: 300 },
      { date: day(2), activeKcal: 501 },
    ]);
    expect((await t.sync(rev)).energyDays).toMatchObject([
      { date: day(2), activeKcal: 501 },
    ]);
  });

  it('marks a finished day even when its number stayed the same (ADR-0079 §1)', async () => {
    const t = await setup();
    const days = async (since = 0) => (await t.sync(since)).energyDays;
    // An older app sends no mark: a new row is not final.
    await t.put([{ date: day(1), activeKcal: 300 }]);
    expect(await days()).toMatchObject([{ activeKcal: 300, final: false }]);

    const { rev } = await t.sync(0);
    await t.put([{ date: day(1), activeKcal: 300, final: true }]);
    const marked = await t.sync(rev);
    expect(marked.energyDays).toMatchObject([{ activeKcal: 300, final: true }]);
    // The same again takes no rev, with the mark or without it.
    await t.put([{ date: day(1), activeKcal: 300, final: true }]);
    await t.put([{ date: day(1), activeKcal: 300 }]);
    expect((await t.sync(0)).rev).toBe(marked.rev);

    // An older app changes the number and keeps the mark; an explicit false takes it away.
    await t.put([{ date: day(1), activeKcal: 310 }]);
    expect(await days()).toMatchObject([{ activeKcal: 310, final: true }]);
    await t.put([{ date: day(1), activeKcal: 310, final: false }]);
    expect(await days()).toMatchObject([{ activeKcal: 310, final: false }]);

    // A deletion resets the mark: the day comes back without it.
    await t.put([{ date: day(1), activeKcal: 310, final: true }]);
    await t.call('DELETE');
    expect(await days()).toMatchObject([{ activeKcal: null, final: false }]);
    await t.put([{ date: day(1), activeKcal: 310 }]);
    expect(await days()).toMatchObject([{ activeKcal: 310, final: false }]);

    expect(
      (await t.put([{ date: day(1), activeKcal: 1, final: 1 }])).status,
    ).toBe(400);
  });

  it('an OCT import brings back a deleted day and keeps a live one (OCT-1080)', async () => {
    const t = await setup();
    await t.put([{ date: day(1), activeKcal: 300 }]);
    const userId = t.db
      .prepare('SELECT user_id FROM energy_days')
      .pluck()
      .get() as number;
    await t.call('DELETE');
    await t.put([{ date: day(2), activeKcal: 500 }]);
    const { rev } = await t.sync(0);
    commitEnergy(t.db, userId, [
      { date: day(1), activeKcal: 310 },
      { date: day(2), activeKcal: 999 },
    ]);
    expect(t.rows()).toEqual([
      { date: day(1), activeKcal: 310 },
      { date: day(2), activeKcal: 500 },
    ]);
    // Only the restored day reaches other devices.
    expect((await t.sync(rev)).energyDays).toMatchObject([
      { date: day(1), activeKcal: 310 },
    ]);
  });

  it("keeps users apart and goes with the user's account", async () => {
    const t = await setup();
    const other = await t.signIn('b@example.com');
    await t.put([{ date: day(1), activeKcal: 300 }]);
    await t.put([{ date: day(1), activeKcal: 900 }], other);
    expect((await t.sync(0, other)).energyDays).toMatchObject([
      { date: day(1), activeKcal: 900 },
    ]);

    await t.call('DELETE', undefined, other);
    expect((await t.sync(0)).energyDays).toMatchObject([
      { date: day(1), activeKcal: 300 },
    ]);

    t.db.prepare("DELETE FROM users WHERE email = 'b@example.com'").run();
    expect(t.rows()).toEqual([{ date: day(1), activeKcal: 300 }]);
  });
});
