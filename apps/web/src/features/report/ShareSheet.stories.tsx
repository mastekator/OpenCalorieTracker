import { useEffect, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen } from 'storybook/test';
import { addDays, type ReportDataV2, type ReviewTextV2 } from '@oct/shared';
import { useReviewFormat } from './templateReview';
import { exportDoc } from './export/exportDoc';
import { renderImage } from './export/image';
import { renderPdf } from './export/pdfPages';
import { renderStories } from './export/stories';
import {
  activeMonth,
  activityReason,
  BY_WEIGHT,
  draftOf,
  fatMonth,
  lose,
  LONG_DISH,
  NO_NORM,
  REVIEW_V2,
} from './fixtures';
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
const series = () => localStorage.setItem(WAY_KEY, 'stories');
/** «Story series» while the frames are drawn. */
export const Preparing: Story = {
  beforeEach: series,
  args: {
    renderFrames: async (_blocks, _format, onProgress) => {
      onProgress(4, 9);
      return new Promise(() => {});
    },
  },
};
export const PreparingDark: Story = { ...Preparing, globals: dark };
export const PreparingRussian: Story = {
  ...Preparing,
  globals: { locale: 'ru' },
};
/** «PDF» while the pages are drawn. */
export const PreparingPdf: Story = {
  beforeEach: () => localStorage.setItem(WAY_KEY, 'pdf'),
  args: {
    renderPages: async (_blocks, _format, onProgress) => {
      onProgress(2, 4);
      return new Promise(() => {});
    },
  },
};
export const PreparingPdfDark: Story = { ...PreparingPdf, globals: dark };
/** The browser cannot send several files. */
export const DownloadAll: Story = {
  beforeEach: () => {
    series();
    const own = Object.getOwnPropertyDescriptor(navigator, 'canShare');
    Object.defineProperty(navigator, 'canShare', {
      value: () => false,
      configurable: true,
    });
    return () => {
      if (own) Object.defineProperty(navigator, 'canShare', own);
      else Reflect.deleteProperty(navigator, 'canShare');
    };
  },
};
export const DownloadAllDark: Story = { ...DownloadAll, globals: dark };
export const SeriesDesktop: Story = { beforeEach: series, globals: desktop };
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
  frames = false,
  pdf = false,
}) {
  const f = useReviewFormat('metric');
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    const abort = new AbortController();
    const format = {
      ...f,
      units: 'metric' as const,
      title: 'October 2026',
      mode: 'month' as const,
    };
    const doc = exportDoc(data, review, { personal }, format);
    const draw = async () =>
      pdf
        ? [await renderPdf(doc, format, () => {}, abort.signal)]
        : frames
          ? renderStories(doc, format, () => {}, abort.signal)
          : [await renderImage(doc, format)];
    draw().then(
      (blobs) =>
        !abort.signal.aborted &&
        setUrls(blobs.map((blob) => URL.createObjectURL(blob))),
      (err) => {
        if (!abort.signal.aborted) throw err;
      },
    );
    return () => abort.abort();
    // `f` is new on every render.
  }, [data, review, personal, frames, pdf, f.locale, f.t]);
  if (pdf)
    return urls.map((url) => (
      <iframe
        key={url}
        src={url}
        title="PDF"
        style={{ width: '100%', height: '90vh', border: 0 }}
      />
    ));
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-4)' }}>
      {urls.map((url) => (
        <img
          key={url}
          src={url}
          alt=""
          width={360}
          style={{ outline: '1px solid gray', display: 'block' }}
        />
      ))}
    </div>
  );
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
const EXTREME: ReportDataV2 = {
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
};
/** 92 days and the longest names. */
export const ImageExtreme: StoryObj = {
  render: () => <Picture data={EXTREME} review={LONG_REVIEW} />,
};

/** 6: the story series at 1/3; light in the dark theme too. */
export const Frames: StoryObj = { render: () => <Picture frames /> };
export const FramesDark: StoryObj = { ...Frames, globals: dark };
export const FramesRussian: StoryObj = { ...Frames, globals: { locale: 'ru' } };
export const FramesNoAi: StoryObj = {
  render: () => <Picture frames review={null} />,
};
export const FramesWithoutWeight: StoryObj = {
  render: () => <Picture frames personal={false} />,
};
export const FramesNoNorm: StoryObj = {
  render: () => <Picture frames review={null} data={NO_NORM} />,
};
export const FramesExtreme: StoryObj = {
  render: () => <Picture frames data={EXTREME} review={LONG_REVIEW} />,
};

/** 7: the PDF in the browser's own viewer. */
export const Pdf: StoryObj = { render: () => <Picture pdf /> };
export const PdfRussian: StoryObj = { ...Pdf, globals: { locale: 'ru' } };
export const PdfNoAi: StoryObj = {
  render: () => <Picture pdf review={null} />,
};
export const PdfWithoutWeight: StoryObj = {
  render: () => <Picture pdf personal={false} />,
};
export const PdfExtreme: StoryObj = {
  render: () => <Picture pdf data={EXTREME} review={LONG_REVIEW} />,
};

/** OCT-1102: the switch names body composition; the image has its rows. */
const BODY = fatMonth(0, lose(0.4), -0.15).data;
export const WithBody: Story = { args: { data: BODY } };
export const WithBodyDark: Story = { ...WithBody, globals: dark };
export const WithBodyRussian: Story = {
  ...WithBody,
  globals: { locale: 'ru' },
};
export const ImageBody: StoryObj = {
  render: () => <Picture data={BODY as ReportDataV2} review={null} />,
};
export const ImageBodyRussian: StoryObj = {
  ...ImageBody,
  globals: { locale: 'ru' },
};
export const ImageBodyWithoutWeight: StoryObj = {
  render: () => (
    <Picture data={BODY as ReportDataV2} review={null} personal={false} />
  ),
};

/** OCT-1339: activity with the weight, alone, and its card in every export. */
export const WithActivity: Story = {
  args: { data: activityReason('dropped') },
};
export const WithActivityRussian: Story = {
  ...WithActivity,
  globals: { locale: 'ru', ...dark },
};
export const OnlyActivity: Story = {
  args: { data: { ...activeMonth('dropped'), personal: null } },
};
export const OnlyActivityRussian: Story = {
  ...OnlyActivity,
  globals: { locale: 'ru', ...dark },
};
const ACTIVE = activityReason('profile_low');
export const ImageActivity: StoryObj = {
  render: () => <Picture data={ACTIVE} />,
};
export const ImageActivityRussian: StoryObj = {
  render: () => <Picture data={ACTIVE} review={null} />,
  globals: { locale: 'ru' },
};
export const ImageActivityOff: StoryObj = {
  render: () => <Picture data={ACTIVE} personal={false} />,
};
export const FramesActivity: StoryObj = {
  render: () => <Picture frames data={ACTIVE} review={null} />,
};
export const FramesActivityRussian: StoryObj = {
  ...FramesActivity,
  globals: { locale: 'ru' },
};
export const PdfActivity: StoryObj = {
  render: () => <Picture pdf data={ACTIVE} />,
};
