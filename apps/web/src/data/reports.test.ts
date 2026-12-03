import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ReportListItem, ReportResponse } from '@oct/shared';
import { openUserDb, type Db } from './db';
import {
  cacheReport,
  cacheReports,
  cachedReport,
  cachedReports,
  removeReport,
} from './reports';

const item = (id: number): ReportListItem => ({
  id,
  from: '2026-11-02',
  to: '2026-11-08',
  createdAt: 0,
  updatedAt: 0,
  averageKcal: 2000,
  status: 'ready',
  stale: false,
});

let db: Db;
const fetch = vi.fn(async () => new Response(null, { status: 204 }));
beforeEach(async () => {
  vi.stubGlobal('fetch', fetch);
  db = await openUserDb(31);
});
afterEach(async () => {
  await db.clear('reports');
  db.close();
  vi.unstubAllGlobals();
});

it('keeps the list and opened reports; delete drops both, twice is fine', async () => {
  await cacheReports(db, [item(1), item(2)]);
  await cacheReport(db, { id: 1 } as ReportResponse);
  expect(await cachedReport(db, 1)).toEqual({ id: 1 });

  await removeReport(db, 1);
  await removeReport(db, 1);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch.mock.calls[0]).toEqual([
    '/api/reports/1',
    expect.objectContaining({ method: 'DELETE' }),
  ]);
  expect(await cachedReport(db, 1)).toBeUndefined();
  expect((await cachedReports(db))!.map((r) => r.id)).toEqual([2]);
});

it('a failed DELETE keeps the cache', async () => {
  await cacheReports(db, [item(1)]);
  fetch.mockImplementationOnce(async () => {
    throw new TypeError('Failed to fetch');
  });
  await expect(removeReport(db, 1)).rejects.toThrow();
  expect(await cachedReports(db)).toHaveLength(1);
});
