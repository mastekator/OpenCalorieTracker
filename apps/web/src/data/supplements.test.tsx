import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import type { Dose, MeResponse, Supplement, SyncResponse } from '@oct/shared';
import { I18nProvider } from '../i18n';
import { ToastProvider } from '../ui/Toast/Toast';
import {
  DataProvider,
  deleteSupplement,
  orderSupplements,
  saveSupplement,
  useSupplements,
} from './DataContext';
import { openUserDb, type Db } from './db';
import { createDose, deleteDose, flush } from './outbox';
import { pull } from './sync';
import { clearLocal } from './user';

const DAY = '2026-12-03';
const supp = (id: number, p: Partial<Supplement> = {}): Supplement => ({
  id,
  name: `S${id}`,
  doseAmount: 1,
  doseUnit: 'capsule',
  timesPerDay: 2,
  note: null,
  barcode: null,
  position: id,
  activeFrom: '2026-12-01',
  stoppedOn: null,
  rev: 1,
  ...p,
});
const mark = (supplementId: number) => ({
  supplementId,
  date: DAY,
  takenAt: `${DAY}T08:00:00.000Z`,
});
const page = (p: Partial<SyncResponse>): SyncResponse => ({
  rev: 1,
  more: false,
  meals: [],
  deletedMealClientIds: [],
  ...p,
});
const offline = () =>
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));

let db: Db;
beforeEach(async () => {
  db = await openUserDb(7);
});
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  db.close();
  await clearLocal(7);
});

function Day() {
  const day = useSupplements(DAY);
  if (!day) return null;
  return (
    <p>{`${day.supplements.map((s) => s.name).join(',')} · ${day.progress.done}/${day.progress.planned}`}</p>
  );
}

