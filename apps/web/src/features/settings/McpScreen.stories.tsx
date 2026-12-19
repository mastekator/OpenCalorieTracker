import type { Meta, StoryContext, StoryObj } from '@storybook/react-vite';
import { tr } from '../../../.storybook/tr';
import type { AccountSettings, MeResponse, OauthGrant } from '@oct/shared';
import { DataProvider } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { List, ListRow } from '../../ui/List/List';
import { ToastProvider } from '../../ui/Toast/Toast';
import { McpScreen } from './McpScreen';

const user = { id: 41, role: 'user', locale: 'en' } as MeResponse;

/** The switch from the settings, the admin's ban from /api/integrations, a new token from POST /api/tokens. */
const serve =
  ({
    on = true,
    blocked = false,
    settings = {} as Partial<AccountSettings>,
    grants = [] as OauthGrant[],
    oauth = 'enabled',
  } = {}) =>
  async ({ globals }: Pick<StoryContext, 'globals'>) => {
    const db = await openUserDb(user.id);
    await db.put(
      'kv',
      {
        units: 'metric',
        locale: globals.locale,
        mcpEnabled: on,
        ...settings,
      } as AccountSettings,
      'settings',
    );
    db.close();
    const real = globalThis.fetch;
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/api/integrations'))
        return Response.json({
          barcode: { enabled: false, blocked: false },
          export: { lastAt: null, lastFormat: null },
          tokens: { count: 1, blocked },
          webhooks: { count: 0, enabled: 0, failing: null, blocked: false },
          mcp: { enabled: on, blocked },
          mcpOauth: oauth,
        });
      if (url.endsWith('/api/oauth/grants')) return Response.json(grants);
      if (url.endsWith('/api/tokens'))
        return Response.json({
          id: 7,
          name: 'Claude Desktop',
          scope: 'read',
          createdAt: '2026-12-01T10:00:00.000Z',
          expiresAt: null,
          lastUsedAt: null,
          token: 'oct_story-example-not-a-real-token-x7q',
        });
      return new Response(null, { status: 204 });
    };
    return () => {
      globalThis.fetch = real;
    };
  };

