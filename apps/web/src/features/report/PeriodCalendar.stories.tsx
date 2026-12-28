import type { Meta, StoryObj } from '@storybook/react-vite';
import { useLayoutEffect, type ReactNode } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import '../week/WeekCards.css';
import { draftOf, DRINKS, OCTOBER, THIS_WEEK, WEEK } from './fixtures';
import { PeriodCalendar } from './PeriodCalendar';
import { SeriesList } from './SeriesList';

type Args = Parameters<typeof PeriodCalendar>[0] & {
  series: Parameters<typeof SeriesList>[0];
};

const meta = {
  title: 'Report/PeriodCalendar',
  render: ({ series, ...args }) => (
    <section className="wcard" style={{ maxWidth: 420, marginTop: 80 }}>
      <PeriodCalendar {...args} />
      <SeriesList {...series} />
    </section>
  ),
  args: {
    days: WEEK.days,
    end: '2026-11-08',
    norm: 2100,
    onOpenDay: fn(),
    series: WEEK,
  },
} satisfies Meta<Args>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const NO_NORM = draftOf(
  '2026-10-01',
  OCTOBER.days.map((d) => (d.meals ? d.kcal : null)),
  {
    norm: null,
  },
);
const CUSTOM = draftOf('2026-10-20', [
  2040,
  1950,
  2080,
  2250,
  2810,
  2450,
  null,
  null,
  1600,
  2010,
  2150,
  2600,
  1980,
  2100,
  2050,
  1890,
  2600,
  2200,
  1720,
  2900,
  2400,
]);

/** 1.2: a week. */
export const Week: Story = {};
export const WeekDark: Story = { globals: dark };
/** 2.1: a month with series and days with no food entries. */
export const Month: Story = {
  args: { days: OCTOBER.days, end: '2026-10-31', series: OCTOBER },
};
export const MonthDark: Story = { ...Month, globals: dark };
export const MonthRussian: Story = { ...Month, globals: { locale: 'ru' } };
/** 1.3: a custom period, one block per month. */
export const Custom: Story = {
  args: { days: CUSTOM.days, end: '2026-11-09', series: CUSTOM },
};
export const CustomDark: Story = { ...Custom, globals: dark };
/** 1.5: this week, the days ahead drawn pale. */
export const ThisWeek: Story = {
  args: { days: THIS_WEEK.days, end: '2026-11-22', series: THIS_WEEK },
};
export const ThisWeekDark: Story = { ...ThisWeek, globals: dark };
/** 2.7: no norm — «has entries» and «no food entries» only (E-2.1). */
export const NoNorm: Story = {
  args: { days: NO_NORM.days, end: '2026-10-31', norm: null, series: NO_NORM },
};
export const NoNormDark: Story = { ...NoNorm, globals: dark };
/** 2.5: the day tip. */
export const DayTip: Story = {
  ...Month,
  play: async ({ canvasElement }) => {
    const days = await within(canvasElement).findAllByRole('button');
    await userEvent.click(days[9]!);
  },
};
export const DayTipDark: Story = { ...DayTip, globals: dark };

/** A day with drinks only: kcal without a mark against the target (ADR-0086). */
export const DrinksOnlyDay: Story = {
  args: { days: DRINKS.days, series: DRINKS },
  play: async ({ canvasElement }) => {
    const days = await within(canvasElement).findAllByRole('button');
    await userEvent.click(days[2]!);
    await expect(within(canvasElement).getByRole('tooltip')).toHaveTextContent(
      /210/,
    );
  },
};
export const DrinksOnlyDayRussian: Story = {
  ...DrinksOnlyDay,
  globals: { ...dark, locale: 'ru', viewport: { value: 'phone320' } },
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

/** OCT-975: a column under 44 px at 320 with large text, days side by side without overlap. */
const narrow = (globals: Record<string, string>): Story => ({
  ...Month,
  globals: { viewport: { value: 'phone320' }, ...globals },
  decorators: [(S) => <LargeText>{S()}</LargeText>],
  play: async ({ canvasElement }) => {
    const days = await within(canvasElement).findAllByRole('button');
    await waitFor(() => {
      const boxes = days.map((d) => d.getBoundingClientRect());
      boxes.slice(1).forEach((b, i) => {
        const a = boxes[i]!;
        if (Math.abs(a.top - b.top) < 1)
          expect(b.left).toBeGreaterThanOrEqual(a.right);
      });
      for (const d of days) {
        expect(d.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
        expect(d.scrollWidth).toBeLessThanOrEqual(d.clientWidth);
      }
      // OCT-1060: weekday labels fit their column, so they never run together.
      for (const w of canvasElement.querySelectorAll('.pcal__weekday'))
        expect(w.scrollWidth).toBeLessThanOrEqual(w.clientWidth);
    });
  },
});
export const NarrowLargeText = narrow({});
export const NarrowLargeTextDark = narrow({ theme: 'dark' });
export const NarrowLargeTextRussian = narrow({ locale: 'ru' });
export const NarrowLargeTextRussianDark = narrow({
  locale: 'ru',
  theme: 'dark',
});
