import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import {
  addDays,
  calculateNorm,
  waterGoalOn,
  type MeResponse,
  type Person,
  type ProfileRequest,
  type ProfileResponse,
  type WaterGoal,
} from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider, useAiStatus } from '../../data/DataContext';
import { setDeviceAi } from '../../data/deviceAi';
import { openUserDb } from '../../data/db';
import { pull } from '../../data/sync';
import { clearLocal } from '../../data/user';
import { localToday } from '../diary/day';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { supp } from '../supplements/fixtures';
import { FRIDGE, PILAF, SALAD } from '../kitchen/fixtures';
import { AiConsentProvider } from '../ai/AiConsent';
import { ProfileScreen } from './ProfileScreen';

const USER = { id: 7, units: 'metric' } as MeResponse;
const PROFILE: ProfileResponse = {
  profile: {
    sex: 'male',
    birthDate: '1996-01-01',
    heightCm: 180,
    weightKg: 80,
    activity: 'moderate',
    goal: 'maintain',
    targetWeightKg: null,
    deadline: null,
  },
  manual: null,
  rev: 3,
};

beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
});
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await clearLocal(USER.id);
});

describe('ProfileScreen offline (8.15)', () => {
  it('shows the synced profile read-only, without the network', async () => {
    const db = await openUserDb(USER.id);
    await db.put('kv', PROFILE, 'profile');
    await db.put('kv', 3, 'rev');
    db.close();
    render(
      <I18nProvider>
        <ToastProvider>
          <SessionContext
            value={{
              user: USER,
              refresh: async () => {},
              signedIn: async () => {},
              logout: async () => {},
            }}
          >
            <DataProvider user={USER}>
              <ProfileScreen />
            </DataProvider>
          </SessionContext>
        </ToastProvider>
      </I18nProvider>,
    );

    const height = await screen.findByDisplayValue('180');
    // Disabled through the form's fieldset, so `.disabled` stays false.
    expect(height.matches(':disabled')).toBe(true);
    expect(
      screen
        .getByRole('switch', { name: 'Set my own goal' })
        .matches(':disabled'),
    ).toBe(true);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    const agent = screen.getByRole('button', {
      name: 'Recalculate with the assistant',
    }) as HTMLButtonElement;
    expect(agent.disabled).toBe(true);
    expect(
      screen.getByText('The goal assistant needs a connection'),
    ).toBeTruthy();
    // The weight screen works offline: its row is a link, past the disabled fieldset.
    expect(
      screen.getByRole('link', { name: /^Weight/ }).matches(':disabled'),
    ).toBe(false);
    // «How it’s calculated» still opens.
    expect(screen.getByRole('button', { name: /How/ })).toBeTruthy();
    expect(fetch).not.toHaveBeenCalledWith('/api/profile', expect.anything());
  });

  // No recipes, fridge, supplements or water goals, no settings: nothing to wait for (OCT-1324).
  it('/profile?goal: focus on «Goal» with every section empty or hidden', async () => {
    const db = await openUserDb(USER.id);
    await db.put('kv', PROFILE, 'profile');
    await db.put('kv', 3, 'rev');
    db.close();
    history.replaceState(null, '', '/profile?goal');
    render(
      <I18nProvider>
        <ToastProvider>
          <SessionContext value={{ user: USER } as never}>
            <DataProvider user={USER}>
              <ProfileScreen />
            </DataProvider>
          </SessionContext>
        </ToastProvider>
      </I18nProvider>,
    );
    const title = await screen.findByRole('heading', { name: 'Goal' });
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(location.pathname + location.search).toBe('/profile');
  });
});

