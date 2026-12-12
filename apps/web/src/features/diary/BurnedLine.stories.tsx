import type { Meta, StoryObj } from '@storybook/react-vite';
import { userEvent } from 'storybook/test';
import { BurnedLine } from './BurnedLine';

const meta = {
  title: 'Diary/BurnedLine',
  component: BurnedLine,
  args: { kcal: 420, updatedAt: '2026-12-09T06:20:00.000Z' },
  // The line sits at the bottom of the day card and reaches its edges.
  decorators: [
    (Story) => (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          maxWidth: 400,
          padding: 'var(--space-5)',
          borderRadius: 'var(--radius-lg)',
          background: 'var(--color-surface)',
        }}
      >
        {Story()}
      </div>
    ),
  ],
} satisfies Meta<typeof BurnedLine>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
// The row's name starts with «Burned» / «Потрачено» whatever the toolbar locale.
const open: Story['play'] = async ({ canvas }) =>
  userEvent.click(
    await canvas.findByRole('button', { name: /^(Burned|Потрачено)/ }),
  );

/** 4.1: the row at the bottom of the day card. */
export const Row: Story = {};
export const RowDark: Story = { globals: dark };
/** Five-digit burn: on 320 px with a large font the source wraps under the number. */
export const RowLong: Story = { args: { kcal: 12345 } };
export const RowLongDark: Story = { args: { kcal: 12345 }, globals: dark };
/** Tapped: why «Left» doesn't change. */
export const Sheet: Story = { play: open };
export const SheetDark: Story = { play: open, globals: dark };
/** The adaptive target already counts what is burned. */
export const SheetAdaptive: Story = { args: { adaptive: true }, play: open };
export const SheetAdaptiveDark: Story = {
  args: { adaptive: true },
  play: open,
  globals: dark,
};
