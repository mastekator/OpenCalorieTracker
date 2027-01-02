import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { ReactNode } from 'react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import type {
  FridgeItem,
  MeResponse,
  Person,
  ReadyDish,
  Recipe,
} from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { JOIN_CODE_KEY } from './joinCode';
import { FRIDGE, READY_LEFT } from '../kitchen/fixtures';
import { PeopleDemo, PeopleScreen } from './PeopleScreen';
import { InviteReadySheet } from './PeopleSheets';
import { PersonScreen } from './PersonScreen';

const USER = 41;
const CODE = 'K7M4-9QXD';
const person = (
  id: number,
  name: string,
  dishes = true,
  recipes: { mine?: boolean; theirs?: boolean } = {},
  fridge: { mine?: boolean; theirs?: boolean } = {},
): Person => ({
  id,
  name,
  shares: { dishes, recipes: recipes.mine, fridge: fridge.mine },
  sharesWithMe: {
    dishes: true,
    recipes: recipes.theirs,
    fridge: fridge.theirs,
  },
  lastSharedAt: null,
});
const fail = (status: number, code: string) =>
  Response.json({ error: { code } }, { status });

type Call = { url: string; method: string; body?: unknown };
type Answer = (
  call: Call,
) => Response | undefined | Promise<Response | undefined>;
let calls: Call[];
/** The server's list, sent by every sync. */
let people: Person[];

/** `answer` goes first; then an empty list of invitations, the sync and a made invitation. */
function serve(answer: Answer = () => undefined) {
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const call = {
        url,
        method: init?.method ?? 'GET',
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      };
      calls.push(call);
      const own = await answer(call);
      if (own) return own;
      if (url.startsWith('/api/sync'))
        return Response.json({
          rev: Number(url.split('=')[1]) + 1, // every answer may bring something new
          more: false,
          meals: [],
          deletedMealClientIds: [],
          people,
        });
      if (url === '/api/people/invites')
        return call.method === 'POST'
          ? Response.json(
              { id: 1, code: CODE, expiresAt: inHours(24) },
              { status: 201 },
            )
          : Response.json([]);
      if (url === '/api/account/name') return Response.json(call.body);
      return new Promise<Response>(() => {});
    }),
  );
}
const inHours = (h: number) =>
  new Date(Date.now() + h * 3600_000).toISOString();
const sent = (url: string, method = 'POST') =>
  calls.filter((c) => c.url === url && c.method === method);

const me = { id: USER, locale: 'en', name: 'Alex' } as MeResponse;

function Session({
  user,
  children,
}: {
  user: MeResponse;
  children: ReactNode;
}) {
  return (
    <SessionContext
      value={{
        user,
        refresh: async () => {},
        signedIn: async () => {},
        logout: async () => {},
      }}
    >
      {children}
    </SessionContext>
  );
}

async function open(node: ReactNode, user = me) {
  const location = memoryLocation({ path: '/settings/people', record: true });
  render(
    <I18nProvider>
      <ToastProvider>
        <Session user={user}>
          <DataProvider user={user}>
            <Router hook={location.hook}>
              <div data-testid="ready">{node}</div>
            </Router>
          </DataProvider>
        </Session>
      </ToastProvider>
    </I18nProvider>,
  );
  await screen.findByTestId('ready');
  return location;
}

/** Until the first sync the screen is not empty yet: its button is another one. */
async function openEmpty(user = me) {
  await open(<PeopleScreen />, user);
  await screen.findByText('Share food with people you know');
}

const button = (name: string | RegExp) => screen.findByRole('button', { name });
const click = async (name: string | RegExp) =>
  fireEvent.click(await button(name));
async function typeCode(code: string) {
  await click('I have a code');
  fireEvent.change(await screen.findByLabelText('Invitation code'), {
    target: { value: code },
  });
  await click('Continue');
}
const focused = () => document.activeElement?.textContent;
const goOffline = () =>
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

