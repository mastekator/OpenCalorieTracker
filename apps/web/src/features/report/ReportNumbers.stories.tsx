import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { EMPTY, NO_NORM, OCTOBER, SKEWED, WEEK } from './fixtures';
import { ReportNumbers } from './ReportNumbers';

const meta = {
  title: 'Report/ReportNumbers',
  component: ReportNumbers,
  args: { data: OCTOBER, mode: 'month', onOpenDay: fn() },
} satisfies Meta<typeof ReportNumbers>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

/** 2.3–2.4: October; protein below the target's share, days above folded after 6. */
export const Month: Story = {};
export const MonthDark: Story = { globals: dark };
export const MonthRussian: Story = { globals: { locale: 'ru' } };
export const Week: Story = { args: { data: WEEK, mode: 'week' } };
/** 2.3: protein below and fat above the target's share. */
export const Skewed: Story = { args: { data: SKEWED, mode: 'week' } };
export const SkewedDark: Story = { ...Skewed, globals: dark };
/** 2.6: the norm changed inside the period. */
export const NormChanged: Story = {
  args: { data: { ...OCTOBER, normChanged: true } },
};
export const NormChangedDark: Story = { ...NormChanged, globals: dark };
/** 2.7: no norm: averages and totals only. */
export const NoNorm: Story = { args: { data: NO_NORM, mode: 'week' } };
export const NoNormDark: Story = { ...NoNorm, globals: dark };
/** No entries: «No data» and the disclaimer. */
export const Empty: Story = { args: { data: EMPTY, mode: 'week' } };
export const EmptyDark: Story = { ...Empty, globals: dark };
