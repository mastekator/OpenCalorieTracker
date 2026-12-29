import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor } from 'storybook/test';
import { addDays, weightTrend, type Weighing } from '@oct/shared';
import {
  brokenNumbers,
  largerText,
  largestText,
  pastBox,
} from '../../../.storybook/largeText';
import { axisStart, periodStart } from './weightScale';
import { WeightChart } from './WeightChart';

const TODAY = '2026-11-16';
const FROM = periodStart(TODAY, 'quarter')!;
const POINTS: Weighing[] = Array.from({ length: 40 }, (_, i) => ({
  date: addDays(FROM, Math.round(i * 2.3)),
  weightKg: Math.round((82 - i * 0.05 + ((i * 7) % 5) * 0.2) * 10) / 10,
}));
/** Four weigh-ins over the last four days, in a «3 months» period. */
const SHORT: Weighing[] = [82.4, 82.1, 82.3, 82.6].map((weightKg, i) => ({
  date: addDays(TODAY, i - 3),
  weightKg,
}));
/** Every other day for three weeks. */
const WEEKS: Weighing[] = POINTS.slice(-10).map((p, i) => ({
  ...p,
  date: addDays(TODAY, (i - 9) * 2),
}));
const start = (points: readonly Weighing[], from: string | null = FROM) =>
  axisStart(points[0]!.date, from, TODAY);
const DAILY: Weighing[] = Array.from({ length: 1200 }, (_, i) => ({
  date: addDays(TODAY, i - 1199),
  weightKg: Math.round((90 - i * 0.008 + ((i * 7) % 9) * 0.15) * 10) / 10,
}));

const meta = {
  title: 'Screens/Weight/WeightChart',
  component: WeightChart,
  decorators: [
    (Story) => (
      <div
        style={{
          maxWidth: 'var(--content-max-width)',
          paddingTop: 'var(--space-12)',
        }}
      >
        {Story()}
      </div>
    ),
  ],
  args: {
    points: POINTS,
    trend: weightTrend(POINTS),
    start: FROM,
    today: TODAY,
    units: 'metric',
    target: 78,
    label: 'Weight chart',
    selected: null,
    onSelect: fn(),
    onEdit: fn(),
  },
} satisfies Meta<typeof WeightChart>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

export const Quarter: Story = {};
export const QuarterDark: Story = { globals: dark };
/** A weighing picked: line, ring, tip. */
export const Picked: Story = { args: { selected: POINTS[20]!.date } };
export const PickedDark: Story = { ...Picked, globals: dark };
/** The last weighing: the tip sits at the right edge, its padding and chevron intact. */
export const PickedLast: Story = { args: { selected: POINTS.at(-1)!.date } };
export const PickedLastDark: Story = { ...PickedLast, globals: dark };
export const PickedLastRussian: Story = {
  ...PickedLast,
  globals: { locale: 'ru' },
};
/** The goal far below the data: the axis widens to it (AC-9.24). */
export const FarGoal: Story = { args: { target: 65 } };
export const NoGoal: Story = { args: { target: null } };
/** Under three weighings in the history: dots, no trend. */
export const NoTrend: Story = {
  args: {
    points: POINTS.slice(-2),
    trend: null,
    start: start(POINTS.slice(-2)),
  },
};
export const NoTrendDark: Story = { ...NoTrend, globals: dark };
/** One weighing: the narrowest axis, 5 days to today. */
export const One: Story = {
  args: {
    points: POINTS.slice(-1),
    trend: null,
    start: start([POINTS.at(-1)!]),
  },
};
export const OneDark: Story = { ...One, globals: dark };
/** A history of four days in «3 months»: the axis starts at it, a label per day. */
export const ShortHistory: Story = {
  args: { points: SHORT, trend: weightTrend(SHORT), start: start(SHORT) },
};
export const ShortHistoryDark: Story = { ...ShortHistory, globals: dark };
/** Three weeks: a label every week, back from today. */
export const Weeks: Story = {
  args: {
    points: WEEKS,
    trend: weightTrend(WEEKS),
    start: start(WEEKS, periodStart(TODAY, 'month')),
  },
};
export const WeeksDark: Story = { ...Weeks, globals: dark };
/** «Year» over a year of weighings: every 3rd month start, January as the year. */
export const Year: Story = {
  args: {
    points: DAILY.slice(-366),
    trend: weightTrend(DAILY)!.slice(-366),
    start: periodStart(TODAY, 'year')!,
    target: null,
  },
};
export const YearDark: Story = { ...Year, globals: dark };
/** Over 400 weighings: only the trend; Jan 1 of each year under the plot. */
export const ManyOnlyTrend: Story = {
  args: {
    points: DAILY,
    trend: weightTrend(DAILY),
    start: start(DAILY, null),
    target: null,
  },
};
export const ManyOnlyTrendDark: Story = { ...ManyOnlyTrend, globals: dark };