describe('supplement doses (ADR-0025 §4)', () => {
  it('an offline dose shows in the hook at once, with the dose of the supplement now', async () => {
    await db.put('supplements', supp(2));
    await db.put('supplements', supp(1, { timesPerDay: 1 }));
    // Stopped before the day, no mark: not shown.
    await db.put('supplements', supp(3, { stoppedOn: '2026-12-02' }));
    offline();
    render(
      <I18nProvider>
        <ToastProvider>
          <DataProvider user={{ id: 7, email: 'a@example.com' } as MeResponse}>
            <Day />
          </DataProvider>
        </ToastProvider>
      </I18nProvider>,
    );
    await screen.findByText('S1,S2 · 0/3');
    const id = await act(() => createDose(db, mark(2)));
    await screen.findByText('S1,S2 · 1/3');
    expect(await db.get('supplementDoses', id)).toMatchObject({
      clientId: id,
      doseAmount: 1,
      doseUnit: 'capsule',
      deleted: false,
    });
    expect(await db.getAll('outbox')).toMatchObject([
      {
        kind: 'createDose',
        clientId: `dose:${id}`,
        body: {
          ...mark(2),
          clientId: id,
          doseAmount: 1,
          doseUnit: 'capsule',
        },
      },
    ]);
    // A mark on a stopped supplement shows it that day.
    await act(() => createDose(db, mark(3)));
    await screen.findByText('S1,S2,S3 · 2/5');
  });

  it('undoing an unsent dose drops it from the queue and the copy, no request', async () => {
    await db.put('supplements', supp(1));
    offline();
    const id = await createDose(db, mark(1));
    await flush(db).catch(() => {});
    // As if the failed send never left the device.
    for (const o of await db.getAll('outbox')) {
      delete o.sent;
      await db.put('outbox', o);
    }
    const fetch = vi.fn().mockRejectedValue(new TypeError('offline'));
    vi.stubGlobal('fetch', fetch);
    await deleteDose(db, id);
    expect(await db.count('supplementDoses')).toBe(0);
    expect(await db.getAll('outbox')).toEqual([]);
    expect(
      fetch.mock.calls.filter(([url]) => String(url).includes('dose')),
    ).toEqual([]);
  });

  it('a sent dose goes out by its plain uuid; undoing it sends a DELETE', async () => {
    await db.put('supplements', supp(1));
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push(`${init.method} ${url}`);
        if (url.startsWith('/api/sync')) return Response.json(page({}));
        const body = init.body ? JSON.parse(String(init.body)) : undefined;
        if (init.method === 'POST')
          return Response.json({
            ...body,
            doseAmount: 5,
            doseUnit: 'mg',
            deleted: false,
          });
        return new Response(null, { status: 204 });
      }),
    );
    const id = await createDose(db, mark(1));
    await flush(db);
    expect(calls).toContain('POST /api/supplement-doses');
    // The server's dose replaces the local one.
    expect((await db.get('supplementDoses', id))?.doseUnit).toBe('mg');
    await deleteDose(db, id);
    await flush(db);
    expect(calls).toContain(`DELETE /api/supplement-doses/${id}`);
    expect(await db.getAll('outbox')).toEqual([]);
  });

  it('an offline mark keeps the composition snapshot; the server answer replaces it (OCT-968)', async () => {
    const composition = [
      { key: 'vitDMcg' as const, amount: 2000, unit: 'iu' as const },
    ];
    await db.put('supplements', supp(1, { composition }));
    offline();
    const id = await createDose(db, mark(1));
    await flush(db).catch(() => {});
    expect((await db.get('supplementDoses', id))?.composition).toEqual(
      composition,
    );
    const [op] = await db.getAll('outbox');
    // The server takes its own snapshot; the strict dose schema refuses one from the client.
    expect(op).toMatchObject({ kind: 'createDose' });
    expect((op as { body: object }).body).not.toHaveProperty('composition');
    const server = [{ key: 'vitDMcg', amount: 50, unit: 'mcg' }];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        if (url.startsWith('/api/sync')) return Response.json(page({}));
        const body = JSON.parse(String(init.body));
        return Response.json({ ...body, composition: server, deleted: false });
      }),
    );
    for (const o of await db.getAll('outbox')) {
      delete o.sent;
      await db.put('outbox', o);
    }
    await flush(db);
    expect((await db.get('supplementDoses', id))?.composition).toEqual(server);
  });

  it('a 404 on create (supplement deleted there) drops the op and the dose', async () => {
    await db.put('supplements', supp(1));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.startsWith('/api/sync')
          ? Response.json(page({}))
          : Response.json({ error: { code: 'not_found' } }, { status: 404 }),
      ),
    );
    const id = await createDose(db, mark(1));
    await flush(db);
    expect(await db.getAll('outbox')).toEqual([]);
    expect(await db.get('supplementDoses', id)).toBeUndefined();
  });

  it('a 400 on create (date in the future) drops the op and the dose', async () => {
    await db.put('supplements', supp(1));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.startsWith('/api/sync')
          ? Response.json(page({}))
          : Response.json(
              { error: { code: 'date_in_future' } },
              { status: 400 },
            ),
      ),
    );
    const id = await createDose(db, mark(1));
    await flush(db);
    expect(await db.getAll('outbox')).toEqual([]);
    expect(await db.get('supplementDoses', id)).toBeUndefined();
  });

  it('a 400 on delete drops the op; the queue is not stuck', async () => {
    await db.put('supplements', supp(1));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        if (url.startsWith('/api/sync')) return Response.json(page({}));
        if (init.method === 'POST')
          return Response.json({
            ...JSON.parse(String(init.body)),
            doseAmount: 1,
            doseUnit: 'capsule',
            deleted: false,
          });
        return Response.json({ error: { code: 'invalid' } }, { status: 400 });
      }),
    );
    const id = await createDose(db, mark(1));
    await flush(db);
    await deleteDose(db, id);
    await flush(db);
    expect(await db.getAll('outbox')).toEqual([]);
  });

  it('undo while the POST is on its way sends a DELETE and keeps no dose', async () => {
    await db.put('supplements', supp(1));
    const calls: string[] = [];
    let answer!: () => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push(`${init.method} ${url}`);
        if (url.startsWith('/api/sync')) return Response.json(page({}));
        if (init.method === 'POST') {
          const body = JSON.parse(String(init.body));
          await new Promise<void>((r) => (answer = r));
          return Response.json({
            ...body,
            doseAmount: 1,
            doseUnit: 'capsule',
            deleted: false,
          });
        }
        return new Response(null, { status: 204 });
      }),
    );
    const id = await createDose(db, mark(1));
    const sending = flush(db);
    await vi.waitFor(() =>
      expect(calls).toContain('POST /api/supplement-doses'),
    );
    await deleteDose(db, id);
    answer();
    await sending;
    await flush(db);
    expect(calls).toContain(`DELETE /api/supplement-doses/${id}`);
    expect(await db.get('supplementDoses', id)).toBeUndefined();
    expect(await db.getAll('outbox')).toEqual([]);
  });

  it('undo after a POST lost to the network sends a DELETE and keeps no dose', async () => {
    await db.put('supplements', supp(1));
    offline();
    const id = await createDose(db, mark(1));
    await flush(db).catch(() => {});
    // The POST may have reached the server.
    expect((await db.getAll('outbox'))[0]?.sent).toBe(true);
    await deleteDose(db, id);
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push(`${init.method} ${url}`);
        if (url.startsWith('/api/sync')) return Response.json(page({}));
        return new Response(null, { status: 204 });
      }),
    );
    await flush(db);
    expect(calls).toContain(`DELETE /api/supplement-doses/${id}`);
    expect(await db.get('supplementDoses', id)).toBeUndefined();
    expect(await db.getAll('outbox')).toEqual([]);
  });

  it('a pull stores supplements and doses, keeps a queued dose, and a tombstone drops the supplement with its doses', async () => {
    await db.put('supplements', supp(1));
    offline();
    const queued = await createDose(db, mark(1));
    const other = '00000000-0000-4000-8000-00000000000b';
    const gone = '00000000-0000-4000-8000-00000000000c';
    const dose = (
      clientId: string,
      supplementId: number,
      deleted = false,
    ): Dose => ({
      ...mark(supplementId),
      clientId,
      doseAmount: 9,
      doseUnit: 'mg',
      deleted,
    });
    vi.stubGlobal('fetch', async () =>
      Response.json(
        page({
          supplements: [supp(2)],
          supplementDoses: [
            dose(queued, 1),
            dose(other, 2),
            dose(gone, 2, true),
          ],
        }),
      ),
    );
    await db.put('supplementDoses', dose(gone, 2));
    await pull(db);
    expect((await db.get('supplementDoses', queued))?.doseAmount).toBe(1);
    expect(await db.get('supplementDoses', other)).toBeDefined();
    expect(await db.get('supplementDoses', gone)).toBeUndefined();

    vi.stubGlobal('fetch', async () =>
      Response.json(page({ deletedSupplementIds: [2] })),
    );
    await pull(db);
    expect(await db.getAllKeys('supplements')).toEqual([1]);
    expect(await db.getAllKeys('supplementDoses')).toEqual([queued]);
  });
});