describe('ProfileScreen, weight-based target suggestions (AC-3.3)', () => {
  const SETTING = 'Weekly check-in and target suggestions';
  async function show(birthDate: string | null) {
    const db = await openUserDb(USER.id);
    await db.put(
      'kv',
      { ...PROFILE, profile: { ...PROFILE.profile!, birthDate } },
      'profile',
    );
    await db.put('kv', 3, 'rev');
    db.close();
    render(
      <I18nProvider>
        <ToastProvider>
          <SessionContext
            value={{
              user: USER,
              refresh: async () => {},
              signedIn: async () => {},
              logout: async () => {},
            }}
          >
            <DataProvider user={USER}>
              <ProfileScreen />
            </DataProvider>
          </SessionContext>
        </ToastProvider>
      </I18nProvider>,
    );
    await screen.findByDisplayValue('180');
  }

  it.each([null, '1996-01-01'])('shown to an adult (birth %s)', async (b) => {
    await show(b);
    expect(screen.getByRole('switch', { name: SETTING })).toBeTruthy();
  });

  it('hidden from a minor, like the card', async () => {
    await show(addDays(localToday(), -365 * 16));
    expect(screen.queryByRole('switch', { name: SETTING })).toBeNull();
  });
});

describe('ProfileScreen, AI configured but not answering (8.14)', () => {
  it('«Recalculate with the assistant» shows a banner instead of the chat', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url === '/api/ai/status'
          ? Response.json({
              recognition: 'ready',
              interview: 'unavailable',
              providerName: 'x',
              baseUrlHost: null,
              refineLimit: null,
              userKeysDisabledNotice: false,
              serverAdminOnly: false,
            })
          : Promise.reject(new TypeError('no server in this test')),
      ),
    );
    const db = await openUserDb(USER.id);
    await db.put('kv', PROFILE, 'profile');
    await db.put('kv', 3, 'rev');
    db.close();
    render(
      <I18nProvider>
        <ToastProvider>
          <SessionContext
            value={{
              user: USER,
              refresh: async () => {},
              signedIn: async () => {},
              logout: async () => {},
            }}
          >
            <DataProvider user={USER}>
              <ProfileScreen />
            </DataProvider>
          </SessionContext>
        </ToastProvider>
      </I18nProvider>,
    );

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Recalculate with the assistant',
      }),
    );
    expect(
      await screen.findByText('The AI isn’t available right now'),
    ).toBeTruthy();
    expect(
      screen.queryByRole('heading', { name: 'Goal assistant' }),
    ).toBeNull();
    expect(fetch).not.toHaveBeenCalledWith(
      '/api/norm-agent',
      expect.anything(),
    );

    // «+» on the weight row opens the weigh-in sheet (OCT-189 §4).
    fireEvent.click(screen.getByRole('button', { name: 'Log weight' }));
    expect(
      await screen.findByRole('dialog', { name: 'Log weight' }),
    ).toBeTruthy();
  });
});

describe('ProfileScreen, AI status refreshing (OCT-448)', () => {
  it('shows the profile with the stored status, not waiting for the network', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    // The status request never answers.
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    );
    const db = await openUserDb(USER.id);
    await db.put('kv', PROFILE, 'profile');
    await db.put('kv', 3, 'rev');
    await db.put(
      'kv',
      {
        recognition: 'ready',
        interview: 'ready',
        providerName: 'x',
        baseUrlHost: null,
        refineLimit: null,
        userKeysDisabledNotice: false,
        serverAdminOnly: false,
      },
      'aiStatus',
    );
    db.close();
    render(
      <I18nProvider>
        <ToastProvider>
          <SessionContext
            value={{
              user: USER,
              refresh: async () => {},
              signedIn: async () => {},
              logout: async () => {},
            }}
          >
            <DataProvider user={USER}>
              <ProfileScreen />
            </DataProvider>
          </SessionContext>
        </ToastProvider>
      </I18nProvider>,
    );

    expect(await screen.findByDisplayValue('180')).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith('/api/ai/status', expect.anything());
  });
});