/** The report's chart (OCT-153 2.8): the plan dashed, a jump ringed, no goal line. */
export const PlanAndJump: Story = {
  args: {
    points: WEEKS,
    trend: weightTrend(WEEKS),
    start: WEEKS[0]!.date,
    target: null,
    plan: { fromKg: 81.6, toKg: 80.4 },
    marked: [WEEKS[4]!.date],
  },
};
export const PlanAndJumpDark: Story = { ...PlanAndJump, globals: dark };

/** OCT-1327: the label is inside the plot and off every dot and the trend. */
const labelSeen: Story['play'] = async ({ canvasElement }) => {
  const $ = (selector: string) => canvasElement.querySelector(selector)!;
  await waitFor(() => expect($('.wchart__goal-label')).toBeTruthy());
  const label = $('.wchart__goal-label');
  await expect(label).toBeVisible();
  const box = label.getBoundingClientRect();
  const plot = $('.wchart__plot').getBoundingClientRect();
  await expect(box.left).toBeGreaterThanOrEqual(plot.left);
  await expect(box.right).toBeLessThanOrEqual(plot.right);
  await expect(box.top).toBeGreaterThanOrEqual(plot.top);
  await expect(box.bottom).toBeLessThanOrEqual(plot.bottom);
  const covered: string[] = [];
  const check = (name: string, x: number, y: number, r: number) => {
    const dx = Math.max(box.left - x, 0, x - box.right);
    const dy = Math.max(box.top - y, 0, y - box.bottom);
    if (Math.hypot(dx, dy) < r) covered.push(`${name} ${x} ${y}`);
  };
  const inPlot = (x: number, y: number) =>
    [
      plot.left + (x / 1000) * plot.width,
      plot.top + (y / 1000) * plot.height,
    ] as const;
  const dots = $('.wchart__dots');
  const dotR = parseFloat(getComputedStyle(dots).strokeWidth) / 2;
  for (const m of dots.getAttribute('d')!.matchAll(/M([\d.]+) ([\d.]+)/g))
    check('dot', ...inPlot(Number(m[1]), Number(m[2])), dotR);
  const trend = $('.wchart__trend') as SVGPathElement;
  const length = trend.getTotalLength();
  for (let i = 0; i <= 1000; i++) {
    const p = trend.getPointAtLength((length * i) / 1000);
    check('trend', ...inPlot(p.x, p.y), 1);
  }
  const last = $('.wchart__last').getBoundingClientRect();
  check(
    'last',
    last.left + last.width / 2,
    last.top + last.height / 2,
    last.width / 2,
  );
  await expect(covered).toEqual([]);
};
/** To gain: the first weighings are at the goal, then they leave it. */
const LEAVING: Weighing[] = POINTS.map((p, i) => ({
  ...p,
  weightKg: Math.round((78.2 + i * 0.09 + ((i * 7) % 5) * 0.1) * 10) / 10,
  bodyFatPct: Math.round((22.2 + i * 0.07 + ((i * 7) % 5) * 0.1) * 10) / 10,
}));
const fatTrend = (points: readonly Weighing[]) =>
  weightTrend(points.map((p) => ({ ...p, weightKg: p.bodyFatPct! })));
export const GoalAtStart: Story = {
  args: { points: LEAVING, trend: weightTrend(LEAVING) },
  play: labelSeen,
};
export const GoalAtStartDark: Story = { ...GoalAtStart, globals: dark };
export const FatGoalAtStart: Story = {
  args: { fat: true, points: LEAVING, trend: fatTrend(LEAVING), target: 22 },
  play: labelSeen,
};
export const FatGoalAtStartRussianDark: Story = {
  ...FatGoalAtStart,
  globals: { ...dark, locale: 'ru' },
};
/** The first weighings on both sides of the goal: the label goes to the right. */
const AROUND: Weighing[] = LEAVING.map((p, i) => ({
  ...p,
  bodyFatPct:
    i < 14
      ? 22 + (i % 2 ? 0.4 : -0.4)
      : Math.round((22 + (i - 13) * 0.15) * 10) / 10,
}));
export const FatGoalAround: Story = {
  args: { fat: true, points: AROUND, trend: fatTrend(AROUND), target: 22 },
  play: labelSeen,
};
export const FatGoalAroundRussianDark: Story = {
  ...FatGoalAround,
  globals: { ...dark, locale: 'ru' },
};
/** To maintain: weighings hug the goal all along, so the label is not shown. */
const HUGGING: Weighing[] = POINTS.map((p, i) => ({
  ...p,
  // One day off widens the axis, so the rest stay close to the line.
  weightKg: i === 20 ? 79.5 : 78 + [0.1, -0.1, 0.2, -0.2][i % 4]!,
}));
export const NoRoomForGoal: Story = {
  args: { points: HUGGING, trend: weightTrend(HUGGING) },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector('.wchart__goal-label')).toBeTruthy(),
    );
    await expect(
      canvasElement.querySelector('.wchart__goal-label'),
    ).not.toBeVisible();
    await expect(canvasElement.querySelector('.wchart__goal')).toBeTruthy();
  },
};
export const NoRoomForGoalDark: Story = { ...NoRoomForGoal, globals: dark };

