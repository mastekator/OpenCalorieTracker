import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { AccountSettings, AiConsentsResponse } from '@oct/shared';
import { readConsents } from '../../data/aiConsents';
import { setDeviceAi } from '../../data/deviceAi';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { ToastProvider } from '../../ui/Toast/Toast';
import { ReportSettingsScreen } from './ReportSettingsScreen';

const USER = 1341;
let settings: Partial<AccountSettings>;
vi.mock('../../app/SessionContext', () => ({ useUserId: () => USER }));
vi.mock('../../data/DataContext', () => ({
  useDb: () => null,
  useSettings: () => settings,
}));

const google = {
  providerKey: 'google',
  provider: 'google' as const,
  host: null,
  local: false,
};
const openai = {
  ...google,
  providerKey: 'openai',
  provider: 'openai' as const,
};
const granted = (providerKey: string, activity?: boolean | null) => ({
  providerKey,
  grantedAt: 1,
  activity,
});
let now: AiConsentsResponse;
let posts: unknown[];
let status: number;

beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  settings = {};
  posts = [];
  status = 204;
  now = {
    server: google,
    fallback: openai,
    consents: [granted('google', true), granted('openai', true)],
  };
  vi.stubGlobal('fetch', async (_: string, init?: RequestInit) => {
    if (init?.method !== 'POST') return Response.json(now);
    posts.push(JSON.parse(init.body as string));
    return status === 204
      ? new Response(null, { status })
      : Response.json({ error: { code: 'internal' } }, { status });
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const open = () => {
  localStorage.setItem(`oct.aiConsents.${USER}`, JSON.stringify(now));
  return renderLoaded(
    <I18nProvider>
      <ToastProvider>
        <ReportSettingsScreen />
      </ToastProvider>
    </I18nProvider>,
  );
};
const NAME = 'Send activity to AI';
const find = () => screen.findByRole('switch', { name: NAME });
const checked = () =>
  screen.getByRole('switch', { name: NAME }).getAttribute('aria-checked');

it('changes the answer of both models either way', async () => {
  await open();
  fireEvent.click(await find());
  await waitFor(() => expect(checked()).toBe('false'));
  expect(screen.getByText(/^Not sent to the provider/)).toBeTruthy();
  now.consents = [granted('google', false), granted('openai', false)];
  fireEvent.click(await find());
  await waitFor(() => expect(checked()).toBe('true'));
  expect(posts).toEqual([
    { providerKey: 'google', activity: false },
    { providerKey: 'openai', activity: false },
    { providerKey: 'google', activity: true },
    { providerKey: 'openai', activity: true },
  ]);
});

it('turning on never creates a consent: a fallback without one is left out', async () => {
  now.consents = [granted('google', null)];
  await open();
  fireEvent.click(await find());
  await waitFor(() => expect(checked()).toBe('true'));
  expect(posts).toEqual([{ providerKey: 'google', activity: true }]);
});

it('turning on after a revoke on another device sends nothing, the switch goes', async () => {
  now.consents = [granted('google', false)];
  await open();
  const toggle = await find();
  now = { ...now, consents: [] };
  fireEvent.click(toggle);
  await waitFor(() =>
    expect(screen.queryByRole('switch', { name: NAME })).toBeNull(),
  );
  expect(posts).toEqual([]);
});

it('one model allowed, the other not asked: off', async () => {
  now.consents = [granted('google', true), granted('openai', null)];
  await open();
  await find();
  expect(checked()).toBe('false');
});

it('a failed POST keeps the switch and says so', async () => {
  status = 500;
  await open();
  fireEvent.click(await find());
  expect(await screen.findByText(/Something went wrong/)).toBeTruthy();
  expect(checked()).toBe('true');
  expect(readConsents(USER)!.consents[0]!.activity).toBe(true);
});

it('offline a toast answers', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  await open();
  fireEvent.click(await find());
  expect(await screen.findByText('Needs a connection')).toBeTruthy();
  expect(posts).toEqual([]);
});

it('«Activity» off: keeps the choice but does nothing', async () => {
  settings = { reportActivity: false };
  await open();
  const toggle = await find();
  expect(toggle.getAttribute('aria-disabled')).toBe('true');
  expect(checked()).toBe('true');
  fireEvent.click(toggle);
  expect(screen.getByText('Works together with activity')).toBeTruthy();
  expect(posts).toEqual([]);
});

it.each<[string, () => void]>([
  ['no AI', () => (now = { consents: [], server: null })],
  [
    'a local model',
    () => (now = { consents: [], server: { ...google, local: true } }),
  ],
  ['no consent yet', () => (now.consents = [granted('openai', null)])],
  ['an older server', () => (now.consents = [granted('google')])],
  ['AI off on this device', () => setDeviceAi(USER, false)],
])('%s: no switch', async (_, given) => {
  given();
  await open();
  expect(await screen.findByRole('switch', { name: 'Activity' })).toBeTruthy();
  // The answer of GET is in by now.
  await new Promise((r) => setTimeout(r, 20));
  expect(screen.queryByRole('switch', { name: NAME })).toBeNull();
});