beforeEach(async () => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  people = [];
  serve();
});
afterEach(async () => {
  cleanup();
  await clearLocal(USER);
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('PeopleScreen: inviting', () => {
  it('opens with the add sheet when asked for, once (OCT-1262)', async () => {
    serve();
    history.replaceState({ add: true }, '');
    await openEmpty();
    expect(
      await screen.findByRole('dialog', { name: 'Add a person' }),
    ).toBeTruthy();
    expect(history.state).toBeNull();
  });

  it('makes an invitation: the code, its 24 hours and the lasting connection', async () => {
    await openEmpty();
    await click('Add a person');
    await click(/^Invite/);
    expect(await screen.findByText(CODE)).toBeTruthy();
    expect(
      screen.getByText(/^Valid for 24 hours, until (today|tomorrow), /),
    ).toBeTruthy();
    expect(screen.getByText(/the connection stays until/)).toBeTruthy();
    // The code is not kept anywhere: closing asks first.
    fireEvent.click(await button('Close'));
    expect(
      await screen.findByText('Close? The code and link won’t be shown again.'),
    ).toBeTruthy();
  });

  it('copies a link with the address of the open app and the code after #', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', {
      ...navigator,
      onLine: true,
      share: undefined,
      clipboard: { writeText },
    });
    await openEmpty();
    await click('Add a person');
    await click(/^Invite/);
    await click('Copy link');
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        `${location.origin}/people/join#${CODE}`,
      ),
    );
  });

  it.each([
    [
      'en',
      'Alex',
      '',
      `Alex invites you to connect on OpenCalorieTracker, so you can split dishes and share a fridge.

Open the link and sign in to your account. Or enter this code in the app: ${CODE}

The invitation is for one person and works until January 6 at 2:20 PM.`,
    ],
    [
      'ru',
      '{code} $&',
      '?lang=ru',
      `{code} $& приглашает вас связаться в OpenCalorieTracker. Так можно делить блюда и вести общий холодильник.

Откройте ссылку и войдите в свой аккаунт. Или введите код в приложении: ${CODE}

Приглашение для одного человека, действует до 6 января в 14:20.`,
    ],
  ])(
    'shares a message with the link last (%s)',
    async (lang, name, q, text) => {
      localStorage.setItem(LOCALE_STORAGE_KEY, lang);
      const share = vi.fn<(data: ShareData) => Promise<void>>(async () => {});
      vi.stubGlobal('navigator', { ...navigator, onLine: true, share });
      render(
        <I18nProvider>
          <ToastProvider>
            <InviteReadySheet
              invite={{
                id: 1,
                code: CODE,
                expiresAt: new Date(2027, 0, 6, 14, 20).toISOString(),
              }}
              myName={name}
              onClose={() => {}}
            />
          </ToastProvider>
        </I18nProvider>,
      );
      await click(/^(Share link|Поделиться ссылкой)$/);
      const data = share.mock.calls[0]![0];
      expect(Object.keys(data)).toEqual(['text']);
      expect(data.text!.replace(/[\u00a0\u202f]/g, ' ')).toBe(
        `${text}\n\n${location.origin}/people/join${q}#${CODE}`,
      );
    },
  );

  it('asks for a name first when the account has none', async () => {
    await openEmpty({ ...me, name: null });
    await click('Add a person');
    await click(/^Invite/);
    fireEvent.change(await screen.findByLabelText('Name'), {
      target: { value: '  Sasha ' },
    });
    expect(sent('/api/people/invites')).toEqual([]);
    await click('Continue');
    expect(await screen.findByText(CODE)).toBeTruthy();
    expect(sent('/api/account/name', 'PUT')[0]!.body).toEqual({
      name: 'Sasha',
    });
  });

  it('says that 10 invitations are open already', async () => {
    serve((c) =>
      c.url === '/api/people/invites' && c.method === 'POST'
        ? fail(409, 'invite_limit')
        : undefined,
    );
    await openEmpty();
    await click('Add a person');
    await click(/^Invite/);
    expect((await screen.findByRole('alert')).textContent).toContain(
      'You already have 10 open invitations',
    );
  });

  it('withdraws an open invitation', async () => {
    let open10 = [{ id: 5, expiresAt: inHours(3) }];
    serve((c) => {
      if (c.url === '/api/people/invites') return Response.json(open10);
      if (c.url !== '/api/people/invites/5') return;
      open10 = [];
      return new Response(null, { status: 204 });
    });
    await open(<PeopleScreen />);
    await click(/^Withdraw/);
    expect(await screen.findByText('Invitation withdrawn')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Pending')).toBeNull());
    expect(sent('/api/people/invites/5', 'DELETE')).toHaveLength(1);
    // The list is empty now: the empty screen's own button.
    await waitFor(() => expect(focused()).toBe('Add a person'));
  });

  /** One open invitation, id 5; withdrawing it answers with `answer`. */
  const oneInvite = (answer: () => Response) => {
    let list = [{ id: 5, expiresAt: inHours(3) }];
    serve((c) => {
      if (c.url === '/api/people/invites') return Response.json(list);
      if (c.url !== '/api/people/invites/5') return;
      const res = answer();
      if (res.status !== 500) list = [];
      return res;
    });
  };
  /** By keyboard: the pressed button has the focus. */
  const pressWithdraw = async () => {
    const withdraw = await button(/^Withdraw/);
    withdraw.focus();
    fireEvent.click(withdraw);
    return withdraw;
  };

  it('moves the focus to «Add a person» when people stay in the list', async () => {
    people = [person(3, 'Anna')];
    oneInvite(() => new Response(null, { status: 204 }));
    await open(<PeopleScreen />);
    await screen.findByText('Anna');
    await pressWithdraw();
    await waitFor(() => expect(focused()).toBe('Add a person'));
    expect(screen.getByText('Anna')).toBeTruthy();
  });

  it('used meanwhile: the row goes, the focus stays on «Add a person» as the person appears', async () => {
    oneInvite(() => {
      people = [person(3, 'Anna')];
      return fail(404, 'not_found');
    });
    await open(<PeopleScreen />);
    await pressWithdraw();
    expect(await screen.findByText('Anna')).toBeTruthy();
    expect(screen.queryByText('Pending')).toBeNull();
    await waitFor(() => expect(focused()).toBe('Add a person'));
  });

  it('a failed withdrawal keeps the row and its focus', async () => {
    oneInvite(() => fail(500, 'internal'));
    await open(<PeopleScreen />);
    const withdraw = await pressWithdraw();
    await waitFor(() =>
      expect(sent('/api/people/invites', 'GET').length).toBeGreaterThan(1),
    );
    expect(document.activeElement).toBe(withdraw);
  });
});

