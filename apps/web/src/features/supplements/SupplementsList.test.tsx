import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { MeResponse, Supplement } from '@oct/shared';
import { DataProvider } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { supp } from './fixtures';
import { SupplementsList } from './SupplementsList';

const USER = { id: 7 } as MeResponse;
const ZINC = supp(99, 'Zinc', { stoppedOn: '2026-11-20' });

/** Sync brings nothing; a PATCH answers `reply` or takes the supplement again. */
function serve(reply?: Response) {
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    if (path.startsWith('/api/sync'))
      return Response.json({
        rev: 1,
        more: false,
        meals: [],
        deletedMealClientIds: [],
      });
    if (path === `/api/supplements/${ZINC.id}` && init?.method === 'PATCH')
      return reply ?? Response.json({ ...ZINC, stoppedOn: null, rev: 2 });
    throw new Error(`unexpected ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

async function renderList(seed: Supplement[]) {
  const db = await openUserDb(USER.id);
  for (const s of seed) await db.put('supplements', s);
  db.close();
  render(
    <I18nProvider>
      <ToastProvider>
        <DataProvider user={USER}>
          <SupplementsList />
        </DataProvider>
      </ToastProvider>
    </I18nProvider>,
  );
  await screen.findByText(/^Taking · /);
}

const resume = () => screen.getByRole('button', { name: 'Taking again' });
const active = (n: number) =>
  Array.from({ length: n }, (_, i) => supp(i + 1, `S${i + 1}`));

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  delete (navigator as { onLine?: boolean }).onLine;
  await clearLocal(USER.id);
});

describe('SupplementsList (OCT-144 2.1, 2.6, 2.7)', () => {
  it('groups taking and not taking, with the count and the disclaimer', async () => {
    serve();
    await renderList([...active(2), ZINC]);
    expect(screen.getByText('Taking · 2')).toBeTruthy();
    expect(screen.getByText('Not taking')).toBeTruthy();
    expect(screen.getByText(/until /).textContent).toMatch(/Nov 20, 2026/);
    expect(screen.getByText(/Not medical advice/)).toBeTruthy();
    expect(screen.getByText(/Drag ⠿/)).toBeTruthy();
  });

  it('«Taking again» moves the row to «Taking»', async () => {
    const fetch = serve();
    await renderList([...active(1), ZINC]);
    fireEvent.click(resume());
    await screen.findByText('Taking · 2');
    expect(screen.queryByText('Not taking')).toBeNull();
    const [, init] = fetch.mock.calls.find(([p]) => p.endsWith('/99'))!;
    expect(JSON.parse(init!.body as string)).toEqual({
      stopped: false,
      date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
  });

  it('a full list shows the limit alert without a request', async () => {
    const fetch = serve();
    await renderList([...active(30), ZINC]);
    fireEvent.click(resume());
    await screen.findByText('Up to 30 supplements');
    expect(fetch.mock.calls.some(([p]) => p.endsWith('/99'))).toBe(false);
  });

  it('the server’s 409 limit_reached shows the limit alert', async () => {
    serve(
      Response.json(
        { error: { code: 'limit_reached', message: 'x' } },
        { status: 409 },
      ),
    );
    await renderList([...active(1), ZINC]);
    fireEvent.click(resume());
    await screen.findByText('Up to 30 supplements');
    expect(screen.getByText('Taking · 1')).toBeTruthy();
  });

  it('offline: «Add» and «Taking again» are off, the bar says why', async () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => false,
    });
    serve();
    await renderList([...active(1), ZINC]);
    expect(
      screen.getByText('Offline · the list can be changed only online'),
    ).toBeTruthy();
    expect((resume() as HTMLButtonElement).disabled).toBe(true);
    const add = screen.getByText('Add').closest('.list-row')!;
    expect(add.tagName).toBe('DIV');
    expect(add.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(add);
    expect(screen.queryByText('Enter manually')).toBeNull();
  });

  it('the chevron row opens the form', async () => {
    serve();
    await renderList(active(1));
    fireEvent.click(screen.getByRole('button', { name: /^S1/ }));
    await waitFor(() => expect(screen.getByLabelText('Name')).toBeTruthy());
  });
});
