import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { MeResponse } from '@oct/shared';
import { openUserDb } from '../data/db';
import { clearLocal, getLastUser, pendingOf, setLastUser } from '../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../i18n';
import {
  forgetToken,
  isSignInUnconfirmed,
  markSignInUnconfirmed,
  setServerUrl,
} from '../native/server';
import { SessionProvider, useSession } from './SessionContext';

vi.mock('../native/flag', () => ({ NATIVE: true }));

const me = { id: 1, email: 'anna@example.com' } as MeResponse;

const shown: string[] = [];

function Probe() {
  const { user } = useSession();
  if (user) shown.push(user.email);
  return <p>{user ? user.email : 'signed out'}</p>;
}

function start() {
  render(
    <I18nProvider>
      <SessionProvider>
        <Probe />
      </SessionProvider>
    </I18nProvider>,
  );
}

beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }),
  );
});
afterEach(async () => {
  cleanup();
  shown.length = 0;
  vi.unstubAllGlobals();
  localStorage.clear();
  await clearLocal(me.id);
});

describe('native session start', () => {
  it('without a server address is signed out, not the offline error (OCT-960)', async () => {
    start();
    expect(await screen.findByText('signed out')).toBeTruthy();
    expect(
      screen.queryByRole('heading', {
        name: 'First sign-in needs a connection',
      }),
    ).toBeNull();
  });

  it('with an address and no network opens the local copy', async () => {
    setServerUrl('https://oct.example.com');
    setLastUser(me);
    const db = await openUserDb(me.id);
    await db.put('kv', me, 'me');
    db.close();
    start();
    expect(await screen.findByText(me.email)).toBeTruthy();
  });

  it('with an address, no network and no local copy shows the offline error', async () => {
    setServerUrl('https://oct.example.com');
    start();
    expect(
      await screen.findByRole('heading', {
        name: 'First sign-in needs a connection',
      }),
    ).toBeTruthy();
  });
});

describe('another server (OCT-1075)', () => {
  const bob = {
    id: 1,
    email: 'bob@b.example',
    name: null,
    role: 'user',
    locale: 'en',
    theme: 'system',
    units: 'metric',
    normDisclaimerHidden: false,
    passwordFromConfig: false,
    methods: [],
    enabledMethods: ['password'],
  } satisfies MeResponse;

  /** Anna, id 1 on server A, left one unsent change; the app now points at server B. */
  async function annaOnA() {
    await setServerUrl('https://a.example');
    setLastUser(me);
    const db = await openUserDb(me.id);
    await db.put('kv', me, 'me');
    await db.add('outbox', {
      kind: 'deleteMeal',
      clientId: 'c1',
      id: 7,
    } as never);
    db.close();
    await setServerUrl('https://b.example');
  }

  it('the same id on server B asks first, then starts B from scratch', async () => {
    await annaOnA();
    vi.mocked(fetch).mockImplementation(async () => Response.json(bob));
    start();
    await screen.findByRole('alertdialog', {
      name: 'Sign in with another account?',
    });
    // Neither A's copy opened nor any request but /me went to B before the decision.
    expect(shown).not.toContain(me.email);
    expect(vi.mocked(fetch).mock.calls.map(([url]) => String(url))).toEqual([
      'https://b.example/api/auth/me',
    ]);
    expect(await pendingOf(me.id)).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText(bob.email)).toBeTruthy();
    await waitFor(() =>
      expect(getLastUser()).toMatchObject({
        id: 1,
        server: 'https://b.example',
      }),
    );
    expect(await pendingOf(me.id)).toBe(0);
    const db = await openUserDb(me.id);
    expect(await db.get('kv', 'me')).toBeUndefined();
    db.close();
  });

  it('offline on server B does not open the copy of server A', async () => {
    await annaOnA();
    start();
    expect(
      await screen.findByRole('heading', {
        name: 'First sign-in needs a connection',
      }),
    ).toBeTruthy();
    expect(shown).not.toContain(me.email);
  });

  it('a record saved before the server was kept stays this server’s and gets it', async () => {
    await setServerUrl('https://a.example');
    localStorage.setItem('oct.lastUser', JSON.stringify(me));
    vi.mocked(fetch).mockImplementation(async () =>
      Response.json({ ...bob, email: me.email }),
    );
    start();
    expect(await screen.findByText(me.email)).toBeTruthy();
    await waitFor(() =>
      expect(getLastUser()?.server).toBe('https://a.example'),
    );
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

describe('a sign-in not confirmed yet (ADR-0076 §4)', () => {
  const bob = {
    id: 2,
    email: 'bob@example.com',
    name: null,
    role: 'user',
    locale: 'en',
    theme: 'system',
    units: 'metric',
    normDisclaimerHidden: false,
    passwordFromConfig: false,
    methods: [],
    enabledMethods: ['password'],
  } satisfies MeResponse;

  /** Anna's copy with one unsent change; Bob's token has just been saved. */
  async function bobSignsIn() {
    await setServerUrl('https://oct.example.com');
    setLastUser(me);
    const db = await openUserDb(me.id);
    await db.put('kv', me, 'me');
    await db.add('outbox', {
      kind: 'deleteMeal',
      clientId: 'c1',
      id: 7,
    } as never);
    db.close();
    markSignInUnconfirmed();
  }
  afterEach(() => clearLocal(bob.id));

  it('no network: the last user’s copy stays closed, a retry finds out who it is', async () => {
    await bobSignsIn();
    start();
    await screen.findByRole('heading', {
      name: 'First sign-in needs a connection',
    });
    expect(shown).toEqual([]);
    vi.mocked(fetch).mockImplementation(async () =>
      Response.json({ ...bob, ...me }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(me.email)).toBeTruthy();
    expect(isSignInUnconfirmed()).toBe(false);
  });

  it('closed on the dialog: the next start does not open the last user’s copy; «Sign in» confirms', async () => {
    await bobSignsIn();
    vi.mocked(fetch).mockImplementation(async () => Response.json(bob));
    for (let i = 0; i < 2; i++) {
      cleanup();
      start();
      await screen.findByRole('alertdialog');
      expect(isSignInUnconfirmed()).toBe(true);
    }
    expect(shown).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText(bob.email)).toBeTruthy();
    expect(isSignInUnconfirmed()).toBe(false);
  });

  it('is over once the token is gone', async () => {
    await bobSignsIn();
    await forgetToken();
    expect(isSignInUnconfirmed()).toBe(false);
  });
});
