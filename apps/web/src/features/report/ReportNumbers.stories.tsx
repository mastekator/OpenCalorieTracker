import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import {
  dishesOf,
  dishMealsOf,
  EMPTY,
  LONG_DISH,
  lose,
  MONTH_DISH_MEALS,
  NO_NORM,
  OCTOBER,
  SKEWED,
  WEEK,
  weightMonth,
} from './fixtures';
import { WeightPeriodCard } from './WeightPeriodCard';
import { ReportNumbers } from './ReportNumbers';

const month = weightMonth(-0.2, lose(0.4), true);
const BY_MONTH = {
  ...month,
  data: { ...month.data, dishes: dishesOf(MONTH_DISH_MEALS) },
};

const meta = {
  title: 'Report/ReportNumbers',
  component: ReportNumbers,
  args: {
    data: BY_MONTH.data,
    mode: 'month',
    units: 'metric',
    onOpenDay: fn(),
    weight: (
      <WeightPeriodCard
        {...BY_MONTH}
        units="metric"
        onOpenWeight={fn()}
        onSetGoal={fn()}
      />
    ),
  },
} satisfies Meta<typeof ReportNumbers>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

const openAll: Story['play'] = async ({ canvasElement }) => {
  // The dictionary loads first.
  await within(canvasElement).findByRole('heading', { level: 2 });
  for (const row of canvasElement.querySelectorAll('summary'))
    await userEvent.click(row);
  for (const row of canvasElement.querySelectorAll('details'))
    await expect(row.open).toBe(true);
};
const w320 = { viewport: { value: 'phone320' } };

/** OCT-925 §1: six folded rows, one number in each. */
export const Month: Story = {};
export const MonthDark: Story = { globals: dark };
export const MonthRussian: Story = { globals: { locale: 'ru' } };
export const MonthNarrow: Story = { globals: { ...w320, locale: 'ru' } };
/** All open; days above fold after 6. */
export const Open: Story = { play: openAll };
export const OpenDark: Story = { ...Open, globals: dark };
export const OpenRussian: Story = { ...Open, globals: { locale: 'ru' } };
/** A dish name of 80 characters with a word of 40. */
export const OpenLong: Story = {
  ...Open,
  args: {
    data: {
      ...BY_MONTH.data,
      dishes: dishesOf(
        dishMealsOf([
          [LONG_DISH, 18, 290, 250, 'breakfast'],
          ['Latte', 16, 60, 250, 'snack'],
        ]),
      ),
    },
  },
  globals: w320,
};
/** 320 px, text at 150 %: the number goes under the date or the name, neither breaks. */
export const OpenLargeText: Story = {
  ...Open,
  args: OpenLong.args,
  beforeEach: () => {
    document.documentElement.style.fontSize = '150%';
    return () => document.documentElement.style.removeProperty('font-size');
  },
  globals: { ...w320, locale: 'ru' },
};
export const OpenLargeTextDark: Story = {
  ...OpenLargeText,
  globals: { ...w320, ...dark },
};
/** No weight: five rows. */
export const NoWeight: Story = { args: { data: OCTOBER, weight: null } };
export const Week: Story = {
  args: { data: WEEK, mode: 'week', weight: null },
};
/** 2.3: protein below and fat above the target's share. */
export const Skewed: Story = {
  args: { data: SKEWED, mode: 'week', weight: null },
  play: openAll,
};
export const SkewedDark: Story = { ...Skewed, globals: dark };
/** 2.6: the norm changed inside the period. */
export const NormChanged: Story = {
  args: { data: { ...OCTOBER, normChanged: true }, weight: null },
  play: openAll,
};
export const NormChangedDark: Story = { ...NormChanged, globals: dark };
/** 2.7: no norm: averages and totals only. */
export const NoNorm: Story = {
  args: { data: NO_NORM, mode: 'week', weight: null },
  play: openAll,
};
export const NoNormDark: Story = { ...NoNorm, globals: dark };
/** No entries: the disclaimer only. */
export const Empty: Story = {
  args: { data: EMPTY, mode: 'week', weight: null },
};
export const EmptyDark: Story = { ...Empty, globals: dark };
