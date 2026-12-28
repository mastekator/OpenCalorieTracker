import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import {
  activeMonth,
  dishesOf,
  dishMealsOf,
  DRINKS,
  EMPTY,
  LONG_DISH,
  lose,
  MONTH_DISH_MEALS,
  NO_NORM,
  OCTOBER,
  SKEWED,
  WEEK,
  weightMonth,
  WEIGHT_GAP,
} from './fixtures';
import { expectRowsReadable } from './compareCheck';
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
        today="2026-11-16"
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

/** OCT-1339: «Activity» by level; it stands after the weight. */
const openActivity: Story['play'] = async ({ canvasElement }) => {
  await within(canvasElement).findByRole('heading', { level: 2 });
  const row = canvasElement.querySelector<HTMLDetailsElement>(
    '[data-section="activity"]',
  )!;
  await userEvent.click(row.querySelector('summary')!);
  await expect(row.open).toBe(true);
  // The list clips what sticks out, so the page's width does not show it.
  const card = row.querySelector('.report-details__card')!;
  const text = document.createRange();
  text.selectNodeContents(card);
  const edge = card.getBoundingClientRect().right;
  for (const { right } of text.getClientRects())
    await expect(right).toBeLessThanOrEqual(edge);
};
const active = (...args: Parameters<typeof activeMonth>): Story => ({
  args: { data: activeMonth(...args), weight: null },
  play: openActivity,
});
export const ActivityDropped: Story = active('dropped');
export const ActivityDroppedDark: Story = {
  ...ActivityDropped,
  globals: { ...dark, locale: 'ru' },
};
export const ActivityDroppedRussian: Story = {
  ...ActivityDropped,
  globals: { ...w320, locale: 'ru' },
};
export const ActivityAbove: Story = active('above');
export const ActivityAboveDark: Story = {
  ...ActivityAbove,
  globals: { ...dark, locale: 'ru' },
};
export const ActivityAboveRussian: Story = {
  ...ActivityAbove,
  globals: { ...w320, locale: 'ru' },
};
export const ActivityUsual: Story = active('usual');
export const ActivityUsualDark: Story = {
  ...ActivityUsual,
  globals: { ...dark, locale: 'ru' },
};
export const ActivityUsualRussian: Story = {
  ...ActivityUsual,
  globals: { ...w320, locale: 'ru' },
};
export const ActivityProfileLow: Story = active('profile_low');
export const ActivityProfileLowDark: Story = {
  ...ActivityProfileLow,
  globals: { ...dark, locale: 'ru' },
};
export const ActivityProfileLowRussian: Story = {
  ...ActivityProfileLow,
  globals: { ...w320, locale: 'ru' },
};
export const ActivityNoBaseline: Story = active('no_baseline');
export const ActivityNoBaselineDark: Story = {
  ...ActivityNoBaseline,
  globals: { ...dark, locale: 'ru' },
};
export const ActivityNoBaselineRussian: Story = {
  ...ActivityNoBaseline,
  globals: { ...w320, locale: 'ru' },
};
export const ActivityGap: Story = active('gap');
export const ActivityGapDark: Story = {
  ...ActivityGap,
  globals: { ...dark, locale: 'ru' },
};
export const ActivityGapRussian: Story = {
  ...ActivityGap,
  globals: { ...w320, locale: 'ru' },
};
export const ActivityFew: Story = active('few');
export const ActivityFewDark: Story = {
  ...ActivityFew,
  globals: { ...dark, locale: 'ru' },
};
export const ActivityFewRussian: Story = {
  ...ActivityFew,
  globals: { ...w320, locale: 'ru' },
};
/** Five-digit numbers at every text size: a number goes under its label, nothing overlaps (OCT-1471). */
export const ActivityHuge: Story = {
  ...active('profile_low'),
  args: {
    data: {
      ...activeMonth('dropped', { times: 40 }),
      activity: {
        ...activeMonth('dropped', { times: 40 }).activity!,
        level: 'profile_low',
        profileKcal: 30240,
      },
    },
    weight: null,
  },
  beforeEach: OpenLargeText.beforeEach,
  play: async (context) => {
    await openActivity(context);
    await expectRowsReadable(context.canvasElement);
  },
  globals: w320,
};
export const ActivityHugeDark: Story = {
  ...ActivityHuge,
  globals: { ...w320, ...dark, locale: 'ru' },
};
/** Folded rows with a five-digit number: whole at every text size up to 200 %. */
export const RowsLargeText: Story = {
  args: { data: activeMonth('dropped', { times: 40 }) },
  beforeEach: OpenLargeText.beforeEach,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('heading', { level: 2 });
    const text = document.createRange();
    for (const size of ['100%', '150%', '175%', '200%']) {
      document.documentElement.style.fontSize = size;
      for (const row of canvasElement.querySelectorAll('summary')) {
        const arrow = row.querySelector('svg')!.getBoundingClientRect();
        // The list clips what sticks out, so the page's width does not show it.
        await expect(arrow.right).toBeLessThanOrEqual(
          row.getBoundingClientRect().right,
        );
        text.selectNodeContents(row);
        for (const { right } of text.getClientRects())
          await expect(right).toBeLessThanOrEqual(arrow.right);
        const value = row.querySelector('small');
        if (!value) continue;
        text.selectNodeContents(value);
        for (const { right } of text.getClientRects())
          await expect(right).toBeLessThanOrEqual(arrow.left);
      }
    }
  },
  globals: { ...w320, locale: 'ru' },
};
export const RowsLargeTextDark: Story = {
  ...RowsLargeText,
  globals: { ...dark, locale: 'ru' },
};
/** Android names Health Connect. */
export const ActivityAndroid: Story = {
  ...active('dropped'),
  beforeEach: () => {
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (Linux; Android 15)',
      configurable: true,
    });
    return () => Reflect.deleteProperty(navigator, 'userAgent');
  },
  play: async (context) => {
    await openActivity(context);
    await expect(
      within(context.canvasElement).getByText(/Health Connect/),
    ).toBeVisible();
  },
};
export const ActivityAndroidRussian: Story = {
  ...ActivityAndroid,
  globals: { ...dark, locale: 'ru' },
};

