import type { Meta, StoryObj } from '@storybook/react-vite';
import { OfflineBar } from './OfflineBar';

const meta = {
  title: 'UI/OfflineBar',
  component: OfflineBar,
  args: { variant: 'offline' },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof OfflineBar>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 3.1: no network. */
export const Offline: Story = {};
/** 3.2: the network is up, the server doesn't answer (E-2.4). */
export const ServerDown: Story = { args: { variant: 'server' } };
/** One line at 375 and 390 px in both languages (OCT-172). */
export const ServerDownSE: Story = {
  args: { variant: 'server' },
  globals: { viewport: { value: 'iphoneSE' } },
};
export const ServerDownRu: Story = {
  args: { variant: 'server' },
  globals: { locale: 'ru' },
};
export const ServerDownSERu: Story = {
  args: { variant: 'server' },
  globals: { viewport: { value: 'iphoneSE' }, locale: 'ru' },
};
/** 6.2: the server rejected the old version; the app reloaded and asks to save again. */
export const Updated: Story = { args: { variant: 'updated' } };
/** Sign-in screens (OCT-13 1.9): nothing is saved there offline. */
export const NoNetwork: Story = { args: { variant: 'no_network' } };
/** 9.11: inside the chat sheet, the dialog is kept on the server. */
export const Chat: Story = {
  args: { variant: 'chat' },
  // Inside the sheet's gutter, which the inline bar reaches past to the edges.
  decorators: [
    (Story) => (
      <div style={{ paddingInline: 'var(--screen-gutter)' }}>{Story()}</div>
    ),
  ],
};
export const DarkChat: Story = {
  ...Chat,
  globals: { theme: 'dark' },
};
/** All is well: an empty live region. */
export const Hidden: Story = { args: { variant: null } };
export const Desktop: Story = {
  globals: { viewport: { value: 'desktop' } },
};
export const DarkServerDown: Story = {
  args: { variant: 'server' },
  globals: { theme: 'dark' },
};
