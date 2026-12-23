import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { MeResponse } from '@oct/shared';
import { DataProvider } from '../../data/DataContext';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { SettingsScreen } from './SettingsScreen';

vi.mock('../../demo/flag', () => ({ DEMO: true }));

// Even an admin with every sign-in method: the demo hides all of it (ADR-0043 §5).
const admin: MeResponse = {
  id: 1,
  email: 'demo@example.com',
  name: null,
  role: 'admin',
  locale: 'en',
  theme: 'system',
  units: 'metric',
  normDisclaimerHidden: false,
  passwordFromConfig: true,
  methods: ['password', 'passkey'],
  enabledMethods: ['password', 'passkey'],
};

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(async () => {
  cleanup();
  localStorage.clear();
  await clearLocal(admin.id);
});

it('the demo hides sign-in, admin, integrations, install and sign-out, and shows its AI and version rows', async () => {
  render(
    <I18nProvider>
      <ToastProvider>
        <DataProvider user={admin}>
          <SettingsScreen
            user={admin}
            onLogout={async () => {}}
            platform="safari"
          />
        </DataProvider>
      </ToastProvider>
    </I18nProvider>,
  );
  await screen.findByText('Demo mode — sample photos only');
  for (const name of [
    'Admin',
    'Invites',
    'Passkeys',
    'Change password',
    'Integrations',
    'Add to Home Screen',
    'Sign out',
  ])
    expect(screen.queryByText(name, { exact: false })).toBeNull();
  expect(screen.queryByText(/Sign-in/)).toBeNull();
  expect(screen.queryByText('Name')).toBeNull();
  expect(
    screen.getByText(new RegExp(`^Demo ${__APP_VERSION__} · `)),
  ).toBeTruthy();
});
