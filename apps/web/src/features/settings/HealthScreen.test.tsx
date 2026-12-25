import type { HealthWeighing } from '@oct/shared';
import { ToastProvider } from '../../ui/Toast/Toast';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import {
  readHealthEnergy,
  readHealthSteps,
  readHealthMeals,
  readHealthWater,
  readHealthWeighings,
} from '../../native/health';
import { HealthScreen, HealthView, syncedTime } from './HealthScreen';

const plugin = {
  isAvailable: vi.fn(async () => ({ available: true })),
  requestAuthorization: vi.fn(
    async (): Promise<{
      meals?: boolean;
      weighings?: boolean;
      weighingsRead?: boolean;
      water?: boolean;
    }> => ({
      meals: true,
      weighings: true,
    }),
  ),
  checkAuthorization: vi.fn(async () => ({
    weighings: true,
    weighingsRead: true,
  })),
  openSettings: vi.fn(async () => {}),
  readActiveEnergy: vi.fn(async () => ({
    days: [{ date: '2026-12-14', kcal: 412 }],
  })),
};
const energyApi = vi.hoisted(() => ({
  putEnergy: vi.fn(async () => undefined),
  deleteEnergy: vi.fn(async () => undefined),
}));
vi.mock('../../api/energy', () => energyApi);
const weighingsApi = vi.hoisted(() => ({
  deleteHealthWeighings: vi.fn(async () => undefined),
}));
vi.mock('../../api/weighings', () => weighingsApi);
const data = vi.hoisted(() => ({
  profile: {
    profile: {
      sex: 'female',
      birthDate: '1991-04-12',
      heightCm: 172,
      weightKg: 75,
      activity: 'light',
      goal: 'lose',
      targetWeightKg: 65,
      deadline: null,
    },
    manual: null,
    diet: { type: 'none', avoid: [], custom: null },
    rev: 3,
  },
  weighings: [
    {
      date: '2026-11-30',
      weightKg: 73.4,
      healthId: 'hk:a',
      healthEdited: true,
    },
    { date: '2026-12-01', weightKg: 73.1, healthId: 'hk:b' },
  ] as HealthWeighing[],
  settings: undefined as { waterEnabled: boolean } | undefined,
}));
const status = vi.hoisted(() =>
  vi.fn(
    async (): Promise<{ available: boolean; installRequired?: boolean }> => ({
      available: true,
    }),
  ),
);
const android = () =>
  vi
    .spyOn(navigator, 'userAgent', 'get')
    .mockReturnValue('Mozilla/5.0 (Linux; Android 14)');
vi.mock('../../native/health', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../native/health')>()),
  healthAvailable: status,
  healthPlugin: async () => ({ plugin }),
}));
vi.mock('../../data/DataContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../data/DataContext')>()),
  useDb: () => ({}),
  useProfile: () => data.profile,
  useWeighings: () => data.weighings,
  useSettings: () => data.settings,
}));
vi.mock('../../app/SessionContext', () => ({
  useUserId: () => 736,
  useSession: () => ({}),
}));

