import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { largestText, pastBox } from '../../../.storybook/largeText';
import { PendingConflictsView } from './PendingConflicts';

const meta = {
  title: 'Diary/PendingConflicts',
  component: PendingConflictsView,
  args: { count: 3, onChoose: fn() },
} satisfies Meta<typeof PendingConflictsView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Several: Story = {};
export const SeveralDark: Story = { globals: { theme: 'dark' } };
export const One: Story = { args: { count: 1 } };
export const OneDark: Story = {
  args: { count: 1 },
  globals: { theme: 'dark' },
};
export const Narrow: Story = { globals: { viewport: { value: 'iphoneSE' } } };
export const Desktop: Story = { globals: { viewport: { value: 'desktop' } } };
/** 200 % text: the button goes under the text (OCT-1358). */
export const Narrow320LargestText: Story = {
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('button');
    await expect(pastBox(canvasElement, '.norm-invite')).toEqual([]);
  },
};
export const Narrow320LargestTextRussian: Story = {
  ...Narrow320LargestText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};
