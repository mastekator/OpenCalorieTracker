import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { mealTypeAt, type MealType } from '@oct/shared';
import { expect, waitFor } from 'storybook/test';
import {
  checkSegments,
  checkSteadySegment,
  largerText,
  largestText,
} from '../../../.storybook/largeText';
import { MealTypeSegment } from './MealTypeSegment';

function Demo({ initial }: { initial: MealType }) {
  const [value, setValue] = useState(initial);
  return <MealTypeSegment value={value} onChange={setValue} />;
}

const meta = {
  title: 'UI/MealTypeSegment',
  component: Demo,
  args: { initial: mealTypeAt(new Date().getHours()) },
  argTypes: {
    initial: {
      control: 'inline-radio',
      options: ['breakfast', 'lunch', 'dinner', 'snack'],
    },
  },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Picked by the current hour, as the edit screen does (AC-3.10). */
export const ByTime: Story = {};
export const Breakfast: Story = { args: { initial: 'breakfast' } };
export const Snack: Story = { args: { initial: 'snack' } };
export const Dark: Story = {
  args: { initial: 'lunch' },
  globals: { theme: 'dark' },
};
/** Longest labels: «Завтрак · Обед · Ужин · Перекус» on 375 px. */
export const RussianSE: Story = {
  args: { initial: 'dinner' },
  globals: { locale: 'ru', viewport: { value: 'iphoneSE' } },
};
export const FocusVisible: Story = {
  parameters: { pseudo: { focusVisible: true } },
};

/** «Breakfast» and «Перекус» at 320 px with large text: whole, not on another option (OCT-1482). */
const large = (size: typeof largerText, globals = {}): Story => ({
  args: { initial: 'breakfast' },
  globals: { viewport: { value: 'phone320' }, ...globals },
  decorators: [size],
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('.segment__option').length).toBe(4),
    );
    await checkSegments(canvasElement);
    await checkSteadySegment(canvasElement);
  },
});
export const Narrow320LargerText = large(largerText, { locale: 'en' });
export const Narrow320LargestText = large(largestText, { locale: 'en' });
export const Narrow320LargestTextDark = large(largestText, {
  locale: 'en',
  theme: 'dark',
});
export const Narrow320LargerTextRu = large(largerText, { locale: 'ru' });
export const Narrow320LargestTextRu = large(largestText, { locale: 'ru' });
