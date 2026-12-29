import type { Meta, StoryObj } from '@storybook/react-vite';
import { addDays, type DayTotals } from '@oct/shared';
import { expect, fn, waitFor } from 'storybook/test';
import {
  brokenNumbers,
  largerText,
  largestText,
  largeText,
  pastBox,
  textRect,
} from '../../../.storybook/largeText';
import { KcalChart } from './KcalChart';

const day = (date: string, kcal: number): DayTotals => ({
  date,
  kcal,
  proteinG: 0,
  fatG: 0,
  carbsG: 0,
  meals: kcal ? 1 : 0,
});
const period = (from: string, kcals: number[]) =>
  kcals.map((k, i) => day(addDays(from, i), k));

const THIS_WEEK = period('2026-11-09', [1850, 2380, 1960, 1240, 0, 0, 0]);
const LAST_WEEK = period(
  '2026-11-02',
  [2050, 1890, 2600, 2200, 1720, 2900, 2400],
);
const MONTH = period('2026-11-01', [
  1980,
  2150,
  1720,
  2040,
  2210,
  1890,
  2300,
  2050,
  1850,
  2380,
  1960,
  1240,
  ...Array<number>(18).fill(0),
]);

const burnedOf = (from: string, kcals: (number | null)[]) =>
  kcals.flatMap((k, i) =>
    k === null ? [] : [{ date: addDays(from, i), activeKcal: k }],
  );

const meta = {
  title: 'Week/KcalChart',
  component: KcalChart,
  args: {
    days: THIS_WEEK,
    norm: 2100,
    today: '2026-11-12',
    mode: 'week',
    onOpenDay: fn(),
  },
  decorators: [
    (Story) => (
      <div
        style={{
          padding: 'var(--space-4)',
          background: 'var(--color-surface)',
        }}
      >
        {Story()}
      </div>
    ),
  ],
} satisfies Meta<typeof KcalChart>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 7.1 */
export const ThisWeek: Story = {};
export const ThisWeekDark: Story = { globals: { theme: 'dark' } };
/** 7.2: every day past, several over. */
export const LastWeekOver: Story = {
  args: { days: LAST_WEEK, today: '2026-11-12' },
};
export const LastWeekOverDark: Story = {
  ...LastWeekOver,
  globals: { theme: 'dark' },
};
/** 7.3: tap a bar for the value, tap again to open the day. */
export const Month: Story = {
  // A fixed today: the real one would turn the month's days into future ones some day.
  args: { days: MONTH, mode: 'month', today: '2026-11-30' },
};
export const MonthDark: Story = { ...Month, globals: { theme: 'dark' } };
/** 7.3 after a tap: the tip and the focus-ring frame on its bar; Esc or a tap outside closes it. */
export const MonthTip: Story = {
  ...Month,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: /Nov 10/ }),
    );
  },
};
export const MonthTipDark: Story = { ...MonthTip, globals: { theme: 'dark' } };
/** OCT-168 at 390 px: touch anywhere on the plot, gaps included; the 29th and 30th are future. */
export const Month390: Story = {
  args: {
    days: period('2026-11-01', [
      ...MONTH.slice(0, 12).map((d) => d.kcal),
      ...MONTH.slice(0, 12)
        .map((d) => d.kcal)
        .reverse(),
      2400,
      0,
      1700,
      2050,
      0,
      0,
    ]),
    mode: 'month',
    today: '2026-11-28',
  },
  globals: { viewport: { value: 'iphone390' } },
};
export const Month390Dark: Story = {
  ...Month390,
  globals: { ...Month390.globals, theme: 'dark' },
};
/** 7.4: 6,000 kcal against 2,000 — the axis stops at 4,000, the bar is clipped. */
export const VeryBigDay: Story = {
  args: {
    days: period('2026-11-09', [1850, 6000, 1960, 1240, 0, 0, 0]),
    norm: 2000,
  },
};
export const VeryBigDayDark: Story = {
  ...VeryBigDay,
  globals: { theme: 'dark' },
};
/** 7.5 */
export const NoNorm: Story = { args: { norm: null } };
export const NoNormDark: Story = { ...NoNorm, globals: { theme: 'dark' } };
/** 7.6 */
export const NoEntries: Story = {
  args: { days: period('2026-11-09', [0, 0, 0, 0, 0, 0, 0]) },
};
export const NoEntriesDark: Story = {
  ...NoEntries,
  globals: { theme: 'dark' },
};
/** D.3: `--chart-height-wide` from 1024 px. */
export const Desktop: Story = {
  globals: { viewport: { value: 'desktop' } },
};
export const Russian: Story = { globals: { locale: 'ru' } };
/** ADR-0048 §7 «Inside the bar»: burned share in the bar, more burned than eaten dashed above, a day without data all green, 0 kcal burned. */
export const Burned: Story = {
  args: {
    days: LAST_WEEK.map((d, i) => (i === 6 ? { ...d, kcal: 640 } : d)),
    burned: burnedOf('2026-11-02', [380, 520, null, 0, 450, 890, 1100]),
  },
};
export const BurnedDark: Story = { ...Burned, globals: { theme: 'dark' } };
/** A month where some days have no data from Health. */
export const BurnedMonth: Story = {
  args: {
    ...Month.args,
    burned: burnedOf('2026-11-01', [
      450,
      520,
      null,
      null,
      610,
      780,
      300,
      410,
      560,
      480,
      2100,
      600,
    ]),
  },
};
export const BurnedMonthDark: Story = {
  ...BurnedMonth,
  globals: { theme: 'dark' },
};
/** 320 px: no horizontal scroll with the legend and the average line. */
export const BurnedMonth320: Story = {
  ...BurnedMonth,
  globals: { viewport: { value: 'phone320' } },
};
export const BurnedMonth320Dark: Story = {
  ...BurnedMonth320,
  globals: { ...BurnedMonth320.globals, theme: 'dark' },
};
/** Burned above the norm on days over it: the hatch stays on top of the burned layer. */
export const BurnedOverNorm: Story = {
  args: {
    days: LAST_WEEK,
    burned: burnedOf('2026-11-02', [380, 520, 2400, 0, 450, 3100, 600]),
  },
};
export const BurnedOverNormDark: Story = {
  ...BurnedOverNorm,
  globals: { theme: 'dark' },
};
/** 320 px: with large text the values under the axis hide instead of running together. */
export const Burned320: Story = {
  ...Burned,
  globals: { viewport: { value: 'phone320' } },
};
export const BurnedRussian: Story = { ...Burned, globals: { locale: 'ru' } };
/** Design OCT-164 «Mirror»: eaten up, burned down from the same baseline, each on its own scale. */
export const Mirror: Story = { args: { ...Burned.args, style: 'mirror' } };
export const MirrorDark: Story = { ...Mirror, globals: { theme: 'dark' } };
export const MirrorMonth: Story = {
  args: { ...BurnedMonth.args, style: 'mirror' },
};
export const MirrorMonthDark: Story = {
  ...MirrorMonth,
  globals: { theme: 'dark' },
};
export const Mirror320: Story = {
  ...Mirror,
  globals: { viewport: { value: 'phone320' } },
};
export const MirrorMonth320: Story = {
  ...MirrorMonth,
  globals: { viewport: { value: 'phone320' } },
};
export const MirrorDesktop: Story = {
  ...Mirror,
  globals: { viewport: { value: 'desktop' } },
};
/** A month with a long run of days without Health data and a 3,100 kcal day. */
const GAPPY_MONTH = burnedOf('2026-11-01', [
  450,
  520,
  null,
  null,
  null,
  null,
  null,
  null,
  410,
  3100,
  480,
  600,
]);

