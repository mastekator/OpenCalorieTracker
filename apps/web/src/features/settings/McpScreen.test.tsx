import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import {
  API_VERSION,
  type AccountSettings,
  type MeResponse,
  type OauthGrant,
} from '@oct/shared';
import { AppScreens } from '../../app/routes';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { IntegrationsScreen } from './IntegrationsScreen';
import { McpScreen, mcpConfig, mcpModules } from './McpScreen';

const user = {
  id: 6,
  role: 'user',
  locale: 'en',
  methods: ['password'],
} as MeResponse;
const PUBLIC_URL = 'https://food.example.com';
const SECRET = 'oct_mcp-secret-shown-once';

type Call = { url: string; method: string; body?: unknown };

/** What /api/integrations and /api/oauth/grants answer; reset before each test. */
let oauth: 'enabled' | 'needs_https' = 'enabled';
let grants: OauthGrant[] = [];

/** /api/tokens and /api/integrations answer; anything else (sync) never settles. */
function serve(blocked = false, configDown = false, tokens = 0) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push({
        url,
        method,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      if (url.endsWith('/api/integrations'))
        return Response.json({
          barcode: { enabled: false, blocked: false },
          export: { lastAt: null, lastFormat: null },
          tokens: { count: tokens, blocked },
          webhooks: { count: 0, enabled: 0, failing: null, blocked },
          mcp: { enabled: true, blocked },
          mcpOauth: oauth,
        });
      if (url === '/api/oauth/grants') return Response.json(grants);
      if (url.startsWith('/api/oauth/grants/') && method === 'DELETE')
        return new Response(null, { status: 204 });
      if (url.endsWith('/api/config') && configDown)
        throw new TypeError('Failed to fetch');
      if (url.endsWith('/api/config'))
        return Response.json({
          version: '1.0.0',
          apiVersion: API_VERSION,
          minClientVersion: '0.8.0',
          publicUrl: PUBLIC_URL,
          authMethods: ['password'],
          registration: 'invite',
          setupError: null,
          setupRequired: false,
        });
      if (url === '/api/tokens' && method === 'POST')
        return Response.json(
          {
            id: 9,
            name: 'Claude Desktop',
            scope: 'read',
            createdAt: '2026-11-26T10:00:00.000Z',
            expiresAt: null,
            lastUsedAt: null,
            token: SECRET,
          },
          { status: 201 },
        );
      return new Promise<Response>(() => {});
    }),
  );
  return calls;
}

async function seed(mcpEnabled: boolean, extra: Partial<AccountSettings> = {}) {
  const db = await openUserDb(user.id);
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
      mcpEnabled,
      ...extra,
    } satisfies AccountSettings,
    'settings',
  );
  db.close();
}

async function wrap(node = <McpScreen publicUrl={`${PUBLIC_URL}/`} />) {
  const view = render(
    <I18nProvider>
      <ToastProvider>
        <DataProvider user={user}>
          <div data-testid="ready">{node}</div>
        </DataProvider>
      </ToastProvider>
    </I18nProvider>,
  );
  await screen.findByTestId('ready');
  return view;
}

const switchOf = () =>
  screen.findByRole<HTMLButtonElement>('switch', { name: 'Access over MCP' });
const snippet = () => screen.getByLabelText('Config snippet').textContent;

beforeEach(async () => {
  oauth = 'enabled';
  grants = [];
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  const db = await openUserDb(user.id);
  await db.put('kv', 1, 'rev');
  db.close();
});
afterEach(async () => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (navigator as { clipboard?: unknown }).clipboard;
  await clearLocal(user.id);
});

describe('mcpConfig', () => {
  it('points both assistants at the address with the token', () => {
    const url = `${PUBLIC_URL}/mcp`;
    expect(JSON.parse(mcpConfig('cursor', url, 'T'))).toEqual({
      mcpServers: {
        oct: { url, headers: { Authorization: 'Bearer T' } },
      },
    });
    expect(JSON.parse(mcpConfig('claude', url, 'T'))).toEqual({
      mcpServers: {
        oct: {
          command: 'npx',
          args: ['mcp-remote', url, '--header', 'Authorization: Bearer T'],
        },
      },
    });
  });
});

describe('mcpModules (OCT-1014)', () => {
  const ALWAYS = ['diary', 'recipes', 'kitchen', 'weight', 'reports', 'foods'];
  const off = {
    waterEnabled: false,
    supplementsEnabled: false,
    microsEnabled: false,
    streaksEnabled: false,
    mcpDiet: false,
  };
  it('lists only what the server shows the assistant', () => {
    expect(mcpModules(off, null, '2026-12-14')).toEqual(ALWAYS);
    expect(
      mcpModules(
        {
          waterEnabled: true,
          supplementsEnabled: true,
          microsEnabled: true,
          streaksEnabled: true,
          mcpDiet: true,
        },
        null,
        '2026-12-14',
      ),
    ).toEqual([
      'diary',
      'recipes',
      'kitchen',
      'water',
      'weight',
      'supplements',
      'micros',
      'streaks',
      'reports',
      'foods',
      'diet',
    ]);
    expect(mcpModules({ ...off, mcpDiet: true }, null, '2026-12-14')).toEqual([
      ...ALWAYS,
      'diet',
    ]);
  });
  it('streaks follow the age default when unset', () => {
    expect(mcpModules({}, '2015-01-01', '2026-12-14')).toEqual(ALWAYS);
    expect(mcpModules({}, '1990-01-01', '2026-12-14')).toContain('streaks');
  });
});

