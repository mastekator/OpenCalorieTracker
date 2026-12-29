import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { z } from 'zod';
import type { Meal } from '@oct/shared';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { api, ME_PATH, SLOW_TIMEOUT_MS } from '../api/client';
import { openUserDb } from '../data/db';
import {
  clearLocal,
  getLastUser,
  LAST_USER_KEY,
  pendingOf,
  setLastUser,
} from '../data/user';
import { localToday } from '../features/diary/day';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../i18n';
import { forgetToken } from '../native/server';
import { AUTO_RETRY_MS } from './BootState';
import { Routes } from './routes';
import {
  ME_TIMEOUT_MS,
  SessionProvider,
  SIGNED_OUT_KEY,
  useSession,
} from './SessionContext';

// The app's Bearer (ADR-0048 §3): which flows drop it from the secure storage.
vi.mock('../native/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../native/server')>()),
  forgetToken: vi.fn(async () => {}),
}));

const me = {
  id: 1,
  email: 'anna@example.com',
  name: null,
  role: 'user',
  locale: 'en',
  theme: 'system',
  units: 'metric',
  normDisclaimerHidden: false,
  passwordFromConfig: false,
  methods: ['password'],
  enabledMethods: ['password', 'passkey'],
};

const config = {
  version: '0.1.0',
  apiVersion: 1,
  minClientVersion: '0.8.0',
  publicUrl: null,
  authMethods: ['password'],
  registration: 'invite',
  setupError: null,
  setupRequired: false,
};

/** Fields of /api/config a test changes; reset after each test. */
let configPatch: Record<string, unknown> = {};

const emptySync = { rev: 0, more: false, meals: [], deletedMealClientIds: [] };

/**
 * /api/config answers with `config`, /api/auth/me with `session` (null → 401), /api/sync with nothing new, own products with none;
 * every other path answers 401. `offline` makes every request fail like a lost network.
 */
function serve(session: object | null, offline = false) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (offline) throw new TypeError('Failed to fetch');
      if (path === '/api/config')
        return Response.json({ ...config, ...configPatch });
      if (session && path === ME_PATH) return Response.json(session);
      if (session && path.startsWith('/api/sync'))
        return Response.json(emptySync);
      // Streaks write this month's challenges from the app shell (OCT-521).
      if (session && path.startsWith('/api/challenges/'))
        return Response.json({
          month: path.split('/').pop(),
          ...JSON.parse(String(init?.body)),
        });
      if (session && path === '/api/products/mine')
        return Response.json({ products: [] });
      // The edit screen asks for «What should I fix?» (OCT-261).
      if (session && path === '/api/ai/status')
        return Response.json({
          recognition: 'not_configured',
          interview: 'not_configured',
          providerName: null,
          baseUrlHost: null,
          refineLimit: null,
        });
      return Response.json(
        { error: { code: 'unauthenticated' } },
        { status: 401 },
      );
    }),
  );
}

function renderAt(url: string) {
  const [path, search = ''] = url.split('?');
  const location = memoryLocation({ path, searchPath: search, record: true });
  render(
    <I18nProvider>
      <Router hook={location.hook} searchHook={location.searchHook}>
        <SessionProvider>
          <Routes />
        </SessionProvider>
      </Router>
    </I18nProvider>,
  );
  return location;
}

const unauthorizedCall = () =>
  act(() => api('/api/diary', z.unknown()).catch(() => {}));

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(async () => {
  configPatch = {};
  cleanup();
  vi.unstubAllGlobals();
  await clearLocal(me.id);
  await clearLocal(bob.id);
});

const bob = { id: 2, email: 'bob@example.com' };

/** `user` was the last one here and left `count` unsent changes. */
async function queuedFor(user: { id: number; email: string }, count: number) {
  setLastUser(user);
  const db = await openUserDb(user.id);
  for (let i = 0; i < count; i++)
    await db.add('outbox', {
      kind: 'deleteMeal',
      clientId: `c${i}`,
      id: i,
    } as never);
  db.close();
}

/** An award and a month of challenges, queued by the app itself. */
async function queueService(userId: number) {
  const db = await openUserDb(userId);
  await db.add('outbox', {
    kind: 'putAwards',
    clientId: 'awards',
    body: [{ key: 'days_1', earnedOn: '2026-11-05', seen: true }],
  });
  await db.add('outbox', {
    kind: 'putChallengeMonth',
    clientId: 'challenges:2026-11',
    month: '2026-11',
    body: { keys: ['days_20'], done: {}, closed: false },
  });
  db.close();
}

const dbNames = async () => (await indexedDB.databases()).map((d) => d.name);