/** OCT-187 6.1–6.3. Theme and language: toolbar; desktop: viewport. */
const meta = {
  title: 'Settings/Mcp',
  decorators: [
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
  render: () => <McpScreen publicUrl="https://calories.example.com" />,
  beforeEach: serve(),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const dark = { globals: { theme: 'dark' } };

/** On: the address, the token row and the assistant's config. */
export const Default: Story = {};
export const DefaultDark: Story = dark;
export const Desktop: Story = {
  globals: { viewport: { value: 'desktop' } },
};

/** OCT-1017: writes on — «read and write», the old-token hint and the warning at 320 px. */
export const WriteOn: Story = {
  globals: { viewport: { value: 'phone320' } },
  beforeEach: serve({ settings: { mcpWrite: true } }),
};
export const WriteOnDark: Story = {
  ...WriteOn,
  globals: { ...WriteOn.globals, theme: 'dark' },
};

/** AC-5.1: turning writes on asks first. */
export const WriteConfirm: Story = {
  globals: { viewport: { value: 'phone320' } },
  play: async ({ canvas, globals, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('switch', {
        name: tr(globals, 'integr.mcp.write'),
      }),
    );
  },
};
export const WriteConfirmDark: Story = {
  ...WriteConfirm,
  globals: { ...WriteConfirm.globals, theme: 'dark' },
};

/** Off: the switch and the warning only. */
export const Off: Story = { beforeEach: serve({ on: false }) };
export const OffDark: Story = { ...Off, ...dark };

/** A token was just created: shown once, masked in the config. */
export const TokenCreated: Story = {
  play: async ({ canvas, globals, userEvent }) => {
    await userEvent.click(
      await canvas.findByText(tr(globals, 'integr.mcp.create')),
    );
    await canvas.findByText(
      tr(globals, 'integr.mcp.created_sub').replace(/\s/g, ' '),
    );
  },
};
export const TokenCreatedDark: Story = { ...TokenCreated, ...dark };

/** The admin forbade tokens: the lock, the switch off. */
export const Blocked: Story = { beforeEach: serve({ blocked: true }) };
export const BlockedDark: Story = { ...Blocked, ...dark };

const ALL_ON = {
  waterEnabled: true,
  supplementsEnabled: true,
  microsEnabled: true,
  streaksEnabled: true,
  mcpDiet: true,
};

/** OCT-1014: every module and the restrictions switch on — the full list. */
export const AllModules: Story = { beforeEach: serve({ settings: ALL_ON }) };
export const AllModulesDark: Story = { ...AllModules, ...dark };

/** OCT-1014: modules and streaks off — only what is always there. */
export const ModulesOff: Story = {
  beforeEach: serve({
    settings: {
      waterEnabled: false,
      supplementsEnabled: false,
      microsEnabled: false,
      streaksEnabled: false,
    },
  }),
};
export const ModulesOffDark: Story = { ...ModulesOff, ...dark };

const LONG_NAME =
  'Fiber, micronutrients and every vitamin from food and supplements, per day total';
const LONG_WORD = 'Micronutrientsandfiberfromyourownproduct';

/** OCT-1014: the module list's rows with an 80-character name and a 40-character word, at 320 px. */
export const LongModuleName: Story = {
  globals: { viewport: { value: 'phone320' } },
  render: () => (
    <div className="settings">
      <List title={LONG_WORD}>
        <ListRow chevron={false}>{LONG_NAME}</ListRow>
        <ListRow chevron={false}>{LONG_WORD}</ListRow>
      </List>
    </div>
  ),
};
export const LongModuleNameDark: Story = { ...LongModuleName, ...dark };

const app = (
  id: number,
  clientName: string,
  scope: 'read' | 'write',
  lastUsedAt: string | null = '2026-12-13T09:41:00.000Z',
): OauthGrant => ({
  id,
  clientName,
  scope,
  createdAt: '2026-12-12T08:00:00.000Z',
  lastUsedAt,
});
const APPS = [app(1, 'Claude', 'write'), app(2, 'Assistant', 'read')];

/** OCT-1019 §3: connected apps; the read-only one was connected before writes were on. */
export const ConnectedApps: Story = {
  beforeEach: serve({ settings: { mcpWrite: true }, grants: APPS }),
};
export const ConnectedAppsDark: Story = { ...ConnectedApps, ...dark };

/** Writes off: every app reads only. */
export const ConnectedAppsReadOnly: Story = {
  beforeEach: serve({ grants: APPS }),
};

/** Disconnect asks first. */
export const DisconnectApp: Story = {
  ...ConnectedApps,
  play: async ({ canvas, globals, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', {
        name: tr(globals, 'integr.mcp.disconnect_label', { name: 'Claude' }),
      }),
    );
  },
};
export const DisconnectAppDark: Story = { ...DisconnectApp, ...dark };

/** No https PUBLIC_URL: a note instead of the list; Claude Desktop stays the first tab. */
export const NoHttps: Story = {
  beforeEach: serve({ oauth: 'needs_https' }),
};
export const NoHttpsDark: Story = { ...NoHttps, ...dark };

/** 320 px: a 60-character name, a 40-character word and six apps. */
export const LongApps: Story = {
  globals: { viewport: { value: 'phone320' } },
  beforeEach: serve({
    settings: { mcpWrite: true },
    grants: [
      ...APPS,
      app(
        3,
        'Personal nutrition assistant for my family meal planning to',
        'write',
        null,
      ),
      app(4, LONG_WORD, 'write'),
      app(5, 'Claude', 'write'),
      app(6, 'Meal planner', 'read'),
    ],
  }),
};
export const LongAppsDark: Story = {
  ...LongApps,
  globals: { ...LongApps.globals, theme: 'dark' },
};
