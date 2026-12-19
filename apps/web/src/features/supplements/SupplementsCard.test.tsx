import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import {
  dayProgress,
  type AccountSettings,
  type MeResponse,
} from '@oct/shared';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { TodayScreen } from '../diary/TodayScreen';
import { UndoDeleteProvider } from '../diary/undoDelete';
import { HOLD_MS } from '../../ui/useHoldMenu';
import { D3, dose, MELATONIN, OMEGA, SUPPS } from './fixtures';
import { SupplementsCard } from './SupplementsCard';

const USER = { id: 7 } as MeResponse;
const TODAY = '2026-11-14';

/** An earlier op whose request hangs keeps new doses unsent in the queue. */
function serve() {
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      if (path === '/api/supplement-doses/blocker') {
        await held;
        return new Response(null, { status: 204 });
      }
      if (path.startsWith('/api/sync'))
        return Response.json({
          rev: 1,
          more: false,
          meals: [],
          deletedMealClientIds: [],
        });
      return new Response(null, { status: 404 });
    }),
  );
  return release;
}

async function seed(supplementsEnabled: boolean) {
  const db = await openUserDb(USER.id);
  await db.put(
    'kv',
    {
      units: 'metric',
      locale: 'en',
      waterEnabled: true,
      supplementsEnabled,
    } as AccountSettings,
    'settings',
  );
  for (const s of SUPPS) await db.put('supplements', s);
  db.close();
}

/** Queued after the first load, so only the next write's flush hits it. */
async function block() {
  const db = await openUserDb(USER.id);
  await db.add('outbox', { kind: 'deleteDose', clientId: 'dose:blocker' });
  db.close();
}

const local = async () => {
  const db = await openUserDb(USER.id);
  const doses = await db.getAll('supplementDoses');
  const outbox = await db.getAll('outbox');
  db.close();
  return { doses, outbox };
};

function renderToday() {
  render(
    <I18nProvider>
      <ToastProvider>
        <Router hook={memoryLocation({ path: '/' }).hook}>
          <SessionContext
            value={{
              user: USER,
              refresh: async () => {},
              signedIn: async () => {},
              logout: async () => {},
            }}
          >
            <DataProvider user={USER}>
              <UndoDeleteProvider>
                <TodayScreen />
              </UndoDeleteProvider>
            </DataProvider>
          </SessionContext>
        </Router>
      </ToastProvider>
    </I18nProvider>,
  );
}

let release = () => {};
beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 14, 12));
  release = serve();
});
afterEach(async () => {
  release();
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await clearLocal(USER.id);
});

describe('Supplements card on Today (OCT-144 §1)', () => {
  it('a tap logs a dose, focus stays, «Undo» drops that very unsent dose from the queue', async () => {
    await seed(true);
    renderToday();
    const row = await screen.findByRole('button', {
      name: 'Omega-3 Solgar, 1 capsule. Today: 0 of 2. Log a dose',
    });
    await block();
    row.focus();
    fireEvent.click(row);
    expect(
      (await screen.findByText('Logged: Omega-3 Solgar')).closest(
        '[role="status"]',
      ),
    ).toBeTruthy();
    await waitFor(async () => expect((await local()).doses).toHaveLength(1));
    const first = (await local()).doses[0]!.clientId;
    const again = await screen.findByRole('button', {
      name: /^Omega-3 Solgar, 1\scapsule\. Today: 1 of 2\./,
    });
    // A double tap is one dose (OCT-760).
    fireEvent.click(again);
    await act(async () => {});
    expect((await local()).doses).toHaveLength(1);

    vi.setSystemTime(Date.now() + 650);
    fireEvent.click(again);
    await waitFor(async () => expect((await local()).doses).toHaveLength(2));
    await screen.findByRole('button', { name: /Today: taken, 2 of 2\./ });
    await act(async () => {});
    expect(document.activeElement).toBe(row);

    // Two taps, two toasts: the toast's «Undo» is the second dose only.
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => expect((await local()).doses).toHaveLength(1));
    const { doses, outbox } = await local();
    expect(doses[0]!.clientId).toBe(first);
    expect(outbox.map((o) => [o.kind, o.clientId])).toEqual([
      ['deleteDose', 'dose:blocker'],
      ['createDose', `dose:${first}`],
    ]);
  });

  it('is not on Today with the module off', async () => {
    await seed(false);
    renderToday();
    await screen.findByRole('button', { name: /^Tea, add/ });
    expect(
      screen.queryByRole('region', { name: 'Vitamins and supplements' }),
    ).toBeNull();
  });
});

