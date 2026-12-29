import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import {
  brokenWords,
  checkUnderText,
  largerText,
  largestText,
  pastBox,
  pastWindow,
} from '../../../.storybook/largeText';
import { tr } from '../../../.storybook/tr';
import type { MeResponse, Webhook } from '@oct/shared';
import { DataProvider } from '../../data/DataContext';
import { atPath } from '../../ui/navStory';
import { ToastProvider } from '../../ui/Toast/Toast';
import { WebhooksScreen } from './WebhooksScreen';

const user = { id: 1, role: 'user', locale: 'en' } as MeResponse;
const hook = (
  id: number,
  name: string,
  url: string,
  more: Partial<Webhook> = {},
): Webhook => ({
  id,
  name,
  url,
  events: ['meal.saved', 'day.closed'],
  dayClosedAt: '23:59',
  emptyBy: null,
  enabled: true,
  disabledReason: null,
  failStreak: 0,
  createdAt: '2026-11-01T10:00:00.000Z',
  ...more,
});
const LIST = [
  hook(1, 'Home Assistant', 'https://ha.home.lan/api/webhook/oct-meals'),
  hook(2, 'ntfy', 'https://ntfy.sh/oct-ksenia', { failStreak: 3 }),
  hook(3, 'n8n', 'http://192.168.1.20:5678/webhook/oct', {
    enabled: false,
    disabledReason: 'failures',
    failStreak: 20,
  }),
];

/** GET /api/webhooks answers `list`; POST makes a webhook; the ban comes from /api/integrations. */
const serve =
  (list: Webhook[], { blocked = false, error = '' } = {}) =>
  () => {
    const real = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/integrations'))
        return Response.json({
          barcode: { enabled: false, blocked },
          export: { lastAt: null, lastFormat: null },
          tokens: { count: 0, blocked: false },
          webhooks: {
            count: list.length,
            enabled: list.filter((w) => w.enabled).length,
            failing: null,
            blocked,
          },
          mcp: { enabled: false, blocked: false },
          mcpOauth: 'enabled',
        });
      if (url.startsWith('/api/webhooks')) {
        if ((init?.method ?? 'GET') === 'GET') return Response.json(list);
        if (init?.method === 'PATCH')
          return Response.json({
            ...list.find((w) => url.endsWith(`/${w.id}`)),
            ...JSON.parse(String(init.body)),
            disabledReason: null,
            failStreak: 0,
          });
        if (error)
          return Response.json({ error: { code: error } }, { status: 400 });
        return Response.json(
          {
            ...hook(
              9,
              'Home Assistant',
              'https://ha.home.lan/api/webhook/oct-meals',
            ),
            secret: 'whsec_story-example-not-a-real-secret',
          },
          { status: 201 },
        );
      }
      return new Response(null, { status: 204 });
    };
    return () => {
      globalThis.fetch = real;
    };
  };

