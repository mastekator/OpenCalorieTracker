import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { ReactNode } from 'react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import type { AdminBlock, AdminUser, Invite, MeResponse } from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { SettingsScreen } from '../settings/SettingsScreen';
import { BlocksScreen } from './BlocksScreen';
import { InvitesScreen } from './InvitesScreen';
import { LinkReadySheet } from './LinkReadySheet';
import { UsersScreen } from './UsersScreen';

const native = vi.hoisted(() => ({ on: false, shareText: vi.fn() }));
vi.mock('../../native/flag', () => ({
  get NATIVE() {
    return native.on;
  },
}));
vi.mock('../../native/share', () => ({ nativeShareText: native.shareText }));

const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();
const invite = (id: number, over: Partial<Invite>): Invite => ({
  id,
  email: `u${id}@example.com`,
  createdAt: now - 50 * DAY,
  expiresAt: now + DAY,
  usedAt: null,
  revokedAt: null,
  status: 'pending',
  ...over,
});
const invites = [
  invite(1, {}),
  // Created 50 days ago but used yesterday: still «Earlier · 30 days».
  invite(2, { status: 'used', usedAt: now - DAY }),
  invite(3, { status: 'expired', expiresAt: now - 40 * DAY }),
];
const admin: MeResponse = {
  id: 1,
  email: 'admin@example.com',
  name: 'Admin',
  role: 'admin',
  locale: 'en',
  theme: 'system',
  units: 'metric',
  normDisclaimerHidden: false,
  passwordFromConfig: false,
  methods: ['passkey'],
  enabledMethods: ['passkey'],
};
const users: AdminUser[] = [
  {
    id: 1,
    email: 'admin@example.com',
    name: 'Admin',
    role: 'admin',
    createdAt: now,
    lastLoginAt: now,
  },
  {
    id: 2,
    email: 'b@example.com',
    name: null,
    role: 'user',
    createdAt: now,
    lastLoginAt: null,
  },
];
const block: AdminBlock = {
  id: 7,
  kind: 'device',
  ip: '10.0.0.5',
  device: 'iPhone · Safari',
  blockedAt: now,
  failCount: 10,
  lastEmail: 'b@example.com',
};

