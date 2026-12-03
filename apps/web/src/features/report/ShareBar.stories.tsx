import { useEffect, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useT } from '../../i18n';
import { ReportBar } from './AiReportCard';
import { NO_NORM, OCTOBER } from './fixtures';
import { renderReportPng } from './renderReportPng';
import { shareView } from './share';
import { ShareBar } from './ShareBar';

const TEXT = {
  happened: [
    'You ate 2 181 kcal a day on average, 81 above the target.',
    'Saturdays were above the target in all 5 weeks, by 640 kcal on average.',
    'Dinner brought 850 kcal, 39% of the day.',
    'Protein 92 g against a target of 120.',
  ],
  weight: 'By trend −0.8 kg, slower than the plan.',
  toTry: [
    'Saturdays +640 kcal: decide ahead where the main meal is.',
    'Move about 200 kcal of dinner to lunch.',
    'Pasta carbonara: more vegetables in the same plate, less pasta — the serving stays big and the density drops.',
    'Add 25–30 g of protein a day.',
  ],
};

/** Web Share on or off for the story, whatever the browser has. */
const withShare = (on: boolean) => (Story: () => React.ReactElement) => {
  Object.defineProperty(navigator, 'share', {
    value: on ? async () => {} : undefined,
    configurable: true,
  });
  return Story();
};

const meta = {
  title: 'Report/ShareBar',
  component: ShareBar,
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 480 }}>
        <ReportBar>{Story()}</ReportBar>
      </div>
    ),
  ],
  args: { data: OCTOBER, review: TEXT, title: 'October 2026', mode: 'month' },
} satisfies Meta<typeof ShareBar>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

/** 4.1: one button opens the system menu. */
export const WebShare: Story = { decorators: [withShare(true)] };
export const WebShareDark: Story = { ...WebShare, globals: dark };
/** D.1: no Web Share — download the picture, copy the text. */
export const Fallback: Story = { decorators: [withShare(false)] };
export const FallbackDark: Story = { ...Fallback, globals: dark };

function Picture({ review = TEXT as typeof TEXT | null, data = OCTOBER }) {
  const { t, num, locale } = useT();
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let live = true;
    void renderReportPng({
      view: shareView(data, review),
      title: 'October 2026',
      mode: 'month',
      locale,
      fmt: { t, num },
    }).then((blob) => live && setUrl(URL.createObjectURL(blob)));
    return () => {
      live = false;
    };
  }, [data, review, locale, t, num]);
  return url ? (
    <img
      src={url}
      alt=""
      width={360}
      height={640}
      style={{ outline: '1px solid gray' }}
    />
  ) : null;
}

/** 4.2: the PNG, 1080 × 1920 shown at 1/3; light in the dark theme too. */
export const Image: StoryObj = { render: () => <Picture /> };
export const ImageDark: StoryObj = { ...Image, globals: dark };
/** 1.6: no AI — the numbers only. */
export const ImageNoAi: StoryObj = { render: () => <Picture review={null} /> };
/** 2.7: no target — two calendar states. */
export const ImageNoNorm: StoryObj = {
  render: () => <Picture review={null} data={NO_NORM} />,
};
