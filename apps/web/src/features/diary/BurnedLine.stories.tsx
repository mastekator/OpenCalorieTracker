import type { Meta, StoryObj } from '@storybook/react-vite';
import { useLayoutEffect, type ReactNode } from 'react';
import { expect, userEvent, waitFor } from 'storybook/test';
import { checkBurnedLine, wrapped } from '../../../.storybook/largeText';
import { BurnedLine, StepsLine } from './BurnedLine';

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

const placed =
  (source?: 'beside' | 'below'): Story['play'] =>
  async ({ canvasElement }) =>
    waitFor(() => checkBurnedLine(canvasElement, source));

/** 4.1: the row at the bottom of the day card. */
export const Row: Story = { play: placed('beside') };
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

/** OCT-1129 L1: burned and today's steps in one line, one button. */
export const Steps: Story = { args: { steps: 8420 } };
export const StepsDark: Story = { args: { steps: 8420 }, globals: dark };
/** OCT-1371: five-digit steps on a usual phone: the source moves under the values, to the left. */
export const StepsFiveDigits: Story = {
  args: { kcal: 439, steps: 12808 },
  play: placed('below'),
};
export const StepsFiveDigitsDark: Story = {
  ...StepsFiveDigits,
  globals: dark,
};
/** L4: the sheet gets a «Steps» row and half a sentence in the note. */
export const StepsSheet: Story = { args: { steps: 8420 }, play: open };
export const StepsSheetDark: Story = {
  args: { steps: 8420 },
  play: open,
  globals: dark,
};
/** L2: «Burned calories» off: a plain line, no chevron, nothing to open. */
export const StepsOnly: Story = {
  render: () => <StepsLine steps={12808} />,
  play: placed('beside'),
};
export const StepsOnlyDark: Story = { ...StepsOnly, globals: dark };

function LargeText({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.fontSize = '150%';
    return () => {
      root.style.fontSize = '';
    };
  }, []);
  return children;
}

/** O3: 320 px, large text, five digits: steps wrap as a whole, nothing scrolls sideways. */
const narrow = (theme: string): Story => ({
  args: { kcal: 10240, steps: 48215 },
  globals: { viewport: { value: 'phone320' }, theme },
  decorators: [(S) => <LargeText>{S()}</LargeText>],
  play: async ({ canvasElement }) => {
    await waitFor(async () => {
      // A number never breaks from «kcal» or «steps».
      expect(wrapped(canvasElement, '.burned-line b')).toEqual([]);
      await checkBurnedLine(canvasElement, 'below');
      const root = document.documentElement;
      expect(root.scrollWidth).toBe(root.clientWidth);
    });
  },
});
export const StepsLong320: Story = narrow('light');
export const StepsLong320Dark: Story = narrow('dark');
export const StepsOnlyLong320: Story = {
  ...narrow('light'),
  render: () => <StepsLine steps={148215} />,
};