afterEach(() => {
  data.settings = undefined;
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

const show = () =>
  renderLoaded(
    <I18nProvider>
      <HealthScreen />
    </I18nProvider>,
  );
const toggle = async () =>
  fireEvent.click(await screen.findByRole('switch', { name: 'Meals' }));

it('asks the OS only after our sheet and «Continue», then turns writing on', async () => {
  await show();
  await toggle();
  await screen.findByRole('dialog', { name: 'Connect Apple Health' });
  expect(plugin.requestAuthorization).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await vi.waitFor(() => expect(readHealthMeals(736)).toBe(true));
  expect(plugin.requestAuthorization).toHaveBeenCalledWith({
    types: ['meals'],
  });
});

it('«Not now» asks nothing and leaves the switch off', async () => {
  await show();
  await toggle();
  fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
  expect(plugin.requestAuthorization).not.toHaveBeenCalled();
  expect(readHealthMeals(736)).toBe(false);
});

it('refused writing: stays off and shows where to allow it', async () => {
  plugin.requestAuthorization.mockResolvedValueOnce({ meals: false });
  await show();
  await toggle();
  fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
  await screen.findByText('No access to Apple Health');
  expect(readHealthMeals(736)).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Open Settings' }));
  await vi.waitFor(() => expect(plugin.openSettings).toHaveBeenCalled());
});

it('turning off asks nothing', async () => {
  localStorage.setItem('oct.healthMeals.736', '1');
  await show();
  await toggle();
  expect(readHealthMeals(736)).toBe(false);
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('Android: Health Connect words in the sheet and the refusal', async () => {
  android();
  plugin.requestAuthorization.mockResolvedValueOnce({ meals: false });
  await show();
  await screen.findByText('Write to Health Connect');
  await toggle();
  await screen.findByRole('dialog', { name: 'Set up Health Connect' });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await screen.findByText('No access to Health Connect');
  fireEvent.click(screen.getByRole('button', { name: 'Open Health Connect' }));
  await vi.waitFor(() => expect(plugin.openSettings).toHaveBeenCalled());
});

it('Android 9–13: install or update from Google Play', async () => {
  android();
  status.mockResolvedValueOnce({ available: false, installRequired: true });
  await show();
  await screen.findByText(/install or update Health Connect/);
  expect(screen.getByRole('switch', { name: 'Meals' })).toHaveProperty(
    'disabled',
    true,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Open Google Play' }));
  await vi.waitFor(() => expect(plugin.openSettings).toHaveBeenCalled());
});

it('Android without Health Connect: the message, no button', async () => {
  android();
  status.mockResolvedValueOnce({ available: false });
  await show();
  await screen.findByText('Health Connect isn’t available on this device.');
  expect(screen.queryByRole('button')).toBeNull();
});

it('«Read into profile»: our sheet, then the OS asked for the profile and writing height only', async () => {
  await show();
  fireEvent.click(await screen.findByRole('switch', { name: 'Profile' }));
  await screen.findByText('Read height, birth date and sex');
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await vi.waitFor(() =>
    expect(localStorage.getItem('oct.healthProfile.736')).toBe('1'),
  );
  expect(plugin.requestAuthorization).toHaveBeenCalledWith({
    types: ['profile', 'height'],
  });
  expect(readHealthMeals(736)).toBe(false);
});

const energySwitch = () =>
  screen.findByRole('switch', { name: 'Burned calories' });

it('«Burned calories»: our sheet, the OS asked for active energy, then 30 days sent', async () => {
  await show();
  fireEvent.click(await energySwitch());
  await screen.findByText('Read burned calories');
  expect(plugin.requestAuthorization).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await vi.waitFor(() =>
    expect(energyApi.putEnergy).toHaveBeenCalledWith(expect.anything(), {
      days: [{ date: '2026-12-14', activeKcal: 412, final: true }],
    }),
  );
  expect(plugin.requestAuthorization).toHaveBeenCalledWith({
    types: ['activeEnergy'],
  });
  const { from, to } = (
    plugin.readActiveEnergy.mock.calls[0] as unknown as [
      { from: string; to: string },
    ]
  )[0];
  const days = (new Date(to).getTime() - new Date(from).getTime()) / 86_400_000;
  expect(days).toBeGreaterThan(29);
  expect(days).toBeLessThan(31);
  expect(readHealthEnergy(736)).toBe(true);
});

it('«Burned calories» «Not now»: nothing read or sent', async () => {
  await show();
  fireEvent.click(await energySwitch());
  fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
  expect(plugin.readActiveEnergy).not.toHaveBeenCalled();
  expect(energyApi.putEnergy).not.toHaveBeenCalled();
  expect(readHealthEnergy(736)).toBe(false);
});

it('«Steps»: our sheet says they stay on the phone, the OS asked for steps, off forgets', async () => {
  await show();
  fireEvent.click(await screen.findByRole('switch', { name: 'Steps' }));
  await screen.findByText('Show steps');
  expect(screen.getByText(/never go to the server/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await vi.waitFor(() => expect(readHealthSteps(736)).toBe(true));
  expect(plugin.requestAuthorization).toHaveBeenCalledWith({
    types: ['steps'],
  });
  fireEvent.click(screen.getByRole('switch', { name: 'Steps' }));
  expect(readHealthSteps(736)).toBe(false);
});

it('turning «Burned calories» off and «Delete»: the server’s energy is deleted', async () => {
  localStorage.setItem('oct.healthEnergy.736', '1');
  await show();
  fireEvent.click(await energySwitch());
  await screen.findByRole('alertdialog', { name: 'Delete burned calories?' });
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  await vi.waitFor(() => expect(energyApi.deleteEnergy).toHaveBeenCalled());
  expect(readHealthEnergy(736)).toBe(false);
});

it('«Delete» failed: the toast’s «Try again» deletes again', async () => {
  localStorage.setItem('oct.healthEnergy.736', '1');
  energyApi.deleteEnergy.mockRejectedValueOnce(new Error('offline'));
  renderLoaded(
    <I18nProvider>
      <ToastProvider>
        <HealthScreen />
      </ToastProvider>
    </I18nProvider>,
  );
  fireEvent.click(await energySwitch());
  fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  await screen.findByText('Couldn’t delete burned calories.');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await vi.waitFor(() =>
    expect(energyApi.deleteEnergy).toHaveBeenCalledTimes(2),
  );
});

it('turning «Burned calories» off and «Keep»: off, nothing deleted', async () => {
  localStorage.setItem('oct.healthEnergy.736', '1');
  await show();
  fireEvent.click(await energySwitch());
  fireEvent.click(await screen.findByRole('button', { name: 'Keep' }));
  expect(readHealthEnergy(736)).toBe(false);
  expect(energyApi.deleteEnergy).not.toHaveBeenCalled();
});

const weighingsSwitch = () =>
  screen.findByRole('switch', { name: 'Weigh-ins' });

it('«Weigh-ins»: our sheet, the OS asked for weight, then the past year is being imported', async () => {
  await show();
  fireEvent.click(await weighingsSwitch());
  await screen.findByText(/starting with the past year/);
  expect(plugin.requestAuthorization).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await vi.waitFor(() => expect(readHealthWeighings(736)).toBe(true));
  expect(plugin.requestAuthorization).toHaveBeenCalledWith({
    types: ['weighings'],
  });
  await screen.findByText('Importing weigh-ins from the past year…');
  expect(readHealthMeals(736)).toBe(false);
});

it('«Weigh-ins» with reading allowed only: on, no banner', async () => {
  plugin.requestAuthorization.mockResolvedValueOnce({
    weighings: false,
    weighingsRead: true,
  });
  await show();
  fireEvent.click(await weighingsSwitch());
  fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
  await vi.waitFor(() => expect(readHealthWeighings(736)).toBe(true));
  expect(screen.queryByText('No access to weight in Apple Health')).toBeNull();
});

it('«Weigh-ins» refused both ways: stays off and shows where to allow weight', async () => {
  plugin.requestAuthorization.mockResolvedValueOnce({
    weighings: false,
    weighingsRead: false,
  });
  await show();
  fireEvent.click(await weighingsSwitch());
  fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
  await screen.findByText('No access to weight in Apple Health');
  expect(readHealthWeighings(736)).toBe(false);
  expect((await weighingsSwitch()).getAttribute('aria-checked')).toBe('false');
});

it('«Weigh-ins» revoked in the system settings: off with the refusal banner', async () => {
  localStorage.setItem('oct.healthWeighings.736', '1');
  plugin.checkAuthorization.mockResolvedValueOnce({
    weighings: false,
    weighingsRead: false,
  });
  await show();
  await screen.findByText('No access to weight in Apple Health');
  expect(readHealthWeighings(736)).toBe(false);
  expect((await weighingsSwitch()).getAttribute('aria-checked')).toBe('false');
});

it('«Weigh-ins» with reading still allowed: stays on, no banner', async () => {
  localStorage.setItem('oct.healthWeighings.736', '1');
  plugin.checkAuthorization.mockResolvedValueOnce({
    weighings: false,
    weighingsRead: true,
  });
  await show();
  await vi.waitFor(() => expect(plugin.checkAuthorization).toHaveBeenCalled());
  expect((await weighingsSwitch()).getAttribute('aria-checked')).toBe('true');
  expect(screen.queryByText('No access to weight in Apple Health')).toBeNull();
});

it('the first transfer’s result under the switch', async () => {
  localStorage.setItem('oct.healthWeighings.736', '1');
  localStorage.setItem(
    'oct.healthWeighingsImport.736',
    JSON.stringify({ n: 214, m: 198 }),
  );
  await show();
  await screen.findByText('Imported 214 weigh-ins, 198 with body fat');
});

it('turning «Weigh-ins» off and «Delete 1»: the unedited ones from Health go, the transfer is forgotten', async () => {
  localStorage.setItem('oct.healthWeighings.736', '1');
  localStorage.setItem('oct.healthWeighingsImport.736', '{"n":1,"m":0}');
  renderLoaded(
    <I18nProvider>
      <ToastProvider>
        <HealthScreen />
      </ToastProvider>
    </I18nProvider>,
  );
  fireEvent.click(await weighingsSwitch());
  await screen.findByRole('alertdialog', {
    name: 'Delete weigh-ins from Apple Health?',
  });
  fireEvent.click(screen.getByRole('button', { name: 'Delete 1' }));
  await screen.findByText('Deleted 1 weigh-in from Apple Health');
  expect(weighingsApi.deleteHealthWeighings).toHaveBeenCalledTimes(1);
  expect(readHealthWeighings(736)).toBe(false);
  expect(localStorage.getItem('oct.healthWeighingsImport.736')).toBeNull();
});

it('turning «Weigh-ins» off and «Keep»: off, nothing deleted', async () => {
  localStorage.setItem('oct.healthWeighings.736', '1');
  await show();
  fireEvent.click(await weighingsSwitch());
  fireEvent.click(await screen.findByRole('button', { name: 'Keep' }));
  expect(readHealthWeighings(736)).toBe(false);
  expect(weighingsApi.deleteHealthWeighings).not.toHaveBeenCalled();
});

it('turning «Weigh-ins» off with none from Health: no question', async () => {
  localStorage.setItem('oct.healthWeighings.736', '1');
  const saved = data.weighings;
  data.weighings = [{ date: '2026-12-01', weightKg: 73.1, healthId: null }];
  try {
    await show();
    fireEvent.click(await weighingsSwitch());
    expect(readHealthWeighings(736)).toBe(false);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  } finally {
    data.weighings = saved;
  }
});

const HINT = 'Weight can now arrive automatically — turn on Weigh-ins';

it('the hint for those with «Profile» on: «Not now» hides it for good', async () => {
  localStorage.setItem('oct.healthProfile.736', '1');
  await show();
  await screen.findByText(HINT);
  fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
  expect(screen.queryByText(HINT)).toBeNull();
  cleanup();
  await show();
  await screen.findByRole('switch', { name: 'Weigh-ins' });
  expect(screen.queryByText(HINT)).toBeNull();
});

it('the hint’s «Turn on» opens the «Weigh-ins» sheet; no hint without «Profile»', async () => {
  localStorage.setItem('oct.healthProfile.736', '1');
  await show();
  fireEvent.click(await screen.findByRole('button', { name: 'Turn on' }));
  await screen.findByText(/starting with the past year/);
  cleanup();
  localStorage.clear();
  await show();
  await screen.findByRole('switch', { name: 'Weigh-ins' });
  expect(screen.queryByText(HINT)).toBeNull();
});

it('the sync line: none with every type off, shown with only the profile on', async () => {
  const { unmount } = await show();
  await screen.findByRole('switch', { name: 'Meals' });
  expect(screen.queryByRole('button', { name: 'Refresh' })).toBeNull();
  unmount();
  localStorage.setItem('oct.healthProfile.736', '1');
  await show();
  await screen.findByRole('button', { name: 'Refresh' });
});

it('the sync line: the last time, then «Couldn’t refresh» after a failed «Refresh»; switches and time kept', async () => {
  localStorage.setItem('oct.healthEnergy.736', '1');
  localStorage.setItem(
    'oct.healthSyncedAt.736',
    String(Date.now() - 5 * 60_000),
  );
  await show();
  await screen.findByText('Updated 5 minutes ago');
  // The test build has no plugin: the pass fails.
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  await screen.findByText('Couldn’t refresh');
  expect(screen.getByRole('button', { name: 'Refresh' })).toBeTruthy();
  expect(readHealthEnergy(736)).toBe(true);
  expect(
    screen
      .getByRole('switch', { name: 'Burned calories' })
      .getAttribute('aria-checked'),
  ).toBe('true');
});

it('the sync line while a pass runs: «Refreshing…», no button', async () => {
  await renderLoaded(
    <I18nProvider>
      <HealthView
        available
        on
        denied={false}
        sync={{ at: null, state: 'busy' }}
        onToggle={() => {}}
        onContinue={() => {}}
        onNotNow={() => {}}
        onOpenSettings={() => {}}
      />
    </I18nProvider>,
  );
  await screen.findByText('Refreshing…');
  expect(screen.queryByRole('button', { name: 'Refresh' })).toBeNull();
});

it('the sync time: just now, minutes, today and yesterday at a time, a date further back', () => {
  const t = ((key: string, v?: Record<string, string>) =>
    key.endsWith('synced_now')
      ? 'now'
      : key.endsWith('synced_day')
        ? `${v!.day} at ${v!.time}`
        : `Updated ${v!.time}`) as never;
  const now = new Date(2026, 11, 18, 14, 0).getTime();
  const at = (d: number, h: number, m = 0) =>
    new Date(2026, 11, d, h, m).getTime();
  expect(syncedTime(now - 30_000, now, 'en', t)).toBe('now');
  expect(syncedTime(now - 5 * 60_000, now, 'en', t)).toBe(
    'Updated 5 minutes ago',
  );
  expect(syncedTime(at(18, 9, 5), now, 'en', t)).toBe(
    'Updated today at 9:05 AM',
  );
  expect(syncedTime(at(17, 21, 40), now, 'ru', t)).toBe(
    'Updated вчера at 21:40',
  );
  expect(syncedTime(at(10, 9), now, 'en', t)).toBe(
    'Updated December 10 at 9:00 AM',
  );
  expect(syncedTime(at(10, 9), now, 'ru', t)).toBe(
    'Updated 10 декабря at 09:00',
  );
  expect(
    syncedTime(new Date(2025, 8, 30, 21, 40).getTime(), now, 'en', t),
  ).toBe('Updated September 30, 2025 at 9:40 PM');
});

const waterSwitch = () => screen.findByRole('switch', { name: 'Water' });

it('no «Water» row while the Water module is off', async () => {
  await show();
  await weighingsSwitch();
  expect(screen.queryByRole('switch', { name: 'Water' })).toBeNull();
});

it('«Water»: our sheet, then the OS asked for water', async () => {
  data.settings = { waterEnabled: true };
  plugin.requestAuthorization.mockResolvedValueOnce({ water: true });
  await show();
  fireEvent.click(await waterSwitch());
  await screen.findByText(/Water from other apps comes to OCT, for the past/);
  expect(plugin.requestAuthorization).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await vi.waitFor(() => expect(readHealthWater(736)).toBe(true));
  expect(plugin.requestAuthorization).toHaveBeenCalledWith({
    types: ['water'],
  });
});

it('«Water» refused: stays off and shows where to allow it', async () => {
  data.settings = { waterEnabled: true };
  plugin.requestAuthorization.mockResolvedValueOnce({ water: false });
  await show();
  fireEvent.click(await waterSwitch());
  fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
  await screen.findByText('No access to water in Apple Health');
  expect(readHealthWater(736)).toBe(false);
});

it('«Water» off: no dialog, what was seen is forgotten', async () => {
  data.settings = { waterEnabled: true };
  localStorage.setItem('oct.healthWater.736', '1');
  localStorage.setItem('oct.healthWaterSeen.736', '["hk:1"]');
  await show();
  fireEvent.click(await waterSwitch());
  await vi.waitFor(() => expect(readHealthWater(736)).toBe(false));
  expect(localStorage.getItem('oct.healthWaterSeen.736')).toBeNull();
  expect(screen.queryByRole('dialog')).toBeNull();
});
