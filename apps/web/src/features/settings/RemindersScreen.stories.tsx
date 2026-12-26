import { focusPicker } from '../../ui/storyFocus';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { DEFAULT_REMINDERS } from '../../native/reminders';
import { RemindersView } from './RemindersScreen';

/** OCT-738: meal reminders in the app build — off, on, a refused permission. */
const meta = {
  title: 'Settings/Reminders',
  component: RemindersView,
  args: {
    value: DEFAULT_REMINDERS,
    denied: false,
    canOpenSettings: true,
    onToggle: fn(),
    onChange: fn(),
    onOpenSettings: fn(),
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 'var(--content-max-width)' }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RemindersView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Off: Story = {};
/** Snack is off: its row is dimmed. */
export const On: Story = {
  args: { value: { ...DEFAULT_REMINDERS, on: true } },
};
/** Notifications refused or revoked in the system. */
export const Denied: Story = {
  args: { value: { ...DEFAULT_REMINDERS, on: true }, denied: true },
};
/** Android until OCT-737: no «Open Settings», the text says where. */
export const DeniedAndroid: Story = {
  args: { ...Denied.args, canOpenSettings: false },
};
/** Reached with Tab: the ring is seen on the date or time. */
export const KeyboardFocus: Story = {
  ...On,
  play: ({ canvasElement }) => focusPicker(canvasElement, 'input'),
};
export const KeyboardFocusDark: Story = {
  ...KeyboardFocus,
  globals: { theme: 'dark' },
};
