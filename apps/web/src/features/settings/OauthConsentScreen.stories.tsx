import type { Meta, StoryContext, StoryObj } from '@storybook/react-vite';
import { tr } from '../../../.storybook/tr';
import type { AccountSettings, MeResponse } from '@oct/shared';
import { AuthLayout } from '../../app/AuthLayout';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { ToastProvider } from '../../ui/Toast/Toast';
import { OauthConsentScreen } from './OauthConsentScreen';

const user = {
  id: 42,
  email: 'anna@example.com',
  role: 'user',
  locale: 'en',
} as MeResponse;
const query = (redirect = 'https://claude.ai/api/mcp/auth_callback') =>
  new URLSearchParams({
    client_id: 'story',
    redirect_uri: redirect,
    response_type: 'code',
    code_challenge: 'c'.repeat(43),
    code_challenge_method: 'S256',
    state: 'xyz',
  }).toString();

/** The settings, the client's name or an error from GET /api/oauth/client; consent never answers. */
const serve =
  ({
    settings = {} as Partial<AccountSettings>,
    name = 'Claude',
    status = 200,
    offline = false,
  } = {}) =>
  async ({ globals }: Pick<StoryContext, 'globals'>) => {
    const db = await openUserDb(user.id);
    await db.put(
      'kv',
      {
        units: 'metric',
        locale: globals.locale,
        mcpEnabled: true,
        ...settings,
      } as AccountSettings,
      'settings',
    );
    db.close();
    if (offline)
      Object.defineProperty(navigator, 'onLine', {
        configurable: true,
        get: () => false,
      });
    const real = globalThis.fetch;
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.startsWith('/api/oauth/client'))
        return status === 200
          ? Response.json({ clientName: name })
          : Response.json(
              {
                error: {
                  code:
                    status === 403
                      ? 'integrations_disabled'
                      : 'validation_failed',
                  message: '',
                },
              },
              { status },
            );
      if (url === '/api/oauth/consent')
        return Response.json({ redirect: 'https://claude.ai/?code=x' });
      return new Response(null, { status: 204 });
    };
    return () => {
      globalThis.fetch = real;
      delete (navigator as { onLine?: boolean }).onLine;
    };
  };

/** OCT-1019 §1–2. Theme and language: toolbar; desktop: viewport. */
const meta = {
  title: 'Settings/OauthConsent',
  args: { search: query() },
  decorators: [
    (Story) => (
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
            <AuthLayout offlineBar>
              <Story />
            </AuthLayout>
          </DataProvider>
        </SessionContext.Provider>
      </ToastProvider>
    ),
  ],
  parameters: { layout: 'fullscreen' },
  render: ({ search }) => (
    <OauthConsentScreen search={search} redirect={() => {}} />
  ),
  beforeEach: serve(),
} satisfies Meta<{ search: string }>;
export default meta;
type Story = StoryObj<typeof meta>;
const dark = { globals: { theme: 'dark' } };
const phone320 = { viewport: { value: 'phone320' } };

/** Writes off: read only and «Change nothing». */
export const ReadOnly: Story = {};
export const ReadOnlyDark: Story = dark;

/** Writes and restrictions on. */
export const ReadWrite: Story = {
  beforeEach: serve({ settings: { mcpWrite: true, mcpDiet: true } }),
};
export const ReadWriteDark: Story = { ...ReadWrite, ...dark };
export const Desktop: Story = {
  ...ReadWrite,
  globals: { viewport: { value: 'desktop' } },
};
export const DesktopDark: Story = {
  ...ReadWrite,
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};

/** MCP off: one button turns it on and allows. */
export const McpOff: Story = {
  beforeEach: serve({ settings: { mcpEnabled: false } }),
};
export const McpOffDark: Story = { ...McpOff, ...dark };

/** Offline: both buttons disabled, a line above them. */
export const Offline: Story = { beforeEach: serve({ offline: true }) };
export const OfflineDark: Story = { ...Offline, ...dark };

/** Answered: returning to the app. */
export const Returning: Story = {
  play: async ({ canvas, globals, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: tr(globals, 'oauth.allow') }),
    );
  },
};
export const ReturningDark: Story = { ...Returning, ...dark };

/** A broken link never redirects. */
export const BadLink: Story = { beforeEach: serve({ status: 400 }) };
export const BadLinkDark: Story = { ...BadLink, ...dark };

/** The admin turned tokens off. */
export const Blocked: Story = { beforeEach: serve({ status: 403 }) };
export const BlockedDark: Story = { ...Blocked, ...dark };

/** 320 px: a 60-character name and a long host. */
export const LongName: Story = {
  args: {
    search: query(
      'https://assistant.very-long-subdomain.example-family-tools.org/cb',
    ),
  },
  globals: phone320,
  beforeEach: serve({
    name: 'Personal nutrition assistant for my family meal planning to',
    settings: { mcpWrite: true, mcpDiet: true },
  }),
};
export const LongNameDark: Story = {
  ...LongName,
  globals: { ...phone320, theme: 'dark' },
};

/** 320 px: a 40-character word. */
export const LongWord: Story = {
  globals: phone320,
  beforeEach: serve({ name: 'Supercalifragilisticexpialidociousagentx' }),
};
export const LongWordDark: Story = {
  ...LongWord,
  globals: { ...phone320, theme: 'dark' },
};
