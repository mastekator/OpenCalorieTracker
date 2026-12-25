import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import { largerText, pastBox } from '../../../.storybook/largeText';
import { ChangedSheet } from './ChangedSheet';

const meta = {
  title: 'Screens/Kitchen/ChangedSheet',
  component: ChangedSheet,
  args: {
    amount: true,
    name: 'Milk',
    now: ['400\u00a0ml'],
    mine: ['800\u00a0ml'],
    busy: false,
    onKeep: fn(),
    onBack: fn(),
  },
} satisfies Meta<typeof ChangedSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const NAME_80 =
  'Slow-cooked vegetable stew with aubergine, courgette, sweet pepper and basil, 80';
const WORD_40 = 'Superlongnamewithoutanyspacesatallforty0';

/** OCT-1233 B: the new value is chosen; by keyboard the other one is a Tab away. */
export const Amount: Story = {
  play: async ({ userEvent }) => {
    const [now, mine] = await within(document.body).findAllByRole('radio');
    await expect(now).toBeChecked();
    now!.focus();
    await userEvent.tab();
    await userEvent.keyboard(' ');
    await expect(mine).toBeChecked();
    await expect(now).not.toBeChecked();
  },
};
export const AmountDark: Story = { globals: dark };
export const AmountRussian: Story = { globals: ru };
export const AmountDesktop: Story = {
  globals: { viewport: { value: 'desktop' } },
};

/** Not only the amount: pairs of values under the labels. */
const item = {
  amount: false,
  name: 'Chicken thigh',
  now: [
    'Chicken thigh',
    'per 100\u00a0g — 185\u00a0kcal · P\u00a018 · F\u00a012 · C\u00a00',
  ],
  mine: [
    'Chicken',
    'per 100\u00a0g — 113\u00a0kcal · P\u00a024 · F\u00a02 · C\u00a00',
  ],
};
export const Item: Story = { args: item };
export const ItemDark: Story = { args: item, globals: dark };
export const ItemRussian: Story = { args: item, globals: ru };

export const Failed: Story = {
  args: { error: 'Couldn’t save the item. Try again.' },
};
export const FailedDark: Story = { ...Failed, globals: dark };
export const Busy: Story = { args: { busy: true } };

/** 80 characters and a 40-letter word at 320 px. */
const fits: Story['play'] = async () => {
  await within(document.body).findAllByRole('radio');
  await expect(pastBox(document.body, '.sheet__panel')).toEqual([]);
};
export const AmountLong320: Story = {
  args: { name: NAME_80, now: ['9,999\u00a0g'], mine: ['1,250\u00a0g'] },
  globals: { viewport: { value: 'phone320' } },
  play: fits,
};
export const AmountLong320LargeText: Story = {
  ...AmountLong320,
  decorators: [largerText],
};
export const ItemLong320LargeText: Story = {
  args: { amount: false, name: WORD_40, now: [WORD_40], mine: [NAME_80] },
  globals: { viewport: { value: 'phone320' } },
  decorators: [largerText],
  play: fits,
};
