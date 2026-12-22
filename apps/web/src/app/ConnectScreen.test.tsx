import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { API_VERSION } from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../i18n';
import { isSignInUnconfirmed, serverUrl } from '../native/server';
import { ConnectScreen } from './ConnectScreen';

const config = {
  version: '0.8.0',
  apiVersion: API_VERSION,
  minClientVersion: '0.1.0',
  publicUrl: null,
  authMethods: ['password', 'passkey'],
  registration: 'invite',
  setupError: null,
  setupRequired: false,
};

const ok = (body: unknown) => ({ status: 200, body: JSON.stringify(body) });

function setup(
  probe: (url: string) => unknown = () => ok(config),
  url?: string,
) {
  const plugin = {
    probe: vi.fn(async ({ url }: { url: string }) => probe(url)),
    start: vi.fn(),
    setToken: vi.fn(async () => {}),
  };
  const onSignedIn = vi.fn(async () => {});
  render(
    <I18nProvider>
      <ConnectScreen
        plugin={plugin as never}
        onSignedIn={onSignedIn}
        url={url}
      />
    </I18nProvider>,
  );
  return { plugin, onSignedIn };
}

async function connect(address: string) {
  const input = await screen.findByRole('textbox', { name: 'Server address' });
  fireEvent.change(input, { target: { value: address } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ConnectScreen', () => {
  it.each([
    [{ error: 'down' }, 'The server isn’t responding.'],
    [{ error: 'cert' }, 'The server’s certificate isn’t trusted'],
    [{ error: 'offline' }, 'No internet connection.'],
    [{ status: 502, body: '' }, 'The server isn’t responding.'],
    [{ status: 200, body: '<html>' }, 'This address isn’t OpenCalorieTracker.'],
    [{ status: 404, body: '{}' }, 'This address isn’t OpenCalorieTracker.'],
    [
      ok({ version: '0.6.1', apiVersion: API_VERSION - 1 }),
      `The server is too old for this app (version 0.6.1, needs ${__APP_VERSION__} or later).`,
    ],
    [
      ok({ ...config, minClientVersion: '99.0.0' }),
      'This app is too old for the server.',
    ],
  ])('shows %j as its text', async (answer, text) => {
    setup(() => answer);
    await connect('food.example.com');
    expect(await screen.findByText(text, { exact: false })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(serverUrl()).toBeNull();
  });

  it('checks https by default and goes to sign-in', async () => {
    const { plugin } = setup();
    await connect(' food.example.com/ ');
    await screen.findByRole('heading', { name: 'Sign in' });
    expect(plugin.probe).toHaveBeenCalledWith({
      url: 'https://food.example.com/api/config',
    });
    expect(serverUrl()).toBe('https://food.example.com');
    expect(screen.getByText('food.example.com')).toBeTruthy();
    expect(
      screen.getByText('OpenCalorieTracker 0.8.0 · password or passkey'),
    ).toBeTruthy();
  });

  it('rejects a public http address without asking it', async () => {
    const { plugin } = setup();
    await connect('http://food.example.com');
    await screen.findByText(/^This address needs https:\/\//);
    expect(plugin.probe).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
  });

  it('keeps a full address pasted after the https:// prefix', async () => {
    const { plugin } = setup();
    await connect('https://http://localhost:9');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Connect anyway' }),
    );
    await screen.findByRole('heading', { name: 'Sign in' });
    expect(plugin.probe).toHaveBeenCalledWith({
      url: 'http://localhost:9/api/config',
    });
    expect(serverUrl()).toBe('http://localhost:9');
  });

  it('warns about http on the home network and connects on request', async () => {
    const { plugin } = setup();
    await connect('http://[fd00::1]:3000/');
    await screen.findByText('Unencrypted connection');
    expect(plugin.probe).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Connect anyway' }));
    await screen.findByRole('heading', { name: 'Sign in' });
    expect(plugin.probe).toHaveBeenCalledWith({
      url: 'http://[fd00::1]:3000/api/config',
    });
    expect(serverUrl()).toBe('http://[fd00::1]:3000');
  });

  it('signs in through the browser with PKCE and saves the token', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ token: 'tok' }, { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { plugin, onSignedIn } = setup();
    plugin.start.mockResolvedValue({ code: 'c'.repeat(43) });
    await connect('food.example.com');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Sign in with browser' }),
    );
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledOnce());
    const [[{ url }]] = plugin.start.mock.calls as unknown as [
      [{ url: string }],
    ];
    expect(url).toMatch(
      /^https:\/\/food\.example\.com\/native-login\?challenge=[\w-]{43}$/,
    );
    const [path, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(path).toBe('/api/auth/native/token');
    expect(JSON.parse(String(init.body))).toMatchObject({
      code: 'c'.repeat(43),
    });
    expect(plugin.setToken).toHaveBeenCalledWith({ token: 'tok' });
    expect(isSignInUnconfirmed()).toBe(true);
  });

  it('stays on sign-in without an error when the browser is closed', async () => {
    const { plugin, onSignedIn } = setup();
    plugin.start.mockResolvedValue({ cancelled: true });
    await connect('food.example.com');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Sign in with browser' }),
    );
    await waitFor(() => expect(plugin.start).toHaveBeenCalled());
    expect(screen.queryByText('Couldn’t sign in. Try again.')).toBeNull();
    expect(onSignedIn).not.toHaveBeenCalled();
  });

  it('opens sign-in for a saved address, and Change goes back to it', async () => {
    localStorage.setItem('oct-native-server', 'https://food.example.com');
    setup();
    await screen.findByRole('heading', { name: 'Sign in' });
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    const input = await screen.findByRole('textbox', {
      name: 'Server address',
    });
    expect((input as HTMLInputElement).value).toBe('https://food.example.com');
  });

  it('a connect link fills its address instead of checking the saved one', async () => {
    localStorage.setItem('oct-native-server', 'https://food.example.com');
    const { plugin } = setup(undefined, 'https://new.example.com');
    const input = await screen.findByRole('textbox', {
      name: 'Server address',
    });
    expect((input as HTMLInputElement).value).toBe('https://new.example.com');
    expect(plugin.probe).not.toHaveBeenCalled();
  });
});