/** Webhooks, OCT-187 5.1–5.4, 5.6–5.7. Theme and language: toolbar; desktop: viewport. */
const meta = {
  title: 'Settings/Webhooks',
  decorators: [
    atPath,
    (Story) => (
      <ToastProvider>
        <DataProvider user={user}>
          <div className="screen__body">
            {/* The app's column, so the desktop stories show its width. */}
            <div className="screen">
              <Story />
            </div>
          </div>
        </DataProvider>
      </ToastProvider>
    ),
  ],
  parameters: { layout: 'fullscreen' },
  render: () => <WebhooksScreen />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const dark = { globals: { theme: 'dark' } };
const desktop = { globals: { viewport: { value: 'desktop' } } };

/** 5.1: no webhooks yet. */
export const Empty: Story = { beforeEach: serve([]) };
export const EmptyDark: Story = { ...Empty, ...dark };

/** 5.1, 5.7: on, failing, off after 20 failures with «Turn on». */
export const List: Story = { beforeEach: serve(LIST) };
export const ListDark: Story = { ...List, ...dark };
export const ListDesktop: Story = { ...List, ...desktop };
export const ListDesktopDark: Story = {
  ...List,
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};

/** Each state's icon is at the first line of its text, which does not reach under the chevron;
    with large text the state takes the room up to the chevron (OCT-1488). */
const checkStates = async (root: HTMLElement) => {
  const states = root.querySelectorAll('.integration-status');
  await expect(states).toHaveLength(
    root.querySelectorAll('.webhooks__url').length,
  );
  for (const state of states) {
    const icon = state.firstElementChild!.getBoundingClientRect();
    const text = document.createRange();
    text.selectNodeContents(state.lastChild!);
    const lines = [...text.getClientRects()];
    const middle = icon.top + icon.height / 2;
    await expect(middle).toBeGreaterThan(lines[0]!.top);
    await expect(middle).toBeLessThan(lines[0]!.bottom);
    await expect(icon.right).toBeLessThanOrEqual(lines[0]!.left);
    const chevron = state
      .closest('.list-row')!
      .querySelector('.list-row__chevron')!
      .getBoundingClientRect();
    await expect(
      Math.max(...lines.map((line) => line.right)),
    ).toBeLessThanOrEqual(chevron.left + 0.5);
    // Whether «Выключено» fits depends on the machine's font, the room it gets does not.
    if (document.documentElement.style.fontSize)
      await expect(state.getBoundingClientRect().right).toBeCloseTo(
        chevron.left,
        0,
      );
  }
};

/** The longest name, 60 characters, with one word of 40. */
const LONG_NAME = `Hall ${'notification'.repeat(3)}hook and the lamp 2`;
const phone = { viewport: { value: 'phone320' } };
/** 320 px: every address wraps inside its row, one long unbroken part too (OCT-1485). «Turn on» goes under
    the text, which takes the whole row; at 390 px and the default text size it stays beside it (OCT-1486). */
export const List320: Story = {
  beforeEach: serve([
    ...LIST,
    hook(
      4,
      LONG_NAME,
      `https://hooks.example.com/${'notification'.repeat(4)}`,
      {
        enabled: false,
      },
    ),
  ]),
  globals: phone,
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByText(/hooks\.example\.com/);
    const urls = [...canvasElement.querySelectorAll('.webhooks__url')];
    await expect(urls).toHaveLength(4);
    // CI runs stories in Chromium only, where automatic hyphens do not push the address out.
    for (const url of urls)
      await expect(getComputedStyle(url).hyphens).toBe('manual');
    await expect(pastBox(canvasElement, '.webhooks__url')).toEqual([]);
    await expect(pastBox(canvasElement, '.list__rows')).toEqual([]);
    await expect(pastWindow(canvasElement, '*:not(.sr-only)')).toEqual([]);
    await checkUnderText(canvasElement, 2);
    await checkStates(canvasElement);
  },
};
export const List320Russian: Story = {
  ...List320,
  globals: { ...phone, locale: 'ru' },
};
export const List320LargestText: Story = {
  ...List320,
  decorators: [largestText],
};
export const List320LargestTextDark: Story = {
  ...List320LargestText,
  globals: { ...phone, theme: 'dark' },
};
export const List320LargestTextRussian: Story = {
  ...List320LargestText,
  globals: { ...phone, locale: 'ru' },
};

/** Tab goes from the row to its «Turn on»; the button turns that webhook on and leaves the other off (OCT-1486). */
export const TurnOn320LargestText: Story = {
  ...List320LargestText,
  play: async ({ canvas, canvasElement, globals, userEvent }) => {
    const button = await canvas.findByRole('button', {
      name: tr(globals, 'integr.webhooks.turn_on_label', { name: 'n8n' }),
    });
    const row = button.previousElementSibling as HTMLElement;
    row.focus();
    await userEvent.tab();
    await expect(button).toHaveFocus();
    await userEvent.click(button);
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('.list-row__under')).toHaveLength(
        1,
      ),
    );
  },
};

const openNew: Story['play'] = async ({
  canvas,
  canvasElement,
  globals,
  userEvent,
}) => {
  await userEvent.click(
    await canvas.findByRole('button', {
      name: tr(globals, 'integr.webhooks.add'),
    }),
  );
  // The sheet is a modal <dialog> outside the canvas.
  const page = within(canvasElement.ownerDocument.body);
  await userEvent.type(
    await page.findByLabelText(tr(globals, 'integr.tokens.name')),
    'Home Assistant',
  );
};

