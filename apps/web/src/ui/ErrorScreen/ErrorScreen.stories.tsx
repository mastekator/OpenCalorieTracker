import type { Meta, StoryObj } from '@storybook/react-vite';
import { within } from 'storybook/test';
import type { ComponentProps } from 'react';
import { Settings2 } from 'lucide-react';
import { NavBar } from '../NavBar/NavBar';
import { atPath, useTabs } from '../navStory';
import { Sidebar } from '../Sidebar/Sidebar';
import { TabBar } from '../TabBar/TabBar';
import { ErrorScreen } from './ErrorScreen';

// A fixed stack: the details read the same on every run.
const crash = Object.assign(
  new TypeError("Cannot read properties of undefined (reading 'count')"),
  {
    stack:
      "TypeError: Cannot read properties of undefined (reading 'count')\n    at IntegrationsScreen (/assets/index-3f9c1a.js:812:44)\n    at renderWithHooks (/assets/index-3f9c1a.js:41:3)",
  },
);
const chunk = new TypeError(
  'Failed to fetch dynamically imported module: /assets/KitchenScreen-8d2e.js',
);

/** The app shell's layout (layout.css) around a crashed screen, without its providers. */
function InShell(props: ComponentProps<typeof ErrorScreen>) {
  const tabs = useTabs();
  return (
    <div className="app-shell">
      <Sidebar
        items={tabs}
        settings={{ href: '/settings', icon: Settings2, label: 'Settings' }}
        email="anna@example.com"
        onAdd={() => {}}
      />
      <div className="app-shell__content">
        <div className="screen">
          <NavBar
            title="Integrations"
            back={{ href: '/settings', label: 'Settings' }}
          />
          <main className="screen__body">
            <ErrorScreen {...props} />
          </main>
        </div>
      </div>
      <TabBar items={tabs} onAdd={() => {}} />
    </div>
  );
}

const meta = {
  title: 'UI/ErrorScreen',
  component: ErrorScreen,
  args: { error: crash, onRetry: () => {} },
  decorators: [atPath],
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof ErrorScreen>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A screen crashed while rendering: its nav bar and the tab bar stay (OCT-582). */
export const InScreen: Story = {
  parameters: { path: '/settings/integrations' },
  render: (args) => <InShell {...args} />,
};
export const InScreenDark: Story = { ...InScreen, globals: { theme: 'dark' } };
export const InScreenDesktop: Story = {
  ...InScreen,
  globals: { viewport: { value: 'desktop' } },
};
/** «Details» open: the error text and the app version, to paste into a GitHub issue. */
export const Details: Story = {
  play: async ({ canvasElement }) => {
    const summary =
      await within(canvasElement).findByText(/Details|Подробности/);
    summary.closest('details')!.open = true;
  },
};
export const DetailsDark: Story = { ...Details, globals: { theme: 'dark' } };
export const DetailsDesktop: Story = {
  ...Details,
  globals: { viewport: { value: 'desktop' } },
};
/** A chunk of an older deploy is gone: «Update app» instead of «Try again». */
export const StaleVersion: Story = { args: { error: chunk } };
export const StaleVersionDark: Story = {
  ...StaleVersion,
  globals: { theme: 'dark' },
};
/** Above every provider (the root fallback): «Go to Today» reloads at /. */
export const Root: Story = {
  args: { root: true },
  render: (args) => (
    <main className="page">
      <ErrorScreen {...args} />
    </main>
  ),
};
export const RootDark: Story = { ...Root, globals: { theme: 'dark' } };
