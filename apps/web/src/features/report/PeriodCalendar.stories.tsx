import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn, userEvent, within } from 'storybook/test';
import '../week/WeekCards.css';
import { draftOf, OCTOBER, THIS_WEEK, WEEK } from './fixtures';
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
/** 2.1: a month with series and days with no data. */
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
/** 2.7: no norm — «has entries» and «no data» only (E-2.1). */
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
