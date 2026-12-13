import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { readHealthMeals } from '../../native/health';
import { HealthScreen } from './HealthScreen';

const plugin = {
  isAvailable: vi.fn(async () => ({ available: true })),
  requestAuthorization: vi.fn(async () => ({ meals: true })),
  openSettings: vi.fn(async () => {}),
};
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
vi.mock('../../app/SessionContext', () => ({ useUserId: () => 736 }));

afterEach(() => {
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
