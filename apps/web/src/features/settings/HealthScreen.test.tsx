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
vi.mock('../../native/health', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../native/health')>()),
  healthAvailable: async () => true,
  healthPlugin: async () => ({ plugin }),
}));
vi.mock('../../app/SessionContext', () => ({ useUserId: () => 736 }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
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
