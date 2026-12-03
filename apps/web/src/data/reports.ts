import type { ReportListItem, ReportResponse } from '@oct/shared';
import { deleteReport } from '../api/reports';
import { emitChange } from './changes';
import type { Db } from './db';

// Kept on this device only, never synced (ADR-0030 §5). Writes may fail on a closed db (user switch).

export const cachedReports = (db: Db) =>
  db.get('reports', 'list') as Promise<ReportListItem[] | undefined>;

export async function cacheReports(db: Db, list: ReportListItem[]) {
  await db.put('reports', list, 'list').catch(() => {});
  emitChange();
}

export const cachedReport = (db: Db, id: number) =>
  db.get('reports', id) as Promise<ReportResponse | undefined>;

export const cacheReport = (db: Db, report: ReportResponse) =>
  db.put('reports', report, report.id).catch(() => {});

/** DELETE on the server (idempotent: 204 for a missing one), then out of the cache and the cached list. */
export async function removeReport(db: Db, id: number) {
  await deleteReport(id);
  const tx = db.transaction('reports', 'readwrite');
  const list = (await tx.store.get('list')) as ReportListItem[] | undefined;
  await tx.store.delete(id);
  if (list)
    await tx.store.put(
      list.filter((r) => r.id !== id),
      'list',
    );
  await tx.done.catch(() => {});
  emitChange();
}
