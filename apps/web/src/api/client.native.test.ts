import { afterEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { setServerUrl, setToken } from '../native/server';
import { api, ApiError, setCopyOwner } from './client';
import { downloadExport } from './export';
import { recipePhoto } from '../features/kitchen/portion';

// NATIVE is a constant read at module load (native/flag.ts).
vi.hoisted(() => vi.stubEnv('MODE', 'native'));
// The first address saved clears the secure storage (OCT-1075); jsdom has none.
vi.mock('@oct/auth-session', () => ({
  AuthSession: { clearToken: async () => {} },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  setToken(undefined);
});

const stub = (body: BodyInit) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(body)),
  );
  setServerUrl('https://oct.example.com');
  setToken('s3ss10n');
};
const expectNative = (path: string) => {
  const [url, init] = vi.mocked(fetch).mock.calls[0]!;
  expect(url).toBe(`https://oct.example.com${path}`);
  expect(init?.credentials).toBe('omit');
  expect(new Headers(init?.headers).get('Authorization')).toBe(
    'Bearer s3ss10n',
  );
};

it('api() goes to the saved server with Bearer and no cookie', async () => {
  stub('{"ok":true}');
  await api('/api/x', z.object({ ok: z.boolean() }));
  expectNative('/api/x');
});

it('api() is a network error while no server is saved', async () => {
  vi.stubGlobal('fetch', vi.fn());
  await expect(api('/api/x', z.unknown())).rejects.toEqual(
    new ApiError(0, 'network'),
  );
  expect(fetch).not.toHaveBeenCalled();
});

it('the export download and the full recipe photo use the same server', async () => {
  stub('file');
  await downloadExport('format=json', {
    signal: new AbortController().signal,
    onProgress: () => {},
  });
  expectNative('/api/export?format=json');
  vi.mocked(fetch).mockClear();
  await recipePhoto('p1');
  expectNative('/api/photos/p1?size=full');
});

it('the app never names the copy’s owner: older servers refuse the header in CORS (ADR-0076)', async () => {
  stub('{}');
  setCopyOwner(1);
  await api('/api/x', z.unknown(), { userId: 1 });
  setCopyOwner(undefined);
  const [, init] = vi.mocked(fetch).mock.calls[0]!;
  expect(new Headers(init?.headers).has('X-User-Id')).toBe(false);
});