/** Design OCT-164 «Two bands»: eaten as before, burned in its own band below on its own scale. */
export const Bands: Story = { args: { ...Burned.args, style: 'bands' } };
export const BandsDark: Story = { ...Bands, globals: { theme: 'dark' } };
export const BandsMonth: Story = {
  args: { ...BurnedMonth.args, style: 'bands' },
};
export const BandsMonthDark: Story = {
  ...BandsMonth,
  globals: { theme: 'dark' },
};
export const Bands320: Story = {
  ...Bands,
  globals: { viewport: { value: 'phone320' } },
};
export const BandsMonth320: Story = {
  ...BandsMonth,
  globals: { viewport: { value: 'phone320' } },
};
/** Big burned days stay inside their band; days without data are grey dashes. */
export const BandsGaps: Story = {
  args: { ...BandsMonth.args, burned: GAPPY_MONTH },
};
export const BandsGapsDark: Story = {
  ...BandsGaps,
  globals: { theme: 'dark' },
};
export const BandsDesktop: Story = {
  ...Bands,
  globals: { viewport: { value: 'desktop' } },
};

/** Design OCT-164 «Lines»: the trend of eaten and of burned; today is a dashed point apart. */
export const Lines: Story = { args: { ...Burned.args, style: 'lines' } };
export const LinesDark: Story = { ...Lines, globals: { theme: 'dark' } };
export const LinesMonth: Story = {
  args: { ...BurnedMonth.args, style: 'lines' },
};
export const LinesMonthDark: Story = {
  ...LinesMonth,
  globals: { theme: 'dark' },
};
export const Lines320: Story = {
  ...Lines,
  globals: { viewport: { value: 'phone320' } },
};
export const LinesMonth320: Story = {
  ...LinesMonth,
  globals: { viewport: { value: 'phone320' } },
};
/** Days without data break the line and have no point. */
export const LinesGaps: Story = {
  args: { ...LinesMonth.args, burned: GAPPY_MONTH },
};
export const LinesGapsDark: Story = {
  ...LinesGaps,
  globals: { theme: 'dark' },
};
export const LinesDesktop: Story = {
  ...Lines,
  globals: { viewport: { value: 'desktop' } },
};

