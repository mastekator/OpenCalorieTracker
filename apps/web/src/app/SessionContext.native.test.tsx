import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { MeResponse } from '@oct/shared';
import { openUserDb } from '../data/db';
import { clearLocal, setLastUser } from '../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../i18n';
import { setServerUrl } from '../native/server';
import { SessionProvider, useSession } from './SessionContext';

vi.mock('../native/flag', () => ({ NATIVE: true }));

const me = { id: 1, email: 'anna@example.com' } as MeResponse;

function Probe() {
  const { user } = useSession();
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