describe('AI off on this device (ADR-0031 §6)', () => {
  /** What every recognition-gated way in reads: refine, recalc, kitchen, label photos. */
  function Recognition() {
    const { status } = useAiStatus();
    return <output>{`recognition: ${status?.recognition}`}</output>;
  }

  it.each([true, false])(
    'online %s: no assistant, every AI way in reads «not configured», no status request',
    async (online) => {
      setDeviceAi(USER.id, false);
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
      vi.stubGlobal(
        'fetch',
        vi.fn(() => new Promise(() => {})),
      );
      const db = await openUserDb(USER.id);
      await db.put('kv', PROFILE, 'profile');
      await db.put('kv', 3, 'rev');
      await db.put(
        'kv',
        {
          recognition: 'ready',
          interview: 'ready',
          providerName: 'x',
          baseUrlHost: null,
          refineLimit: null,
          userKeysDisabledNotice: false,
          serverAdminOnly: false,
        },
        'aiStatus',
      );
      db.close();
      render(
        <I18nProvider>
          <ToastProvider>
            <SessionContext
              value={{
                user: USER,
                refresh: async () => {},
                signedIn: async () => {},
                logout: async () => {},
              }}
            >
              <DataProvider user={USER}>
                <ProfileScreen />
                <Recognition />
              </DataProvider>
            </SessionContext>
          </ToastProvider>
        </I18nProvider>,
      );

      expect(await screen.findByDisplayValue('180')).toBeTruthy();
      expect(
        await screen.findByText('recognition: not_configured'),
      ).toBeTruthy();
      expect(screen.queryByRole('button', { name: /assistant/ })).toBeNull();
      expect(fetch).not.toHaveBeenCalledWith(
        '/api/ai/status',
        expect.anything(),
      );
      setDeviceAi(USER.id, true);
    },
  );
});

describe('ProfileScreen, goal applied in the chat (OCT-225)', () => {
  it('brings today’s weighing into the local copy at once', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    const today = localToday();
    const draft = { ...PROFILE.profile, weightKg: 78 };
    const norm = calculateNorm(draft, today);
    let applied = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === '/api/ai/status')
          return Response.json({
            recognition: 'ready',
            interview: 'ready',
            providerName: 'x',
            baseUrlHost: null,
            refineLimit: null,
            userKeysDisabledNotice: false,
            serverAdminOnly: false,
          });
        if (url === '/api/norm-agent')
          return Response.json({
            messages: [{ role: 'assistant', kind: 'summary', draft, norm }],
            state: 'summary',
            draft: { profile: draft, unknown: [], paceWarned: null },
            userTurns: 1,
          });
        if (url === '/api/norm-agent/apply' && init?.method === 'POST') {
          applied = true;
          return Response.json({ ...PROFILE, profile: draft, rev: 4 });
        }
        if (url.startsWith('/api/sync'))
          // The server wrote today's weighing with the applied profile (AC-9.10).
          return Response.json({
            rev: applied ? 4 : 3,
            more: false,
            meals: [],
            deletedMealClientIds: [],
            weighings: applied ? [{ date: today, weightKg: 78 }] : [],
          });
        throw new TypeError(`no ${url} in this test`);
      }),
    );
    const db = await openUserDb(USER.id);
    await db.put('kv', PROFILE, 'profile');
    await db.put('kv', 3, 'rev');
    await db.put('weighings', { date: '2026-01-01', weightKg: 80 });
    render(
      <I18nProvider>
        <ToastProvider>
          <SessionContext
            value={{
              user: USER,
              refresh: async () => {},
              signedIn: async () => {},
              logout: async () => {},
            }}
          >
            <DataProvider user={USER}>
              <ProfileScreen />
            </DataProvider>
          </SessionContext>
        </ToastProvider>
      </I18nProvider>,
    );

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Recalculate with the assistant',
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Apply goal' }));
    await waitFor(async () =>
      expect(await db.get('weighings', today)).toEqual({
        date: today,
        weightKg: 78,
      }),
    );
    db.close();
  });
});