describe("The day's doses sheet (OCT-144 1.4, 1.6)", () => {
  const omega = (re = /^Omega-3 Solgar,/) =>
    screen.findByRole('button', { name: re });

  it('a hold opens it without logging; «Log another dose» logs one; closing returns focus', async () => {
    await seed(true);
    renderToday();
    const row = await omega();
    await block();
    fireEvent.pointerDown(row, { button: 0, clientX: 5, clientY: 5 });
    await new Promise((r) => setTimeout(r, HOLD_MS + 100));
    const sheet = await screen.findByRole('dialog', { name: 'Omega-3 Solgar' });
    fireEvent.pointerUp(row);
    fireEvent.click(row, { detail: 1 });
    expect((await local()).doses).toEqual([]);
    expect(sheet.querySelector('.supp-doses__sub')!.textContent).toBe(
      '1\u00a0capsule\u00a0· 2 times a day',
    );
    expect(sheet.querySelector('.supp-doses__sum')!.textContent).toBe(
      '0 of 2 today',
    );

    fireEvent.click(
      within(sheet).getByRole('button', { name: 'Log another dose' }),
    );
    await within(sheet).findByRole('button', { name: /^Delete the dose at / });
    await waitFor(async () => expect((await local()).doses).toHaveLength(1));
    expect(sheet.querySelector('.supp-doses__sum')!.textContent).toBe(
      '1 of 2 today',
    );

    // «Edit supplement» swaps the sheet for the form (2.4).
    fireEvent.click(
      within(sheet).getByRole('button', { name: 'Edit supplement' }),
    );
    const form = await screen.findByRole('dialog', { name: 'Omega-3 Solgar' });
    expect(within(form).getByRole('button', { name: 'Save' })).toBeTruthy();
  });

  it('Shift+F10 opens it; focus goes back to the row on close', async () => {
    await seed(true);
    renderToday();
    const row = await omega();
    row.focus();
    fireEvent.keyDown(row, { key: 'F10', shiftKey: true });
    const sheet = await screen.findByRole('dialog', { name: 'Omega-3 Solgar' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(document.activeElement).toBe(row));
    expect((await local()).doses).toEqual([]);
  });

  it('offline: an unsent dose deletes, a sent one has no trash; focus moves on', async () => {
    await seed(true);
    const db = await openUserDb(USER.id);
    await db.put('supplementDoses', dose(9, OMEGA, TODAY, '08:15'));
    db.close();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    renderToday();
    const row = await omega(/Today: 1 of 2\./);
    await block();
    fireEvent.click(row);
    await omega(/Today: taken, 2 of 2\./);

    fireEvent.contextMenu(await omega());
    const sheet = await screen.findByRole('dialog', { name: 'Omega-3 Solgar' });
    expect(await within(sheet).findByText('waiting to sync')).toBeTruthy();
    expect(
      within(sheet).getByText(/^Offline entries can be deleted now\./),
    ).toBeTruthy();
    const trash = within(sheet).getAllByRole('button', {
      name: /^Delete the dose at /,
    });
    // Newest first: the unsent dose of 12:00 only.
    expect(trash).toHaveLength(1);
    fireEvent.click(trash[0]!);
    await waitFor(async () => expect((await local()).doses).toHaveLength(1));
    await waitFor(() =>
      expect(document.activeElement?.textContent).toContain('1\u00a0capsule'),
    );
    expect(
      within(sheet).queryByRole('button', { name: /^Delete the dose at / }),
    ).toBeNull();
    expect((await local()).outbox.map((o) => o.kind)).toEqual(['deleteDose']);
  });
});

describe('SupplementsCard', () => {
  const card = (doses: ReturnType<typeof dose>[]) =>
    render(
      <I18nProvider>
        <SupplementsCard
          supplements={SUPPS}
          doses={doses}
          progress={dayProgress(SUPPS, doses, TODAY)}
          onMark={() => {}}
          online
        />
      </I18nProvider>,
    );

  it('«as needed» shows «Taken: N» outside «N of M»; over the plan reads «3 of 2»', async () => {
    card([
      dose(1, MELATONIN, TODAY, '08:00'),
      dose(2, MELATONIN, TODAY, '09:00'),
      dose(3, OMEGA, TODAY, '08:00'),
      dose(4, OMEGA, TODAY, '13:00'),
      dose(5, OMEGA, TODAY, '20:00'),
      dose(6, D3, TODAY, '08:00'),
    ]);
    expect(await screen.findByText('Taken: 2')).toBeTruthy();
    expect(screen.getByText('3 of 2')).toBeTruthy();
    expect(screen.getByText('Taken')).toBeTruthy();
    // D3 1 + Omega 3 (above plan counts as is, ADR-0025) of 1 + 2 + 1; Melatonin is not counted.
    expect(screen.getByText('4 of 4')).toBeTruthy();
    expect(
      screen.getByRole('button', {
        name: 'Melatonin, 3 mg. Today: taken 2 times. Log a dose',
      }),
    ).toBeTruthy();
  });

  it('«as needed» with no dose says so under the name', async () => {
    card([]);
    await screen.findByText('Melatonin');
    const subs = [...document.querySelectorAll('.supp-card__sub')];
    expect(subs.map((s) => s.textContent)).toContain(
      '3\u00a0mg\u00a0· as needed',
    );
    expect(screen.getByText('0 of 4')).toBeTruthy();
  });
});
