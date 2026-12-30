import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import type { MealItemInput, Person } from '@oct/shared';
import {
  brokenWords,
  largerText,
  largeText,
  largestText,
  pastBox,
  pastWindow,
} from '../../../.storybook/largeText';
import { SplitSheet, type Sending } from './SplitSheet';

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
  await expect(pastBox(root, '.sheet__footer')).toEqual([]);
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

/* Sending a part to a person (OCT-1262). */
const person = (id: number, name: string): Person => ({
  id,
  name,
  shares: { dishes: true },
  sharesWithMe: { dishes: true },
  lastSharedAt: null,
});
const LONG_NAME =
  'Aleksandra Konstantinovna Verkhnepokrovskaya-Zagorodnaya from the third floor, 8';
const NAME_60 = 'Aleksandra Konstantinovna Verkhnepokrovskaya from floor four';
const WORD_NAME = 'Aleksandrakonstantinovnaverkhnepokrovska';
const sending: Sending = {
  people: [person(1, 'Sasha')],
  connected: true,
  photo: { src: '/api/photos/eggs.jpg' },
  partial: false,
  busy: false,
  onSend: fn(),
  onPeople: fn(),
};
const args = { sending };
const ru = { locale: 'ru' };

/** Everything is chosen already: one tap on «Send». */
export const Send: Story = { args };
export const SendDark: Story = { args, globals: dark };
export const SendRussian: Story = { args, globals: ru };
export const SendDesktop: Story = {
  args,
  globals: { viewport: { value: 'desktop' } },
};
/** One dish of several: the photo shows the others too. */
export const SendDish: Story = {
  args: {
    subject: pizza.name,
    items: [pizza],
    sending: { ...sending, partial: true },
  },
};
export const SendDishDark: Story = { ...SendDish, globals: dark };
/** Three people push the photo row out of sight; the warning stays by «Send» (e2e/stories.spec.ts). */
export const SendDishThreePeople: Story = {
  args: {
    ...SendDish.args,
    sending: {
      ...sending,
      partial: true,
      people: ['Sasha', 'Mom', 'Kim'].map((n, i) => person(i + 1, n)),
    },
  },
};
/** A dish with parts: a tiny part limits the shares and is named (OCT-1429). */
const plate = {
  subject: 'Siomay with peanut sauce',
  items: [
    { ...pizza, name: 'Fish dumplings', grams: 140 },
    { ...salt, name: 'Peanut sauce' },
  ],
  sending: { ...sending, partial: true },
};
export const DishLimited: Story = { args: plate };
export const DishLimitedDark: Story = { args: plate, globals: dark };
export const DishTooSmall: Story = {
  args: {
    ...plate,
    items: [plate.items[0]!, { ...salt, name: 'Sesame', grams: 0.1 }],
  },
};
export const DishTooSmallRussian: Story = { ...DishTooSmall, globals: ru };
/** A server before dishes with parts (OCT-1429). */
export const DishOldServer: Story = {
  args: {
    ...plate,
    sending: {
      ...plate.sending,
      error: {
        text: 'This server can’t split a whole dish yet. Update it or split the parts one by one. Your entry hasn’t changed.',
        photo: false,
      },
    },
  },
};
export const DishOldServerDark: Story = { ...DishOldServer, globals: dark };
export const NoPhoto: Story = {
  args: { sending: { ...sending, photo: undefined } },
};
export const NobodyYet: Story = {
  args: { sending: { ...sending, people: [], connected: false } },
};
export const NobodyYetDark: Story = { ...NobodyYet, globals: dark };
export const DishesOff: Story = {
  args: { sending: { ...sending, people: [] } },
};
export const DishesOffRussian: Story = { ...DishesOff, globals: ru };
export const Offline: Story = {
  args: { sending: { ...sending, block: 'offline' } },
};
export const OfflineDark: Story = { ...Offline, globals: dark };
export const Unsynced: Story = {
  args: { sending: { ...sending, block: 'unsynced' } },
};
export const Conflict: Story = {
  args: { sending: { ...sending, block: 'conflict' } },
};
export const Demo: Story = {
  args: {
    sending: { ...sending, people: [], connected: false, block: 'demo' },
  },
};
export const Busy: Story = { args: { sending: { ...sending, busy: true } } };
export const PhotoFailed: Story = {
  args: {
    sending: {
      ...sending,
      error: {
        text: 'The photo couldn’t be copied, so nothing was sent. Your entry hasn’t changed.',
        photo: true,
      },
    },
  },
};
export const PhotoFailedDark: Story = { ...PhotoFailed, globals: dark };

