import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import {
  largerText,
  largestText,
  largeText,
  pastWindow,
  wideTexts,
} from '../../../.storybook/largeText';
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

// OCT-1388: with large text the buttons wrap under the caption, inside the window and apart from each other.
const wraps: Story['play'] = async ({ canvasElement }) => {
  await within(canvasElement).findByRole('button', {
    name: /^(Reset|Сбросить)$/,
  });
  const boxes = [
    ...canvasElement.querySelectorAll(
      '.demo-bar__back, .demo-bar__tag, .demo-bar__sub, .demo-bar__btn',
    ),
  ]
    .map((el) => {
      // The text, not its box: a squeezed caption spills out of it.
      const range = document.createRange();
      range.selectNodeContents(el);
      const text = range.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return {
        name: el.className,
        left: Math.min(box.left, text.left),
        right: Math.max(box.right, text.right),
        top: box.top,
        bottom: box.bottom,
      };
    })
    .filter((b) => b.right > b.left);
  const overlaps = boxes.flatMap((a, i) =>
    boxes
      .slice(i + 1)
      .filter(
        (b) =>
          a.left < b.right - 0.5 &&
          b.left < a.right - 0.5 &&
          a.top < b.bottom - 0.5 &&
          b.top < a.bottom - 0.5,
      )
      .map((b) => `${a.name} × ${b.name}`),
  );
  await expect(overlaps).toEqual([]);
  await expect(pastWindow(canvasElement, '.demo-bar, .demo-bar *')).toEqual([]);
};
const phone320 = { viewport: { value: 'phone320' } };
export const LargeText: Story = {
  decorators: [largeText],
  globals: phone320,
  parameters: { layout: 'fullscreen' },
  play: wraps,
};
export const LargerText: Story = {
  decorators: [largerText],
  globals: phone320,
  parameters: { layout: 'fullscreen' },
  play: wraps,
};
export const LargestText: Story = {
  decorators: [largestText],
  globals: phone320,
  parameters: { layout: 'fullscreen' },
  play: wraps,
};
export const LargestTextDark: Story = {
  ...LargestText,
  globals: { ...phone320, ...dark },
};
export const LargestTextInFrame: Story = {
  args: { framed: true },
  decorators: [largestText],
  globals: frame,
  parameters: { layout: 'fullscreen' },
  play: wraps,
};
export const LargestTextNoStore: Story = {
  args: { noStore: true },
  decorators: [largestText],
  globals: phone320,
  parameters: { layout: 'fullscreen' },
  play: wraps,
};

/** The line under the title is whole at 320 px with any text size (OCT-1551). */
const wholeLine: Story = {
  decorators: [largestText],
  globals: phone320,
  parameters: { layout: 'fullscreen' },
  play: async (ctx) => {
    // Russian loads after the first render: the 100 % check must not see English.
    await within(ctx.canvasElement).findByText(
      ctx.globals.locale === 'ru' ? 'Демо' : 'Demo',
    );
    for (const size of ['100%', '125%', '150%', '200%']) {
      document.documentElement.style.fontSize = size;
      await wraps(ctx);
      await expect({
        size,
        cut: wideTexts(ctx.canvasElement, '.demo-bar__sub'),
      }).toEqual({ size, cut: [] });
    }
  },
};
const russian = { globals: { ...phone320, locale: 'ru' } };
export const WholeLine320: Story = wholeLine;
export const WholeLine320Russian: Story = { ...wholeLine, ...russian };
export const WholeLine320InFrame: Story = {
  ...wholeLine,
  args: { framed: true },
};
export const WholeLine320InFrameRussian: Story = {
  ...WholeLine320InFrame,
  ...russian,
};
