import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { AccountSettings, MeResponse } from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { OauthConsentScreen } from './OauthConsentScreen';

const user = {
  id: 7,
  email: 'anna@example.com',
  role: 'user',
  locale: 'en',
  methods: ['password'],
} as MeResponse;
const QUERY = new URLSearchParams({
  client_id: 'abc',
  redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
  response_type: 'code',
  code_challenge: 'c'.repeat(43),
  code_challenge_method: 'S256',
  state: 'xyz',
}).toString();

type Call = { url: string; method: string; body?: Record<string, unknown> };

/** The server's answers; `client` is the /api/oauth/client status. */
function serve({ client = 200, patch = 200 } = {}) {
  const calls: Call[] = [];
  const server: Partial<AccountSettings> = { mcpEnabled: false };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, method, body });
      if (url.startsWith('/api/oauth/client'))
        return client === 200
          ? Response.json({ clientName: 'Claude' })
          : Response.json(
              {
                error: {
                  code:
                    client === 403
                      ? 'integrations_disabled'
                      : 'validation_failed',
                  message: '',
                },
              },
              { status: client },
            );
      if (url === '/api/oauth/consent') {
        const back = new URL(body.redirect_uri);
        if (body.approve) back.searchParams.set('code', 'the-code');
        else back.searchParams.set('error', 'access_denied');
        back.searchParams.set('state', body.state);
        return Response.json({ redirect: back.toString() });
      }
      if (url === '/api/account/settings' && method === 'PATCH') {
        if (patch !== 200)
          return Response.json(
            { error: { code: 'internal', message: '' } },
            { status: patch },
          );
        Object.assign(server, body);
        return Response.json(server);
      }
      if (url === '/api/account/settings') return Response.json(server);
      if (url.startsWith('/api/sync'))
        return Response.json({
          rev: 1,
          more: false,
          meals: [],
          deletedMealClientIds: [],
        });
      return new Promise<Response>(() => {});
    }),
  );
  return calls;
}

async function seed(extra: Partial<AccountSettings>) {
  const db = await openUserDb(user.id);
  await db.put('kv', 1, 'rev');
  await db.put(
    'kv',
    {
      locale: 'en',
      theme: 'system',
      units: 'metric',
      settingsRev: 1,
      photoRetentionDays: 30,
      normDisclaimerHidden: false,
      offEnabled: false,
      offHintAt: null,
      mcpEnabled: true,
      ...extra,
    } satisfies AccountSettings,
    'settings',
  );
  db.close();
}

function show(search = QUERY) {
  const redirect = vi.fn();
  render(
    <I18nProvider>
      <ToastProvider>
        <SessionContext.Provider
          value={{
            user,
            refresh: async () => {},
            signedIn: async () => {},
            logout: async () => {},
          }}
        >
          <DataProvider user={user}>
            <OauthConsentScreen search={search} redirect={redirect} />
          </DataProvider>
        </SessionContext.Provider>
      </ToastProvider>
    </I18nProvider>,
  );
  return redirect;
}

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(async () => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  await clearLocal(user.id);
});

describe('OauthConsentScreen (OCT-1019 §1–2)', () => {
  it('Allow sends the browser back with code and state', async () => {
    const calls = serve();
    await seed({});
    const redirect = show();
    await screen.findByRole('heading', {
      name: 'Let “Claude” use your data?',
    });
    expect(screen.getByText('anna@example.com')).toBeTruthy();
    expect(screen.getByText('claude.ai')).toBeTruthy();
    expect(screen.getByText('Change nothing')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    await waitFor(() => expect(redirect).toHaveBeenCalled());
    const back = new URL(redirect.mock.calls[0]![0] as string);
    expect(back.searchParams.get('code')).toBe('the-code');
    expect(back.searchParams.get('state')).toBe('xyz');
    expect(
      calls.find((c) => c.url === '/api/oauth/consent')?.body,
    ).toMatchObject({ client_id: 'abc', approve: true });
    expect(await screen.findByText('Returning to “Claude”…')).toBeTruthy();
  });

  it('Deny answers access_denied', async () => {
    serve();
    await seed({ mcpWrite: true, mcpDiet: true });
    const redirect = show();
    await screen.findByText('Add and edit');
    expect(screen.getByText('Restrictions and active calories')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Deny' }));
    await waitFor(() => expect(redirect).toHaveBeenCalled());
    const back = new URL(redirect.mock.calls[0]![0] as string);
    expect(back.searchParams.get('error')).toBe('access_denied');
    expect(back.searchParams.get('code')).toBeNull();
  });

  it('turns MCP on first, then allows', async () => {
    const calls = serve();
    await seed({ mcpEnabled: false });
    const redirect = show();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Turn on MCP and allow' }),
    );
    await waitFor(() => expect(redirect).toHaveBeenCalled());
    const patch = calls.findIndex(
      (c) => c.method === 'PATCH' && c.body?.mcpEnabled === true,
    );
    const consent = calls.findIndex((c) => c.url === '/api/oauth/consent');
    expect(patch).toBeGreaterThan(-1);
    expect(consent).toBeGreaterThan(patch);
  });

  it('does not consent when MCP could not be turned on', async () => {
    const calls = serve({ patch: 500 });
    await seed({ mcpEnabled: false });
    const redirect = show();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Turn on MCP and allow' }),
    );
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'PATCH')).toBe(true),
    );
    await screen.findByText(/went wrong|server|try again/i);
    // Still queued: a second Allow tries the switch again instead of consenting.
    fireEvent.click(screen.getByRole('button', { name: /allow/i }));
    const button = screen.getByRole<HTMLButtonElement>('button', {
      name: /allow/i,
    });
    await waitFor(() => expect(button.disabled).toBe(false));
    expect(calls.some((c) => c.url === '/api/oauth/consent')).toBe(false);
    expect(redirect).not.toHaveBeenCalled();
  });

  it('a broken link and the admin’s ban never redirect', async () => {
    serve({ client: 400 });
    await seed({});
    show();
    expect(
      await screen.findByText('This connection link doesn’t work'),
    ).toBeTruthy();
    cleanup();

    serve({ client: 403 });
    show();
    expect(await screen.findByText('Connecting is turned off')).toBeTruthy();
    cleanup();

    serve();
    show('client_id=abc');
    expect(
      await screen.findByText('This connection link doesn’t work'),
    ).toBeTruthy();
  });
});