describe('PeopleScreen: a code typed by hand', () => {
  const answers =
    (check: () => Response, accept = () => fail(500, 'internal')): Answer =>
    (c) =>
      c.url.endsWith('/check')
        ? check()
        : c.url.endsWith('/accept')
          ? accept()
          : undefined;

  it('shows who invites, connects only on «Connect», and lists the person', async () => {
    serve(
      answers(
        () => Response.json({ name: 'Anna' }),
        () => {
          people = [person(3, 'Anna')];
          return Response.json(people[0], { status: 201 });
        },
      ),
    );
    await openEmpty();
    await typeCode(' k7m4 9qxd ');
    const sheet = await screen.findByRole('dialog', { name: 'Connect?' });
    expect(within(sheet).getByText('Anna')).toBeTruthy();
    // How the user will be seen.
    expect(within(sheet).getByText('Alex')).toBeTruthy();
    expect(sent('/api/people/invites/accept')).toEqual([]);
    await click('Connect');
    expect(
      await screen.findByText('You’re now connected with Anna'),
    ).toBeTruthy();
    const row = await button(/^Anna\s*You share: dishes/);
    await waitFor(() => expect(document.activeElement).toBe(row));
    expect(sent('/api/people/invites/accept')[0]!.body).toEqual({
      code: 'k7m4 9qxd',
    });
  });

  it.each([
    ['link', ''],
    ['message', 'Anna invites you. Or enter this code: AAAA-BBBB '],
  ])('takes the code out of a pasted %s', async (_, before) => {
    serve(answers(() => Response.json({ name: 'Anna' })));
    await openEmpty();
    await typeCode(
      `${before}https://food.example.com/people/join?lang=ru#${CODE}`,
    );
    await screen.findByRole('dialog', { name: 'Connect?' });
    expect(sent('/api/people/invites/check')[0]!.body).toEqual({ code: CODE });
  });

  it.each([
    [
      404,
      'invite_invalid',
      'That code didn’t work. Check it or ask for a new one.',
    ],
    [409, 'invite_own', 'This is your own invitation. Send it to someone else'],
    [409, 'already_linked', 'You are already connected with this person'],
    [429, 'too_many_attempts', 'Too many attempts. Try again later'],
  ])('%i %s: its own text by the field', async (status, code, text) => {
    serve(answers(() => fail(status, code)));
    await openEmpty();
    await typeCode(CODE);
    expect(await screen.findByText(text)).toBeTruthy();
    expect(
      screen.getByLabelText('Invitation code').getAttribute('aria-invalid'),
    ).toBe('true');
  });
});