/** An accepted meal: who it came from is not in the list (OCT-1541). */
const notListed = { sending: { ...sending, notListed: true } };
export const NotListed: Story = { args: notListed };
export const NotListedDark: Story = { args: notListed, globals: dark };
export const NotListedRussian: Story = { args: notListed, globals: ru };
export const NotListedDesktop: Story = {
  args: notListed,
  globals: { viewport: { value: 'desktop' } },
};
export const NotListedOnlyOne: Story = {
  args: { sending: { ...notListed.sending, people: [], connected: false } },
};
export const NotListedOnlyOneRussian: Story = {
  ...NotListedOnlyOne,
  globals: ru,
};
/** Connected to others who don't get dishes: no «You aren't sharing with anyone». */
export const NotListedDishesOff: Story = {
  args: { sending: { ...notListed.sending, people: [] } },
};
export const NotListedDishesOffRussianDark: Story = {
  ...NotListedDishesOff,
  globals: { ...ru, ...dark },
};

const many = {
  ...long,
  sending: {
    ...sending,
    partial: true,
    people: [LONG_NAME, WORD_NAME, 'Mom', 'Kim', 'Lee'].map((n, i) =>
      person(i + 1, n),
    ),
  },
};
/** An 80-character name and a 40-character one; «Show all» opens the rest. */
export const SendLong320: Story = {
  args: many,
  globals: phone320,
  play: async (ctx) => {
    await fits(ctx);
    await ctx.userEvent.click(
      await ctx.canvas.findByRole('button', { name: /^(Show all|Показать)/ }),
    );
    await expect(ctx.canvas.getAllByRole('radio')).toHaveLength(6);
    await fits(ctx);
  },
};
export const SendLong320Dark: Story = {
  ...SendLong320,
  globals: { ...phone320, ...dark },
};
export const SendLongWord320Russian: Story = {
  args: {
    ...many,
    sending: { ...many.sending, people: [person(2, WORD_NAME)] },
  },
  globals: { ...phone320, ...ru },
  play: fits,
};
export const SendLong320LargeText: Story = {
  args: many,
  globals: phone320,
  decorators: [largerText],
  play: fits,
};
export const SendLong320LargeTextRussian: Story = {
  ...SendLong320LargeText,
  globals: { ...phone320, ...ru },
};

export const NotListedLong320LargeTextRussian: Story = {
  ...SendLong320LargeTextRussian,
  args: { ...many, sending: { ...many.sending, notListed: true } },
};

/** The name is cut under and above «Send», one line each; the button is in view (OCT-1357). */
const shortFoot: Story['play'] = async (ctx) => {
  await fits(ctx);
  const root = ctx.canvasElement.ownerDocument.body;
  const names = [...root.querySelectorAll('.split__foot .short-name')];
  await expect(names).toHaveLength(2);
  const name = ctx.args.sending!.people[0]!.name;
  for (const el of names) {
    await expect(el.textContent).toBe(name);
    await expect(el.scrollWidth > el.clientWidth).toBe(name !== 'Sasha');
    const line = parseFloat(getComputedStyle(el).lineHeight);
    await expect(el.getBoundingClientRect().height).toBeLessThan(line * 1.5);
  }
  const foot = root.querySelector('.sheet__footer')!.getBoundingClientRect();
  const send = root.querySelector('.split__foot .button')!;
  const { top, bottom } = send.getBoundingClientRect();
  await expect(top).toBeGreaterThanOrEqual(foot.top);
  await expect(bottom).toBeLessThanOrEqual(foot.bottom);
};
const foot = (
  name: string,
  decorator: typeof largeText,
  globals = {},
): Story => ({
  args: {
    ...SendDish.args,
    sending: { ...sending, partial: true, people: [person(1, name)] },
  },
  globals: { ...phone320, ...globals },
  decorators: [decorator],
  play: shortFoot,
});
export const FootLargeText = foot(NAME_60, largeText);
export const FootLargeTextRussianDark = foot(NAME_60, largeText, {
  ...ru,
  ...dark,
});
export const FootWordLargestText = foot(WORD_NAME, largestText);
export const FootWordLargestTextRussian = foot(WORD_NAME, largestText, ru);
/** A short name stays whole. */
export const FootShort = foot('Sasha', largeText);
