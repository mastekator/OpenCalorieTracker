import type { Meta, StoryObj } from '@storybook/react-vite';
import { useLayoutEffect, type ReactNode } from 'react';
import { expect, fn, waitFor } from 'storybook/test';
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

/** OCT-1060: 320 px at 150 %, weekday labels fit their columns. */
const narrow = (globals: Record<string, string>): Story => ({
  globals: { viewport: { value: 'phone320' }, ...globals },
  decorators: [(S) => <LargeText>{S()}</LargeText>],
  play: async () => {
    // The sheet is a modal dialog outside the canvas.
    await waitFor(() => {
      const heads = document.querySelectorAll('.pcal__weekday');
      expect(heads).toHaveLength(7);
      for (const w of heads)
        expect(w.scrollWidth).toBeLessThanOrEqual(w.clientWidth);
    });
  },
});
export const NarrowLargeText = narrow({});
export const NarrowLargeTextDark = narrow(dark);
export const NarrowLargeTextRussian = narrow({ locale: 'ru' });
export const NarrowLargeTextRussianDark = narrow({ locale: 'ru', ...dark });
