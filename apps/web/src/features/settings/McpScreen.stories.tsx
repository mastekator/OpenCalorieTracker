import type { Meta, StoryContext, StoryObj } from '@storybook/react-vite';
import { tr } from '../../../.storybook/tr';
import type { AccountSettings, MeResponse } from '@oct/shared';
import { DataProvider } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { ToastProvider } from '../../ui/Toast/Toast';
import { McpScreen } from './McpScreen';

const user = { id: 41, role: 'user', locale: 'en' } as MeResponse;

/** The switch from the settings, the admin's ban from /api/integrations, a new token from POST /api/tokens. */
const serve =
  ({ on = true, blocked = false } = {}) =>
  async ({ globals }: Pick<StoryContext, 'globals'>) => {
    const db = await openUserDb(user.id);
    await db.put(
      'kv',
      {
        units: 'metric',
        locale: globals.locale,
        mcpEnabled: on,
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
        });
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

/** Off: the switch and the warning only. */
export const Off: Story = { beforeEach: serve({ on: false }) };
export const OffDark: Story = { ...Off, ...dark };

/** A token was just created: shown once, masked in the config. */
export const TokenCreated: Story = {
  play: async ({ canvas, globals, userEvent }) => {
    await userEvent.click(
      await canvas.findByText(tr(globals, 'integr.mcp.create')),
    );
    await canvas.findByText(tr(globals, 'integr.mcp.created_sub'));
  },
};
export const TokenCreatedDark: Story = { ...TokenCreated, ...dark };

/** The admin forbade tokens: the lock, the switch off. */
export const Blocked: Story = { beforeEach: serve({ blocked: true }) };
export const BlockedDark: Story = { ...Blocked, ...dark };
