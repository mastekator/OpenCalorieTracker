import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import type { Split } from '@oct/shared';
import {
  brokenWords,
  largerText,
  largestText,
  pastBox,
  pastWindow,
} from '../../../.storybook/largeText';
import { SplitList } from './SplitList';

const HOUR_MS = 3_600_000;
const offer = (id: number, over: Partial<Split> = {}): Split => ({
  id,
  mealClientId: 'm1',
  toName: 'Sasha',
  dishName: null,
  status: 'pending',
  parts: 2,
  mine: 1,
  expiresAt: new Date(Date.now() + 160 * HOUR_MS).toISOString(),
  restored: false,
  seen: false,
  given: [{ name: 'Pizza', kcal: 216 }],
  ...over,
});
/** Every state there is; a meal usually has one row. */
const all = [
  offer(9),
  offer(8, { expiresAt: new Date(Date.now() + HOUR_MS).toISOString() }),
  offer(7, { status: 'accepted', dishName: 'Pizza Margherita', parts: 8 }),
  offer(6, { status: 'declined' }),
  offer(5, { status: 'expired', dishName: '' }),
  offer(4, { status: 'recalled' }),
  offer(3, { status: 'canceled' }),
  offer(2, { status: 'canceled', toName: null }),
  offer(1, { status: 'declined', restored: true }),
];

const meta = {
  title: 'UI/SplitList',
  component: SplitList,
  parameters: { layout: 'padded' },
  args: {
    splits: [offer(1)],
    mealType: 'dinner',
    onRecall: fn(),
    onRestore: fn(),
    onHide: fn(),
  },
} satisfies Meta<typeof SplitList>;
export default meta;
type Story = StoryObj<typeof meta>;
const dark = { theme: 'dark' };
const phone320 = { viewport: { value: 'phone320' } };

export const Waiting: Story = {};
export const All: Story = { args: { splits: all } };
export const AllDark: Story = { ...All, globals: dark };
export const AllRussian: Story = { ...All, globals: { locale: 'ru' } };
/** Offline: the reason once, under the list, in place of the buttons. */
export const Offline: Story = {
  args: { splits: all.slice(0, 4), block: 'offline' },
};
export const OfflineDark: Story = { ...Offline, globals: dark };
/** Not on the server yet: nothing can be taken back, the rest works. */
export const Unsynced: Story = {
  args: { splits: all.slice(0, 4), block: 'unsynced' },
};
export const UnsyncedRussian: Story = {
  ...Unsynced,
  globals: { locale: 'ru' },
};
/** A request after a button: it spins, the others wait. */
export const TakingBack: Story = {
  args: {
    splits: all.slice(2, 5),
    pending: { id: 6, action: 'restore' },
    disabled: true,
  },
};
export const Removing: Story = {
  args: { ...TakingBack.args, pending: { id: 6, action: 'hide' } },
};
export const RemovingDark: Story = { ...Removing, globals: dark };
/** Recognized again, the entry is the whole: nothing to take back (OCT-1543). */
export const Whole: Story = { args: { splits: all, whole: true } };
export const WholeDark: Story = { ...Whole, globals: dark };
/** Recognized again and split anew: only the later offer can come back (OCT-1544). */
export const WholeBefore: Story = {
  args: {
    splits: [
      offer(3, { status: 'declined' }),
      offer(2, { status: 'declined', toName: 'Mom', whole: true }),
      offer(1, { toName: 'Bob', whole: true }),
    ],
  },
  play: async ({ canvas, args }) => {
    // «Take back», «Remove»; «Remove»; «Withdraw».
    await waitFor(() => expect(canvas.getAllByRole('button')).toHaveLength(4));
    await userEvent.click(canvas.getAllByRole('button')[0]!);
    await expect(args.onRestore).toHaveBeenCalledWith(args.splits[0]);
  },
};
export const WholeBeforeDark: Story = { ...WholeBefore, globals: dark };
export const WholeBeforeRussian: Story = {
  ...WholeBefore,
  globals: { locale: 'ru' },
};
export const WholeRemoving: Story = {
  args: {
    splits: all.slice(2, 5),
    whole: true,
    pending: { id: 6, action: 'restore' },
    disabled: true,
  },
};
/** An older server cannot remove a row. */
export const OlderServer: Story = {
  args: { splits: all.slice(2, 5).map((s) => ({ ...s, given: undefined })) },
};

const long: Story = {
  args: {
    splits: [
      offer(3, {
        toName:
          'Aleksandra Konstantinovna Verkhnepokrovskaya-Zagorodnaya from the third floor, 8',
        dishName:
          'Thin crust pizza with tomatoes, mozzarella, basil, arugula and black olives, 32',
        parts: 12,
      }),
      offer(2, {
        toName: 'Aleksandrakonstantinovnaverkhnepokrovska',
        dishName: 'Homemadecheeseovercheesecakeandchocolate',
        status: 'canceled',
      }),
    ],
  },
  play: async ({ canvas, canvasElement }) => {
    await canvas.findAllByRole('button');
    await expect(pastWindow(canvasElement, '.list *')).toEqual([]);
    await expect(pastBox(canvasElement, '.list__rows')).toEqual([]);
    for (const el of canvasElement.querySelectorAll('.button, .badge span'))
      await expect(brokenWords(el)).toEqual([]);
  },
};
/** Names of 80 characters and words of 40 at 320 px. */
export const Long320: Story = { ...long, globals: phone320 };
export const Long320Whole: Story = {
  ...Long320,
  args: { ...long.args, whole: true },
};
export const Long320Dark: Story = {
  ...long,
  globals: { ...phone320, ...dark },
};
export const Long320LargeText: Story = {
  ...long,
  globals: phone320,
  decorators: [largerText],
};
export const Long320LargeTextRussian: Story = {
  ...Long320LargeText,
  globals: { ...phone320, locale: 'ru' },
};
/** 200 %: a 40-character name stays inside the card (OCT-1357). */
export const Long320LargestText: Story = {
  ...Long320LargeText,
  decorators: [largestText],
  play: async ({ canvas, canvasElement }) => {
    await canvas.findAllByRole('button');
    await expect(pastWindow(canvasElement, '.list *')).toEqual([]);
    await expect(pastBox(canvasElement, '.list__rows')).toEqual([]);
  },
};
export const Long320LargestTextRussian: Story = {
  ...Long320LargestText,
  globals: { ...phone320, locale: 'ru' },
};

/** 200 %: no word of any state breaks (OCT-1436). */
export const All320LargestText: Story = {
  ...All,
  globals: phone320,
  decorators: [largestText],
  play: async ({ canvas, canvasElement }) => {
    await canvas.findAllByRole('button');
    await expect(pastWindow(canvasElement, '.list *')).toEqual([]);
    const states = [...canvasElement.querySelectorAll('.badge span')];
    await expect(states).toHaveLength(all.length);
    await expect(states.flatMap(brokenWords)).toEqual([]);
  },
};
export const All320LargestTextRussian: Story = {
  ...All320LargestText,
  globals: { ...phone320, locale: 'ru' },
};
