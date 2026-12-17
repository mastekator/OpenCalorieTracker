import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { MeResponse } from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { WeightScreen } from './WeightScreen';

const flag = vi.hoisted(() => ({ demo: false }));
vi.mock('../../demo/flag', () => ({
  get DEMO() {
    return flag.demo;
  },
}));

// Loaded, no weighings yet: the empty screen carries the import row too (OCT-1106).
vi.mock('../../data/DataContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../data/DataContext')>()),
  useProfile: () => ({
    profile: {
      sex: 'male',
      birthDate: '1990-03-10',
      heightCm: 180,
      weightKg: 80.2,
      activity: 'light',
      goal: 'lose',
      targetWeightKg: 73,
      deadline: null,
    },
    manual: null,
    rev: 4,
  }),
  useWeighings: () => [],
}));

const user: MeResponse = {
  id: 1,
  email: 'demo@example.com',
  name: null,
  role: 'user',
  locale: 'en',
  theme: 'system',
  units: 'metric',
  normDisclaimerHidden: false,
  passwordFromConfig: false,
  methods: ['password'],
  enabledMethods: ['password'],
};

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(async () => {
  cleanup();
  localStorage.clear();
  await clearLocal(user.id);
});

const show = () =>
  render(
    <I18nProvider>
      <ToastProvider>
        <SessionContext.Provider value={{ user } as never}>
          <DataProvider user={user}>
            <WeightScreen onSetGoal={() => {}} />
          </DataProvider>
        </SessionContext.Provider>
      </ToastProvider>
    </I18nProvider>,
  );

// The demo has no import route, so the row would only drop the file in Settings (OCT-1121).
it('shows the CSV import row outside the demo', async () => {
  flag.demo = false;
  show();
  expect(
    await screen.findByRole('button', { name: /^Import weigh-ins from CSV/ }),
  ).toBeTruthy();
  expect(screen.getByTestId('weighings-file')).toBeTruthy();
});

it('hides the CSV import row in the demo', async () => {
  flag.demo = true;
  show();
  await screen.findByRole('button', { name: /^Add weigh-in|^Log/ });
  expect(
    screen.queryByRole('button', { name: /^Import weigh-ins from CSV/ }),
  ).toBeNull();
  expect(screen.queryByTestId('weighings-file')).toBeNull();
});
