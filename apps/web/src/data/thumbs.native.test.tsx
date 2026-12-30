import { render, waitFor } from '@testing-library/react';
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setServerUrl, setToken } from '../native/server';
import { BROKEN_SRC, prefetchThumbs, usePathSrc, usePhotoSrc } from './thumbs';
import { clearLocal } from './user';

// NATIVE is a constant read at module load (native/flag.ts).
vi.hoisted(() => vi.stubEnv('MODE', 'native'));
// The first address saved clears the secure storage (OCT-1075); jsdom has none.
vi.mock('@oct/auth-session', () => ({
  AuthSession: { clearToken: async () => {} },
}));

const SERVER = 'https://oct.example.com';
const TOKEN = 's3ss10n';
let store: Map<string, Response>;
let n = 0;

beforeEach(() => {
  store = new Map();
  vi.stubGlobal('caches', {
    open: async () => ({
      match: async (key: string) => store.get(key)?.clone(),
      put: async (key: string, res: Response) => void store.set(key, res),
    }),
    delete: async () => store.size > 0 && (store.clear(), true),
  });
  URL.createObjectURL = vi.fn(() => `blob:${SERVER}/${++n}`);
  URL.revokeObjectURL = vi.fn();
  setServerUrl(SERVER);
  setToken(TOKEN);
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  setToken(undefined);
});

const serve = (status = 200) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(new Blob(['jpeg'], { type: 'image/jpeg' }), {
          status,
          headers: { Vary: 'Origin' },
        }),
    ),
  );

function Img({
  id,
  size,
}: {
  id: string;
  size?: 'preview' | 'full' | 'offer';
}) {
  const src = usePhotoSrc(id, size);
  return src ? <img src={src} alt="" /> : null;
}

const srcOf = async (ui: React.ReactElement) => {
  const view = render(ui);
  await waitFor(() =>
    expect(view.container.querySelector('img')).not.toBeNull(),
  );
  return {
    view,
    src: view.container.querySelector('img')!.getAttribute('src')!,
  };
};

it('fetches the photo from the saved server with Bearer, then shows it from the cache offline', async () => {
  serve();
  const first = await srcOf(<Img id="p1" size="preview" />);
  expect(first.src).toMatch(/^blob:/);
  const [url, init] = vi.mocked(fetch).mock.calls[0]!;
  expect(url).toBe(`${SERVER}/api/photos/p1?size=preview`);
  expect(init?.credentials).toBe('omit');
  expect(new Headers(init?.headers).get('Authorization')).toBe(
    `Bearer ${TOKEN}`,
  );
  expect(
    store.get('/api/photos/p1?size=preview')?.headers.get('Vary'),
  ).toBeNull();

  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
  const again = await srcOf(<Img id="p1" size="preview" />);
  expect(again.src).toMatch(/^blob:/);
  expect(fetch).not.toHaveBeenCalled();
  expect([first.src, again.src].join()).not.toContain(TOKEN);
});

it('revokes the object URL on unmount and on another photo', async () => {
  serve();
  const { view, src } = await srcOf(<Img id="p1" />);
  view.rerender(<Img id="p2" />);
  await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith(src));
  await waitFor(() =>
    expect(view.container.querySelector('img')?.getAttribute('src')).not.toBe(
      src,
    ),
  );
  const next = view.container.querySelector('img')!.getAttribute('src');
  view.unmount();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith(next);
});

it('keeps the full photo out of the cache', async () => {
  serve();
  await srcOf(<Img id="p1" size="full" />);
  expect(store.size).toBe(0);
});

it('keeps the photo of a waiting offer out of the cache (ADR-0073 §6)', async () => {
  serve();
  await srcOf(<Img id="p1" size="offer" />);
  expect(vi.mocked(fetch).mock.calls[0]![0]).toBe(
    `${SERVER}/api/photos/p1?size=preview&offer=1`,
  );
  expect(store.size).toBe(0);
});

it('a non-200 answer is not cached and shows the fallback', async () => {
  serve(404);
  const { src } = await srcOf(<Img id="p1" />);
  expect(src).toBe(BROKEN_SRC);
  expect(store.size).toBe(0);
});

it('prefetchThumbs fetches with Bearer into the cache; sign-out clears it', async () => {
  serve();
  await prefetchThumbs(['p1', 'p1']);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(vi.mocked(fetch).mock.calls[0]![0]).toBe(`${SERVER}/api/photos/p1`);
  expect(store.has('/api/photos/p1')).toBe(true);
  await clearLocal(1);
  expect(store.size).toBe(0);
});

it('a photo of another person’s recipe is never kept: gone as soon as the access is closed (ADR-0075 §3)', async () => {
  serve();
  function Theirs({ size }: { size?: 'full' }) {
    const src = usePhotoSrc('p1', size, 7);
    return src ? <img src={src} alt="" /> : null;
  }
  const { src } = await srcOf(<Theirs />);
  expect(src).toMatch(/^blob:/);
  await srcOf(<Theirs size="full" />);
  expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual([
    `${SERVER}/api/people/7/photos/p1`,
    `${SERVER}/api/people/7/photos/p1?size=full`,
  ]);
  expect(store.size).toBe(0);

  serve(404);
  expect((await srcOf(<Theirs />)).src).toBe(BROKEN_SRC);
});

it('a thumbnail that left the screen still gets into the cache', async () => {
  let answer!: (res: Response) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))),
  );
  const view = render(<Img id="p1" />);
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  view.unmount();
  expect(vi.mocked(fetch).mock.calls[0]![1]?.signal?.aborted).toBeFalsy();
  answer(new Response(new Blob(['jpeg'], { type: 'image/jpeg' })));
  await waitFor(() => expect(store.has('/api/photos/p1')).toBe(true));
});

it('a photo of the model test comes with Bearer and is never kept (ADR-0089 §1)', async () => {
  const path = '/api/admin/ai/test-photos/eggs.jpg';
  function Test() {
    const src = usePathSrc(path);
    return src ? <img src={src} alt="" /> : null;
  }
  serve();
  expect((await srcOf(<Test />)).src).toMatch(/^blob:/);
  const [url, init] = vi.mocked(fetch).mock.calls[0]!;
  expect(url).toBe(`${SERVER}${path}`);
  expect(new Headers(init?.headers).get('Authorization')).toBe(
    `Bearer ${TOKEN}`,
  );
  expect(store.size).toBe(0);
  serve(404);
  expect((await srcOf(<Test />)).src).toBe(BROKEN_SRC);
});