describe('supplement list, online (ADR-0025 §3)', () => {
  it('save, order and delete land in the local copy', async () => {
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST')
        return Response.json(supp(1), { status: 201 });
      if (init?.method === 'PATCH')
        return Response.json(supp(1, { name: 'D3' }));
      return new Response(null, { status: url.endsWith('/9') ? 404 : 204 });
    });
    vi.stubGlobal('fetch', fetch);
    await saveSupplement(db, {
      name: 'S1',
      doseAmount: 1,
      doseUnit: 'capsule',
      timesPerDay: 2,
      note: null,
      date: DAY,
    });
    await saveSupplement(db, { name: 'D3', date: DAY }, 1);
    expect(fetch.mock.calls[1]![0]).toBe('/api/supplements/1');
    expect((await db.get('supplements', 1))?.name).toBe('D3');

    await db.put('supplements', supp(2));
    await orderSupplements(db, [2, 1]);
    expect((await db.get('supplements', 2))?.position).toBe(0);
    expect((await db.get('supplements', 1))?.position).toBe(1);

    await db.put('supplementDoses', {
      ...mark(1),
      clientId: '00000000-0000-4000-8000-00000000000a',
      doseAmount: 1,
      doseUnit: 'capsule',
      deleted: false,
    });
    await deleteSupplement(db, 1);
    expect(await db.getAllKeys('supplements')).toEqual([2]);
    expect(await db.count('supplementDoses')).toBe(0);
    // Already gone on another device: dropped here too.
    await db.put('supplements', supp(9));
    await deleteSupplement(db, 9);
    expect(await db.get('supplements', 9)).toBeUndefined();
  });
});
