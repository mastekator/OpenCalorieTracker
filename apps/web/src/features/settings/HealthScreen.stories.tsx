import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { HealthView } from './HealthScreen';

/** OCT-736, OCT-737: «Apple Health» and Health Connect in the app build — writing meals, our sheet before the system one, refusal. */
const meta = {
  title: 'Settings/Health',
  component: HealthView,
  args: {
    available: true,
    android: false,
    on: false,
    denied: false,
    intro: false,
    onToggle: fn(),
    onContinue: fn(),
    onNotNow: fn(),
    onOpenSettings: fn(),
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 'var(--content-max-width)' }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof HealthView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Off: Story = {};
export const On: Story = { args: { on: true } };
/** Before the system screen: «Continue» asks the OS, «Not now» leaves the switch off. */
export const Intro: Story = { args: { intro: true } };
/** Writing refused on the system screen: the switch stays off. */
export const Denied: Story = { args: { denied: true } };
/** No Health on this device (an iPad). */
export const Unavailable: Story = { args: { available: false } };
/** OCT-737: Health Connect on Android — the same screen, its own words. */
export const AndroidOn: Story = { args: { android: true, on: true } };
export const AndroidIntro: Story = { args: { android: true, intro: true } };
export const AndroidDenied: Story = { args: { android: true, denied: true } };
/** Android 9–13 without a current Health Connect: install or update it from Google Play. */
export const AndroidInstall: Story = {
  args: { android: true, available: false, installRequired: true },
};
/** Health Connect can't run on this device: no button. */
export const AndroidUnavailable: Story = {
  args: { android: true, available: false },
};
