import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { MeResponse, Supplement } from '@oct/shared';
import { DataProvider, useSupplementList } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { SupplementForm } from './SupplementForm';

const USER = { id: 7 } as MeResponse;

const supp = (id: number, p: Partial<Supplement> = {}): Supplement => ({
  id,
  name: `S${id}`,
  doseAmount: 1,
  doseUnit: 'capsule',
  timesPerDay: 1,
  note: null,
  position: id,
  activeFrom: '2026-11-01',
  stoppedOn: null,
  rev: 1,
  ...p,
});

/** Sync brings nothing; supplements answer `reply` (echo by default). */
function serve(reply?: Response) {
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(init.body as string) : undefined;
    if (path.startsWith('/api/sync'))
      return Response.json({
        rev: 1,
        more: false,
        meals: [],
        deletedMealClientIds: [],
      });
    if (path.startsWith('/api/supplements')) {
      if (reply) return reply;
      if (init?.method === 'DELETE') return new Response(null, { status: 204 });
      return Response.json(supp(9, body));
    }
    throw new Error(`unexpected ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const calls = (fetch: ReturnType<typeof serve>) =>
  fetch.mock.calls
    .filter(([path]) => String(path).startsWith('/api/supplements'))
    .map(([path, init]) => ({
      path,
      method: init?.method,
      body: init?.body ? JSON.parse(init.body as string) : undefined,
    }));

/** Shows the list's size, so a test knows the local copy is read. */
function Count() {
  const list = useSupplementList();
  return list ? <p>{`count ${list.length}`}</p> : null;
}

async function renderForm(supplement?: Supplement, seed: Supplement[] = []) {
  const db = await openUserDb(USER.id);
  for (const s of seed) await db.put('supplements', s);
  db.close();
  const onClose = vi.fn();
  render(
    <I18nProvider>
      <ToastProvider>
        <DataProvider user={USER}>
          <Count />
          <SupplementForm supplement={supplement} onClose={onClose} />
        </DataProvider>
      </ToastProvider>
    </I18nProvider>,
  );
  await screen.findByText(`count ${seed.length}`);
  return onClose;
}

const save = async () =>
  fireEvent.click(await screen.findByRole('button', { name: 'Save' }));

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  delete (navigator as { onLine?: boolean }).onLine;
  await clearLocal(USER.id);
});

describe('SupplementForm (OCT-144 2.3–2.7)', () => {
  it('saves a new supplement with POST and closes', async () => {
    const fetch = serve();
    const onClose = await renderForm();
    fireEvent.change(await screen.findByLabelText('Name'), {
      target: { value: ' Vitamin D3 ' },
    });
    fireEvent.change(screen.getByLabelText(/Per dose/), {
      target: { value: '2000' },
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'Unit' }), {
      target: { value: 'iu' },
    });
    fireEvent.click(screen.getByRole('radio', { name: '2' }));
    await save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls(fetch)).toEqual([
      {
        path: '/api/supplements',
        method: 'POST',
        body: {
          name: 'Vitamin D3',
          doseAmount: 2000,
          doseUnit: 'iu',
          timesPerDay: 2,
          note: null,
          date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        },
      },
    ]);
  });

  it('an empty name is marked, no request, the rest is kept', async () => {
    const fetch = serve();
    const onClose = await renderForm();
    fireEvent.change(await screen.findByLabelText(/Per dose/), {
      target: { value: '2' },
    });
    await save();
    expect(await screen.findByText('Enter a name')).toBeTruthy();
    expect(screen.getByLabelText(/Per dose/)).toHaveProperty('value', '2');
    expect(calls(fetch)).toEqual([]);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('a 409 limit_reached shows the limit alert', async () => {
    serve(Response.json({ error: { code: 'limit_reached' } }, { status: 409 }));
    const onClose = await renderForm();
    fireEvent.change(await screen.findByLabelText('Name'), {
      target: { value: 'Zinc' },
    });
    await save();
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Up to 30 supplements',
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  it('the 31st active supplement is stopped before a request', async () => {
    const fetch = serve();
    const full = Array.from({ length: 31 }, (_, i) =>
      supp(i + 1, i === 30 ? { stoppedOn: '2026-11-20' } : {}),
    );
    await renderForm(undefined, full);
    fireEvent.change(await screen.findByLabelText('Name'), {
      target: { value: 'Zinc' },
    });
    await save();
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Up to 30 supplements',
    );
    expect(calls(fetch)).toEqual([]);
  });

  it('«Stopped taking» sends PATCH stopped', async () => {
    const fetch = serve();
    const onClose = await renderForm(supp(1), [supp(1)]);
    fireEvent.click(await screen.findByText('Stopped taking'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls(fetch)).toEqual([
      {
        path: '/api/supplements/1',
        method: 'PATCH',
        body: { stopped: true, date: expect.any(String) },
      },
    ]);
  });

  it('«Delete» asks first, then sends DELETE', async () => {
    const fetch = serve();
    const onClose = await renderForm(supp(1), [supp(1)]);
    fireEvent.click(await screen.findByText('Delete'));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('Delete “S1” and its whole history?');
    expect(calls(fetch)).toEqual([]);
    fireEvent.click(
      Array.from(dialog.querySelectorAll('button')).find(
        (b) => b.textContent === 'Delete',
      )!,
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls(fetch)).toEqual([
      { path: '/api/supplements/1', method: 'DELETE', body: undefined },
    ]);
  });

  it('offline: Save is off and the bar says why', async () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => false,
    });
    serve();
    await renderForm(supp(1), [supp(1)]);
    expect(
      await screen.findByText('Offline · the list can be changed only online'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty(
      'disabled',
      true,
    );
  });
});
