import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { MeResponse } from '@oct/shared';
import { DataProvider } from '../data/DataContext';
import { clearLocal } from '../data/user';
import { InstallHint } from '../features/diary/InstallHint';
import { SettingsScreen } from '../features/settings/SettingsScreen';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../i18n';
import { ToastProvider } from '../ui/Toast/Toast';

const native = vi.hoisted(() => ({ on: false }));
vi.mock('../native/flag', () => ({
  get NATIVE() {
    return native.on;
  },
}));

const IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const WEBVIEW = `${IOS} Mobile/15E148`;
const SAFARI = `${IOS} Version/18.0 Mobile/15E148 Safari/604.1`;

const user: MeResponse = {
  id: 1528,
  email: 'anna@example.com',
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

beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Promise.reject(new TypeError('offline'))),
  );
});
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  await clearLocal(user.id);
});

/** The hint of Today above the settings, both with the detected platform. */
async function open(ua: string) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
  render(
    <I18nProvider>
      <ToastProvider>
        <DataProvider user={user}>
          <InstallHint />
          <SettingsScreen user={user} onLogout={async () => {}} />
        </DataProvider>
      </ToastProvider>
    </I18nProvider>,
  );
  await screen.findByRole('button', { name: /^About/ });
}
const row = () => screen.queryByRole('button', { name: 'Add to Home Screen' });
const hint = () => screen.queryByRole('button', { name: 'How to install' });

describe('install offers on an iPhone (OCT-1528)', () => {
  it.each([
    ['Safari', SAFARI],
    ['another browser', WEBVIEW],
  ])('%s: the settings row and the hint', async (_, ua) => {
    native.on = false;
    await open(ua);
    expect(row()).toBeTruthy();
    expect(hint()).toBeTruthy();
  });

  it('none inside the app', async () => {
    native.on = true;
    await open(WEBVIEW);
    expect(row()).toBeNull();
    expect(hint()).toBeNull();
  });
});