describe('McpScreen (OCT-187 §6)', () => {
  it('the restrictions switch writes mcpDiet without asking (OCT-1014)', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    await seed(true, { mcpDiet: false });
    await wrap();
    expect(await screen.findByText('What the assistant sees')).toBeTruthy();
    expect(screen.queryByText('Fridge and cooked dishes')).toBeTruthy();
    fireEvent.click(
      await screen.findByRole('switch', {
        name: 'Food restrictions and active kcal',
      }),
    );
    const db = await openUserDb(user.id);
    await waitFor(async () =>
      expect(
        ((await db.get('kv', 'settings')) as AccountSettings).mcpDiet,
      ).toBe(true),
    );
    expect((await db.getAll('outbox'))[0]).toMatchObject({
      kind: 'patchSettings',
      body: { mcpDiet: true },
    });
    db.close();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('the switch writes mcpEnabled and queues it', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    await seed(false);
    await wrap();
    expect(screen.queryByText('Address')).toBeNull();
    fireEvent.click(await switchOf());
    const db = await openUserDb(user.id);
    await waitFor(async () =>
      expect(
        ((await db.get('kv', 'settings')) as AccountSettings).mcpEnabled,
      ).toBe(true),
    );
    expect((await db.getAll('outbox'))[0]).toMatchObject({
      kind: 'patchSettings',
      body: { mcpEnabled: true },
    });
    db.close();
    expect(await screen.findByText('Address')).toBeTruthy();
  });

  it('writes: on asks first, off is at once (AC-5.1, AC-5.7)', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    await seed(true);
    await wrap();
    const write = await screen.findByRole<HTMLButtonElement>('switch', {
      name: 'Allow writes',
    });
    expect(await switchOf()).toBeTruthy();
    expect(await screen.findByText('On · read only')).toBeTruthy();
    const settings = async () => {
      const db = await openUserDb(user.id);
      const s = (await db.get('kv', 'settings')) as AccountSettings;
      db.close();
      return s;
    };

    fireEvent.click(write);
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('Let the assistant write?');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect((await settings()).mcpWrite).toBeFalsy();

    fireEvent.click(write);
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    await waitFor(async () => expect((await settings()).mcpWrite).toBe(true));
    expect(await screen.findByText('On · read and write')).toBeTruthy();
    // No tokens yet: nothing old to warn about.
    expect(screen.queryByText(/A token created earlier/)).toBeNull();

    fireEvent.click(write);
    await waitFor(async () => expect((await settings()).mcpWrite).toBe(false));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('with writes on, the new token can write and the old-token hint shows (AC-5.4)', async () => {
    const calls = serve(false, false, 1);
    await seed(true, { mcpWrite: true });
    await wrap();
    await screen.findByText('Address');
    expect(
      await screen.findByText(
        'A token created earlier can only read. Create a new one.',
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByText('Create a token for MCP'));
    await screen.findByText('Read and write · just created');
    expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({
      scope: 'write',
    });
    expect(screen.queryByText(/A token created earlier/)).toBeNull();
  });

  it('the admin’s token ban locks the switch and hides the address', async () => {
    serve(true);
    await seed(true);
    await wrap();
    expect(
      await screen.findByText(/The admin has turned off API/),
    ).toBeTruthy();
    const sw = await switchOf();
    expect(sw.disabled).toBe(true);
    expect(sw.getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByText('Address')).toBeNull();
  });

  it('the token is in the snippet only right after it is created', async () => {
    const calls = serve();
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    await seed(true);
    const view = await wrap();
    await screen.findByText('Address');
    expect(screen.getByText(`${PUBLIC_URL}/mcp`)).toBeTruthy();
    // Claude.ai is the first tab while OAuth works: steps, no config.
    await screen.findByText('Copy the address above.');
    fireEvent.click(screen.getByRole('radio', { name: 'Claude Desktop' }));
    expect(snippet()).toContain(`"${PUBLIC_URL}/mcp"`);
    expect(snippet()).toContain('YOUR_TOKEN');

    fireEvent.click(screen.getByText('Create a token for MCP'));
    await screen.findByText('Read-only · just created');
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      name: 'Claude Desktop',
      scope: 'read',
      expiresInDays: null,
    });
    // Masked on screen, whole in the clipboard.
    expect(snippet()).not.toContain(SECRET);
    expect(snippet()).not.toContain('YOUR_TOKEN');
    fireEvent.click(screen.getByRole('radio', { name: 'Cursor' }));
    expect(snippet()).toContain('"headers"');
    fireEvent.click(screen.getByRole('button', { name: 'Copy config' }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        mcpConfig('cursor', `${PUBLIC_URL}/mcp`, SECRET),
      ),
    );
    await screen.findByRole('button', { name: 'Copied' });
    // Another client, another snippet: the label goes back.
    fireEvent.click(screen.getByRole('radio', { name: 'Claude Desktop' }));
    expect(screen.getByRole('button', { name: 'Copy config' })).toBeTruthy();

    // No clipboard (plain http): the whole config, token included, in a sheet.
    writeText.mockRejectedValueOnce(new Error('denied'));
    fireEvent.click(screen.getByRole('button', { name: 'Copy config' }));
    const full = mcpConfig('claude', `${PUBLIC_URL}/mcp`, SECRET);
    expect(
      await screen.findByText(
        (_, el) => el?.textContent === full && el.tagName === 'PRE',
      ),
    ).toBeTruthy();

    view.unmount();
    await wrap();
    await screen.findByText('Address');
    expect(screen.getByText('Create a token for MCP')).toBeTruthy();
    fireEvent.click(
      await screen.findByRole('radio', { name: 'Claude Desktop' }),
    );
    expect(snippet()).toContain('YOUR_TOKEN');
  });
});

