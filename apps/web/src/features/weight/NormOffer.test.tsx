import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import {
  addDays,
  nextCheckinDay,
  type AccountSettings,
  type MeResponse,
  type ProfileRequest,
  type ProfileResponse,
} from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { clearLocal } from '../../data/user';
import { localToday } from '../diary/day';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { NormOffer } from './NormOffer';

const USER = { id: 7, units: 'metric' } as MeResponse;
const today = localToday();
const MANUAL = { kcal: 2500, proteinPct: 30, fatPct: 30, carbsPct: 40 };
const profile = (manual: ProfileResponse['manual']): ProfileResponse => ({
  profile: {
    sex: 'male',
    birthDate: '1990-01-01',
    heightCm: 180,
    weightKg: 80,
    activity: 'moderate',
    goal: 'maintain',
    targetWeightKg: null,
    deadline: null,
  },
  manual,
  rev: 3,
});
// 21 days of 2000 kcal at a steady weight: ≈ 2000 burnt, 2500 → 2250 (the step limit).
const days = Array.from({ length: 21 }, (_, i) => ({
  date: addDays(today, i - 21),
  meals: 2,
  kcal: 2000,
  proteinG: 0,
  fatG: 0,
  carbsG: 0,
}));

let rev = 3;
let puts: ProfileRequest[] = [];

async function show(
  manual: ProfileResponse['manual'] = MANUAL,
  settings: Partial<AccountSettings> = {},
) {
  const db = await openUserDb(USER.id);
  await db.put('kv', profile(manual), 'profile');
  await db.put('kv', 3, 'rev');
  await db.put('kv', { locale: 'en', ...settings } as never, 'settings');
  for (let i = 1; i <= 30; i++)
    await db.put('weighings', { date: addDays(today, -i), weightKg: 80 });
  db.close();
  render(
    <I18nProvider>
      <ToastProvider>
        <SessionContext
          value={{
            user: USER,
            refresh: async () => {},
            signedIn: async () => {},
            logout: async () => {},
          }}
        >
          <DataProvider user={USER}>
            <NormOffer today={today} days={days} />
          </DataProvider>
        </SessionContext>
      </ToastProvider>
    </I18nProvider>,
  );
}

const offer = () => screen.queryByRole('region', { name: /Suggested/ });

beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  rev = 3;
  puts = [];
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/profile' && init?.method === 'PUT') {
        const body = JSON.parse(init.body as string) as ProfileRequest;
        puts.push(body);
        return Response.json({ ...body, rev: ++rev });
      }
      throw new TypeError('no server in this test');
    }),
  );
});
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await clearLocal(USER.id);
});

describe('NormOffer (ADR-0045 §3)', () => {
  it('changes the norm only on Apply; Undo brings the manual one back', async () => {
    await show();
    await screen.findByRole('img', {
      name: 'New target 2,250 instead of 2,500 kcal',
    });
    expect(puts).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]!.manual).toEqual({
      kcal: 2250,
      proteinPct: expect.any(Number),
      fatPct: 30,
      carbsPct: expect.any(Number),
      adaptiveAt: today,
    });
    // Applied a moment ago: no offer for a week.
    await waitFor(() => expect(offer()).toBeNull());

    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(puts).toHaveLength(2));
    expect(puts[1]!.manual).toEqual(MANUAL);
  });

  it('Undo returns to the calculated norm when there was no manual one', async () => {
    await show(null);
    fireEvent.click(await screen.findByRole('button', { name: 'Apply' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(puts).toHaveLength(2));
    expect(puts[1]!.manual).toBeNull();
  });

  it('«Keep as is» hides it until the next check-in Monday', async () => {
    await show();
    fireEvent.click(await screen.findByRole('button', { name: 'Keep as is' }));
    await waitFor(() => expect(offer()).toBeNull());
    const db = await openUserDb(USER.id);
    expect(await db.get('kv', 'settings')).toMatchObject({
      normSnoozedUntil: nextCheckinDay(today),
    });
    db.close();
    expect(puts).toEqual([]);
  });

  it('is hidden with suggestions turned off', async () => {
    await show(MANUAL, { normSuggestEnabled: false });
    // Long enough for the local copy to load (the same wait shows it when on).
    await new Promise((r) => setTimeout(r, 50));
    expect(offer()).toBeNull();
  });

  it('offline, Apply is disabled with a hint', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await show();
    const apply = (await screen.findByRole('button', {
      name: 'Apply',
    })) as HTMLButtonElement;
    expect(apply.disabled).toBe(true);
    expect(screen.getByText('Needs a connection')).toBeTruthy();
  });
});