describe('another account on this device (3.8)', () => {
  it('asks first and keeps the previous user’s base until then', async () => {
    await queuedFor(bob, 2);
    serve(me);
    renderAt('/login');
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Sign in with another account?',
    });
    expect(dialog.textContent).toContain(
      "2 entries from bob@example.com haven't been sent yet.",
    );
    expect(getLastUser()).toEqual(bob);
    expect(await dbNames()).not.toContain(`oct-${me.id}`);
    expect(await pendingOf(bob.id)).toBe(2);
  });

  it('«Sign in» removes the previous user’s base and opens the app', async () => {
    await queuedFor(bob, 1);
    serve(me);
    renderAt('/login?next=%2Fweek');
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Week' })).toBeTruthy();
    expect(await dbNames()).not.toContain(`oct-${bob.id}`);
    expect(getLastUser()).toEqual({ id: me.id, email: me.email });
  });

  it('«Cancel» signs out and keeps the previous user’s base', async () => {
    await queuedFor(bob, 1);
    serve(me);
    renderAt('/login');
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await vi.waitFor(() =>
      expect(fetch).toHaveBeenCalledWith('/api/auth/logout', expect.anything()),
    );
    expect(
      await screen.findByRole('heading', { name: 'Sign in' }),
    ).toBeTruthy();
    await vi.waitFor(() =>
      expect(screen.queryByRole('alertdialog')).toBeNull(),
    );
    expect(getLastUser()).toEqual(bob);
    expect(await pendingOf(bob.id)).toBe(1);
  });

  it('removes the previous user’s base without asking when nothing is queued', async () => {
    await queuedFor(bob, 0);
    serve(me);
    renderAt('/week');
    await screen.findByRole('heading', { name: 'Week' });
    await vi.waitFor(() =>
      expect(screen.queryByRole('alertdialog')).toBeNull(),
    );
    expect(await dbNames()).not.toContain(`oct-${bob.id}`);
  });
});

describe('awards and challenges in the queue of the previous user (OCT-1250)', () => {
  it('alone: the switch does not ask', async () => {
    await queuedFor(bob, 0);
    await queueService(bob.id);
    serve(me);
    renderAt('/week');
    await screen.findByRole('heading', { name: 'Week' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await vi.waitFor(async () =>
      expect(await dbNames()).not.toContain(`oct-${bob.id}`),
    );
  });

  it('with a meal: the warning counts the meal only', async () => {
    await queuedFor(bob, 1);
    await queueService(bob.id);
    serve(me);
    renderAt('/login');
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('1 entry from bob@example.com');
  });
});

describe('the cookie is another user’s (ADR-0076)', () => {
  const meal = {
    kind: 'createMeal',
    clientId: '00000000-0000-4000-8000-00000000000a',
    body: { items: [] },
  } as never;
  let cookie: { id: number };
  /** Requests the server let through, as `METHOD path`. */
  let accepted: string[];

  /** The server compares `X-User-Id` with the user of the cookie. */
  function serveCookie(user: typeof me) {
    cookie = user;
    accepted = [];
    const answers = new Map(
      [me, { ...me, ...bob }].map((u) => {
        serve(u);
        return [u.id, globalThis.fetch];
      }),
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, init?: RequestInit) => {
        const owner = new Headers(init?.headers).get('X-User-Id');
        if (owner !== null && owner !== String(cookie.id))
          return Response.json(
            { error: { code: 'account_changed' } },
            { status: 409 },
          );
        accepted.push(`${init?.method ?? 'GET'} ${path}`);
        return answers.get(cookie.id)!(path, init);
      }),
    );
  }

  /** Bob's copy on this device, open on Week once and closed. */
  async function bobWasHere() {
    serveCookie({ ...me, ...bob });
    renderAt('/week');
    await screen.findByRole('heading', { name: 'Week' });
  }
  async function queueMeal() {
    const db = await openUserDb(bob.id);
    await db.add('outbox', meal);
    db.close();
  }
  const dialog = () =>
    screen.findByRole('alertdialog', { name: 'Sign in with another account?' });

  it('a new start sends nothing of the last user’s and asks; so does a reload over the dialog', async () => {
    await bobWasHere();
    cleanup();
    await queueMeal();
    for (let i = 0; i < 2; i++) {
      serveCookie(me);
      renderAt('/week');
      await dialog();
      expect(accepted.filter((r) => !/config|auth\/me/.test(r))).toEqual([]);
      cleanup();
    }
    const db = await openUserDb(bob.id);
    const ops = await db.getAll('outbox');
    db.close();
    expect(ops.find((o) => o.kind === 'createMeal')).toBeTruthy();
    expect(ops.some((o) => o.error)).toBe(false);
    expect(getLastUser()).toEqual(bob);
  });

  it('a sign-in in the next tab: the next request brings up the dialog', async () => {
    await bobWasHere();
    await queueMeal();
    cookie = me;
    accepted = [];
    act(() => void window.dispatchEvent(new Event('online')));
    await dialog();
    expect(accepted.filter((r) => !r.includes('/auth/me'))).toEqual([]);
    const db = await openUserDb(bob.id);
    const ops = await db.getAll('outbox');
    db.close();
    // The streaks may have queued this month's challenges as well.
    expect(ops.find((o) => o.kind === 'createMeal')).toBeTruthy();
    expect(ops.some((o) => o.error)).toBe(false);
  });

  it('the next tab has made the switch already: this one follows without asking', async () => {
    await bobWasHere();
    await queueMeal();
    cookie = me;
    await clearLocal(bob.id);
    setLastUser(me);
    act(
      () =>
        void window.dispatchEvent(
          new StorageEvent('storage', {
            key: LAST_USER_KEY,
            newValue: localStorage.getItem(LAST_USER_KEY),
          }),
        ),
    );
    await vi.waitFor(async () =>
      expect(await dbNames()).toContain(`oct-${me.id}`),
    );
    expect(await screen.findByRole('heading', { name: 'Week' })).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(getLastUser()).toEqual({ id: me.id, email: me.email });
  });
});

