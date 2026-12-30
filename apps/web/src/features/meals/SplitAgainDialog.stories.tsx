import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import type { Split } from '@oct/shared';
import {
  brokenWords,
  largerText,
  pastBox,
  pastWindow,
} from '../../../.storybook/largeText';
import { SplitAgainDialog } from './SplitAgainDialog';

const split: Split = {
  id: 1,
  mealClientId: 'm1',
  toName: 'Sasha',
  dishName: null,
  status: 'declined',
  parts: 4,
  mine: 1,
  expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  restored: false,
  seen: false,
  given: [{ name: 'Pizza', kcal: 216 }],
};

const meta = {
  title: 'Meals/SplitAgainDialog',
  component: SplitAgainDialog,
  args: {
    splits: [split],
    dish: false,
    restKcal: 72,
    pending: false,
    onRestore: fn(),
    onRest: fn(),
    onCancel: fn(),
  },
} satisfies Meta<typeof SplitAgainDialog>;
export default meta;
type Story = StoryObj<typeof meta>;
const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const phone320 = { viewport: { value: 'phone320' } };

/** The whole meal; focus on «Take back and split». */
export const Meal: Story = {};
export const MealDark: Story = { globals: dark };
export const MealRussian: Story = { globals: ru };
/** Two offers come back together. */
export const Several: Story = {
  args: {
    splits: [{ ...split, id: 2, given: [{ name: 'Pizza', kcal: 54 }] }, split],
    restKcal: 18,
  },
};
export const SeveralRussianDark: Story = {
  ...Several,
  globals: { ...ru, ...dark },
};
/** One dish, while the offer was about the whole meal. */
export const Dish: Story = { args: { dish: true } };
export const DishRussian: Story = { ...Dish, globals: ru };
export const TakingBack: Story = { args: { pending: true } };
export const TakingBackDark: Story = { ...TakingBack, globals: dark };
/** Nothing can come back now: only what is left, with the reason. */
export const Offline: Story = { args: { block: 'offline' } };
export const OfflineDark: Story = { ...Offline, globals: dark };
export const Unsynced: Story = { args: { block: 'unsynced' } };
export const Conflict: Story = { args: { block: 'conflict' } };
export const ConflictRussian: Story = { ...Conflict, globals: ru };

const fits: Story['play'] = async ({ canvas, canvasElement }) => {
  await canvas.findAllByRole('button');
  await expect(pastWindow(canvasElement, '.confirm *')).toEqual([]);
  await expect(pastBox(canvasElement, '.confirm')).toEqual([]);
  for (const el of canvasElement.querySelectorAll('.button'))
    await expect(brokenWords(el)).toEqual([]);
};
/** A name of 80 characters at 320 px: one line with an ellipsis. */
export const Long320: Story = {
  args: {
    dish: true,
    restKcal: 12345,
    splits: [
      {
        ...split,
        status: 'canceled',
        toName:
          'Aleksandra Konstantinovna Verkhnepokrovskaya-Zagorodnaya from the third floor, 8',
      },
    ],
  },
  globals: phone320,
  play: fits,
};
/** One word of 40 characters, large text. */
export const Word320LargeText: Story = {
  args: {
    dish: true,
    splits: [{ ...split, toName: 'Aleksandrakonstantinovnaverkhnepokrovska' }],
  },
  globals: phone320,
  decorators: [largerText],
  play: fits,
};
export const Word320LargeTextRussian: Story = {
  ...Word320LargeText,
  globals: { ...phone320, ...ru },
};
