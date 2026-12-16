import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  forgetToken,
  loadToken,
  nativeFetch,
  serverUrl,
  setServerUrl,
  setToken,
} from './server';

const plugin = vi.hoisted(() => ({
  loaded: vi.fn(),
  getToken: vi.fn(async () => ({ token: 'saved' as string | null })),
  clearToken: vi.fn(async () => {}),
  // As a Capacitor plugin proxy: any property, `then` too, is a native call that never settles here.
  then: vi.fn(async () => {}),
}));
vi.mock('@oct/auth-session', () => {
  plugin.loaded();
  return { AuthSession: plugin };
});

beforeEach(() =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}')),
  ),
);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  localStorage.clear();
  setToken(undefined);
});

const sent = () => {
  const [url, init] = vi.mocked(fetch).mock.calls[0]!;
  return { url, init, headers: new Headers(init?.headers) };
};

it('sends to the saved server with Bearer and no cookie', async () => {
  setServerUrl(' https://oct.example.com/ ');
  setToken('s3ss10n');
  await nativeFetch('/api/x', { method: 'POST', headers: { Accept: 'a/b' } });
  const { url, init, headers } = sent();
  expect(url).toBe('https://oct.example.com/api/x');
  expect(init).toMatchObject({ method: 'POST', credentials: 'omit' });
  expect(headers.get('Authorization')).toBe('Bearer s3ss10n');
  expect(headers.get('Accept')).toBe('a/b');
});

it('sends no Authorization before sign-in and keeps the token out of localStorage', async () => {
  setServerUrl('http://192.168.1.5:3000/oct//');
  await nativeFetch('/api/x');
  expect(sent().url).toBe('http://192.168.1.5:3000/oct/api/x');
  expect(sent().headers.has('Authorization')).toBe(false);
  setToken('s3ss10n');
  expect(JSON.stringify({ ...localStorage })).not.toContain('s3ss10n');
});

it('fails without a request when no server is saved', async () => {
  expect(serverUrl()).toBeNull();
  await expect(nativeFetch('/api/x')).rejects.toBeInstanceOf(TypeError);
  expect(fetch).not.toHaveBeenCalled();
});

it('outside the app build never loads the plugin, so the PWA bundle does not carry it', async () => {
  await loadToken();
  await forgetToken();
  expect(plugin.loaded).not.toHaveBeenCalled();
});

describe('in the app build', () => {
  beforeEach(async () => {
    vi.stubEnv('MODE', 'native');
    await setServerUrl('https://oct.example.com');
    vi.clearAllMocks();
  });

  const authOf = (n: number) =>
    new Headers(vi.mocked(fetch).mock.calls[n]![1]?.headers).get(
      'Authorization',
    );

  it('reads the saved session at start', async () => {
    await loadToken();
    await nativeFetch('/api/x');
    expect(authOf(0)).toBe('Bearer saved');
  });

  it('starts signed out when nothing is saved', async () => {
    plugin.getToken.mockResolvedValueOnce({ token: null });
    await loadToken();
    await nativeFetch('/api/x');
    expect(authOf(0)).toBeNull();
  });

  it('forgetToken drops the session from memory and the secure storage', async () => {
    setToken('s3ss10n');
    await forgetToken();
    expect(plugin.clearToken).toHaveBeenCalledOnce();
    await nativeFetch('/api/x');
    expect(authOf(0)).toBeNull();
  });

  it('another server drops the old session before any request reaches it', async () => {
    setToken('old');
    await setServerUrl('https://other.example.com');
    expect(plugin.clearToken).toHaveBeenCalledOnce();
    await nativeFetch('/api/x');
    expect(sent().url).toBe('https://other.example.com/api/x');
    expect(authOf(0)).toBeNull();
  });

  it('the same server, written differently, keeps the session', async () => {
    setToken('s3ss10n');
    await setServerUrl(' https://oct.example.com/ ');
    expect(plugin.clearToken).not.toHaveBeenCalled();
    await nativeFetch('/api/x');
    expect(authOf(0)).toBe('Bearer s3ss10n');
  });

  it('the first address saved drops a session the secure storage kept over a reinstall', async () => {
    localStorage.clear();
    await loadToken();
    await setServerUrl('https://new.example.com');
    expect(plugin.clearToken).toHaveBeenCalledOnce();
    await nativeFetch('/api/x');
    expect(sent().url).toBe('https://new.example.com/api/x');
    expect(authOf(0)).toBeNull();
  });

  it('exchanges the sign-in code without Authorization and keeps the session on its 401', async () => {
    setToken('s3ss10n');
    vi.mocked(fetch).mockResolvedValueOnce(new Response('{}', { status: 401 }));
    await nativeFetch('/api/auth/native/token', { method: 'POST' });
    expect(authOf(0)).toBeNull();
    expect(plugin.clearToken).not.toHaveBeenCalled();
  });

  it('a 401 forgets the session it was sent with', async () => {
    setToken('s3ss10n');
    vi.mocked(fetch).mockResolvedValueOnce(new Response('{}', { status: 401 }));
    expect((await nativeFetch('/api/x')).status).toBe(401);
    expect(plugin.clearToken).toHaveBeenCalledOnce();
    await nativeFetch('/api/x');
    expect(authOf(1)).toBeNull();
  });

  it('a late 401 of an older session keeps the new one', async () => {
    setToken('old');
    let answer!: (res: Response) => void;
    vi.mocked(fetch).mockReturnValueOnce(
      new Promise((resolve) => (answer = resolve)),
    );
    const late = nativeFetch('/api/x');
    setToken('new');
    answer(new Response('{}', { status: 401 }));
    await late;
    expect(plugin.clearToken).not.toHaveBeenCalled();
    await nativeFetch('/api/x');
    expect(authOf(1)).toBe('Bearer new');
  });
});