/** OCT-1438: large text: the month's labels keep 4 px apart and stay in the card. */
const labelsFit: Story['play'] = async ({ canvasElement }) => {
  await waitFor(() =>
    expect(canvasElement.querySelector('.kchart__axis')).not.toBeNull(),
  );
  const labels = [...canvasElement.querySelectorAll('.kchart__label')]
    .filter((l) => l.textContent && getComputedStyle(l).visibility !== 'hidden')
    .map((l) => ({ day: l.textContent, ...textRect(l) }));
  await expect(labels.length).toBeGreaterThan(3);
  await expect(
    labels.flatMap((l, i) => {
      const next = labels[i + 1];
      return next && next.left - l.right < 4
        ? [`${l.day} / ${next.day} ${(next.left - l.right).toFixed(1)}px`]
        : [];
    }),
  ).toEqual([]);
  // The story's own frame stands for the card.
  await expect(pastBox(canvasElement, ':scope > div:has(> .kchart)')).toEqual(
    [],
  );
};
const monthAt = (
  today: string,
  text: typeof largestText,
  from = '2026-11-01',
  days = 30,
): Story => ({
  args: {
    days: period(from, Array<number>(days).fill(1900)),
    today,
    mode: 'month',
  },
  globals: { viewport: { value: 'phone320' } },
  decorators: [text],
  play: labelsFit,
});
export const Month320LargestText: Story = monthAt('2026-11-12', largestText);
export const Month320LargestTextRussian: Story = {
  ...Month320LargestText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};
/** 4 days from today. */
export const MonthNear320LargestText: Story = monthAt(
  '2026-11-14',
  largestText,
);
export const Month320LargerText: Story = monthAt('2026-11-12', largerText);
export const Month320LargeText: Story = monthAt('2026-11-12', largeText);
export const MonthEnd320LargestText: Story = monthAt(
  '2026-12-31',
  largestText,
  '2026-12-01',
  31,
);
/** The last label of a month that is over. */
export const MonthOver320LargestText: Story = monthAt(
  '2027-01-05',
  largestText,
);

/** OCT-1450: large text: the tip of any day wraps inside the card, clear of what is above the chart. */
const tipsFit: Story['play'] = async ({ canvasElement, userEvent }) => {
  await waitFor(() =>
    expect(canvasElement.querySelector('.kchart__hit')).not.toBeNull(),
  );
  for (const chart of canvasElement.querySelectorAll('.kchart')) {
    const bars = chart.querySelectorAll('.kchart__hit');
    for (const i of [0, 14, bars.length - 1]) {
      await userEvent.click(bars[i]!);
      const tip = chart.querySelector('.kchart__tip')!;
      await expect(tip).toBeVisible();
      // The story's own frame stands for the card.
      await expect(
        pastBox(canvasElement, ':scope > div:has(> .kchart)'),
      ).toEqual([]);
      await expect(pastBox(chart as HTMLElement, '.kchart__tip')).toEqual([]);
      await expect(brokenNumbers(tip)).toEqual([]);
      // As high as the one-line tip: a second line grows down, over the bars.
      await expect(
        chart.getBoundingClientRect().top - tip.getBoundingClientRect().top,
      ).toBeLessThanOrEqual(8.5);
    }
  }
};
export const MonthTip320LargestText: Story = {
  args: {
    days: period('2026-11-01', Array<number>(30).fill(2888)),
    norm: 2800,
    today: '2026-11-30',
    mode: 'month',
  },
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: tipsFit,
};
export const MonthTip320LargestTextRussian: Story = {
  ...MonthTip320LargestText,
  globals: { ...MonthTip320LargestText.globals, locale: 'ru' },
};
export const MonthTip320LargerText: Story = {
  ...MonthTip320LargestText,
  decorators: [largerText],
};
export const MonthTip320LargerTextRussian: Story = {
  ...MonthTip320LargestTextRussian,
  decorators: [largerText],
};
export const MonthTipNoNorm320LargestText: Story = {
  ...MonthTip320LargestText,
  args: { ...MonthTip320LargestText.args, norm: null },
};
/** Every view with burned calories, the longest tip. */
export const MonthTipBurned320LargestText: Story = {
  ...MonthTip320LargestText,
  args: {
    ...MonthTip320LargestText.args,
    burned: burnedOf('2026-11-01', Array<number>(30).fill(2888)),
  },
  render: (args) => (
    <>
      {(['inBar', 'mirror', 'bands', 'lines'] as const).map((style) => (
        <KcalChart key={style} {...args} style={style} />
      ))}
    </>
  ),
};
export const MonthTipBurned320LargestTextRussian: Story = {
  ...MonthTipBurned320LargestText,
  globals: { ...MonthTip320LargestText.globals, locale: 'ru' },
};
export const MonthTipBurned320LargerText: Story = {
  ...MonthTipBurned320LargestText,
  decorators: [largerText],
};
export const MonthTipBurned320LargerTextRussian: Story = {
  ...MonthTipBurned320LargestTextRussian,
  decorators: [largerText],
};
/** The usual text size: only this longest tip takes a second line. */
export const MonthTipBurned320: Story = {
  ...MonthTipBurned320LargestText,
  decorators: [],
};