/** GET answers from `get` by path; writes answer `write` (204 by default). */
function serve(
  get: Record<string, unknown>,
  write: () => Response = () => new Response(null, { status: 204 }),
) {
  const fetch = vi.fn(async (url: string, init?: RequestInit) =>
    init?.method && init.method !== 'GET'
      ? write()
      : Response.json(get[url] ?? { error: { code: 'not_found' } }, {
          status: url in get ? 200 : 404,
        }),
  );
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

async function wrap(node: ReactNode, path = '/settings/admin/invites') {
  const location = memoryLocation({ path, record: true });
  render(
    <I18nProvider>
      <ToastProvider>
        <Router hook={location.hook}>
          <div data-testid="ready">{node}</div>
        </Router>
      </ToastProvider>
    </I18nProvider>,
  );
  await screen.findByTestId('ready');
  return location;
}

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

const link = (url: string) => ({
  id: 1,
  url,
  expiresAt: new Date(2027, 0, 6, 14, 20).getTime(),
});

describe('the message of «Share» (OCT-1514)', () => {
  const LONG = 'Alexandra '.repeat(8).trim().padEnd(80, 'a');
  const WORD = 'a'.repeat(40);
  const EN = 'January 6 at 2:20 PM';
  const RU = '6 января в 14:20';
  /** What the share menu gets, with plain spaces. */
  async function shared(
    kind: 'invite' | 'recovery',
    name: string | null,
    locale = 'en',
  ) {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    const share = vi.fn<(data: ShareData) => Promise<void>>(async () => {});
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', {
      ...navigator,
      share,
      clipboard: { writeText },
    });
    await wrap(
      <SessionContext
        value={{
          user: { ...admin, name },
          refresh: async () => {},
          signedIn: async () => {},
          logout: async () => {},
        }}
      >
        <LinkReadySheet
          kind={kind}
          link={link('https://x.test/invite#t')}
          body="For b"
          onClose={() => {}}
        />
      </SessionContext>,
    );
    const ru = locale === 'ru';
    fireEvent.click(
      await screen.findByRole('button', { name: ru ? 'Поделиться' : 'Share' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: ru ? 'Скопировать' : 'Copy' }),
    );
    await act(async () => {});
    const url = `https://x.test/invite${ru ? '?lang=ru' : ''}#t`;
    expect(writeText).toHaveBeenCalledWith(url);
    expect(screen.getByText(url)).toBeTruthy();
    const data = share.mock.calls[0]![0];
    expect(Object.keys(data)).toEqual(['text']);
    const text = data.text!.replace(/[\u00a0\u202f]/g, ' ');
    expect(text.match(/https?:/g)).toHaveLength(1);
    expect(text).not.toContain(admin.email);
    expect(text.endsWith(`\n\n${url}`)).toBe(true);
    return text.slice(0, -url.length - 2);
  }

  it.each(['Admin', LONG, WORD, '{when} $& {code}'])(
    'an invitation from %s',
    async (name) => {
      expect(await shared('invite', name)).toBe(
        `${name} invites you to OpenCalorieTracker, a food diary that counts calories.

Open the link and create your account.

The link is just for you. It works once, until ${EN}.`,
      );
    },
  );

  it.each([null, '  '])('an invitation without a name: %j', async (name) => {
    expect(await shared('invite', name)).toBe(
      `You’re invited to OpenCalorieTracker, a food diary that counts calories.

Open the link and create your account.

The link is just for you. It works once, until ${EN}.`,
    );
  });

  it('recovery, with and without a name', async () => {
    const rest = `

Open it and set up a new way to sign in. Your diary and settings stay intact.

Don’t forward this message: anyone with the link can get into your account. It works once, until ${EN}.`;
    expect(await shared('recovery', 'Admin')).toBe(
      `Admin is sending you a link to restore access to OpenCalorieTracker.${rest}`,
    );
    cleanup();
    expect(await shared('recovery', null)).toBe(
      `Here’s a link to restore your access to OpenCalorieTracker.${rest}`,
    );
  });

  it('in Russian', async () => {
    const invite = `

Откройте ссылку и создайте аккаунт.

Ссылка только для вас. Она сработает один раз, до ${RU}.`;
    const recovery = `

Откройте её и задайте новый способ входа. Дневник и настройки сохранятся.

Не пересылайте это сообщение: по ссылке можно войти в ваш аккаунт. Она сработает один раз, до ${RU}.`;
    for (const [kind, name, text] of [
      [
        'invite',
        'Максим',
        `Максим приглашает вас в OpenCalorieTracker, дневник питания с подсчётом калорий.${invite}`,
      ],
      [
        'invite',
        null,
        `Вас приглашают в OpenCalorieTracker, дневник питания с подсчётом калорий.${invite}`,
      ],
      [
        'recovery',
        'Максим',
        `Максим отправляет вам ссылку, чтобы вернуть доступ к OpenCalorieTracker.${recovery}`,
      ],
      [
        'recovery',
        null,
        `Это ссылка, чтобы вернуть доступ к OpenCalorieTracker.${recovery}`,
      ],
    ] as const) {
      expect(await shared(kind, name, 'ru')).toBe(text);
      cleanup();
    }
  });
});

