import { useEffect, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen } from 'storybook/test';
import { addDays, type ReportDataV2, type ReviewTextV2 } from '@oct/shared';
import { useReviewFormat } from './templateReview';
import { exportDoc } from './export/exportDoc';
import { renderImage } from './export/image';
import { BY_WEIGHT, draftOf, LONG_DISH, NO_NORM, REVIEW_V2 } from './fixtures';
import { PERSONAL_KEY, ShareSheet, WAY_KEY } from './ShareSheet';

const item = (text: string, step: string | null = null) => ({
  ref: { days: ['2026-10-03'] },
  text,
  step,
});
const REVIEW: ReviewTextV2 = {
  ...REVIEW_V2,
  good: [item('Entries on 28 of 31 days.')],
  improve: [
    item(
      'Saturdays are above the target.',
      'Decide on Friday where the main meal is.',
    ),
    item(
      'Protein averaged 98 of 120 g.',
      'Add cottage cheese or eggs to breakfast.',
    ),
  ],
  gaps: [item('3 days without entries.', 'Turn on the evening reminder.')],
};

const meta = {
  title: 'Report/ShareSheet',
  component: ShareSheet,
  beforeEach: () => {
    localStorage.removeItem(WAY_KEY);
    localStorage.removeItem(PERSONAL_KEY);
  },
  args: {
    open: true,
    onClose: fn(),
    data: BY_WEIGHT.slower,
    review: REVIEW,
    title: 'October 2026',
    mode: 'month',
    units: 'metric',
  },
} satisfies Meta<typeof ShareSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** 4: the long image, the weight and the personal data are on. */
export const Default: Story = {};
export const DefaultDark: Story = { globals: dark };
export const Russian: Story = { globals: { locale: 'ru' } };
export const Desktop: Story = { globals: desktop };
export const DesktopDark: Story = { globals: { ...desktop, ...dark } };
/** «As text» with the switch off. */
export const TextWithoutWeight: Story = {
  beforeEach: () => {
    localStorage.setItem(WAY_KEY, 'text');
    localStorage.setItem(PERSONAL_KEY, '0');
  },
};
/** Neither the weight nor the profile in the report: no switch. */
export const NothingPersonal: Story = { args: { data: BY_WEIGHT.off } };
/** The smallest phone: nothing scrolls sideways. */
export const Narrow: Story = {
  globals: { locale: 'ru' },
  decorators: [
    (Story) => (
      <>
        <style>{'dialog.sheet { width: 320px; }'}</style>
        {Story()}
      </>
    ),
  ],
  play: async () => {
    const dialog = await screen.findByRole('dialog');
    await screen.findByRole('switch');
    for (const el of [dialog, ...dialog.querySelectorAll('div')])
      await expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth + 1);
  },
};
/** The picture could not be drawn. */
export const Failed: Story = {
  args: { render: () => Promise.reject(new Error('canvas')) },
};

function Picture({
  data = BY_WEIGHT.slower as ReportDataV2,
  review = REVIEW as ReviewTextV2 | null,
  personal = true,
}) {
  const f = useReviewFormat('metric');
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let live = true;
    const format = {
      ...f,
      units: 'metric' as const,
      title: 'October 2026',
      mode: 'month' as const,
    };
    void renderImage(
      exportDoc(data, review, { personal }, format),
      format,
    ).then((blob) => live && setUrl(URL.createObjectURL(blob)));
    return () => {
      live = false;
    };
    // `f` is new on every render.
  }, [data, review, personal, f.locale, f.t]);
  return url ? (
    <img
      src={url}
      alt=""
      width={360}
      style={{ outline: '1px solid gray', display: 'block' }}
    />
  ) : null;
}

/** 5: the long image at 1/3; light in the dark theme too. */
export const Image: StoryObj = { render: () => <Picture /> };
export const ImageDark: StoryObj = { ...Image, globals: dark };
export const ImageRussian: StoryObj = {
  ...Image,
  globals: { locale: 'ru' },
};
export const ImageNoAi: StoryObj = { render: () => <Picture review={null} /> };
export const ImageWithoutWeight: StoryObj = {
  render: () => <Picture personal={false} />,
};
export const ImageNoNorm: StoryObj = {
  render: () => <Picture review={null} data={NO_NORM} />,
};

const from = '2026-08-01';
const LONG = draftOf(
  from,
  Array.from({ length: 92 }, (_, i) =>
    i % 9 === 0 ? null : i % 3 ? 2900 : 2100,
  ),
);
const LONG_REVIEW: ReviewTextV2 = {
  ...REVIEW_V2,
  takeaway: LONG_DISH,
  good: [item(LONG_DISH, LONG_DISH)],
  improve: [item(LONG_DISH, LONG_DISH), item(LONG_DISH, LONG_DISH)],
  gaps: [item(LONG_DISH)],
};
/** 92 days and the longest names. */
export const ImageExtreme: StoryObj = {
  render: () => (
    <Picture
      data={{
        ...LONG,
        to: addDays(from, 91),
        dishes: {
          ...LONG.dishes,
          frequent: Array.from({ length: 10 }, () => ({
            ...LONG.dishes.frequent[0]!,
            name: LONG_DISH,
          })),
        },
        weight: BY_WEIGHT.slower.weight,
        weightBlock: BY_WEIGHT.slower.weightBlock,
      }}
      review={LONG_REVIEW}
    />
  ),
};