describe('ProfileScreen, body composition in the chat (ADR-0071 §2)', () => {
  it('with a body fat reading asks before the message goes out', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    const consents = {
      consents: [{ providerKey: 'openai', grantedAt: 1, body: null }],
      server: {
        providerKey: 'openai',
        provider: 'openai',
        host: null,
        local: false,
      },
    };
    localStorage.setItem(`oct.aiConsents.${USER.id}`, JSON.stringify(consents));
    const fetch = vi.fn(async (url: string) => {
      if (url === '/api/ai/status')
        return Response.json({
          recognition: 'ready',
          interview: 'ready',
          providerName: 'x',
          baseUrlHost: null,
          refineLimit: null,
          userKeysDisabledNotice: false,
          serverAdminOnly: false,
        });
      if (url === '/api/ai/consents') return Response.json(consents);
      if (url === '/api/norm-agent')
        return Response.json({
          messages: [{ role: 'assistant', kind: 'text', text: 'Hello' }],
          state: 'active',
          draft: { profile: PROFILE.profile, unknown: [], paceWarned: null },
          userTurns: 1,
        });
      if (url.startsWith('/api/sync'))
        return Response.json({
          rev: 3,
          more: false,
          meals: [],
          deletedMealClientIds: [],
          weighings: [],
        });
      throw new TypeError(`no ${url} in this test`);
    });
    vi.stubGlobal('fetch', fetch);
    const db = await openUserDb(USER.id);
    await db.put('kv', PROFILE, 'profile');
    await db.put('kv', 3, 'rev');
    await db.put('weighings', {
      date: '2026-01-01',
      weightKg: 80,
      bodyFatPct: 21,
    });
    render(
      <I18nProvider>
        <ToastProvider>
          <SessionContext
            value={{
              user: USER,
              refresh: async () => {},
              signedIn: async () => {},
              logout: async () => {},
            }}
          >
            <AiConsentProvider>
              <DataProvider user={USER}>
                <ProfileScreen />
              </DataProvider>
            </AiConsentProvider>
          </SessionContext>
        </ToastProvider>
      </I18nProvider>,
    );
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Recalculate with the assistant',
      }),
    );
    await screen.findByText('Hello');
    const field = screen.getByRole('textbox', {
      name: 'Answer in your own words',
    });
    fireEvent.change(field, { target: { value: '73 kg and 15 %' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(await screen.findByText('Add body composition data?')).toBeTruthy();
    expect(fetch).not.toHaveBeenCalledWith(
      '/api/norm-agent/messages',
      expect.anything(),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Continue without it' }),
    );
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        '/api/norm-agent/messages',
        expect.anything(),
      ),
    );
    db.close();
  });
});

describe('ProfileScreen in an open app (OCT-1523)', () => {
  it('what another person changed does not reset what is being typed', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    let people: Person[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      if (!url.startsWith('/api/sync')) throw new TypeError('no server');
      const since = Number(url.split('=')[1]);
      return Response.json({
        rev: since + 1,
        more: false,
        meals: [],
        deletedMealClientIds: [],
        people,
        offers: [],
        ...(since === 0 && { profile: PROFILE }),
      });
    });
    render(
      <I18nProvider>
        <ToastProvider>
          <SessionContext
            value={{
              user: USER,
              refresh: async () => {},
              signedIn: async () => {},
              logout: async () => {},
            }}
          >
            <DataProvider user={USER}>
              <ProfileScreen />
            </DataProvider>
          </SessionContext>
        </ToastProvider>
      </I18nProvider>,
    );
    const height = await screen.findByDisplayValue('180');
    fireEvent.change(height, { target: { value: '175' } });
    people = [
      {
        id: 1,
        name: 'Sasha',
        shares: { dishes: true },
        sharesWithMe: { dishes: true },
        lastSharedAt: null,
      },
    ];
    const db = await openUserDb(USER.id);
    await act(() => pull(db));
    expect(await db.get('kv', 'people')).toEqual(people);
    db.close();
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(height.isConnected).toBe(true);
    expect((height as HTMLInputElement).value).toBe('175');
  });
});

