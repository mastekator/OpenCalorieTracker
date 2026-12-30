import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import {
  largerText,
  largestText,
  pastBox,
  pastWindow,
} from '../../../.storybook/largeText';
import { SplitFrom } from './SplitFrom';

const NAME_80 =
  'Aleksandra Konstantinovna Verkhnepokrovskaya-Zagorodnaya from the third floor, 8';
const WORD_40 = 'Aleksandrakonstantinovnaverkhnepokrovska';

const meta = {
  title: 'UI/SplitFrom',
  component: SplitFrom,
  parameters: { layout: 'padded' },
  args: { name: 'Anna' },
} satisfies Meta<typeof SplitFrom>;
export default meta;
type Story = StoryObj<typeof meta>;
const dark = { theme: 'dark' };
const phone320 = { viewport: { value: 'phone320' } };

export const Named: Story = {};
export const NamedDark: Story = { globals: dark };
export const NamedRussian: Story = { globals: { locale: 'ru' } };
/** The sender's account is deleted. */
export const NoName: Story = { args: { name: null } };
export const NoNameDark: Story = { ...NoName, globals: dark };
export const NoNameRussian: Story = { ...NoName, globals: { locale: 'ru' } };

/** The name is whole on as many lines as it takes. */
const fits: Story = {
  globals: phone320,
  play: async ({ args, canvas, canvasElement }) => {
    const name = args.name
      ? await canvas.findByText(args.name)
      : await canvas.findByText(/^(Part of a meal|С вами поделились)/);
    await expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
    await expect(pastWindow(canvasElement, '.list *')).toEqual([]);
    await expect(pastBox(canvasElement, '.list__rows')).toEqual([]);
  },
};
export const Name80: Story = { ...fits, args: { name: NAME_80 } };
export const Word40: Story = { ...fits, args: { name: WORD_40 } };
export const Name80LargeText: Story = { ...Name80, decorators: [largerText] };
export const Word40LargestText: Story = {
  ...Word40,
  decorators: [largestText],
};
export const NoNameLargestTextRussian: Story = {
  ...fits,
  args: { name: null },
  globals: { ...phone320, locale: 'ru' },
  decorators: [largestText],
};
