import type { Meta, StoryObj } from '@storybook/react-vite';
import { userEvent, within } from 'storybook/test';
import { DemoBar } from './DemoBar';

/** The demo build's top bar (design OCT-204, Demo states): check at 360 and in the 392 frame. */
const meta = {
  title: 'UI/DemoBar',
  component: DemoBar,
  args: {
    framed: false,
    noStore: false,
    siteUrl: '/OpenCalorieTracker/',
    onReset: () => {},
  },
  globals: { viewport: { value: 'phone360' } },
} satisfies Meta<typeof DemoBar>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const frame = { viewport: { value: 'demoFrame' } };

export const FullScreen: Story = {};
export const FullScreenDark: Story = { globals: dark };
export const InFrame: Story = { args: { framed: true }, globals: frame };
export const InFrameDark: Story = {
  args: { framed: true },
  globals: { ...frame, ...dark },
};
// Wide screens keep the long line; phones (≤ 430px) get the short one.
const desktop = { viewport: { value: 'desktop' } };
export const Desktop: Story = { globals: desktop };
export const DesktopDark: Story = { globals: { ...desktop, ...dark } };
export const NoStore: Story = { args: { noStore: true } };
export const NoStoreDark: Story = { args: { noStore: true }, globals: dark };

const openReset: Story['play'] = async ({ canvasElement }) => {
  const body = within(canvasElement.ownerDocument.body);
  await userEvent.click(await body.findByRole('button', { name: 'Reset' }));
};
export const ResetConfirm: Story = { play: openReset };
export const ResetConfirmDark: Story = { play: openReset, globals: dark };
