import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { largestText, pastBox } from '../../../.storybook/largeText';
import { NormInvite } from './NormInvite';

const meta = {
  title: 'Diary/NormInvite',
  component: NormInvite,
  args: { onSet: () => {} },
} satisfies Meta<typeof NormInvite>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const FocusVisible: Story = {
  parameters: { pseudo: { focusVisible: true } },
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