/** OCT-1450: the longest values, the highest weighing first. */
const HEAVY: Weighing[] = POINTS.map((p, i) => ({
  ...p,
  weightKg: Math.round((128.8 - i * 0.1) * 10) / 10,
  bodyFatPct: Math.round((38.8 - i * 0.1) * 10) / 10,
}));
/** Large text: the tip of any weighing wraps inside the card, off the title and over the axis. */
const tipsFit: Story['play'] = async ({ args, canvasElement, userEvent }) => {
  await waitFor(() =>
    expect(canvasElement.querySelectorAll('.wchart__tip')).toHaveLength(3),
  );
  for (const card of canvasElement.querySelectorAll<HTMLElement>('section')) {
    await expect(pastBox(canvasElement, 'section')).toEqual([]);
    const tip = card.querySelector<HTMLElement>('.wchart__tip')!;
    const box = tip.getBoundingClientRect();
    await expect(pastBox(card, '.wchart__tip')).toEqual([]);
    await expect(brokenNumbers(tip)).toEqual([]);
    await expect(box.height).toBeGreaterThanOrEqual(44);
    await expect(box.top).toBeGreaterThanOrEqual(
      card.querySelector('h2')!.getBoundingClientRect().bottom,
    );
    // Nothing lies over the tip, the axis labels included, and every line of it opens the weighing.
    tip.scrollIntoView({ block: 'center' });
    const seen = tip.getBoundingClientRect();
    for (const x of [seen.left + 8, seen.right - 8])
      for (const y of [seen.top + 8, seen.bottom - 8])
        await expect(tip.contains(document.elementFromPoint(x, y))).toBe(true);
    await userEvent.click(tip);
    await expect(args.onEdit).toHaveBeenLastCalledWith(card.dataset.date);
  }
};
export const Tips320LargestText: Story = {
  args: {
    points: HEAVY,
    trend: weightTrend(HEAVY),
    target: null,
    // Every weighing's day is before today, the last one at the right edge.
    today: HEAVY.at(-1)!.date,
  },
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  parameters: { layout: 'fullscreen' },
  // The first, a middle and the last weighing, each in its own card.
  render: (args) => (
    <>
      {[0, 20, 39].map((i) => (
        <section
          key={i}
          data-date={HEAVY[i]!.date}
          style={{ margin: 'var(--space-4)', padding: 'var(--space-4)' }}
        >
          <h2 style={{ marginBottom: 'var(--space-12)' }}>Title</h2>
          <WeightChart {...args} selected={HEAVY[i]!.date} />
        </section>
      ))}
    </>
  ),
  play: tipsFit,
};
export const Tips320LargestTextRussian: Story = {
  ...Tips320LargestText,
  globals: { ...Tips320LargestText.globals, locale: 'ru' },
};
export const Tips320LargerText: Story = {
  ...Tips320LargestText,
  decorators: [largerText],
};
export const Tips320LargerTextRussian: Story = {
  ...Tips320LargestTextRussian,
  decorators: [largerText],
};
export const Tips390LargestText: Story = {
  ...Tips320LargestText,
  globals: { viewport: { value: 'iphone390' } },
};
export const Tips390LargestTextRussian: Story = {
  ...Tips320LargestText,
  globals: { viewport: { value: 'iphone390' }, locale: 'ru' },
};
const FAT_ARGS = { fat: true, trend: fatTrend(HEAVY) };
export const FatTips320LargestText: Story = {
  ...Tips320LargestText,
  args: { ...Tips320LargestText.args, ...FAT_ARGS },
};
export const FatTips320LargestTextRussian: Story = {
  ...Tips320LargestTextRussian,
  args: { ...Tips320LargestText.args, ...FAT_ARGS },
};
export const FatTips390LargestText: Story = {
  ...Tips390LargestText,
  args: { ...Tips320LargestText.args, ...FAT_ARGS },
};
