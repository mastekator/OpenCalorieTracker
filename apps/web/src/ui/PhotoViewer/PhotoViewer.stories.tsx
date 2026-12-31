import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import { largestText, pastBox } from '../../../.storybook/largeText';
import { PhotoViewer, ViewerMark } from './PhotoViewer';

/** Server test photos, served by Storybook's staticDirs as /api/photos/<id>. */
const PHOTO = '/api/photos/eggs.jpg';

type Props = { full?: string | null; title?: string };

function Demo({ full = PHOTO, title = 'Lunch, today 13:10' }: Props) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button
        type="button"
        className="viewer-open"
        style={{ width: 'var(--thumb-size)', height: 'var(--thumb-size)' }}
        aria-label="Open photo full screen"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <img src={PHOTO} alt="" />
        <ViewerMark />
      </button>
      <PhotoViewer
        open={open}
        onClose={() => setOpen(false)}
        preview={PHOTO}
        full={full}
        title={title}
        alt={`Meal photo: ${title}`}
      />
    </>
  );
}

const meta = {
  title: 'UI/PhotoViewer',
  component: Demo,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** The full photo over the preview; «×», Esc, a tap beside it or a swipe down close. */
export const Full: Story = {};
export const FullDark: Story = { globals: dark };
/** The storage setting deleted the full photo: the preview and why (OCT-429 2.3). */
export const Expired: Story = { args: { full: null } };
export const ExpiredDark: Story = { args: { full: null }, globals: dark };
/** The full photo didn't load: the preview stays, with «Try again» (OCT-429 2.4). */
export const LoadError: Story = { args: { full: '/api/photos/gone' } };
export const LoadErrorDark: Story = {
  args: { full: '/api/photos/gone' },
  globals: dark,
};
export const Russian: Story = { globals: { locale: 'ru' } };
export const Desktop: Story = { globals: desktop };
export const DesktopDark: Story = { globals: { ...desktop, ...dark } };

const GONE = '/api/photos/gone';
/** 40 characters without a space. */
const WORD = 'Homemadeblackcurrantlemonadewithmintleaf';
/** 80 characters, the longest name of a drink. */
const NAME =
  'Homemade blackcurrant lemonade with fresh mint, ginger, lime and a bit of honey.';

/** Nothing leaves the window sideways, the photo is centred and keeps a quarter of the height,
    «Try again» can be scrolled to; with the default text size nothing scrolls (OCT-1556). */
const fits: Story['play'] = async ({ args }) => {
  const find = (selector: string) =>
    document.querySelector<HTMLElement>(selector)!;
  const last = args.full === GONE ? '.viewer__retry' : '.viewer__preview';
  await waitFor(() => expect(find(last)).not.toBeNull());
  const viewer = find('.viewer');
  await expect(viewer.scrollWidth).toBeLessThanOrEqual(viewer.clientWidth);
  await expect(pastBox(document.body, '.viewer')).toEqual([]);
  const photo = find('.viewer__preview').getBoundingClientRect();
  await expect(photo.left + photo.width / 2).toBeCloseTo(
    viewer.clientWidth / 2,
    0,
  );
  await expect(photo.height).toBeGreaterThanOrEqual(
    viewer.clientHeight / 4 - 1,
  );
  // It opens at the top, with «×» in sight.
  await expect(viewer.scrollTop).toBe(0);
  if (!document.documentElement.style.fontSize)
    await expect(viewer.scrollHeight).toBeLessThanOrEqual(viewer.clientHeight);
  if (args.full !== GONE) return;
  // Scrolled to the end, «Try again» keeps the footer's space below it.
  viewer.scrollTop = viewer.scrollHeight;
  const { top, bottom } = find(last).getBoundingClientRect();
  const space = parseFloat(
    getComputedStyle(find('.viewer__foot')).paddingBottom,
  );
  await expect(space).toBeGreaterThan(0);
  await expect(top).toBeGreaterThanOrEqual(-0.5);
  await expect(innerHeight - bottom).toBeGreaterThanOrEqual(space - 0.5);
  viewer.scrollTop = 0;
};
const narrow = { viewport: { value: 'phone320' } };

/** A long word in the name of a drink wraps (OCT-1556). */
export const LongWord: Story = { args: { title: WORD }, play: fits };
export const LongWordError: Story = {
  args: { title: WORD, full: GONE },
  play: fits,
};
export const LongWordErrorDark: Story = {
  ...LongWordError,
  globals: dark,
};
export const LongWordLargestText: Story = {
  ...LongWord,
  decorators: [largestText],
  globals: narrow,
};
export const LongWordErrorLargestText: Story = {
  ...LongWordError,
  decorators: [largestText],
  globals: narrow,
};
export const LongWordDesktop: Story = { ...LongWord, globals: desktop };
export const LongName: Story = { args: { title: NAME }, play: fits };
export const LongNameErrorLargestText: Story = {
  args: { title: NAME, full: GONE },
  decorators: [largestText],
  globals: narrow,
  play: fits,
};
