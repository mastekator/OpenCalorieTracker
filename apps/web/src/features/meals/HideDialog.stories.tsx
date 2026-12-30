import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import type { Split } from '@oct/shared';
import {
  brokenWords,
  largerText,
  pastBox,
  pastWindow,
} from '../../../.storybook/largeText';
import { HideDialog } from './HideDialog';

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
  title: 'Meals/HideDialog',
  component: HideDialog,
  args: { split, onHide: fn(), onCancel: fn() },
} satisfies Meta<typeof HideDialog>;
export default meta;
type Story = StoryObj<typeof meta>;
const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const phone320 = { viewport: { value: 'phone320' } };

/** The given part is not back: focus on «Cancel». */
export const NotTakenBack: Story = {};
export const NotTakenBackDark: Story = { globals: dark };
export const NotTakenBackRussian: Story = { globals: ru };
/** It cannot come back now: only «Remove without taking back», with the reason. */
export const Unsynced: Story = { args: { block: 'unsynced' } };
export const Conflict: Story = { args: { block: 'conflict' } };
export const ConflictRussianDark: Story = {
  ...Conflict,
  globals: { ...ru, ...dark },
};
export const Accepted: Story = {
  args: { split: { ...split, status: 'accepted' } },
};
export const AcceptedDark: Story = { ...Accepted, globals: dark };
export const AcceptedRussian: Story = { ...Accepted, globals: ru };
export const AcceptedAccountDeleted: Story = {
  args: { split: { ...split, status: 'accepted', toName: null } },
};
export const TakingBack: Story = { args: { pending: 'restore' } };
export const Removing: Story = { args: { pending: 'hide' } };
export const RemovingDark: Story = { ...Removing, globals: dark };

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
    split: {
      ...split,
      status: 'canceled',
      toName:
        'Aleksandra Konstantinovna Verkhnepokrovskaya-Zagorodnaya from the third floor, 8',
    },
  },
  globals: phone320,
  play: fits,
};
/** One word of 40 characters, large text. */
export const Word320LargeText: Story = {
  args: {
    split: { ...split, toName: 'Aleksandrakonstantinovnaverkhnepokrovska' },
  },
  globals: phone320,
  decorators: [largerText],
  play: fits,
};
export const Word320LargeTextRussian: Story = {
  ...Word320LargeText,
  globals: { ...phone320, ...ru },
};
