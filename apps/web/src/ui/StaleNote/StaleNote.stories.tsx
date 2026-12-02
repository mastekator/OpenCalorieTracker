import type { Meta, StoryObj } from '@storybook/react-vite';
import { StaleNote, useStaleText } from './StaleNote';

const now = new Date(2026, 10, 19, 19, 40);

// cookedAt → the note; a fresh leftover renders nothing.
function Demo({ cookedAt }: { cookedAt: string }) {
  return <StaleNote text={useStaleText(cookedAt, now)} />;
}

const meta = {
  title: 'UI/StaleNote',
  component: Demo,
  args: { cookedAt: '2026-11-14T08:00:00.000Z' },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

/** 5 days: «Standing for 5 days — check it». */
export const Stale: Story = {};
export const StaleDark: Story = { globals: dark };
export const StaleRussian: Story = { globals: { locale: 'ru' } };
/** 1 day: no note. */
export const Fresh: Story = { args: { cookedAt: '2026-11-18T08:00:00.000Z' } };
