import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { ComponentProps } from 'react';
import {
  actualExpenditure,
  addDays,
  suggestNorm,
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
import { CheckinScreen, CheckinView } from './CheckinScreen';
import {
  CHECKIN_NORM,
  CHECKIN_PROFILE,
  CHECKIN_SETTINGS,
  CHECKIN_TODAY,
  checkinDays,
  checkinOf,
  checkinWeighings,
} from './checkinFixtures';

type Props = ComponentProps<typeof CheckinView>;
const props = (over: Partial<Props> = {}): Props => ({
  c: checkinOf(),
  today: CHECKIN_TODAY,
  weighings: checkinWeighings(60),
  normKcal: CHECKIN_NORM.kcal,
  adaptiveAt: null,
  snoozedUntil: null,
  units: 'metric',
  online: true,
  onApply: vi.fn(),
  onKeep: vi.fn(),
  onLogWeight: vi.fn(),
  onProfile: vi.fn(),
  onReport: vi.fn(),
  ...over,
});
const show = (over: Partial<Props> = {}) =>
  renderLoaded(
    <I18nProvider>
      <CheckinView {...props(over)} />
    </I18nProvider>,
  );
const conclusion = () =>
  screen.getByRole('region', { name: 'Conclusion' }).textContent ?? '';
const page = () => document.body.textContent ?? '';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('CheckinView (OCT-895)', () => {
  it('AC-1.5: four fact rows, then the suggestion with Apply and Keep as is', async () => {
    const p = props();
    await show(p);
    expect(page()).toMatch(/November\s16\s*–\s*22/);
    for (const label of [
      'Week',
      'Weight',
      'Pace to goal',
      'Actual expenditure',
    ])
      expect(
        screen.getByRole('button', { name: new RegExp(label) }),
      ).toBeTruthy();
    expect(page()).toContain('2,000 kcal a day');
    expect(page()).toContain('7 of 7 days · 400 kcal below target');
    expect(page()).toMatch(/−0\.3\skg this week/);
    expect(conclusion()).toContain('Suggested new target');
    expect(conclusion()).toContain('You burn less than the formula assumes');
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(p.onApply).toHaveBeenCalledWith(
      (p.c.conclusion as { suggestion: unknown }).suggestion,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Keep as is' }));
    expect(p.onKeep).toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole('button', { name: 'Detailed report for this week' }),
    );
    expect(p.onReport).toHaveBeenCalled();
    expect(page()).toContain('Not medical advice. Targets are approximate.');
  });

  it('offline: Apply is off with the existing hint, the data line says so', async () => {
    await show({ online: false });
    expect(
      (screen.getByRole('button', { name: 'Apply' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(conclusion()).toContain('Needs a connection');
    expect(page()).toContain('Offline · from the data on this device');
  });

  it('after the answer: kept until Monday, or applied', async () => {
    const snoozed = addDays(CHECKIN_TODAY, 7);
    await show({
      c: checkinOf({
        settings: { ...CHECKIN_SETTINGS, normSnoozedUntil: snoozed },
      }),
      snoozedUntil: snoozed,
    });
    expect(conclusion()).toContain('Target stays at 2,400 kcal');
    expect(conclusion()).toMatch(/Monday, November\s30/);
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
    cleanup();

    await show({
      c: checkinOf({
        norm: { ...CHECKIN_NORM, kcal: 2150 },
        settings: { ...CHECKIN_SETTINGS, adaptiveAt: CHECKIN_TODAY },
      }),
      normKcal: 2150,
      adaptiveAt: CHECKIN_TODAY,
    });
    expect(conclusion()).toContain('Target set to 2,150 kcal');
    expect(conclusion()).toMatch(/Based on actual expenditure, November\s23/);
  });

  it('the target fits: no buttons', async () => {
    const e = actualExpenditure(
      checkinDays(2000),
      checkinWeighings(60),
      CHECKIN_TODAY,
    );
    const kcal = suggestNorm(e, CHECKIN_PROFILE, null, CHECKIN_TODAY)!.kcal;
    await show({
      c: checkinOf({ norm: { ...CHECKIN_NORM, kcal } }),
      normKcal: kcal,
    });
    expect(conclusion()).toContain('Your target fits');
    expect(conclusion()).toContain('planned deficit');
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
  });

  it('not enough data: rows are plain text and the conclusion lists what is missing', async () => {
    await show({
      c: checkinOf({ weighings: checkinWeighings(6, -0.05, 3) }),
    });
    expect(screen.queryByRole('button', { name: /Pace to goal/ })).toBeNull();
    expect(
      screen.queryByRole('button', { name: /Actual expenditure/ }),
    ).toBeNull();
    expect(page()).toMatch(/Weigh in \d more time/);
    expect(conclusion()).toContain('Not enough data yet to judge your target');
    expect(conclusion()).toMatch(/Weigh in \d more time/);
  });

  it('no target, no goal, no weigh-ins: the action of each', async () => {
    const p = props({
      c: checkinOf({
        norm: null,
        profile: { ...CHECKIN_PROFILE, goal: null, targetWeightKg: null },
        weighings: checkinWeighings(60).filter((w) => w.date < '2026-11-16'),
      }),
      normKcal: null,
    });
    await show(p);
    expect(conclusion()).toContain('No target set');
    expect(page()).not.toContain('below target');
    expect(page()).toContain('No goal set');
    expect(page()).toContain('No weigh-ins');
    fireEvent.click(screen.getByRole('button', { name: 'Set a target' }));
    fireEvent.click(screen.getByRole('button', { name: 'Set a goal' }));
    expect(p.onProfile).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: 'Log weight' }));
    expect(p.onLogWeight).toHaveBeenCalled();
  });

  it('goal reached reads as an ordinary conclusion, without its own buttons', async () => {
    await show({
      c: checkinOf({
        profile: { ...CHECKIN_PROFILE, targetWeightKg: 88 },
      }),
    });
    expect(conclusion()).toContain('Goal reached');
    expect(conclusion()).toContain('your goal weight is 88.0');
    expect(conclusion()).not.toContain('Apply');
  });

  it('AC-1.6: a row opens «How it works» in the user’s numbers', async () => {
    await show();
    fireEvent.click(screen.getByRole('button', { name: /^Week/ }));
    const sheet = await screen.findByRole('dialog', { name: 'How it works' });
    expect(sheet.textContent).toContain('7 of 7');
    expect(sheet.textContent).toContain('14,000 ÷ 7');
  });
});

describe('CheckinScreen', () => {
  const USER = { id: 7, units: 'metric' } as MeResponse;
  const today = localToday();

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

  const mount = async (settings: Partial<AccountSettings> = {}) => {
    const db = await openUserDb(USER.id);
    const profile: ProfileResponse = {
      profile: CHECKIN_PROFILE,
      manual: null,
      rev: 3,
    };
    await db.put('kv', profile, 'profile');
    await db.put('kv', 3, 'rev');
    await db.put('kv', { locale: 'en', ...settings } as never, 'settings');
    for (let i = 1; i <= 30; i++)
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
              <CheckinScreen />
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

  it('opening it records the week as seen, once', async () => {
    await mount({ normSuggestEnabled: false });
    await screen.findByRole('region', { name: 'Conclusion' });
    await waitFor(async () =>
      expect((await stored()).checkinSeenWeek).toBe(
        weekOf(addDays(today, -7)).from,
      ),
    );
  });
});
