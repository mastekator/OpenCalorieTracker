import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { RangePickerSheet } from './RangePickerSheet';

const meta = {
  title: 'Report/RangePickerSheet',
  component: RangePickerSheet,
  parameters: { layout: 'fullscreen' },
  args: {
    open: true,
    from: '2026-10-20',
    to: '2026-11-09',
    today: '2026-11-16',
    onClose: fn(),
    onDone: fn(),
  },
} satisfies Meta<typeof RangePickerSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

/** 1.3 */
export const Range: Story = {};
export const RangeDark: Story = { globals: dark };
export const RangeRussian: Story = { globals: { locale: 'ru' } };
export const Desktop: Story = { globals: { viewport: { value: 'desktop' } } };
/** Two days: «Done» is off, the hint says why. */
export const TooShort: Story = {
  args: { from: '2026-11-14', to: '2026-11-15' },
};
export const TooShortDark: Story = { ...TooShort, globals: dark };
