import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import type { MeResponse } from '@oct/shared';
import { conflictCount, pendingCount } from '../data/outbox';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../i18n';
import type { DeepLink } from '../native/links';
import { ToastProvider } from '../ui/Toast/Toast';
import { renderLoaded } from '../test-utils';
import { ConnectLink, DeepLinks } from './DeepLinks';
import { SessionContext } from './SessionContext';

const links = vi.hoisted(() => ({
  on: (() => {}) as (link: DeepLink) => void,
}));
vi.mock('../native/links', () => ({
  listenDeepLinks: (on: (link: DeepLink) => void) => {
    links.on = on;
    return () => {};
  },
}));
vi.mock('../data/DataContext', () => ({
  useDb: () => ({ count: async () => 3 }),
}));
vi.mock('../data/outbox', () => ({
  pendingCount: vi.fn(async () => 0),
  conflictCount: vi.fn(async () => 0),
  flush: vi.fn(async () => {}),
}));

const logout = vi.fn(async () => {});

async function setup(ui: React.ReactElement, path: string, signedIn = true) {
  const location = memoryLocation({ path, record: true });
  await renderLoaded(
    <I18nProvider>
      <ToastProvider>
        <SessionContext.Provider
          value={{
            user: signedIn ? ({ id: 7 } as MeResponse) : null,
            refresh: async () => {},
            signedIn: async () => {},
            logout,
          }}
        >
          <Router hook={location.hook} searchHook={location.searchHook}>
            {ui}
          </Router>
        </SessionContext.Provider>
      </ToastProvider>
    </I18nProvider>,
  );
  return location;
}

const last = (location: { history: string[] }) => location.history.at(-1);

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  localStorage.setItem('oct-native-server', 'https://a.example.com');
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('DeepLinks', () => {
  const capture = { kind: 'capture' } as const;
  const connect = { kind: 'connect', url: 'https://b.example.com' } as const;

  it('signed in: the camera on Today, or the server check', async () => {
    const location = await setup(<DeepLinks />, '/history');
    act(() => links.on(capture));
    expect(last(location)).toBe('/?capture');
    act(() => links.on(connect));
    expect(last(location)).toBe('/?connect=https%3A%2F%2Fb.example.com');
  });

  it('signed out: the address screen, never the camera', async () => {
    const location = await setup(<DeepLinks />, '/login', false);
    act(() => links.on(capture));
    expect(last(location)).toBe('/login');
    act(() => links.on(connect));
    expect(last(location)).toBe('/login?url=https%3A%2F%2Fb.example.com');
  });
});

describe('ConnectLink', () => {
  const to = (url: string) => `/?connect=${encodeURIComponent(url)}`;

  it('the same server opens Today without asking', async () => {
    const location = await setup(<ConnectLink />, to('https://a.example.com'));
    expect(last(location)).toBe('/');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('another server: sign out first, then its address on the address screen', async () => {
    const location = await setup(<ConnectLink />, to('https://b.example.com'));
    await screen.findByText(
      'The app is connected to https://a.example.com. To connect to https://b.example.com, you’ll sign out first.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    await vi.waitFor(() =>
      expect(last(location)).toBe('/login?url=https%3A%2F%2Fb.example.com'),
    );
    expect(logout).toHaveBeenCalledWith({ stay: true });
  });

  it('warns about unsent entries as «Sign out» does', async () => {
    vi.mocked(pendingCount).mockResolvedValue(3);
    vi.mocked(conflictCount).mockResolvedValue(1);
    await setup(<ConnectLink />, to('https://b.example.com'));
    await screen.findByText(/2 entries haven’t been sent/);
    expect(
      screen.getByRole('button', { name: 'Sign out and delete entries' }),
    ).toBeTruthy();
  });

  it('Cancel stays signed in on Today', async () => {
    const location = await setup(<ConnectLink />, to('https://b.example.com'));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(last(location)).toBe('/');
    expect(logout).not.toHaveBeenCalled();
  });
});
