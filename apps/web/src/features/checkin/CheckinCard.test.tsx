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
  weekOf,
  type AccountSettings,
  type MeResponse,
  type ProfileResponse,
} from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { ToastProvider } from '../../ui/Toast/Toast';
import { localToday } from '../diary/day';
import { CheckinCard, TodayCheckin } from './CheckinCard';
import { CHECKIN_PROFILE } from './checkinFixtures';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('CheckinCard (OCT-895 §1)', () => {
  it.each([
    ['norm_fits', 'Your target fits'],
    ['suggestion', 'A target suggestion is ready'],
    ['goal_reached', 'Goal reached'],
    ['insufficient', 'Not enough data for a conclusion'],
    [null, 'Not enough data for a conclusion'],
  ] as const)('%s reads «%s»', async (state, line) => {
    const onOpen = vi.fn();
    const onDismiss = vi.fn();
    await renderLoaded(
      <I18nProvider>
        <CheckinCard
          from="2026-11-16"
          to="2026-11-22"
          state={state}
          onOpen={onOpen}
          onDismiss={onDismiss}
        />
      </I18nProvider>,
    );
    const card = screen.getByRole('region', { name: 'Weekly check-in' });
    expect(card.textContent).toMatch(
      /Weekly check-in · Nov\s16[\s\u2060]*–[\s\u2060]*22/,
    );
    expect(card.textContent).toContain(line);
    fireEvent.click(
      screen.getByRole('button', { name: 'Dismiss weekly check-in' }),
    );
    expect(onDismiss).toHaveBeenCalled();
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

describe('TodayCheckin (ADR-0057 §3)', () => {
  const USER = { id: 8, units: 'metric' } as MeResponse;
  const today = localToday();
  const week = weekOf(addDays(today, -7)).from;

  beforeEach(() => {
    localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('no server in this test');
      }),
    );
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    await clearLocal(USER.id);
  });

  const mount = async (
    settings: Partial<AccountSettings> = {},
    weighings = 30,
  ) => {
    const db = await openUserDb(USER.id);
    const profile: ProfileResponse = {
      profile: CHECKIN_PROFILE,
      manual: null,
      rev: 3,
    };
    await db.put('kv', profile, 'profile');
    await db.put('kv', 3, 'rev');
    await db.put('kv', { locale: 'en', ...settings } as never, 'settings');
    for (let i = 1; i <= weighings; i++)
      await db.put('weighings', {
        date: addDays(today, -i),
        weightKg: 85 + i * 0.05,
      });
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
              <TodayCheckin today={today} />
              <p>loaded</p>
            </DataProvider>
          </SessionContext>
        </ToastProvider>
      </I18nProvider>,
    );
  };
  const stored = async () => {
    const db = await openUserDb(USER.id);
    const s = (await db.get('kv', 'settings')) as AccountSettings;
    db.close();
    return s;
  };
  const card = () => screen.queryByRole('region', { name: 'Weekly check-in' });

  it('✕ records the week as seen, hides the card and says where it stays', async () => {
    await mount();
    await screen.findByRole('region', { name: 'Weekly check-in' });
    fireEvent.click(
      screen.getByRole('button', { name: 'Dismiss weekly check-in' }),
    );
    await screen.findByText('The check-in stays on the Weight screen');
    await waitFor(async () =>
      expect((await stored()).checkinSeenWeek).toBe(week),
    );
    await waitFor(() => expect(card()).toBeNull());
  });

  it.each([
    ['seen this week', { checkinSeenWeek: week }, 30],
    ['the switch off (AC-3.7)', { normSuggestEnabled: false }, 30],
    ['an empty week (E-2)', {}, 0],
  ] as const)('no card: %s', async (_, settings, weighings) => {
    await mount(settings, weighings);
    await screen.findByText('loaded');
    // The hook settles on the local copy; give it the same chance it gets above.
    await new Promise((r) => setTimeout(r, 300));
    expect(card()).toBeNull();
  });
});
