import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import type { ReportListItem } from '@oct/shared';
import { cacheReports, cachedReports } from '../../data/reports';
import { openUserDb, type Db } from '../../data/db';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { WeekView } from '../week/WeekScreen';
import { REPORT_LIST as LIST } from './fixtures';
import { ReportListScreen, ReportListView } from './ReportList';

vi.mock('../diary/useToday', () => ({ useToday: () => '2026-11-16' }));

let db: Db;
let reports: ReportListItem[] | undefined;
beforeAll(async () => {
  db = await openUserDb(41);
});
vi.mock('../../data/DataContext', () => ({
  useDb: () => db,
  useReports: () => ({ reports, cached: new Set([1]) }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const view = (over: Partial<Parameters<typeof ReportListView>[0]> = {}) => {
  const props = {
    reports: LIST,
    cached: new Set([1]),
    online: true,
    today: '2026-11-16',
    onOpen: vi.fn(),
    onDelete: vi.fn(),
    onOpenWeek: vi.fn(),
    ...over,
  };
  return renderLoaded(
    <I18nProvider>
      <ReportListView {...props} />
    </I18nProvider>,
  ).then(() => props);
};

describe('My reports (OCT-712)', () => {
  it('rows: period, date and average, «writing», the stale badge; a tap opens', async () => {
    const props = await view();
    expect(await screen.findByText('October 2026')).toBeTruthy();
    expect(screen.getByText('Writing the review…')).toBeTruthy();
    expect(screen.getByText('diary changed')).toBeTruthy();
    expect(screen.getAllByText('Nov 9 · 2,251 kcal on average')).toHaveLength(
      2,
    );
    fireEvent.click(screen.getByText('October 2026'));
    expect(props.onOpen).toHaveBeenCalledWith(2);
  });

  it('offline: only reports opened here open, no delete', async () => {
    const props = await view({ online: false });
    expect(
      await screen.findAllByText('Needs a connection to open'),
    ).toHaveLength(1);
    fireEvent.click(screen.getByText('October 2026'));
    expect(props.onOpen).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Nov 9 · 2,251 kcal on average'));
    expect(props.onOpen).toHaveBeenCalledWith(1);
    expect(
      screen.queryByRole('button', { name: /Delete the report/ }),
    ).toBeNull();
    expect(screen.queryByText(/Swipe left/)).toBeNull();
  });

  it('offline with nothing kept: «No connection»', async () => {
    await view({ reports: undefined, online: false });
    expect(await screen.findByText('No connection')).toBeTruthy();
  });

  it('empty: «Open week»', async () => {
    const props = await view({ reports: [] });
    fireEvent.click(await screen.findByRole('button', { name: 'Open week' }));
    expect(props.onOpenWeek).toHaveBeenCalled();
  });

  it('delete asks, sends DELETE and drops the report from the cache', async () => {
    reports = LIST;
    await cacheReports(db, LIST);
    const fetch = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetch);
    await renderLoaded(
      <I18nProvider>
        <ReportListScreen />
      </I18nProvider>,
    );
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Delete the report for October 2026',
      }),
    );
    expect(
      await screen.findByText('Delete the report for October 2026?'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(async () =>
      expect((await cachedReports(db))!.map((r) => r.id)).toEqual([3, 1]),
    );
    expect(fetch).toHaveBeenCalledWith(
      '/api/reports/2',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  it('the week links to its own report and to «My reports» with the count', async () => {
    const memory = memoryLocation({ path: '/week/2026-W45', record: true });
    await renderLoaded(
      <I18nProvider>
        <Router hook={memory.hook}>
          <WeekView
            mode="week"
            date="2026-11-02"
            today="2026-11-16"
            days={[]}
            norm={null}
            onPeriod={() => {}}
            onMode={() => {}}
            onOpenDay={() => {}}
            onSetNorm={() => {}}
            reportCount={3}
          />
        </Router>
      </I18nProvider>,
    );
    fireEvent.click(await screen.findByRole('link', { name: 'Period report' }));
    expect(memory.history!.at(-1)).toBe(
      '/report?from=2026-11-02&to=2026-11-08',
    );
    fireEvent.click(screen.getByRole('link', { name: /My reports\s*3/ }));
    expect(memory.history!.at(-1)).toBe('/reports');
  });

  it('from the profile: a report opens with «from» kept for the way back', async () => {
    reports = LIST;
    const memory = memoryLocation({
      path: '/reports?from=profile',
      record: true,
    });
    await renderLoaded(
      <I18nProvider>
        <Router hook={memory.hook} searchHook={memory.searchHook}>
          <ReportListScreen />
        </Router>
      </I18nProvider>,
    );
    fireEvent.click(await screen.findByText('October 2026'));
    expect(memory.history!.at(-1)).toBe('/reports/2?from=profile');
  });
});