describe('ProfileScreen, «Switch» on «Goal reached» (ADR-0057 §5)', () => {
  it('saves like the check-in: its toast, Undo brings the profile back', async () => {
    const today = localToday();
    const puts: ProfileRequest[] = [];
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === '/api/profile' && init?.method === 'PUT') {
          const body = JSON.parse(init.body as string) as ProfileRequest;
          puts.push(body);
          return Response.json({ ...body, rev: 4 + puts.length });
        }
        throw new TypeError('no server in this test');
      }),
    );
    const losing: ProfileResponse = {
      ...PROFILE,
      profile: {
        ...PROFILE.profile!,
        weightKg: 85,
        goal: 'lose',
        targetWeightKg: 86,
      },
    };
    const db = await openUserDb(USER.id);
    await db.put('kv', losing, 'profile');
    await db.put('kv', 3, 'rev');
    await db.put('kv', { locale: 'en' } as never, 'settings');
    // The trend ≈ 85.1 kg: 86 kg is reached.
    for (let i = 1; i <= 30; i++)
      await db.put('weighings', {
        date: addDays(today, -i),
        weightKg: 85 + i * 0.005,
      });
    db.close();
    render(
      <I18nProvider>
        <ToastProvider>
          <SessionContext
            value={{
              user: USER,
              refresh: async () => {},
              signedIn: async () => {},
              logout: async () => {},
            }}
          >
            <DataProvider user={USER}>
              <ProfileScreen />
            </DataProvider>
          </SessionContext>
        </ToastProvider>
      </I18nProvider>,
    );

    await screen.findByText('You’ve reached 86 kg');
    const switchBtn = () => screen.findByRole('button', { name: 'Switch' });
    await waitFor(async () =>
      expect(((await switchBtn()) as HTMLButtonElement).disabled).toBe(false),
    );
    fireEvent.click(await switchBtn());
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]).toEqual({
      profile: {
        ...losing.profile,
        goal: 'maintain',
        targetWeightKg: null,
        deadline: null,
      },
      manual: null,
    });
    await screen.findByText(/Switched to maintenance · target [\d,]+ kcal/);

    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(puts).toHaveLength(2));
    expect(puts[1]).toEqual({ profile: losing.profile, manual: null });
    await screen.findByText('You’ve reached 86 kg');
  });
});

describe('Water goal in the profile (OCT-147 4.1–4.2)', () => {
  const today = localToday();
  const AI_READY = {
    recognition: 'ready',
    interview: 'ready',
    providerName: 'x',
    baseUrlHost: null,
    refineLimit: null,
    userKeysDisabledNotice: false,
    serverAdminOnly: false,
  };
  const DISCLAIMER = /EFSA reference for adults/;

  async function open(
    goals: WaterGoal[],
    { online = true, sex = 'male' as 'male' | 'female' } = {},
  ) {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) =>
        url === '/api/ai/status'
          ? Response.json(AI_READY)
          : url === '/api/water/goal' && init?.method === 'PUT'
            ? new Response(null, { status: 204 })
            : Promise.reject(new TypeError('no server in this test')),
      ),
    );
    const db = await openUserDb(USER.id);
    await db.put(
      'kv',
      { ...PROFILE, profile: { ...PROFILE.profile!, sex } },
      'profile',
    );
    await db.put('kv', 3, 'rev');
    await db.put(
      'kv',
      { locale: 'en', waterEnabled: true } as never,
      'settings',
    );
    for (const g of goals) await db.put('waterGoals', g);
    db.close();
    render(
      <I18nProvider>
        <ToastProvider>
          <SessionContext
            value={{
              user: USER,
              refresh: async () => {},
              signedIn: async () => {},
              logout: async () => {},
            }}
          >
            <DataProvider user={USER}>
              <ProfileScreen />
            </DataProvider>
          </SessionContext>
        </ToastProvider>
      </I18nProvider>,
    );
    return screen.findByRole('button', { name: /^Water goal/ });
  }
  const putBodies = () =>
    vi
      .mocked(fetch)
      .mock.calls.filter(([url]) => url === '/api/water/goal')
      .map(([, init]) => JSON.parse(String(init?.body)));

  it('shows the reference by sex with the disclaimer', async () => {
    const row = await open([], { sex: 'female' });
    expect(row.textContent).toContain('1,600');
    expect(row.textContent).toContain('reference');
    expect(screen.getByText(DISCLAIMER)).toBeTruthy();
  });

  it('a reset today after a manual goal is the reference again', async () => {
    const row = await open([
      { fromDate: addDays(today, -3), goalMl: 2500 },
      { fromDate: today, goalMl: null },
    ]);
    expect(row.textContent).toContain('2,000');
    expect(row.textContent).toContain('reference');
    expect(screen.getByText(DISCLAIMER)).toBeTruthy();
  });

  it('resets a manual goal: sends null, then the reference with the disclaimer', async () => {
    const row = await open([{ fromDate: addDays(today, -3), goalMl: 2500 }]);
    expect(row.textContent).toContain('2,500');
    expect(row.textContent).toContain('set by you');
    expect(screen.queryByText(DISCLAIMER)).toBeNull();

    fireEvent.click(row);
    fireEvent.click(
      await screen.findByRole('button', {
        name: /Reset to the reference\u00a0· 2,000/,
      }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /^Water goal/ }).textContent,
      ).toContain('reference'),
    );
    expect(putBodies()).toEqual([{ date: today, goalMl: null }]);
    expect(screen.getByText(DISCLAIMER)).toBeTruthy();
  });

  it('a new goal starts today; past days keep theirs from the history', async () => {
    const row = await open([{ fromDate: addDays(today, -3), goalMl: 2500 }]);
    fireEvent.click(row);
    const field = await screen.findByLabelText('Daily water');
    fireEvent.change(field, { target: { value: '3000' } });
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Water goal' })).getByRole(
        'button',
        { name: 'Save' },
      ),
    );
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /^Water goal/ }).textContent,
      ).toContain('3,000'),
    );
    expect(putBodies()).toEqual([{ date: today, goalMl: 3000 }]);
    const db = await openUserDb(USER.id);
    const goals = await db.getAll('waterGoals');
    db.close();
    expect(waterGoalOn(goals, addDays(today, -1), 'male')).toBe(2500);
    expect(waterGoalOn(goals, today, 'male')).toBe(3000);
  });

  it('offline the goal cannot change, with a note why', async () => {
    const row = await open([], { online: false });
    expect(row.matches(':disabled')).toBe(true);
    expect(
      screen.getByText('You can change the goal once you are back online.'),
    ).toBeTruthy();
  });
});

