import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { SLOW_TIMEOUT_MS } from '../../api/client';
import { I18nProvider } from '../../i18n';
import { setServerUrl, setToken } from '../../native/server';
import { PhotoViewer } from './PhotoViewer';

// NATIVE is a constant read at module load (native/flag.ts).
vi.hoisted(() => vi.stubEnv('MODE', 'native'));
vi.mock('@oct/auth-session', () => ({
  AuthSession: { clearToken: async () => {} },
}));

const FULL = '/api/photos/p1?size=full';
let n = 0;
/** What each request in turn answers. */
let answers: ((signal: AbortSignal) => Promise<Response>)[];
let signals: AbortSignal[];

const photo = async () =>
  new Response(new Blob(['jpeg'], { type: 'image/jpeg' }));
const hang = (signal: AbortSignal) =>
  new Promise<never>((_, reject) =>
    signal.addEventListener('abort', () => reject(signal.reason)),
  );
/** Headers come, the body never does. */
const hangBody = async (signal: AbortSignal) =>
  ({ status: 200, blob: () => hang(signal) }) as unknown as Response;

beforeEach(() => {
  signals = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init: RequestInit) => {
      signals.push(init.signal!);
      return answers[signals.length - 1]!(init.signal!);
    }),
  );
  URL.createObjectURL = vi.fn(() => `blob:${++n}`);
  URL.revokeObjectURL = vi.fn();
  setServerUrl('https://oct.example.com');
  setToken('s3ss10n');
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
  setToken(undefined);
});

const tree = (open: boolean, full: string | null = FULL) => (
  <I18nProvider>
    <span>ready</span>
    <PhotoViewer
      open={open}
      onClose={() => {}}
      preview="blob:preview"
      full={full}
      title="Lunch"
      alt="Lunch"
    />
  </I18nProvider>
);

async function start() {
  const view = render(tree(false));
  await screen.findByText('ready');
  vi.useFakeTimers();
  return view;
}
const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const fullImg = () => document.querySelector('.viewer__full');
const loadedFull = () => {
  fireEvent.load(fullImg()!);
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
  return fullImg()!.getAttribute('src')!;
};

it.each([
  ['request', hang],
  ['body', hangBody],
])(
  'a hung %s is aborted as an error, «Try again» fetches the photo again',
  async (_, hung) => {
    answers = [hung, photo];
    const view = await start();
    expect(fetch).not.toHaveBeenCalled();
    view.rerender(tree(true));
    await settle(SLOW_TIMEOUT_MS - 1);
    expect(screen.getByRole('status')).toBeTruthy();
    expect(signals[0]!.aborted).toBe(false);
    await settle(1);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(signals[0]!.aborted).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await settle();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(loadedFull()).toMatch(/^blob:/);
  },
);

it('an answer after the timeout does not take the error away', async () => {
  let late!: (res: Response) => void;
  answers = [() => new Promise((resolve) => (late = resolve))];
  const view = await start();
  view.rerender(tree(true));
  await settle(SLOW_TIMEOUT_MS);
  late(await photo());
  await settle();
  expect(screen.getByRole('alert')).toBeTruthy();
  expect(fullImg()).toBeNull();
});

it('back online, a failed photo is fetched again by itself', async () => {
  answers = [() => Promise.reject(new TypeError('offline')), photo];
  const view = await start();
  view.rerender(tree(true));
  await settle();
  fireEvent.error(fullImg()!);
  expect(screen.getByRole('alert')).toBeTruthy();
  fireEvent(window, new Event('online'));
  await settle();
  loadedFull();
});

it('closing while it loads aborts without an error; opened again it loads', async () => {
  answers = [hang, photo];
  const view = await start();
  view.rerender(tree(true));
  await settle();
  view.rerender(tree(false));
  expect(signals[0]!.aborted).toBe(true);
  await settle(SLOW_TIMEOUT_MS);
  view.rerender(tree(true));
  await settle();
  expect(screen.queryByRole('alert')).toBeNull();
  loadedFull();
});

it('opened again, the photo does not start with its revoked address', async () => {
  answers = [photo, photo];
  const view = await start();
  view.rerender(tree(true));
  await settle();
  const first = loadedFull();
  view.rerender(tree(false));
  expect(URL.revokeObjectURL).toHaveBeenCalledWith(first);
  view.rerender(tree(true));
  expect(fullImg()).toBeNull();
  await settle();
  expect(loadedFull()).not.toBe(first);
});

it('a queued photo is shown as it is and never revoked: it belongs to the screen', async () => {
  answers = [photo];
  const view = await start();
  view.rerender(tree(true, 'blob:queued'));
  expect(loadedFull()).toBe('blob:queued');
  // Sent to the server meanwhile.
  view.rerender(tree(true));
  await settle();
  const own = loadedFull();
  view.unmount();
  expect(vi.mocked(URL.revokeObjectURL).mock.calls).toEqual([[own]]);
});

it('without a full photo nothing is requested', async () => {
  const view = await start();
  view.rerender(tree(true, null));
  await settle(SLOW_TIMEOUT_MS);
  expect(fetch).not.toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
});
