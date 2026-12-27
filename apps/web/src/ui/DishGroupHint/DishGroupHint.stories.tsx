import { expect, fn } from 'storybook/test';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { largestText, pastBox } from '../../../.storybook/largeText';
import { DishGroupHint } from './DishGroupHint';

const meta = {
  title: 'UI/DishGroupHint',
  component: DishGroupHint,
  parameters: { layout: 'padded' },
  args: {
    date: 'Dec\u00a014',
    grams: 430,
    kcal: 690,
    units: 'metric',
    onApply: fn(),
    onKeep: fn(),
  },
} satisfies Meta<typeof DishGroupHint>;
export default meta;
type Story = StoryObj<typeof meta>;

const ru = { date: '14\u00a0дек.' };

export const Default: Story = {};
/** The card clips what sticks out, so the ring of both buttons is drawn inside. */
export const KeyboardFocus: Story = {
  play: async ({ canvas, userEvent }) => {
    for (const button of await canvas.findAllByRole('button')) {
      await userEvent.tab();
      await expect(button).toHaveFocus();
      const { outlineStyle, outlineWidth, outlineOffset } =
        getComputedStyle(button);
      await expect(outlineStyle).toBe('solid');
      await expect(parseFloat(outlineOffset)).toBeLessThanOrEqual(
        -parseFloat(outlineWidth),
      );
    }
  },
};
export const Dark: Story = { globals: { theme: 'dark' } };
export const Russian: Story = { args: ru, globals: { locale: 'ru' } };

/** 200 %: the button goes under the text, nothing sticks out. */
export const Russian320LargestText: Story = {
  args: { ...ru, grams: 12000, kcal: 34690 },
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('group');
    await expect(pastBox(canvasElement, '.dish-group-hint')).toEqual([]);
  },
};
