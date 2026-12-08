import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { nativeFetch, serverUrl, setServerUrl, setToken } from './server';

beforeEach(() =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}')),
  ),
);
afterEach(() => {
  vi.unstubAllGlobals();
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
