import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import type { MealItemInput } from '@oct/shared';
import {
  brokenWords,
  largerText,
  pastBox,
  pastWindow,
} from '../../../.storybook/largeText';
import { SplitSheet } from './SplitSheet';

const pizza: MealItemInput = {
  name: 'Pizza Margherita',
  grams: 400,
  kcal: 1001,
  proteinG: 44,
  fatG: 36,
  carbsG: 124,
  source: 'manual',
};
const juice: MealItemInput = {
  ...pizza,
  name: 'Orange juice',
  grams: 250,
  unit: 'ml',
  kcal: 110,
};
const salt: MealItemInput = { ...pizza, name: 'Salt', grams: 0.5, kcal: 0 };
const LONG =
  'Thin crust pizza with tomatoes, mozzarella, basil, arugula and black olives, 32';
const WORD = 'Superlongdishnamewithoutanyspacesatall40';

const meta = {
  title: 'UI/SplitSheet',
  component: SplitSheet,
  parameters: { layout: 'padded' },
  args: {
    subject: 'Dinner',
    items: [pizza, juice],
    units: 'metric',
    onKeep: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof SplitSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

const phone320 = { viewport: { value: 'phone320' } };
const dark = { theme: 'dark' };

export const Half: Story = {};
export const HalfDark: Story = { globals: dark };
export const HalfRussian: Story = { globals: { locale: 'ru' } };
export const Ounces: Story = { args: { units: 'us' } };
export const Desktop: Story = { globals: { viewport: { value: 'desktop' } } };

/** 3 of 8 by the keyboard: arrows on the counters. */
export const ThreeOfEight: Story = {
  args: { subject: pizza.name, items: [pizza] },
  play: async ({ canvas, userEvent }) => {
    const [total, mine] = await canvas.findAllByRole('spinbutton');
    total!.focus();
    await userEvent.keyboard('{ArrowUp>6/}');
    mine!.focus();
    await userEvent.keyboard('{ArrowUp>2/}');
    await expect(total!.getAttribute('aria-valuenow')).toBe('8');
    await expect(mine!.getAttribute('aria-valuenow')).toBe('3');
  },
};
export const ThreeOfEightDark: Story = { ...ThreeOfEight, globals: dark };

/** The counter stops before a part gets too small, and says why. */
export const Limited: Story = { args: { items: [pizza, salt] } };
export const LimitedDark: Story = { ...Limited, globals: dark };
/** Not even in two: nothing to preview, the button is off. */
export const TooSmall: Story = {
  args: {
    subject: 'Mint',
    items: [
      {
        source: 'quick',
        name: 'Mint',
        kcal: 1,
        proteinG: 0,
        fatG: 0,
        carbsG: 0,
      },
    ],
  },
};
export const TooSmallRussian: Story = {
  ...TooSmall,
  globals: { locale: 'ru' },
};

const fits: Story['play'] = async ({ canvas, canvasElement }) => {
  await canvas.findAllByRole('spinbutton');
  const root = canvasElement.ownerDocument.body;
  await expect(pastWindow(root, '.split *')).toEqual([]);
  await expect(pastBox(root, '.split')).toEqual([]);
  for (const el of root.querySelectorAll('.split__kcal'))
    await expect(brokenWords(el)).toEqual([]);
};
const long = {
  subject: LONG,
  items: [
    { ...pizza, name: LONG, grams: 5000, kcal: 10000 },
    { ...salt, name: WORD },
  ],
};
/** An 80-character name and a 40-character word at 320 px. */
export const Long320: Story = { args: long, globals: phone320, play: fits };
export const LongWord320Dark: Story = {
  args: { ...long, subject: WORD },
  globals: { ...phone320, ...dark },
  play: fits,
};
/** Text at 175 %: the labels wrap beside the plate. */
export const Long320LargeText: Story = {
  args: long,
  globals: phone320,
  decorators: [largerText],
  play: fits,
};
export const Long320LargeTextRussian: Story = {
  ...Long320LargeText,
  globals: { ...phone320, locale: 'ru' },
};