describe('ProfileScreen supplements block (OCT-144 5.3)', () => {
  async function open(
    supplementsEnabled: boolean,
    seed?: (db: Awaited<ReturnType<typeof openUserDb>>) => Promise<unknown>,
  ) {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('offline'))),
    );
    const db = await openUserDb(USER.id);
    await db.put('kv', PROFILE, 'profile');
    await db.put('kv', 3, 'rev');
    await db.put(
      'kv',
      { locale: 'en', supplementsEnabled } as never,
      'settings',
    );
    for (const s of [
      supp(1, 'Vitamin D3'),
      supp(2, 'Omega-3'),
      supp(3, 'Zinc', { stoppedOn: '2026-11-20' }),
      supp(4, 'Magnesium'),
      supp(5, 'Iron'),
    ])
      await db.put('supplements', s);
    await seed?.(db);
    db.close();
    render(
      <I18nProvider>
        <ToastProvider>
          <SessionContext
            value={{
              user: USER,
              refresh: async () => {},
              signedIn: async () => {},
              logout: async () => {},
            }}
          >
            <DataProvider user={USER}>
              <ProfileScreen />
            </DataProvider>
          </SessionContext>
        </ToastProvider>
      </I18nProvider>,
    );
    await screen.findByText('Kitchen');
  }

  it('shows the active count and the first names', async () => {
    await open(true);
    const row = (await screen.findByText('My list')).closest('a')!;
    expect(row.getAttribute('href')).toBe('/supplements?from=profile');
    expect(row.textContent).toContain('Vitamin D3, Omega-3, Magnesium');
    expect(row.textContent).not.toContain('Zinc');
    expect(row.querySelector('.list-row__value')?.textContent).toBe('4');
  });

  it('the «Kitchen» row counts recipes and what is at home (OCT-830)', async () => {
    await open(true, async (db) => {
      for (const r of [PILAF, SALAD]) await db.put('recipes', r);
      for (const i of FRIDGE) await db.put('fridgeItems', i);
    });
    const row = screen.getByText('Kitchen').closest('a')!;
    await vi.waitFor(() =>
      expect(row.textContent).toContain('2 recipes\u00a0· 9 items'),
    );
  });

  it('is hidden with the module off', async () => {
    await open(false);
    expect(screen.queryByText('My list')).toBeNull();
  });
});
