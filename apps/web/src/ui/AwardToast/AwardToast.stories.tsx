import { useLayoutEffect, type ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor, within } from 'storybook/test';
import type { AwardKey } from '@oct/shared';
import { AwardToast } from './AwardToast';

/** The «New award» strip (OCT-184 1.2): one award or several. Phone: a swipe handle. Desktop: shifted right of the sidebar, no handle. Hover or focus fires onHold. */
const meta = {
  title: 'UI/AwardToast',
  component: AwardToast,
  args: { awards: ['weeks_4'], onOpen: fn(), onClose: fn(), onHold: fn() },
} satisfies Meta<typeof AwardToast>;
export default meta;
type Story = StoryObj<typeof meta>;

const SEVERAL = {
  awards: ['weeks_4', 'days_30', 'streak_2', 'photo_1'] satisfies AwardKey[],
};
const desktop = { viewport: { value: 'desktop' } };

export const One: Story = { globals: { theme: 'light' } };
export const OneDark: Story = { globals: { theme: 'dark' } };
export const Several: Story = { args: SEVERAL, globals: { theme: 'light' } };
export const SeveralDark: Story = { args: SEVERAL, globals: { theme: 'dark' } };
export const Desktop: Story = { globals: { ...desktop, theme: 'light' } };
export const DesktopSeveralDark: Story = {
  args: SEVERAL,
  globals: { ...desktop, theme: 'dark' },
};

/** Root font at 150 %, as with large text in the browser; reset on leaving the story. */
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

/** Edge names no locale has yet: 80 characters, and a 40-character word without spaces. */
const LONG_NAME =
  'A whole month of breakfasts, lunches and dinners logged without a single gap, ok';
const LONG_WORD = 'Fortydaysofbreakfastwithoutasinglemissed';

/** OCT-1035: 320 px, 150 % text — «View» drops under the text, Close stays in the window. */
const large320 = (theme: string, locale: string, name?: string) =>
  ({
    globals: { viewport: { value: 'phone320' }, theme, locale },
    decorators: [(S) => <LargeText>{S()}</LargeText>],
    play: async ({ canvasElement }) => {
      const close = await within(canvasElement).findByRole('button', {
        name: /Close|Закрыть/,
      });
      // The award name comes from the dictionary; swap in an edge one.
      const span = canvasElement.querySelector('.award-toast__text span');
      if (name && span) span.textContent = name;
      await waitFor(() => {
        const root = document.documentElement;
        expect(close.getBoundingClientRect().right).toBeLessThanOrEqual(
          root.clientWidth,
        );
        expect(root.scrollWidth).toBe(root.clientWidth);
      });
    },
  }) satisfies Story;

export const LargeText320: Story = large320('light', 'ru');
export const LargeText320SeveralDark: Story = {
  ...large320('dark', 'ru'),
  args: SEVERAL,
};
export const LongName320: Story = large320('light', 'en', LONG_NAME);
export const LongWord320Dark: Story = large320('dark', 'en', LONG_WORD);