describe('Connected apps (OCT-1019 §3)', () => {
  const grant = (id: number, clientName: string, scope: 'read' | 'write') => ({
    id,
    clientName,
    scope,
    createdAt: '2026-12-12T08:00:00.000Z',
    lastUsedAt: id === 1 ? '2026-12-13T08:00:00.000Z' : null,
  });

  it('lists apps with their effective rights and disconnects one', async () => {
    grants = [grant(1, 'Claude', 'write'), grant(2, 'Old app', 'read')];
    const calls = serve();
    await seed(true, { mcpWrite: true });
    await wrap();
    await screen.findByText('Claude');
    expect(
      screen.getByText(/Connected before writing was on/).closest('li')
        ?.textContent,
    ).toContain('Old app');
    expect(screen.getByText('not used yet')).toBeTruthy();

    fireEvent.click(
      screen.getByRole('button', { name: 'Disconnect “Claude”' }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    await screen.findByText('Disconnected');
    expect(screen.queryByText('Claude')).toBeNull();
    expect(
      calls.some(
        (c) => c.method === 'DELETE' && c.url === '/api/oauth/grants/1',
      ),
    ).toBe(true);
  });

  it('with writes off every app reads only', async () => {
    grants = [grant(1, 'Claude', 'write')];
    serve();
    await seed(true);
    await wrap();
    const row = (await screen.findByText('Claude')).closest('li')!;
    expect(row.textContent).toContain('Read only');
    expect(row.textContent).not.toContain('Connected before');
  });

  it('shows the empty state', async () => {
    serve();
    await seed(true);
    await wrap();
    expect(await screen.findByText('Nobody yet')).toBeTruthy();
  });

  it('explains https instead of the list and keeps Claude Desktop first', async () => {
    oauth = 'needs_https';
    const calls = serve();
    await seed(true);
    await wrap();
    await screen.findByText(/connects over HTTPS only/);
    expect(calls.some((c) => c.url === '/api/oauth/grants')).toBe(false);
    expect(snippet()).toContain('mcp-remote');
    fireEvent.click(screen.getByRole('radio', { name: 'Claude.ai & phone' }));
    expect(screen.getByText(/Needs an https:\/\/ address/)).toBeTruthy();
  });
});

describe('IntegrationsScreen MCP card', () => {
  it('shows on · read only', async () => {
    serve();
    await seed(true);
    await wrap(<IntegrationsScreen />);
    expect(await screen.findByText('MCP for AI assistants')).toBeTruthy();
    expect(await screen.findByText(/· read only/)).toBeTruthy();
  });

  it('shows on · read and write (AC-5.5)', async () => {
    serve();
    await seed(true, { mcpWrite: true });
    await wrap(<IntegrationsScreen />);
    expect(await screen.findByText(/· read and write/)).toBeTruthy();
  });
});

function renderAt(path: string) {
  const location = memoryLocation({ path });
  return wrap(
    <Router hook={location.hook}>
      <SessionContext.Provider
        value={{
          user,
          refresh: async () => {},
          signedIn: async () => {},
          logout: async () => {},
        }}
      >
        <AppScreens />
      </SessionContext.Provider>
    </Router>,
  );
}

describe('Settings route without ConfigProvider (OCT-739)', () => {
  it('shows the Connect a phone card once /api/config answers', async () => {
    serve();
    await seed(true);
    await renderAt('/settings');
    expect(await screen.findByText('Connect a phone')).toBeTruthy();
  });

  it('opens offline without the card', async () => {
    serve(false, true);
    await seed(true);
    await renderAt('/settings');
    await screen.findByText('Integrations');
    expect(screen.queryByText('Connect a phone')).toBeNull();
  });
});

describe('MCP route', () => {
  it('opens with the address from /api/config', async () => {
    serve();
    await seed(true);
    await renderAt('/settings/integrations/mcp');
    await screen.findByText('Address');
    fireEvent.click(
      await screen.findByRole('radio', { name: 'Claude Desktop' }),
    );
    expect(snippet()).toContain(`${PUBLIC_URL}/mcp`);
  });
});
