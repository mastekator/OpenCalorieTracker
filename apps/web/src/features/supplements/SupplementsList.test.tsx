import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { MeResponse, Supplement } from '@oct/shared';
import { DataProvider } from '../../data/DataContext';
import { emitChange } from '../../data/changes';
import { openUserDb } from '../../data/db';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { supp } from './fixtures';
import { SupplementsList } from './SupplementsList';

const USER = { id: 7 } as MeResponse;
const ZINC = supp(99, 'Zinc', { stoppedOn: '2026-11-20' });

/**
 * Sync brings nothing; a PATCH answers `reply` or takes the supplement again; PUT order
 * answers `ordered`.
 */
function serve(
  reply?: Response,
  ordered = new Response(null, { status: 204 }),
) {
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
    if (path === '/api/supplements/order' && init?.method === 'PUT')
      return ordered;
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
    expect(screen.getByText(/until /).textContent).toMatch(/until Nov 20/);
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

  it('?open=<id> from «Top sources» opens that supplement once (OCT-1081)', async () => {
    serve();
    history.replaceState(null, '', '/supplements?open=2');
    await renderList(active(2));
    await waitFor(() =>
      expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('S2'),
    );
    expect(location.search).toBe('');
    history.replaceState(null, '', '/');
  });

  it('?open= of a gone supplement leaves just the list (OCT-1081)', async () => {
    serve();
    history.replaceState(null, '', '/supplements?open=42');
    await renderList(active(1));
    await waitFor(() => expect(location.search).toBe(''));
    expect(screen.queryByLabelText('Name')).toBeNull();
    history.replaceState(null, '', '/');
  });

  const names = () =>
    screen
      .getAllByRole('button', { name: /^Move / })
      .map((b) => b.getAttribute('aria-label'));
  const orderSent = (fetch: ReturnType<typeof serve>) =>
    fetch.mock.calls
      .filter(([p]) => p === '/api/supplements/order')
      .map(([, init]) => JSON.parse(init!.body as string));

  it('dragging ⠿ reorders the rows and sends PUT order once', async () => {
    const fetch = serve();
    await renderList(active(3));
    // Rows 50px tall from the top: S1 0–50, S2 50–100, S3 100–150.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: Element) {
        const n = Number(/S(\d)/.exec(this.textContent ?? '')?.[1] ?? 9);
        return { top: (n - 1) * 50, height: 50 } as DOMRect;
      },
    );
    const grip = screen.getByRole('button', { name: 'Move S1' });
    fireEvent.pointerDown(grip, { button: 0, clientY: 25 });
    fireEvent.pointerMove(window, { clientY: 140 });
    expect(names()).toEqual(['Move S2', 'Move S3', 'Move S1']);
    fireEvent.pointerUp(window);
    fireEvent.click(grip);
    await waitFor(() => expect(orderSent(fetch)).toEqual([{ ids: [2, 3, 1] }]));
    // The click that ends the drag opens no menu.
    expect(screen.queryByRole('button', { name: 'Move down' })).toBeNull();
    vi.restoreAllMocks();
  });

  it('a local write mid-drag keeps the dragged order (OCT-838)', async () => {
    const fetch = serve();
    await renderList(active(3));
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: Element) {
        const n = Number(/S(\d)/.exec(this.textContent ?? '')?.[1] ?? 9);
        return { top: (n - 1) * 50, height: 50 } as DOMRect;
      },
    );
    const grip = screen.getByRole('button', { name: 'Move S1' });
    fireEvent.pointerDown(grip, { button: 0, clientY: 25 });
    fireEvent.pointerMove(window, { clientY: 140 });
    // Any write re-reads the list as a new array with the same rows.
    const db = await openUserDb(USER.id);
    await db.put('supplements', supp(2, 'S2'));
    db.close();
    await act(async () => emitChange());
    await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(names()).toEqual(['Move S2', 'Move S3', 'Move S1']);
    fireEvent.pointerUp(window);
    await waitFor(() => expect(orderSent(fetch)).toEqual([{ ids: [2, 3, 1] }]));
    vi.restoreAllMocks();
  });

  it('released off ⠿ (no click): the next Enter on ⠿ opens the menu', async () => {
    const fetch = serve();
    await renderList(active(3));
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: Element) {
        const n = Number(/S(\d)/.exec(this.textContent ?? '')?.[1] ?? 9);
        return { top: (n - 1) * 50, height: 50 } as DOMRect;
      },
    );
    const grip = screen.getByRole('button', { name: 'Move S1' });
    fireEvent.pointerDown(grip, { button: 0, clientY: 25 });
    fireEvent.pointerMove(window, { clientY: 140 });
    fireEvent.pointerUp(window);
    await waitFor(() => expect(orderSent(fetch)).toEqual([{ ids: [2, 3, 1] }]));
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'Move S1' }) as HTMLButtonElement)
          .disabled,
      ).toBe(false),
    );
    vi.restoreAllMocks();
    // Enter / Space on a button arrive as a click.
    fireEvent.click(screen.getByRole('button', { name: 'Move S1' }));
    await screen.findByRole('button', { name: 'Move up' });
  });

  it('a tap on ⠿ opens «Move up / Move down»; «Move down» sends PUT order', async () => {
    const fetch = serve();
    await renderList(active(3));
    fireEvent.click(screen.getByRole('button', { name: 'Move S1' }));
    const up = await screen.findByRole('button', { name: 'Move up' });
    expect((up as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Move down' }));
    await waitFor(() => expect(orderSent(fetch)).toEqual([{ ids: [2, 1, 3] }]));
    await waitFor(() =>
      expect(names()).toEqual(['Move S2', 'Move S1', 'Move S3']),
    );
  });

  it('a refused PUT order pulls, puts the server order back and says so', async () => {
    const fetch = serve(undefined, new Response(null, { status: 400 }));
    await renderList(active(2));
    fireEvent.click(screen.getByRole('button', { name: 'Move S1' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Move down' }));
    await screen.findByText('Couldn’t save. Try again.');
    expect(names()).toEqual(['Move S1', 'Move S2']);
    const paths = fetch.mock.calls.map(([p]) => p);
    expect(
      paths
        .slice(paths.indexOf('/api/supplements/order'))
        .some((p) => p.startsWith('/api/sync')),
    ).toBe(true);
  });

  it('offline the handle is off; one supplement has none', async () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => false,
    });
    serve();
    await renderList(active(2));
    const grip = screen.getByRole('button', { name: 'Move S1' });
    expect((grip as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    delete (navigator as { onLine?: boolean }).onLine;
    await clearLocal(USER.id);
    await renderList(active(1));
    expect(screen.queryByRole('button', { name: /^Move / })).toBeNull();
  });
});