describe('PeopleScreen: an opened link', () => {
  const link = (check: () => Response | Promise<Response>) => {
    sessionStorage.setItem(JOIN_CODE_KEY, CODE);
    serve((c) => (c.url.endsWith('/check') ? check() : undefined));
  };
  const stored = () => sessionStorage.getItem(JOIN_CODE_KEY);

  it('opens the confirmation; «Not now» forgets the code', async () => {
    link(() => Response.json({ name: 'Anna' }));
    await open(<PeopleScreen />);
    await screen.findByRole('dialog', { name: 'Connect?' });
    expect(stored()).toBe(CODE);
    await click('Not now');
    expect(stored()).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('moves the focus to the new person among the others', async () => {
    people = [person(2, 'Boris')];
    sessionStorage.setItem(JOIN_CODE_KEY, CODE);
    serve((c) => {
      if (c.url.endsWith('/check')) return Response.json({ name: 'Anna' });
      if (!c.url.endsWith('/accept')) return;
      people = [person(3, 'Anna'), person(2, 'Boris')];
      return Response.json(people[0], { status: 201 });
    });
    await open(<PeopleScreen />);
    await click('Connect');
    const row = await button(/^Anna/);
    await waitFor(() => expect(document.activeElement).toBe(row));
  });

  it('asks for a name before the confirmation', async () => {
    link(() => Response.json({ name: 'Anna' }));
    await open(<PeopleScreen />, { ...me, name: null });
    fireEvent.change(await screen.findByLabelText('Name'), {
      target: { value: 'Sasha' },
    });
    await click('Continue');
    const sheet = await screen.findByRole('dialog', { name: 'Connect?' });
    expect(within(sheet).getByText('Sasha')).toBeTruthy();
  });

  it.each([
    [404, 'invite_invalid', 'This link is invalid or has been revoked'],
    [409, 'invite_own', 'This is your own invitation. Send it to someone else'],
    [409, 'already_linked', 'You are already connected with this person'],
  ])('%i %s: says so and forgets the code', async (status, code, text) => {
    link(() => fail(status, code));
    await open(<PeopleScreen />);
    expect(await screen.findByText(text)).toBeTruthy();
    expect(stored()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it.each([
    ['too many attempts', () => fail(429, 'too_many_attempts')],
    ['a network error', () => Promise.reject(new TypeError('Failed'))],
  ])('%s: keeps the code and offers to try again', async (_, answer) => {
    let first = true;
    link(() => {
      if (!first) return Response.json({ name: 'Anna' });
      first = false;
      return answer();
    });
    await open(<PeopleScreen />);
    const again = await button(/Try again|Retry/);
    expect(stored()).toBe(CODE);
    fireEvent.click(again);
    expect(
      await screen.findByRole('dialog', { name: 'Connect?' }),
    ).toBeTruthy();
  });
});

describe('without a network and in the demo', () => {
  it('shows the stored people, sends nothing and says why', async () => {
    const db = await openUserDb(USER);
    await db.put('kv', [person(3, 'Anna')], 'people');
    db.close();
    sessionStorage.setItem(JOIN_CODE_KEY, CODE);
    goOffline();
    serve(() => Promise.reject(new TypeError('offline')));
    await open(<PeopleScreen />);
    expect(await screen.findByText('Anna')).toBeTruthy();
    expect(((await button('Add a person')) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(
      screen.getByText(
        'You can add people and change access once you’re online.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByText('The invitation will open once you’re online.'),
    ).toBeTruthy();
    expect(calls.filter((c) => c.url.includes('people'))).toEqual([]);
  });

  it('PersonScreen: the switches and removing do nothing', async () => {
    const db = await openUserDb(USER);
    await db.put('kv', [person(3, 'Anna')], 'people');
    db.close();
    goOffline();
    serve(() => Promise.reject(new TypeError('offline')));
    await open(<PersonScreen id={3} />);
    for (const one of await screen.findAllByRole('switch'))
      fireEvent.click(one);
    expect(screen.queryByRole('dialog')).toBeNull();
    // The reason is read out with each switch.
    const why = screen.getByText('You can change access once you’re online.');
    for (const one of screen.getAllByRole('switch'))
      expect(one.getAttribute('aria-describedby')).toContain(why.id);
    fireEvent.click(await button('Remove connection'));
    expect(screen.queryByText('Remove connection?')).toBeNull();
    expect(calls.filter((c) => c.url.includes('people'))).toEqual([]);
    const after = await openUserDb(USER);
    expect(await after.count('outbox')).toBe(0);
    after.close();
  });

  it('the demo explains the section and asks the server nothing', async () => {
    await open(<PeopleDemo />);
    expect(
      await screen.findByText(/You can’t add people in the demo/),
    ).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('PersonScreen', () => {
  it('turns my «Dishes» off; theirs is read-only', async () => {
    people = [person(3, 'Anna')];
    serve((c) => {
      if (c.url !== '/api/people/3') return;
      people = [person(3, 'Anna', false)];
      return Response.json(people[0]);
    });
    await open(<PersonScreen id={3} />);
    const own = await screen.findByRole('switch', {
      name: 'What I share: Dishes',
    });
    expect(own.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(own);
    expect(
      await screen.findByText('You don’t offer parts of dishes'),
    ).toBeTruthy();
    expect(sent('/api/people/3', 'PATCH')[0]!.body).toEqual({
      shareDishes: false,
    });
    await waitFor(() => expect(own.getAttribute('aria-checked')).toBe('false'));
    expect(screen.getAllByRole('switch')).toHaveLength(3);
  });

  it('goes back when a refused switch is answered with an error', async () => {
    people = [person(3, 'Anna')];
    serve((c) =>
      c.url === '/api/people/3' ? fail(500, 'internal') : undefined,
    );
    await open(<PersonScreen id={3} />);
    const own = await screen.findByRole('switch', { name: /Dishes/ });
    fireEvent.click(own);
    await waitFor(() => expect(sent('/api/people/3', 'PATCH')).toHaveLength(1));
    await waitFor(() => expect(own.getAttribute('aria-checked')).toBe('true'));
  });

  it('removes after a question and returns to the list', async () => {
    people = [person(3, 'Anna')];
    serve((c) => {
      if (c.url !== '/api/people/3') return;
      people = [];
      return new Response(null, { status: 204 });
    });
    const location = await open(<PersonScreen id={3} />);
    await click('Remove connection');
    expect(sent('/api/people/3', 'DELETE')).toEqual([]);
    await click('Remove');
    expect(await screen.findByText('Connection removed')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Anna')).toBeNull());
    expect(location.history.at(-1)).toBe('/settings/people');
  });

  it('404: the other person was first — the same end', async () => {
    people = [person(3, 'Anna')];
    serve((c) => {
      if (c.url !== '/api/people/3') return;
      people = [];
      return fail(404, 'not_found');
    });
    await open(<PersonScreen id={3} />);
    fireEvent.click(await screen.findByRole('switch', { name: /Dishes/ }));
    expect(await screen.findByText('Connection removed')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Anna')).toBeNull());
  });
});

describe('PersonScreen: recipes (OCT-1277)', () => {
  const mine = () => screen.findByRole('switch', { name: /Recipes$/ });
  const state = async () => (await mine()).getAttribute('aria-checked');
  const PATCH = '/api/people/3';
  /** The server keeps what the screen sends. */
  const live = (first: Person) => {
    people = [first];
    serve((c) => {
      if (c.url === PATCH && c.method === 'PATCH')
        people = [
          person(3, 'Anna', true, {
            mine: (c.body as { shareRecipes: boolean }).shareRecipes,
          }),
        ];
      else if (c.url === `${PATCH}/decline`) people = [person(3, 'Anna')];
      else return;
      return Response.json(people[0]);
    });
  };

  it('opens only by the button in the sheet; «Not now» changes nothing', async () => {
    live(person(3, 'Anna'));
    await open(<PersonScreen id={3} />);
    (await mine()).focus();
    fireEvent.click(await mine());
    expect(
      await screen.findByText('All recipes, future ones too'),
    ).toBeTruthy();
    // Said before the access is on (AC-D.4).
    screen.getByText(
      'Recipe and ingredient names may go to the other person’s AI',
    );
    expect(await state()).toBe('false');
    await click('Not now');
    expect(document.activeElement).toBe(await mine());
    expect(sent(PATCH, 'PATCH')).toEqual([]);

    fireEvent.click(await mine());
    await click('Open recipes');
    expect(await screen.findByText('All open, future ones too')).toBeTruthy();
    await waitFor(async () => expect(await state()).toBe('true'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent(PATCH, 'PATCH').map((c) => c.body)).toEqual([
      { shareRecipes: true, recipeChecks: true },
    ]);
  });

  it('a failure keeps the sheet and says nothing changed', async () => {
    people = [person(3, 'Anna')];
    serve((c) => (c.url === PATCH ? fail(500, 'internal') : undefined));
    await open(<PersonScreen id={3} />);
    fireEvent.click(await mine());
    await click('Open recipes');
    expect(
      await screen.findByText('Couldn’t open access. Nothing changed.'),
    ).toBeTruthy();
    expect(await button('Open recipes')).toBeTruthy();
    expect(await state()).toBe('false');
  });

  it('404 in the sheet: the connection is gone', async () => {
    people = [person(3, 'Anna')];
    serve((c) => {
      if (c.url !== PATCH) return;
      people = [];
      return fail(404, 'not_found');
    });
    const location = await open(<PersonScreen id={3} />);
    fireEvent.click(await mine());
    await click('Open recipes');
    expect(await screen.findByText('Connection removed')).toBeTruthy();
    await waitFor(() =>
      expect(location.history.at(-1)).toBe('/settings/people'),
    );
  });

  it('closes after a question', async () => {
    live(person(3, 'Anna', true, { mine: true }));
    await open(<PersonScreen id={3} />);
    fireEvent.click(await mine());
    expect(await screen.findByText('Close your recipes?')).toBeTruthy();
    await click('Cancel');
    expect(await state()).toBe('true');
    expect(sent(PATCH, 'PATCH')).toEqual([]);
    fireEvent.click(await mine());
    await click('Close');
    await waitFor(async () => expect(await state()).toBe('false'));
    expect(sent(PATCH, 'PATCH')[0]!.body).toEqual({ shareRecipes: false });
  });

  const checks = (recipeChecks: boolean | null | undefined, recipes = true) => {
    const p = person(3, 'Anna', true, { mine: recipes });
    return { ...p, shares: { ...p.shares, recipeChecks } };
  };
  const ROW = /^Dietary restriction checks/;

  it.each([
    [null, true],
    [false, true],
    [true, false],
    [undefined, false],
  ])('the row of the checks: %s', async (value, shown) => {
    people = [checks(value)];
    await open(<PersonScreen id={3} />);
    await screen.findByText('All open, future ones too');
    expect(!!screen.queryByRole('button', { name: ROW })).toBe(shown);
  });

  it('no row while the recipes are closed', async () => {
    people = [checks(null, false)];
    await open(<PersonScreen id={3} />);
    await mine();
    expect(screen.queryByRole('button', { name: ROW })).toBeNull();
  });

  it('allows the checks from the row; the focus goes to «Recipes»', async () => {
    people = [checks(false)];
    serve((c) => {
      if (c.url !== PATCH) return;
      people = [checks(true)];
      return Response.json(people[0]);
    });
    await open(<PersonScreen id={3} />);
    await click(ROW);
    await click('Allow checks');
    expect(await screen.findByText('Recipe checks allowed')).toBeTruthy();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: ROW })).toBeNull(),
    );
    expect(document.activeElement).toBe(await mine());
    expect(sent(PATCH, 'PATCH').map((c) => c.body)).toEqual([
      { recipeChecks: true },
    ]);
  });

  it('says how many recipes are hidden', async () => {
    const db = await openUserDb(USER);
    for (const id of [1, 2, 3])
      await db.put('recipes', {
        id,
        hidden: id < 3,
        updatedAt: '',
      } as Recipe);
    db.close();
    people = [person(3, 'Anna', true, { mine: true })];
    await open(<PersonScreen id={3} />);
    expect(await screen.findByText('All open except hidden: 2')).toBeTruthy();
  });

  it('the recipient sees what is open and opts out; the focus stays on the row', async () => {
    live(person(3, 'Anna', true, { theirs: true }));
    await open(<PersonScreen id={3} />);
    const row = await button(/^Recipes/);
    row.focus();
    fireEvent.click(row);
    expect(
      await screen.findByText('All of their recipes are open to you'),
    ).toBeTruthy();
    await click('Opt out');
    expect(await screen.findByText('Opt out of these recipes?')).toBeTruthy();
    expect(sent(`${PATCH}/decline`)).toEqual([]);
    await click('Cancel');
    expect(document.activeElement).toBe(row);

    fireEvent.click(row);
    await click('Opt out');
    await click('Opt out');
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^Recipes/ })).toBeNull(),
    );
    expect(sent(`${PATCH}/decline`)[0]!.body).toEqual({ kind: 'recipes' });
    expect(focused()).toBe('Recipes');
  });

  it('the recipient offline reads the sheet but cannot opt out', async () => {
    const db = await openUserDb(USER);
    await db.put('kv', [person(3, 'Anna', true, { theirs: true })], 'people');
    db.close();
    goOffline();
    serve(() => Promise.reject(new TypeError('offline')));
    await open(<PersonScreen id={3} />);
    await click(/^Recipes/);
    expect(((await button('Opt out')) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });
});

describe('PersonScreen: fridge (OCT-1362)', () => {
  const PATH = '/api/people/3';
  const mine = () => screen.findByRole('switch', { name: /Fridge$/ });
  const linked = (own?: boolean, theirs?: boolean) =>
    person(3, 'Anna', true, {}, { mine: own, theirs });
  const item = (
    id: number,
    addedBy: FridgeItem['addedBy'],
    qty = 100,
  ): FridgeItem => ({ ...FRIDGE[0]!, id, qty, addedBy, fridgeRev: 1 });
  const dish = (
    id: number,
    addedBy: ReadyDish['addedBy'],
    poolG = 500,
  ): ReadyDish => ({ ...READY_LEFT[0]!.dish, id, poolG, addedBy });

  /** On the device: 3 items and 2 dishes in the own fridge, 2 items and a dish in Anna's. */
  const stock = async () => {
    const db = await openUserDb(USER);
    // The last one ran out and is counted nowhere.
    for (const i of [item(1, 3), item(2, 'me'), item(3, 'me'), item(4, 3, 0)])
      await db.put('fridgeItems', i);
    for (const d of [dish(1, 3), dish(2, 'me'), dish(3, 3, 0)])
      await db.put('readyDishes', d);
    for (const i of [item(11, 'me'), item(12, 3)])
      await db.put('sharedFridge', { ...i, personId: 3 });
    await db.put('sharedReady', { ...dish(11, 'me'), personId: 3 });
    // Eaten up by the user: not a leftover any more.
    await db.put('sharedReady', { ...dish(12, 'me', 200), personId: 3 });
    await db.put('meals', {
      clientId: 'm',
      eatenAt: '2026-12-01T08:00:00.000Z',
      localDate: '2026-12-01',
      items: [{ readyDishId: 12, grams: 200 }],
    } as never);
    await db.put('kv', { 3: { cursor: 5, edits: 0, at: 1 } }, 'fridgeReads');
    db.close();
  };
  /** Until the write, the shared fridge has nothing new to say. */
  const live = (first: Person, answer: Answer = () => undefined) => {
    people = [first];
    serve(async (c) => {
      const own = await answer(c);
      if (own) return own;
      if (c.url.startsWith(`${PATH}/shared`)) return fail(500, 'internal');
      if (c.url === PATH && c.method === 'PATCH')
        people = [linked((c.body as { shareFridge: boolean }).shareFridge)];
      else if (c.url === `${PATH}/decline`) people = [linked()];
      else if (c.url === PATH && c.method === 'DELETE') {
        people = [];
        return new Response(null, { status: 204 });
      } else return;
      return Response.json(people[0]);
    });
  };
  const sheet = (name: string) => screen.findByRole('dialog', { name });
  const sides = (within: HTMLElement) =>
    [...within.querySelectorAll('.people-sides__side')].map((s) =>
      [...s.children].map((c) => c.textContent),
    );
  const WHOLE = 'the whole fridge';
  const OWN = [
    ['You keep', '3 items', '2 cooked dishes', WHOLE],
    ['Anna', '1 item', '1 cooked dish', 'a copy of what they added'],
  ];
  const THEIRS = [
    ['Anna', '2 items', '1 cooked dish', WHOLE],
    ['You get', '1 item', '1 cooked dish', 'a copy of what you added'],
  ];
  const kept = async () => {
    const db = await openUserDb(USER);
    const n =
      (await db.count('sharedFridge')) + (await db.count('sharedReady'));
    const choice = (await db.get('kv', 'fridgeChoice')) as unknown;
    db.close();
    return { n, choice };
  };

  it('shares only by the button, after all four facts (AC-A.3)', async () => {
    live(linked());
    await open(<PersonScreen id={3} />);
    fireEvent.click(await mine());
    for (const fact of [
      'One shared list',
      'Cooked dishes are shared too',
      'Leftovers can hint at how much you ate',
      'The list may go to the other person’s AI',
    ])
      expect(await screen.findByText(fact)).toBeTruthy();
    await click('Not now');
    expect(sent(PATH, 'PATCH')).toEqual([]);
    fireEvent.click(await mine());
    await click('Share the fridge');
    expect(
      await screen.findByText('You run it together, cooked dishes too'),
    ).toBeTruthy();
    expect(sent(PATH, 'PATCH').map((c) => c.body)).toEqual([
      { shareFridge: true },
    ]);
  });

  it('closing says what each keeps, then closes (AC-C.27)', async () => {
    await stock();
    live(linked(true));
    await open(<PersonScreen id={3} />);
    const own = await mine();
    own.focus();
    fireEvent.click(own);
    const ask = await sheet('Stop sharing the fridge?');
    await waitFor(() => expect(sides(ask)).toEqual(OWN));
    await click('Cancel');
    expect(sent(PATH, 'PATCH')).toEqual([]);
    expect(document.activeElement).toBe(own);
    fireEvent.click(own);
    await click('Stop sharing');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(own.getAttribute('aria-checked')).toBe('false'));
    expect(sent(PATH, 'PATCH')[0]!.body).toEqual({ shareFridge: false });
    expect(document.activeElement).toBe(own);
  });

  it('nothing of theirs: says so, without the note about copies', async () => {
    const db = await openUserDb(USER);
    await db.put('fridgeItems', item(2, 'me'));
    db.close();
    live(linked(true));
    await open(<PersonScreen id={3} />);
    fireEvent.click(await mine());
    const ask = await sheet('Stop sharing the fridge?');
    await waitFor(() =>
      expect(sides(ask)[1]).toEqual([
        'Anna',
        'Nothing',
        'nothing of theirs is here',
      ]),
    );
    expect(screen.queryByText(/^Copied items/)).toBeNull();
  });

  it('the recipient sees the warning and leaves: theirs is off the device, «Mine» is open (AC-A.4, C.28)', async () => {
    await stock();
    live(linked(false, true));
    await open(<PersonScreen id={3} />);
    const row = await button(/^Fridge/);
    row.focus();
    fireEvent.click(row);
    expect(
      await screen.findByText('They can hint at how much you ate.', {
        exact: false,
      }),
    ).toBeTruthy();
    screen.getByText('The list may go to the other person’s AI');
    await click('Opt out');
    const ask = await sheet('Leave this fridge?');
    await waitFor(() => expect(sides(ask)).toEqual(THEIRS));
    expect(sent(`${PATH}/decline`)).toEqual([]);
    await click('Leave');
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^Fridge/ })).toBeNull(),
    );
    expect(sent(`${PATH}/decline`)[0]!.body).toEqual({ kind: 'fridge' });
    expect(await kept()).toEqual({ n: 0, choice: 'mine' });
    expect(focused()).toBe('Fridge');
  });

  it('«Go to the fridge» opens that fridge', async () => {
    await stock();
    live(linked(false, true));
    const location = await open(<PersonScreen id={3} />);
    await click(/^Fridge/);
    await click('Go to the fridge');
    await waitFor(() => expect(location.history.at(-1)).toBe('/kitchen'));
    expect((await kept()).choice).toBe(3);
  });

  it('removing the connection: a pair of numbers for each open fridge', async () => {
    await stock();
    live(linked(true, true));
    await open(<PersonScreen id={3} />);
    await click('Remove connection');
    const ask = await sheet('Remove connection?');
    await waitFor(() => expect(sides(ask)).toEqual([...OWN, ...THEIRS]));
    expect(within(ask).getByText('My fridge')).toBeTruthy();
    expect(within(ask).getByText('Fridge: Anna')).toBeTruthy();
    fireEvent.click(
      within(ask).getByRole('button', { name: 'Remove connection' }),
    );
    expect(await screen.findByText('Connection removed')).toBeTruthy();
    expect(sent(PATH, 'DELETE')).toHaveLength(1);
    expect(await kept()).toEqual({ n: 0, choice: 'mine' });
  });

  it.each([
    ['the server refused', () => fail(500, 'internal'), /Nothing changed/],
    [
      'no answer',
      () => Promise.reject(new TypeError('offline')),
      /it’s unclear if access was closed/,
    ],
  ])(
    '%s: the sheet stays with the reason (AC-A.9)',
    async (_, answer, text) => {
      await stock();
      live(linked(true, true), (c) =>
        c.url === PATH && c.method !== 'GET' ? answer() : undefined,
      );
      await open(<PersonScreen id={3} />);
      fireEvent.click(await mine());
      await click('Stop sharing');
      expect((await screen.findByRole('alert')).textContent).toMatch(text);
      expect(await sheet('Stop sharing the fridge?')).toBeTruthy();
      await click('Cancel');
      await click('Remove connection');
      const ask = await sheet('Remove connection?');
      fireEvent.click(
        within(ask).getByRole('button', { name: 'Remove connection' }),
      );
      expect((await screen.findByRole('alert')).textContent).toMatch(text);
      expect((await kept()).n).toBe(4);
    },
  );

  it('offline: the switch does nothing, and leaving is off', async () => {
    await stock();
    const db = await openUserDb(USER);
    await db.put('kv', [linked(true, true)], 'people');
    db.close();
    goOffline();
    serve(() => Promise.reject(new TypeError('offline')));
    await open(<PersonScreen id={3} />);
    const own = await mine();
    fireEvent.click(own);
    expect(own.getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByRole('dialog')).toBeNull();
    await click(/^Fridge/);
    expect(((await button('Opt out')) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });
});