describe('session expired with a queue (3.7)', () => {
  it('names the unsent changes of the last user under the banner', async () => {
    await queuedFor({ id: me.id, email: me.email }, 3);
    serve(null);
    renderAt('/login?next=%2Fweek&expired=1');
    expect(
      await screen.findByText(
        "3 offline entries are saved — we'll send them after you sign in.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText('Your session expired. Please sign in again'),
    ).toBeTruthy();
  });
});

describe('/setup (OCT-267)', () => {
  it('shows the wizard while the installation waits for its admin', async () => {
    configPatch = { setupRequired: true };
    serve(null);
    const location = renderAt('/setup');
    expect(
      await screen.findByRole('heading', {
        name: 'Welcome to OpenCalorie\u200bTracker',
      }),
    ).toBeTruthy();
    expect(location.history?.at(-1)).toBe('/setup');
  });

  it('sends to sign-in once there is an admin', async () => {
    serve(null);
    const location = renderAt('/setup');
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeTruthy();
    expect(location.history?.at(-1)).toBe('/login');
  });

  it('a setup error shows the error screen instead of the wizard', async () => {
    configPatch = { setupRequired: true, setupError: 'public_url_invalid' };
    serve(null);
    renderAt('/setup');
    expect(
      await screen.findByRole('heading', { name: 'Installation isn’t set up' }),
    ).toBeTruthy();
    expect(screen.queryByLabelText('Setup code')).toBeNull();
  });
  it.each(['/login', '/register', '/invite#t', '/recover#t'])(
    'setupRequired: %s goes to the wizard (OCT-286)',
    async (url) => {
      configPatch = { setupRequired: true, registration: 'open' };
      serve(null);
      const location = renderAt(url);
      expect(await screen.findByLabelText('Setup code')).toBeTruthy();
      expect(location.history?.at(-1)).toBe('/setup');
    },
  );
});

describe('AuthGate', () => {
  it.each([null, me])(
    '/native-login shows the sign-in form whatever the session here (ADR-0048 §3)',
    async (session) => {
      serve(session);
      const location = renderAt(`/native-login?challenge=${'c'.repeat(43)}`);
      expect(await screen.findByLabelText('Email')).toBeTruthy();
      // No redirect: neither to the app nor to /login.
      expect(location.history).toHaveLength(1);
    },
  );

  it('/native-login without a challenge shows the broken link', async () => {
    serve(null);
    renderAt('/native-login');
    expect(
      await screen.findByText('This sign-in link doesn’t work'),
    ).toBeTruthy();
    expect(screen.queryByLabelText('Email')).toBeNull();
  });

  it('sends a visitor without a session to sign-in with the path in next', async () => {
    serve(null);
    const location = renderAt('/diary?date=2026-11-14');
    await screen.findByRole('heading', { name: 'Sign in' });
    expect(location.history.at(-1)).toBe(
      '/login?next=%2Fdiary%3Fdate%3D2026-11-14',
    );
  });

  it('shows the app with tabs and the signed-in email', async () => {
    serve(me);
    renderAt('/week');
    expect(await screen.findByRole('heading', { name: 'Week' })).toBeTruthy();
    expect(screen.getByText('anna@example.com')).toBeTruthy();
    for (const link of screen.getAllByRole('link', { name: 'Week' }))
      expect(link.getAttribute('aria-current')).toBe('page');
  });

  it('the weight screen goes back to where it was opened (OCT-189 §3)', async () => {
    const back = async () => {
      await screen.findByRole('heading', { name: 'Weight', level: 1 });
      const link = document.querySelector('.navbar__back')!;
      return [link.getAttribute('href'), link.textContent];
    };
    serve(me);
    renderAt('/weight?from=profile');
    expect(await back()).toEqual(['/profile', 'Profile']);
    cleanup();
    renderAt('/weight');
    expect(await back()).toEqual(['/', 'Today']);
  });

  it('sends the user to sign-in with expired=1 when a request gets 401 mid-session', async () => {
    serve(me);
    const location = renderAt('/profile');
    await screen.findByRole('heading', { name: 'Profile' });
    await queuedFor(me, 1);
    const queued = await pendingOf(me.id);
    await unauthorizedCall();
    expect(location.history.at(-1)).toBe('/login?next=%2Fprofile&expired=1');
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeTruthy();
    // The unsent queue waits for the next sign-in.
    expect(queued).toBeGreaterThan(0);
    expect(await pendingOf(me.id)).toBe(queued);
  });

  it('does not redirect on 401 while already on a sign-in screen', async () => {
    serve(null);
    const location = renderAt('/login');
    await screen.findByRole('heading', { name: 'Sign in' });
    await unauthorizedCall();
    expect(location.history).toEqual(['/login']);
  });

  it('sends a signed-in user from sign-in on to next', async () => {
    serve(me);
    const location = renderAt('/login?next=%2Fweek');
    await screen.findByRole('heading', { name: 'Week' });
    // /week itself opens the current week.
    expect(location.history.at(-1)).toMatch(/^\/week\/\d{4}-W\d{2}$/);
  });

  it('starts offline from the last user’s local copy without checking the session (E-8.10)', async () => {
    serve(me);
    renderAt('/week');
    await screen.findByRole('heading', { name: 'Week' });
    expect(getLastUser()).toEqual({ id: me.id, email: me.email });
    cleanup();

    serve(null, true);
    renderAt('/week');
    expect(await screen.findByRole('heading', { name: 'Week' })).toBeTruthy();
    expect(screen.getByText('anna@example.com')).toBeTruthy();
  });

  it('starts from the local copy when the server behind a proxy is down', async () => {
    serve(me);
    renderAt('/week');
    await screen.findByRole('heading', { name: 'Week' });
    cleanup();

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('Bad Gateway', { status: 502 })),
    );
    renderAt('/week');
    expect(await screen.findByRole('heading', { name: 'Week' })).toBeTruthy();
  });

  it('keeps /meal/new on the new-meal flow, other ids look up the meal', async () => {
    serve(me);
    let location = renderAt('/meal/new');
    // No photo: manual entry on the edit screen, not a meal with clientId «new».
    await screen.findByRole('button', { name: 'Save' });
    expect(location.history.at(-1)).toBe('/meal/new/edit');
    cleanup();

    // Not in the local copy: Today.
    location = renderAt('/meal/abc');
    await vi.waitFor(() => expect(location.history).toEqual(['/']));
  });

  it('opens an imported meal from Today (OCT-1493)', async () => {
    serve(me);
    const served = vi.mocked(fetch).getMockImplementation()!;
    const meal: Meal = {
      id: 1,
      clientId: 'import:3:1',
      kcal: 300,
      proteinG: 10,
      fatG: 10,
      carbsG: 30,
      eatenAt: new Date().toISOString(),
      tzOffsetMin: -new Date().getTimezoneOffset(),
      localDate: localToday(),
      mealType: 'lunch',
      photo: null,
      recalcOffer: false,
      items: [
        {
          name: 'Imported soup',
          grams: 300,
          unit: 'g',
          kcal: 300,
          proteinG: 10,
          fatG: 10,
          carbsG: 30,
          source: 'manual',
          aiProvider: null,
          aiModel: null,
          confidence: null,
          recipeId: null,
          barcode: null,
          illustration: 'soup',
          illustrationManual: false,
        },
      ],
    };
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) =>
        path === '/api/sync?since=0'
          ? Promise.resolve(
              Response.json({ ...emptySync, rev: 1, meals: [meal] }),
            )
          : served(path, init),
      ),
    );
    const location = renderAt('/');
    fireEvent.click(
      await screen.findByRole('button', { name: /Imported soup/ }),
    );
    expect(await screen.findByLabelText('Date and time')).toBeTruthy();
    expect(location.history).toEqual(['/', '/meal/import:3:1']);
  });

  /** /me hangs like on a weak network until its signal aborts; the rest as `serve(session)`. */
  function hangMe(session: object | null) {
    serve(session);
    const served = vi.mocked(fetch).getMockImplementation()!;
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) =>
        path === ME_PATH
          ? new Promise((_, reject) =>
              init?.signal?.addEventListener('abort', () =>
                reject(init.signal!.reason),
              ),
            )
          : served(path, init),
      ),
    );
  }

  const meCalls = () =>
    vi.mocked(fetch).mock.calls.filter(([path]) => path === ME_PATH).length;

  it('opens the local copy at once while /me hangs (OCT-553)', async () => {
    serve(me);
    renderAt('/week');
    await screen.findByRole('heading', { name: 'Week' });
    cleanup();

    hangMe(me);
    renderAt('/week');
    expect(await screen.findByRole('heading', { name: 'Week' })).toBeTruthy();
    expect(meCalls()).toBe(1);
  });

  it('the background /me answering 401 sends to sign-in', async () => {
    serve(me);
    renderAt('/week');
    await screen.findByRole('heading', { name: 'Week' });
    cleanup();

    serve(null);
    renderAt('/week');
    expect(
      await screen.findByRole('heading', { name: 'Sign in' }),
    ).toBeTruthy();
  });

  it('the background /me with another user asks first (AC-2.7)', async () => {
    serve({ ...me, ...bob });
    renderAt('/week');
    await screen.findByRole('heading', { name: 'Week' });
    cleanup();
    await queuedFor(bob, 1);

    serve(me);
    renderAt('/week');
    expect(
      await screen.findByRole('alertdialog', {
        name: 'Sign in with another account?',
      }),
    ).toBeTruthy();
  });

  it('without a local copy a hanging /me ends in 3.4 after the timeout, «Try again» asks again', async () => {
    hangMe(null);
    // Before render: the timeout starts with the first /me.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderAt('/week');
      await act(async () => {});
      expect(screen.queryByRole('heading')).toBeNull();
      await act(() => vi.advanceTimersByTimeAsync(ME_TIMEOUT_MS));
    } finally {
      vi.useRealTimers();
    }
    expect(
      await screen.findByRole('heading', {
        name: 'First sign-in needs a connection',
      }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await vi.waitFor(() => expect(meCalls()).toBe(2));
  });

  describe('a slow server (OCT-1395)', () => {
    const OFFLINE = { name: 'First sign-in needs a connection' };
    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

    /** /me answers after `ms()`; the rest as `serve(session)`. */
    function slowMe(session: () => object | null, ms: () => number) {
      serve(me);
      const served = vi.mocked(fetch).getMockImplementation()!;
      vi.stubGlobal(
        'fetch',
        vi.fn((path: string, init?: RequestInit) => {
          if (path === '/api/auth/login')
            return Promise.resolve(Response.json(me));
          if (path !== ME_PATH) return served(path, init);
          return new Promise((resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(init.signal!.reason),
            );
            setTimeout(() => {
              const body = session();
              resolve(
                body
                  ? Response.json(body)
                  : Response.json(
                      { error: { code: 'unauthenticated' } },
                      { status: 401 },
                    ),
              );
            }, ms());
          });
        }),
      );
    }

    // Not setImmediate: IndexedDB runs on it, and a faked one leaves the base stuck for the next test.
    beforeEach(
      () =>
        void vi.useFakeTimers({
          shouldAdvanceTime: true,
          toFake: ['setTimeout', 'clearTimeout'],
        }),
    );
    afterEach(() => void vi.useRealTimers());

    /** Up to 3.4 after the first /me ran out of its 4 s. */
    async function failFirst() {
      renderAt('/week');
      await vi.waitFor(() => expect(meCalls()).toBe(1));
      await wait(ME_TIMEOUT_MS);
      return screen.findByRole('heading', OFFLINE);
    }

    it('the first /me hangs, the next one answers: goes on by itself', async () => {
      let ms = 1e6;
      slowMe(
        () => me,
        () => ms,
      );
      await failFirst();
      ms = 0;
      await wait(AUTO_RETRY_MS);
      expect(await screen.findByRole('heading', { name: 'Week' })).toBeTruthy();
      expect(meCalls()).toBe(2);
    });

    it('every /me takes 6 s: goes on by itself, the screen and the focus stay meanwhile', async () => {
      slowMe(
        () => me,
        () => 6000,
      );
      const heading = await failFirst();
      const button = screen.getByRole('button', { name: 'Try again' });
      button.focus();
      await wait(AUTO_RETRY_MS);
      expect(meCalls()).toBe(2);
      await wait(5000);
      expect(screen.getByRole('heading', OFFLINE)).toBe(heading);
      expect(document.activeElement).toBe(button);
      await wait(1000);
      expect(await screen.findByRole('heading', { name: 'Week' })).toBeTruthy();
      expect(meCalls()).toBe(2);
    });

    it('a failed retry by timer keeps the screen and starts the next one, one at a time', async () => {
      slowMe(
        () => me,
        () => 1e6,
      );
      const heading = await failFirst();
      const button = screen.getByRole('button', { name: 'Try again' });
      button.focus();
      await wait(AUTO_RETRY_MS);
      await wait(SLOW_TIMEOUT_MS - 1000);
      expect(meCalls()).toBe(2);
      await wait(1000);
      expect(screen.getByRole('heading', OFFLINE)).toBe(heading);
      expect(document.activeElement).toBe(button);
      await wait(AUTO_RETRY_MS);
      expect(meCalls()).toBe(3);
    });

    it('«Try again» during a retry by timer cancels it; its error does not come back', async () => {
      slowMe(
        () => me,
        () => 1e6,
      );
      await failFirst();
      await wait(AUTO_RETRY_MS);
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await wait(0);
      const signals = vi
        .mocked(fetch)
        .mock.calls.filter(([path]) => path === ME_PATH)
        .map(([, init]) => init!.signal!.aborted);
      expect(signals).toEqual([true, true, false]);
      expect(screen.queryByRole('heading', OFFLINE)).toBeNull();
      // The cancelled try would have run out by now; the new one has not.
      await wait(SLOW_TIMEOUT_MS - 1000);
      expect(screen.queryByRole('heading', OFFLINE)).toBeNull();
      expect(meCalls()).toBe(3);
    });

    it('closed: the try on its way is cancelled and no other follows', async () => {
      slowMe(
        () => me,
        () => 1e6,
      );
      await failFirst();
      await wait(AUTO_RETRY_MS);
      cleanup();
      await wait(SLOW_TIMEOUT_MS + AUTO_RETRY_MS);
      expect(meCalls()).toBe(2);
      expect(vi.mocked(fetch).mock.lastCall![1]!.signal!.aborted).toBe(true);
    });

    it('with a local copy /me still gets 4 s and is not repeated', async () => {
      serve(me);
      renderAt('/week');
      await screen.findByRole('heading', { name: 'Week' });
      cleanup();

      slowMe(
        () => me,
        () => 1e6,
      );
      renderAt('/week');
      await screen.findByRole('heading', { name: 'Week' });
      await vi.waitFor(() => expect(meCalls()).toBe(1));
      const signal = vi
        .mocked(fetch)
        .mock.calls.find(([path]) => path === ME_PATH)![1]!.signal!;
      await wait(ME_TIMEOUT_MS);
      expect(signal.aborted).toBe(true);
      await wait(AUTO_RETRY_MS + SLOW_TIMEOUT_MS);
      expect(meCalls()).toBe(1);
      expect(screen.getByRole('heading', { name: 'Week' })).toBeTruthy();
    });

    it('a sign-in through the form waits for a /me of 6 s', async () => {
      let session: object | null = null;
      let ms = 0;
      slowMe(
        () => session,
        () => ms,
      );
      renderAt('/login?next=%2Fweek');
      await screen.findByRole('heading', { name: 'Sign in' });
      session = me;
      ms = 6000;
      fireEvent.change(screen.getByLabelText('Email'), {
        target: { value: me.email },
      });
      fireEvent.change(screen.getByLabelText('Password'), {
        target: { value: 'correct horse' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
      await vi.waitFor(() => expect(meCalls()).toBe(2));
      await wait(6000);
      expect(await screen.findByRole('heading', { name: 'Week' })).toBeTruthy();
    });
  });

  it('shows 3.4 offline when nobody has signed in here, with a retry', async () => {
    serve(null, true);
    renderAt('/week');
    expect(
      await screen.findByRole('heading', {
        name: 'First sign-in needs a connection',
      }),
    ).toBeTruthy();

    serve(me);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Week' })).toBeTruthy();
  });

  it('3.4 updates by itself when the network comes back', async () => {
    serve(null, true);
    renderAt('/login');
    await screen.findByRole('heading', {
      name: 'First sign-in needs a connection',
    });
    serve(null);
    // BootState subscribes to `online` in an effect after the heading commits;
    // repeat the event until the fresh fetch mock sees the retry.
    await vi.waitFor(() => {
      act(() => void window.dispatchEvent(new Event('online')));
      expect(vi.mocked(fetch)).toHaveBeenCalled();
    });
    expect(
      await screen.findByRole('heading', { name: 'Sign in' }),
    ).toBeTruthy();
  });

  it('opens /login offline from the local copy without the config', async () => {
    serve(me);
    renderAt('/week');
    await screen.findByRole('heading', { name: 'Week' });
    cleanup();

    serve(null, true);
    const location = renderAt('/login?next=%2Fdiary');
    expect(await screen.findByRole('heading', { name: 'Diary' })).toBeTruthy();
    expect(location.history.at(-1)).toMatch(/^\/diary\/\d{4}-\d{2}-\d{2}$/);
  });
});

describe('sign-out (4.6) and the offline flag', () => {
  /** /api/auth/logout answers 204 unless offline; `me` until it is called. */
  function serveLogout(offline = () => false) {
    let session = true;
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, init?: RequestInit) => {
        calls.push(`${init?.method ?? 'GET'} ${path}`);
        if (offline()) throw new TypeError('Failed to fetch');
        if (path === '/api/config')
          return Response.json({ ...config, ...configPatch });
        if (path === '/api/auth/logout') {
          session = false;
          return new Response(null, { status: 204 });
        }
        if (session && path === ME_PATH) return Response.json(me);
        if (session && path.startsWith('/api/sync'))
          return Response.json(emptySync);
        return Response.json(
          { error: { code: 'unauthenticated' } },
          { status: 401 },
        );
      }),
    );
    return calls;
  }

  function SignOut() {
    const { logout, signedIn } = useSession();
    return (
      <>
        <button onClick={() => void logout()}>out</button>
        <button onClick={() => void signedIn()}>in</button>
      </>
    );
  }

  function renderSignOut() {
    const location = memoryLocation({ path: '/settings', record: true });
    render(
      <I18nProvider>
        <Router hook={location.hook}>
          <SessionProvider>
            <SignOut />
          </SessionProvider>
        </Router>
      </I18nProvider>,
    );
    return location;
  }

  afterEach(() => localStorage.removeItem(SIGNED_OUT_KEY));

  it('ends the session, deletes the local base and goes to sign-in', async () => {
    vi.mocked(forgetToken).mockClear();
    const calls = serveLogout();
    setLastUser(me);
    (await openUserDb(me.id)).close();
    const location = renderSignOut();
    fireEvent.click(await screen.findByRole('button', { name: 'out' }));
    await vi.waitFor(() => expect(location.history.at(-1)).toBe('/login'));
    expect(calls).toContain('POST /api/auth/logout');
    expect(forgetToken).toHaveBeenCalledOnce();
    expect(await dbNames()).not.toContain(`oct-${me.id}`);
    expect(getLastUser()).toBeNull();
    expect(localStorage.getItem(SIGNED_OUT_KEY)).toBeNull();
  });

  it('from an invite link: deletes the local base and stays on the link (2.5)', async () => {
    const calls = serveLogout();
    setLastUser(me);
    (await openUserDb(me.id)).close();
    const location = renderAt('/invite');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Sign out and continue' }),
    );
    await vi.waitFor(() => expect(getLastUser()).toBeNull());
    expect(calls).toContain('POST /api/auth/logout');
    expect(await dbNames()).not.toContain(`oct-${me.id}`);
    expect(location.history.at(-1)).toBe('/invite');
  });

  it('from an invite link with unsent entries: warns first, «Cancel» keeps them', async () => {
    const calls = serveLogout();
    await queuedFor(me, 1);
    renderAt('/invite');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Sign out and continue' }),
    );
    // The send fails (401 here), so the entry is still unsent.
    await screen.findByRole('alertdialog', { name: 'Sign out?' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(calls).not.toContain('POST /api/auth/logout');
    expect(await pendingOf(me.id)).toBe(1);

    fireEvent.click(
      screen.getByRole('button', { name: 'Sign out and continue' }),
    );
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Sign out and delete entries',
      }),
    );
    await vi.waitFor(() => expect(getLastUser()).toBeNull());
    expect(await dbNames()).not.toContain(`oct-${me.id}`);
  });

  it('from an invite link: awards and challenges are sent, but not warned about (OCT-1250)', async () => {
    const calls = serveLogout();
    await queuedFor(me, 0);
    await queueService(me.id);
    renderAt('/invite');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Sign out and continue' }),
    );
    await vi.waitFor(() => expect(getLastUser()).toBeNull());
    const sent = calls.findIndex((c) => c.startsWith('PUT /api/'));
    expect(sent).toBeGreaterThan(-1);
    expect(sent).toBeLessThan(calls.indexOf('POST /api/auth/logout'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('from an invite link with an entry and an award: warns about 1', async () => {
    serveLogout();
    await queuedFor(me, 1);
    await queueService(me.id);
    renderAt('/invite');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Sign out and continue' }),
    );
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Sign out?',
    });
    expect(dialog.textContent).toContain('1 entry hasn’t been sent');
  });

  it('offline: signs out here and ends the session on the next start', async () => {
    vi.mocked(forgetToken).mockClear();
    let offline = false;
    const calls = serveLogout(() => offline);
    setLastUser(me);
    const location = renderSignOut();
    const out = await screen.findByRole('button', { name: 'out' });
    offline = true;
    fireEvent.click(out);
    await vi.waitFor(() => expect(location.history.at(-1)).toBe('/login'));
    expect(localStorage.getItem(SIGNED_OUT_KEY)).toBe('1');
    expect(await dbNames()).not.toContain(`oct-${me.id}`);
    // The app keeps its Bearer for the deferred sign-out.
    expect(forgetToken).not.toHaveBeenCalled();
    cleanup();

    // Still offline: no local copy opens, the flag stays.
    renderAt('/');
    expect(
      await screen.findByRole('heading', {
        name: 'First sign-in needs a connection',
      }),
    ).toBeTruthy();
    expect(localStorage.getItem(SIGNED_OUT_KEY)).toBe('1');
    cleanup();

    offline = false;
    calls.length = 0;
    renderAt('/');
    await vi.waitFor(() =>
      expect(localStorage.getItem(SIGNED_OUT_KEY)).toBeNull(),
    );
    expect(calls.slice(0, 2)).toEqual([
      'POST /api/auth/logout',
      `GET ${ME_PATH}`,
    ]);
    expect(forgetToken).toHaveBeenCalledOnce();
  });

  it('a sign-in drops the flag, so the new session is not ended', async () => {
    const calls = serveLogout();
    renderSignOut();
    const signIn = await screen.findByRole('button', { name: 'in' });
    localStorage.setItem(SIGNED_OUT_KEY, '1');
    calls.length = 0;
    fireEvent.click(signIn);
    await vi.waitFor(() => expect(calls).toContain(`GET ${ME_PATH}`));
    expect(calls).not.toContain('POST /api/auth/logout');
    expect(localStorage.getItem(SIGNED_OUT_KEY)).toBeNull();
  });

  describe('the server takes the sign-out and stays silent (OCT-1404)', () => {
    const LOGOUT = 'POST /api/auth/logout';
    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

    /** `serveLogout`, but the sign-out hangs until `answer()`, or until the request is aborted. */
    function hangLogout() {
      const calls = serveLogout();
      const served = vi.mocked(fetch).getMockImplementation()!;
      let answer = () => {};
      vi.stubGlobal(
        'fetch',
        vi.fn((path: string, init?: RequestInit) => {
          if (path !== '/api/auth/logout') return served(path, init);
          calls.push(LOGOUT);
          return new Promise((resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(init.signal!.reason),
            );
            answer = () => resolve(new Response(null, { status: 204 }));
          });
        }),
      );
      return { calls, answer: () => answer() };
    }

    beforeEach(() => {
      vi.mocked(forgetToken).mockClear();
      // Not setImmediate: IndexedDB runs on it.
      vi.useFakeTimers({
        shouldAdvanceTime: true,
        toFake: ['setTimeout', 'clearTimeout'],
      });
    });
    afterEach(() => void vi.useRealTimers());

    it('at start: sign-in opens after the timeout, the next start ends the session', async () => {
      const { calls } = hangLogout();
      localStorage.setItem(SIGNED_OUT_KEY, '1');
      renderAt('/login');
      await vi.waitFor(() => expect(calls).toContain(LOGOUT));
      await wait(ME_TIMEOUT_MS - 1000);
      expect(screen.queryByRole('heading')).toBeNull();
      await wait(1000);
      expect(
        await screen.findByRole('heading', { name: 'Sign in' }),
      ).toBeTruthy();
      expect(calls).not.toContain(`GET ${ME_PATH}`);
      expect(localStorage.getItem(SIGNED_OUT_KEY)).toBe('1');
      expect(forgetToken).not.toHaveBeenCalled();
      cleanup();

      const next = serveLogout();
      renderAt('/login');
      await vi.waitFor(() => expect(next).toContain(`GET ${ME_PATH}`));
      expect(next).toContain(LOGOUT);
      expect(localStorage.getItem(SIGNED_OUT_KEY)).toBeNull();
      expect(forgetToken).toHaveBeenCalledOnce();
    });

    it('a sign-in meanwhile: the late answer does not drop the new token', async () => {
      const { calls, answer } = hangLogout();
      // Signed out in the next tab: this one starts a check of its own.
      setLastUser(me);
      renderSignOut();
      const signIn = await screen.findByRole('button', { name: 'in' });
      await vi.waitFor(() => expect(calls).toContain(`GET ${ME_PATH}`));
      await wait(0);
      localStorage.setItem(SIGNED_OUT_KEY, '1');
      act(() =>
        window.dispatchEvent(
          new StorageEvent('storage', { key: LAST_USER_KEY, newValue: '{}' }),
        ),
      );
      await vi.waitFor(() => expect(calls).toContain(LOGOUT));
      calls.length = 0;
      fireEvent.click(signIn);
      await vi.waitFor(() => expect(calls).toContain(`GET ${ME_PATH}`));
      answer();
      await wait(0);
      expect(forgetToken).not.toHaveBeenCalled();
    });

    it('by the button: signs out here after the timeout, as offline', async () => {
      const { calls } = hangLogout();
      setLastUser(me);
      const location = renderSignOut();
      fireEvent.click(await screen.findByRole('button', { name: 'out' }));
      await vi.waitFor(() => expect(calls).toContain(LOGOUT));
      await wait(SLOW_TIMEOUT_MS - 1000);
      expect(location.history.at(-1)).toBe('/settings');
      await wait(1000);
      await vi.waitFor(() => expect(location.history.at(-1)).toBe('/login'));
      expect(localStorage.getItem(SIGNED_OUT_KEY)).toBe('1');
      expect(await dbNames()).not.toContain(`oct-${me.id}`);
      expect(forgetToken).not.toHaveBeenCalled();
    });

    it('«Cancel» of the account switch: the dialog closes after the timeout', async () => {
      const { calls } = hangLogout();
      await queuedFor(bob, 1);
      renderAt('/login');
      await screen.findByRole('alertdialog');
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      await vi.waitFor(() => expect(calls).toContain(LOGOUT));
      await wait(SLOW_TIMEOUT_MS - 1000);
      expect(screen.getByRole('alertdialog')).toBeTruthy();
      await wait(1000);
      await vi.waitFor(() =>
        expect(screen.queryByRole('alertdialog')).toBeNull(),
      );
      expect(await pendingOf(bob.id)).toBe(1);
    });
  });
});
