import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import type { MeResponse, PeopleInvite, Person } from '@oct/shared';
import {
  brokenWords,
  largeText,
  pastBox,
  pastWindow,
} from '../../../.storybook/largeText';
import { tr } from '../../../.storybook/tr';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { ToastProvider } from '../../ui/Toast/Toast';
import { atPath } from '../../ui/navStory';
import { JOIN_CODE_KEY } from './joinCode';
import { PeopleDemo, PeopleScreen } from './PeopleScreen';
import { PersonScreen } from './PersonScreen';

const NAME_80 =
  'Maximiliana Konstantinopolskaya-Rozhdestvenskaya and her sister from the seaside';
const WORD_40 = 'Superlongnamewithoutanyspacesatallforty0';

const person = (id: number, name: string, dishes = true): Person => ({
  id,
  name,
  shares: { dishes },
  sharesWithMe: { dishes: true },
  lastSharedAt: null,
});
const PEOPLE = [person(1, 'Sasha'), person(2, 'Mom', false)];
const LONG = [person(1, NAME_80), person(2, WORD_40), ...PEOPLE.slice(1)];

const at = (hours: number) =>
  new Date(Date.now() + hours * 3600_000).toISOString();
const INVITES: PeopleInvite[] = [{ id: 1, expiresAt: at(23) }];

type Server = {
  people?: Person[];
  invites?: PeopleInvite[];
  offline?: boolean;
  /** An opened link waits; its check answers with this name or error. */
  link?: string;
  check?: { name: string } | { status: number; code: string };
};

/** The sync sends `people`; an invitation is made; a code answers with `check`. */
const serve =
  ({
    people = [],
    invites = [],
    offline = false,
    link,
    check = { name: 'Anna' },
  }: Server) =>
  () => {
    const real = globalThis.fetch;
    if (link) sessionStorage.setItem(JOIN_CODE_KEY, link);
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      if (url.startsWith('/api/sync'))
        return Response.json({
          rev: 1,
          more: false,
          meals: [],
          deletedMealClientIds: [],
          people,
        });
      if (url === '/api/people/invites')
        return init?.method === 'POST'
          ? Response.json(
              { id: 9, code: 'K7M4-9QXD', expiresAt: at(24) },
              { status: 201 },
            )
          : Response.json(invites);
      if (url === '/api/people/invites/check')
        return 'name' in check
          ? Response.json(check)
          : Response.json(
              { error: { code: check.code } },
              { status: check.status },
            );
      if (url === '/api/account/name')
        return new Response(init?.body as string, {
          headers: { 'Content-Type': 'application/json' },
        });
      return new Response(null, { status: 204 });
    };
    if (offline)
      Object.defineProperty(navigator, 'onLine', {
        configurable: true,
        get: () => false,
      });
    return () => {
      globalThis.fetch = real;
      sessionStorage.removeItem(JOIN_CODE_KEY);
      if (offline) delete (navigator as { onLine?: boolean }).onLine;
    };
  };

