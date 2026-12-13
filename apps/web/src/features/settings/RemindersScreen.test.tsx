import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { readReminders } from '../../native/reminders';
import { renderLoaded } from '../../test-utils';
import { RemindersScreen } from './RemindersScreen';

const allowed = vi.hoisted(() =>
  vi.fn<(ask: boolean) => Promise<boolean>>(async () => true),
);
vi.mock('../../native/reminders', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../native/reminders')>()),
  notificationsAllowed: allowed,
}));
const appState = vi.hoisted(() => ({
  listener: undefined as undefined | ((s: { isActive: boolean }) => void),
}));
vi.mock('@capacitor/app', () => ({
  App: {
    addListener: async (
      _: string,
      fn: (s: { isActive: boolean }) => void,
    ) => {
      appState.listener = fn;
      return { remove: async () => undefined };
    },
  },
}));
vi.mock('../../app/SessionContext', () => ({ useUserId: () => 738 }));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  localStorage.clear();
  vi.clearAllMocks();
});

const show = () =>
  renderLoaded(
    <I18nProvider>
      <RemindersScreen />
    </I18nProvider>,
  );
const main = () =>
  screen.findByRole('switch', { name: 'Remind me to log meals' });

it('off by default; asks for notifications only when switched on', async () => {
  await show();
  expect((await main()).getAttribute('aria-checked')).toBe('false');
  expect(allowed).not.toHaveBeenCalled();
  fireEvent.click(await main());
  await vi.waitFor(async () =>
    expect((await readReminders(738)).on).toBe(true),
  );
  expect(allowed).toHaveBeenCalledWith(true);
  expect(
    screen.queryByText('Notifications are off in phone settings'),
  ).toBeNull();
});

it('refused: the switch shows off and the banner explains', async () => {
  allowed.mockResolvedValue(false);
  await show();
  fireEvent.click(await main());
  await screen.findByText('Notifications are off in phone settings');
  expect((await main()).getAttribute('aria-checked')).toBe('false');
});

it('a weekday chip and a meal switch change the saved settings', async () => {
  allowed.mockResolvedValue(true);
  await show();
  fireEvent.click(await main());
  fireEvent.click(await screen.findByRole('switch', { name: 'Snack' }));
  await vi.waitFor(async () =>
    expect((await readReminders(738)).meals.snack.on).toBe(true),
  );
  const sat = screen.getAllByRole('checkbox', { name: 'Sat' })[0]!;
  fireEvent.click(sat);
  await vi.waitFor(async () =>
    expect((await readReminders(738)).meals.breakfast.days).toContain(5),
  );
});

it('back from the phone settings with the permission: reminders turn on', async () => {
  vi.stubEnv('MODE', 'native');
  allowed.mockResolvedValue(false);
  await show();
  fireEvent.click(await main());
  await screen.findByText('Notifications are off in phone settings');
  allowed.mockResolvedValue(true);
  await vi.waitFor(() => expect(appState.listener).toBeDefined());
  appState.listener!({ isActive: true });
  await vi.waitFor(() =>
    expect(
      screen.queryByText('Notifications are off in phone settings'),
    ).toBeNull(),
  );
  expect((await main()).getAttribute('aria-checked')).toBe('true');
});