/** Weigh-ins over 5 days: the change in the row is marked as preliminary (ADR-0085). */
export const WeightPreliminary: Story = {
  args: {
    data: WEIGHT_GAP.preliminary.data,
    mode: 'week',
    weight: (
      <WeightPeriodCard
        {...WEIGHT_GAP.preliminary}
        units="metric"
        today="2026-11-08"
        onOpenWeight={fn()}
        onSetGoal={fn()}
      />
    ),
  },
};
export const WeightPreliminaryDark: Story = {
  ...WeightPreliminary,
  globals: dark,
};
export const WeightPreliminaryNarrow: Story = {
  ...WeightPreliminary,
  globals: w320,
};
export const WeightPreliminaryNarrowRussian: Story = {
  ...WeightPreliminary,
  globals: { ...w320, locale: 'ru' },
};

/** The kcal of drinks are a row of «Meals» (ADR-0086 §3). */
export const Drinks: Story = {
  args: { data: DRINKS, mode: 'week' },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('heading', { level: 2 });
    const meals = canvasElement.querySelector<HTMLDetailsElement>(
      '[data-section="meals"]',
    )!;
    meals.open = true;
    const row = within(meals).getByText(/^(Drinks|Напитки)$/);
    await expect(row).toBeVisible();
    meals.scrollIntoView();
  },
};
export const DrinksDark: Story = { ...Drinks, globals: dark };
export const DrinksRussian: Story = {
  ...Drinks,
  globals: { ...w320, locale: 'ru' },
};
export const DrinksRussianDark: Story = {
  ...Drinks,
  globals: { ...w320, ...dark, locale: 'ru' },
};
export const DrinksNarrow: Story = { ...Drinks, globals: w320 };