/** Settings → People (OCT-1221 §5–§7). Theme and language: toolbar. */
const meta = {
  title: 'People/Screens',
  decorators: [
    atPath,
    (Story, { parameters }) => {
      const user = {
        id: 1259,
        role: 'user',
        locale: 'en',
        name: parameters.myName === undefined ? 'Alex' : parameters.myName,
      } as MeResponse;
      return (
        <ToastProvider>
          <SessionContext
            value={{
              user,
              refresh: async () => {},
              signedIn: async () => {},
              logout: async () => {},
            }}
          >
            <DataProvider user={user}>
              <div className="screen__body">
                <Story />
              </div>
            </DataProvider>
          </SessionContext>
        </ToastProvider>
      );
    },
  ],
  parameters: { layout: 'fullscreen' },
  render: () => <PeopleScreen />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
type Play = NonNullable<Story['play']>;
const dark = { globals: { theme: 'dark' } };

/** Sheets are modal <dialog>s: looked up in the whole page. */
const press = async (
  { canvasElement, globals }: Parameters<Play>[0],
  key: Parameters<typeof tr>[1],
) => {
  const page = within(canvasElement.ownerDocument.body);
  const label = tr(globals, key);
  const buttons = await page.findAllByRole('button', {
    name: (name) => name.startsWith(label),
  });
  await userEvent.click(buttons.at(-1)!);
};
const openAdd: Play = (context) => press(context, 'people.add');
const openInvite: Play = async (context) => {
  await openAdd(context);
  await press(context, 'people.invite');
};
/** Nothing past the window, nor out of a card or the sheet. */
const fits: Play = async ({ canvas, canvasElement }) => {
  await canvas.findAllByText(new RegExp(NAME_80));
  const root = canvasElement.ownerDocument.body;
  await expect(pastWindow(root, '*:not(.sr-only)')).toEqual([]);
  await expect(pastBox(root, '.list__rows, .people-head')).toEqual([]);
};

export const Empty: Story = { beforeEach: serve({}) };
export const EmptyDark: Story = { ...Empty, ...dark };

/** An unused invitation can be withdrawn. */
export const List: Story = {
  beforeEach: serve({ people: PEOPLE, invites: INVITES }),
};
export const ListDark: Story = { ...List, ...dark };

/** 320 px with the default text (OCT-1330): «Invitation» stays whole, «Withdraw» goes under it. */
export const Narrow320: Story = {
  ...List,
  globals: { viewport: { value: 'phone320' } },
  play: async ({ canvas, canvasElement, globals }) => {
    const withdraw = await canvas.findByRole('button', {
      name: new RegExp(`^${tr(globals, 'people.withdraw')}`),
    });
    const label = withdraw
      .closest('.list-row')!
      .querySelector('.list-row__label')!;
    await expect(brokenWords(label)).toEqual([]);
    await expect(withdraw.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      label.getBoundingClientRect().bottom,
    );
    await expect(pastBox(canvasElement, '.list__rows')).toEqual([]);
  },
};
export const Narrow320Dark: Story = {
  ...Narrow320,
  globals: { ...Narrow320.globals, theme: 'dark' },
};
export const Narrow320Russian: Story = {
  ...Narrow320,
  globals: { ...Narrow320.globals, locale: 'ru' },
};

/** The stored list stays; nothing can be changed, and the note says why. */
export const Offline: Story = {
  beforeEach: serve({ people: PEOPLE, offline: true }),
};
export const OfflineDark: Story = { ...Offline, ...dark };

/** 80 characters, a 40-character word, 150 % text on the narrowest phone. */
export const LongNames: Story = {
  beforeEach: serve({ people: LONG, invites: INVITES }),
  decorators: [largeText],
  globals: { viewport: { value: 'phone320' } },
  play: fits,
};
export const LongNamesDark: Story = {
  ...LongNames,
  globals: { ...LongNames.globals, theme: 'dark' },
};

export const Demo: Story = { render: () => <PeopleDemo /> };
export const DemoDark: Story = { ...Demo, ...dark };

export const Add: Story = {
  beforeEach: serve({ people: PEOPLE }),
  play: openAdd,
};
export const AddDark: Story = { ...Add, ...dark };

/** One text for a wrong, used and expired code. */
export const WrongCode: Story = {
  beforeEach: serve({
    people: PEOPLE,
    check: { status: 404, code: 'invite_invalid' },
  }),
  play: async (context) => {
    await openAdd(context);
    const page = within(context.canvasElement.ownerDocument.body);
    await userEvent.type(
      await page.findByLabelText(tr(context.globals, 'people.code_label')),
      'K7M4-9QXX{Enter}',
    );
    await expect(
      await page.findByText(tr(context.globals, 'people.code_invalid')),
    ).toBeVisible();
  },
};
export const WrongCodeDark: Story = { ...WrongCode, ...dark };

/** The account has no name: asked before the invitation. */
export const Name: Story = {
  beforeEach: serve({ people: PEOPLE }),
  parameters: { myName: null },
  play: openInvite,
};
export const NameDark: Story = { ...Name, ...dark };

export const InviteReady: Story = {
  beforeEach: serve({ people: PEOPLE }),
  play: openInvite,
};
export const InviteReadyDark: Story = { ...InviteReady, ...dark };

/** A link was opened: who invites and how the user will be seen. */
export const Connect: Story = {
  beforeEach: serve({ people: PEOPLE, link: 'K7M4-9QXD' }),
};
export const ConnectDark: Story = { ...Connect, ...dark };

export const ConnectLongNames: Story = {
  beforeEach: serve({
    people: PEOPLE,
    link: 'K7M4-9QXD',
    check: { name: NAME_80 },
  }),
  decorators: [largeText],
  globals: { viewport: { value: 'phone320' } },
  parameters: { myName: WORD_40 },
  play: async ({ canvasElement }) => {
    const root = canvasElement.ownerDocument.body;
    await within(root).findByText(NAME_80);
    await expect(pastWindow(root, 'dialog *')).toEqual([]);
    await expect(pastBox(root, '.list__rows, .people-head')).toEqual([]);
  },
};

/** The link is of no use: the reason stays above the list. */
export const LinkInvalid: Story = {
  beforeEach: serve({
    people: PEOPLE,
    link: 'K7M4-9QXD',
    check: { status: 404, code: 'invite_invalid' },
  }),
};
export const LinkInvalidDark: Story = { ...LinkInvalid, ...dark };

/** The code is kept: it can be tried again. */
export const LinkTooManyAttempts: Story = {
  beforeEach: serve({
    people: PEOPLE,
    link: 'K7M4-9QXD',
    check: { status: 429, code: 'too_many_attempts' },
  }),
};

export const LinkOffline: Story = {
  beforeEach: serve({ people: PEOPLE, link: 'K7M4-9QXD', offline: true }),
};

export const PersonSharing: Story = {
  beforeEach: serve({ people: PEOPLE }),
  render: () => <PersonScreen id={1} />,
};
export const PersonSharingDark: Story = { ...PersonSharing, ...dark };

/** The two directions are independent. */
export const PersonNotSharing: Story = {
  beforeEach: serve({ people: PEOPLE }),
  render: () => <PersonScreen id={2} />,
};
export const PersonNotSharingDark: Story = { ...PersonNotSharing, ...dark };

export const PersonOffline: Story = {
  beforeEach: serve({ people: PEOPLE, offline: true }),
  render: () => <PersonScreen id={1} />,
};
export const PersonOfflineDark: Story = { ...PersonOffline, ...dark };

export const PersonLongName: Story = {
  beforeEach: serve({ people: LONG }),
  render: () => <PersonScreen id={1} />,
  decorators: [largeText],
  globals: { viewport: { value: 'phone320' } },
  play: fits,
};

export const Remove: Story = {
  ...PersonSharing,
  play: (context) => press(context, 'people.remove'),
};
export const RemoveDark: Story = { ...Remove, ...dark };