/** 5.2: the form, «Meal saved» on by default. */
export const Add: Story = {
  beforeEach: serve(LIST.slice(0, 1)),
  play: openNew,
};
export const AddDark: Story = { ...Add, ...dark };

/** 320 px with large text (OCT-1481): the time and its switch go under the text, which takes the whole row. */
export const Add320LargerText: Story = {
  ...Add,
  globals: phone,
  decorators: [largerText],
  play: async (context) => {
    await Add.play!(context);
    const body = context.canvasElement.ownerDocument.body;
    const rows = () => [
      ...body.querySelectorAll('dialog[open] .list-row:has(input[type=time])'),
    ];
    await waitFor(() => expect(rows()).toHaveLength(2));
    for (const row of rows()) {
      const label = row.querySelector('.list-row__label')!;
      const value = row.querySelector('.list-row__value')!;
      await expect(brokenWords(label)).toEqual([]);
      await expect(
        brokenWords(label.querySelector('.list-row__description')!),
      ).toEqual([]);
      await expect(value.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        label.getBoundingClientRect().bottom - 0.5,
      );
    }
    await expect(pastBox(body, 'dialog[open] .list__rows')).toEqual([]);
    await expect(pastWindow(body, 'dialog[open] *:not(.sr-only)')).toEqual([]);
  },
};
export const Add320LargerTextRussian: Story = {
  ...Add320LargerText,
  globals: { ...phone, locale: 'ru' },
};
export const Add320LargestText: Story = {
  ...Add320LargerText,
  decorators: [largestText],
};
export const Add320LargestTextDark: Story = {
  ...Add320LargestText,
  globals: { ...phone, theme: 'dark' },
};
export const Add320LargestTextRussian: Story = {
  ...Add320LargestText,
  globals: { ...phone, locale: 'ru' },
};

/** 5.3: http to an address on the internet. */
export const HttpError: Story = {
  beforeEach: serve([], { error: 'http_not_private' }),
  play: async (ctx) => {
    await openNew(ctx);
    const page = within(ctx.canvasElement.ownerDocument.body);
    await ctx.userEvent.type(
      page.getByLabelText(tr(ctx.globals, 'integr.webhooks.url')),
      'http://example.com/hook',
    );
    await ctx.userEvent.click(
      within(page.getByRole('dialog')).getByRole('button', {
        name: tr(ctx.globals, 'integr.webhooks.add'),
      }),
    );
  },
};
export const HttpErrorDark: Story = { ...HttpError, ...dark };

/** 5.4: the signing secret, once. */
export const Created: Story = {
  beforeEach: serve([]),
  play: async (ctx) => {
    await openNew(ctx);
    const page = within(ctx.canvasElement.ownerDocument.body);
    await ctx.userEvent.type(
      page.getByLabelText(tr(ctx.globals, 'integr.webhooks.url')),
      'https://ha.home.lan/api/webhook/oct-meals',
    );
    await ctx.userEvent.click(
      within(page.getByRole('dialog')).getByRole('button', {
        name: tr(ctx.globals, 'integr.webhooks.add'),
      }),
    );
  },
};
export const CreatedDark: Story = { ...Created, ...dark };

/** The admin forbade outgoing requests: a lock, no adding, no turning on. */
export const Blocked: Story = { beforeEach: serve(LIST, { blocked: true }) };
export const BlockedDark: Story = { ...Blocked, ...dark };
/** 320 px, 200 %: the long state wraps beside its lock (OCT-1488). */
export const Blocked320LargestText: Story = {
  ...Blocked,
  globals: phone,
  decorators: [largestText],
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByText('n8n');
    await checkStates(canvasElement);
    await expect(pastBox(canvasElement, '.list__rows')).toEqual([]);
    await expect(pastWindow(canvasElement, '*:not(.sr-only)')).toEqual([]);
  },
};
export const Blocked320LargestTextRussian: Story = {
  ...Blocked320LargestText,
  globals: { ...phone, locale: 'ru' },
};
