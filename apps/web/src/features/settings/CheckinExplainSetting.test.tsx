import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type {
  AccountSettings,
  AiConsentsResponse,
  AiStatus,
  MeResponse,
} from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { setDeviceAi } from '../../data/deviceAi';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { AiScreen } from './AiScreen';
import { CheckinExplainSetting } from './CheckinExplainSetting';

const USER = { id: 12, units: 'metric' } as MeResponse;
const AI = {
  recognition: 'ready',
  interview: 'ready',
  providerName: 'Google Gemini',
  baseUrlHost: null,
  refineLimit: null,
  userKeysDisabledNotice: false,
  serverAdminOnly: false,
} satisfies AiStatus;

beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/api/sync'))
        return Response.json({
          rev: 3,
          more: false,
          meals: [],
          deletedMealClientIds: [],
        });
      throw new TypeError('no server in this test');
    }),
  );
});
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await clearLocal(USER.id);
});

const MAIN = {
  providerKey: 'gemini',
  provider: 'google',
  host: null,
  local: false,
} as const;
const SPARE = {
  providerKey: 'openai',
  provider: 'openai',
  host: null,
  local: false,
} as const;
const allowed = (main: boolean, spare: boolean): AiConsentsResponse => ({
  consents: [
    { providerKey: 'gemini', grantedAt: 1, activity: main },
    { providerKey: 'openai', grantedAt: 1, activity: spare },
  ],
  server: MAIN,
  fallback: SPARE,
});

const mount = async (
  ai: AiStatus | null,
  consents: AiConsentsResponse | null = null,
  settings: Partial<AccountSettings> = {},
  ui = <CheckinExplainSetting consents={consents} />,
) => {
  const db = await openUserDb(USER.id);
  await db.put('kv', 3, 'rev');
  await db.put(
    'kv',
    { locale: 'en', ...settings } as AccountSettings,
    'settings',
  );
  if (ai) await db.put('kv', ai, 'aiStatus');
  db.close();
  render(
    <I18nProvider>
      <SessionContext
        value={{
          user: USER,
          refresh: async () => {},
          signedIn: async () => {},
          logout: async () => {},
        }}
      >
        <DataProvider user={USER}>
          {ui}
          <p>loaded</p>
        </DataProvider>
      </SessionContext>
    </I18nProvider>,
  );
};
const stored = async () => {
  const db = await openUserDb(USER.id);
  const s = (await db.get('kv', 'settings')) as AccountSettings;
  db.close();
  return s;
};

describe('CheckinExplainSetting (OCT-1128)', () => {
  it('on by default; turning it off is stored and changes the hint', async () => {
    await mount(AI);
    const sw = await screen.findByRole('switch', {
      name: 'AI explanation in the weekly check-in',
    });
    expect(sw.getAttribute('aria-checked')).toBe('true');
    expect(document.body.textContent).toContain('Once a week');
    fireEvent.click(sw);
    await waitFor(async () =>
      expect((await stored()).checkinExplainEnabled).toBe(false),
    );
    expect(await screen.findByText(/Off: the check-in shows/)).toBeTruthy();
  });

  const NO_WEIGHT = { reportWeight: false };
  it.each([
    ['allowed', allowed(true, true), {}, /active calories, your weight/],
    [
      'allowed, no weight',
      allowed(true, true),
      NO_WEIGHT,
      /dish names and active calories are sent/,
    ],
    ['refused', allowed(false, false), {}, /dish names, your weight/],
    [
      'refused, no weight',
      allowed(false, false),
      NO_WEIGHT,
      /for the week and dish names are sent/,
    ],
    [
      'refused for the fallback only',
      allowed(true, false),
      {},
      /dish names, your weight/,
    ],
    [
      '«Activity» is off in the report settings',
      allowed(true, true),
      { reportActivity: false },
      /dish names, your weight/,
    ],
  ])('names what is sent: %s', async (_, consents, settings, line) => {
    await mount(AI, consents, settings);
    expect(await screen.findByText(line)).toBeTruthy();
  });

  it('follows «Active calories» on the same screen without a reload', async () => {
    const server = { ...allowed(false, true), fallback: null };
    const base = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      if (url !== '/api/ai/consents') return base(url, init);
      if (init?.method !== 'POST') return Response.json(server);
      const { providerKey, activity } = JSON.parse(init.body as string);
      server.consents.find((c) => c.providerKey === providerKey)!.activity =
        activity;
      return new Response(null, { status: 204 });
    });
    await mount(
      AI,
      null,
      {},
      <ToastProvider>
        <AiScreen user={USER} />
      </ToastProvider>,
    );
    await screen.findByText(/dish names, your weight/);
    const [first] = await screen.findAllByRole('switch', {
      name: /Active calories/,
    });
    fireEvent.click(first!);
    expect(
      await screen.findByText(/active calories, your weight/),
    ).toBeTruthy();
    fireEvent.click(first!);
    expect(await screen.findByText(/dish names, your weight/)).toBeTruthy();
  });

  it('hidden without AI', async () => {
    await mount({ ...AI, recognition: 'not_configured' });
    await screen.findByText('loaded');
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('switch')).toBeNull();
  });

  describe('no stored status (OCT-1470)', () => {
    const answerStatus = (status: AiStatus) => {
      const base = vi.mocked(fetch).getMockImplementation()!;
      vi.mocked(fetch).mockImplementation(async (url, init) =>
        url === '/api/ai/status' ? Response.json(status) : base(url, init),
      );
    };
    const asked = () =>
      vi.mocked(fetch).mock.calls.filter(([url]) => url === '/api/ai/status')
        .length;
    const settled = async () => {
      await screen.findByText('loaded');
      await act(() => new Promise((r) => setTimeout(r, 50)));
    };

    it('asks the server and shows the switch', async () => {
      answerStatus(AI);
      await mount(null);
      expect(await screen.findByRole('switch')).toBeTruthy();
    });

    it('hidden when the server has no AI', async () => {
      answerStatus({ ...AI, recognition: 'not_configured' });
      await mount(null);
      await waitFor(() => expect(asked()).toBe(1));
      await settled();
      expect(screen.queryByRole('switch')).toBeNull();
    });

    it('AI off on this device or no network: no request', async () => {
      answerStatus(AI);
      setDeviceAi(USER.id, false);
      await mount(null);
      await settled();
      setDeviceAi(USER.id, true);
      cleanup();
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      await mount(null);
      await settled();
      expect(screen.queryByRole('switch')).toBeNull();
      expect(asked()).toBe(0);
    });
  });

  it('nothing outside the local copy (the AI screen’s own stories)', () => {
    render(
      <I18nProvider>
        <CheckinExplainSetting consents={null} />
      </I18nProvider>,
    );
    expect(screen.queryByRole('switch')).toBeNull();
  });
});
