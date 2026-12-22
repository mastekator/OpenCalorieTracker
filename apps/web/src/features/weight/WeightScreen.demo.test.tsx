import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { addDays, type MeResponse, type Weighing } from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { CHART_MODE_KEY, WeightScreen } from './WeightScreen';

const flag = vi.hoisted(() => ({ demo: false }));
vi.mock('../../demo/flag', () => ({
  get DEMO() {
    return flag.demo;
  },
}));

const MANUAL = vi.hoisted(() => ({
  kcal: 2000,
  proteinG: 150,
  fatG: 60,
  carbsG: 215,
}));
const saveProfile = vi.hoisted(() => vi.fn());
vi.mock('../../api/profile', () => ({ saveProfile }));

const diary = vi.hoisted(() => ({ weighings: [] as Weighing[] }));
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
      targetFatPct: 15,
    },
    manual: MANUAL,
    rev: 4,
  }),
  useWeighings: () => diary.weighings,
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

it('«Remove goal» clears only the body fat goal, says so or says it failed (OCT-1240)', async () => {
  flag.demo = false;
  localStorage.setItem(CHART_MODE_KEY, 'fat');
  diary.weighings = Array.from({ length: 6 }, (_, i) => ({
    date: addDays('2026-01-01', i * 7),
    weightKg: 76,
    bodyFatPct: 14,
  }));
  saveProfile.mockResolvedValueOnce(undefined);
  show();
  const remove = await screen.findByRole('button', { name: 'Remove goal' });
  fireEvent.click(remove);
  await screen.findByText('Body fat goal removed');
  const body = saveProfile.mock.calls[0]![1];
  expect(body.manual).toEqual(MANUAL);
  expect(body.profile).toMatchObject({
    goal: 'lose',
    targetWeightKg: 73,
    targetFatPct: null,
  });
  expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();

  saveProfile.mockRejectedValueOnce(new Error('offline'));
  fireEvent.click(remove);
  await screen.findByText('Couldn’t save');
});