describe('LinkReadySheet in the app (OCT-1501)', () => {
  const show = async () => {
    native.on = true;
    const onClose = vi.fn();
    await wrap(
      <LinkReadySheet
        kind="invite"
        link={link('https://x.test/i#t')}
        body="For b"
        onClose={onClose}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Share' }));
    await act(async () => {});
    expect(native.shareText).toHaveBeenCalledWith({
      text: expect.stringMatching(
        /^You’re invited to .*\n\nhttps:\/\/x\.test\/i#t$/s,
      ),
    });
    return onClose;
  };
  const close = () =>
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]!);
  afterEach(() => {
    native.on = false;
    native.shareText.mockReset();
  });

  it('a sent link closes without a question', async () => {
    native.shareText.mockResolvedValue(true);
    const onClose = await show();
    close();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it.each([
    ['closed', () => Promise.resolve(false)],
    ['failed', () => Promise.reject(new Error('no activity'))],
  ])('a %s menu still asks before closing; «Copy» works', async (_, menu) => {
    native.shareText.mockImplementation(menu);
    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: { writeText: vi.fn(async () => {}) },
    });
    const onClose = await show();
    close();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Cancel' })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    expect(await screen.findByText('Link copied')).toBeTruthy();
    close();
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('LinkReadySheet without navigator.share', () => {
  it('«Copy» is primary; closing asks first until the link is copied', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      share: undefined,
      clipboard: { writeText: vi.fn(async () => {}) },
    });
    const onClose = vi.fn();
    await wrap(
      <LinkReadySheet
        kind="invite"
        link={link('https://x.test/invite#t')}
        body="For b"
        onClose={onClose}
      />,
    );
    const copy = await screen.findByRole('button', { name: 'Copy' });
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    expect(copy.className).toContain('button--primary');

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(
      await screen.findByText('Close? The link won’t be shown again.'),
    ).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Cancel' })[0]!);

    fireEvent.click(copy);
    expect(await screen.findByText('Link copied')).toBeTruthy();
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      'https://x.test/invite#t',
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]!);
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('InvitesScreen', () => {
  it('splits pending, the last 30 days by status change, and hides older', async () => {
    serve({ '/api/admin/invites': invites });
    await wrap(<InvitesScreen />);
    expect(await screen.findByText('Pending')).toBeTruthy();
    expect(screen.getByText('u1@example.com')).toBeTruthy();
    expect(screen.getByText('u2@example.com')).toBeTruthy();
    expect(screen.queryByText('u3@example.com')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(screen.getByText('u3@example.com')).toBeTruthy();
  });

  it('a 409 on revoke toasts and reloads instead of an error screen', async () => {
    const fetch = serve({ '/api/admin/invites': invites }, () =>
      Response.json({ error: { code: 'invite_used' } }, { status: 409 }),
    );
    await wrap(<InvitesScreen />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Revoke u1@example.com' }),
    );
    const dialogRevoke = screen
      .getAllByRole('button', { name: 'Revoke' })
      .at(-1)!;
    fireEvent.click(dialogRevoke);
    expect(
      await screen.findByText('This invitation has already been used'),
    ).toBeTruthy();
    await waitFor(() =>
      expect(
        fetch.mock.calls.filter(([u]) => u === '/api/admin/invites'),
      ).toHaveLength(2),
    );
    expect(screen.getByText('Pending')).toBeTruthy();
  });

  it('an empty email is explained under the field, not sent', async () => {
    const fetch = serve({ '/api/admin/invites': invites });
    await wrap(<InvitesScreen />, '/settings/admin/invites?new');
    const submit = await screen.findByRole('button', { name: 'Create link' });
    expect((submit as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(submit);
    expect(await screen.findByText('Enter an email')).toBeTruthy();
    expect(document.activeElement).toBe(
      screen.getByLabelText('Invitee’s email'),
    );
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(
      false,
    );
  });

  it('empty state', async () => {
    serve({ '/api/admin/invites': [] });
    await wrap(<InvitesScreen />);
    expect(await screen.findByText('No invites yet')).toBeTruthy();
  });
});

describe('UsersScreen', () => {
  it('one’s own row opens nothing; deleting goes through the explicit confirm', async () => {
    const fetch = serve({ '/api/admin/users': users });
    await wrap(<UsersScreen selfId={1} />);
    expect(await screen.findByText('Admin')).toBeTruthy();
    // A named user shows the email too (4.4).
    expect(screen.getByText(/admin@example\.com/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Admin/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /b@example\.com/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete user' }));
    expect(
      screen.getByText(
        'b@example.com’s diary, profile and photos will be deleted. This can’t be undone.',
      ),
    ).toBeTruthy();
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Delete user' }).at(-1)!,
    );
    expect(await screen.findByText('User b@example.com deleted')).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith(
      '/api/admin/users/2',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });
});

describe('BlocksScreen', () => {
  it('unblocks without a confirm and toasts', async () => {
    const fetch = serve({ '/api/admin/blocks': [block] });
    await wrap(<BlocksScreen />);
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Unblock iPhone · Safari, IP 10.0.0.5',
      }),
    );
    expect(await screen.findByText('Unblocked')).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith(
      '/api/admin/blocks/7',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });
});

describe('Settings: blocks badge', () => {
  it('shows the count only when there are blocks', async () => {
    serve({ '/api/admin/blocks': [block, { ...block, id: 8 }] });
    await wrap(
      <DataProvider user={admin}>
        <SettingsScreen user={admin} onLogout={async () => {}} />
      </DataProvider>,
      '/settings',
    );
    const row = await screen.findByRole('button', { name: /Blocks/ });
    await waitFor(() => expect(row.textContent).toBe('Blocks2'));
    cleanup();
    serve({ '/api/admin/blocks': [] });
    await wrap(
      <DataProvider user={admin}>
        <SettingsScreen user={admin} onLogout={async () => {}} />
      </DataProvider>,
      '/settings',
    );
    const again = await screen.findByRole('button', { name: /Blocks/ });
    await new Promise((r) => setTimeout(r, 20));
    expect(again.textContent).toBe('Blocks');
    await clearLocal(admin.id);
  });
});
