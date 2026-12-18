import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { PullRefresh } from './PullRefresh';

/** OCT-1143: pull to refresh on Today and Weight, app build only; shown here while it runs. */
const meta = {
  title: 'UI/PullRefresh',
  component: PullRefresh,
  args: {
    initialBusy: true,
    busyLabel: 'Refreshing…',
    onRefresh: fn(() => new Promise<void>(() => {})),
  },
} satisfies Meta<typeof PullRefresh>;
export default meta;
type Story = StoryObj<typeof meta>;

/** No Health type on: the spinner only. */
export const Busy: Story = {};
/** A Health type on: the caption under the spinner. */
export const BusyHealth: Story = {
  args: { label: 'Refreshing, Apple Health too' },
};
export const BusyHealthDark: Story = {
  ...BusyHealth,
  globals: { theme: 'dark' },
};
/** Edge case: 320 px, the longest caption. */
export const BusyNarrow: Story = {
  args: { label: 'Обновляем, в том числе Health Connect' },
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
};
