import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import {
  checkWords,
  largestText,
  screenSides,
} from '../../../.storybook/largeText';
import { LONG_NAME, LONG_WORD } from '../supplements/fixtures';
import { FRIDGE_IDEA, IDEAS, NAMED_IDEA } from './fixtures';
import { IdeaCard } from './IdeaCard';

const meta = {
  title: 'Ideas/IdeaCard',
  component: IdeaCard,
  args: { idea: IDEAS[0]!, kcalOnly: false, onLog: fn(), onRecipe: fn() },
} satisfies Meta<typeof IdeaCard>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** The most protein of three: the badge. */
export const Default: Story = {};
export const DefaultDark: Story = { globals: dark };
export const DefaultDesktop: Story = { globals: desktop };

/** Over fat: «F +4» in warning, as text. */
export const Over: Story = { args: { idea: IDEAS[2]! } };
export const OverDark: Story = { ...Over, globals: dark };

/** Over protein: «P +12» in the plain colour, it is no fault. */
export const ProteinOver: Story = {
  args: {
    idea: { ...IDEAS[1]!, left: { ...IDEAS[1]!.left!, proteinG: -12 } },
  },
};
export const ProteinOverDark: Story = { ...ProteinOver, globals: dark };

/** Kcal-only norm: no P/F/C, no badge. */
export const KcalOnly: Story = {
  args: { kcalOnly: true, idea: { ...IDEAS[0]!, left: { kcal: 132 } } },
};
export const KcalOnlyDark: Story = { ...KcalOnly, globals: dark };

/** From the fridge: per serving, «2 servings · K kcal in total», fridge icons, «not at home». */
export const Fridge: Story = { args: { idea: FRIDGE_IDEA } };
export const FridgeDark: Story = { ...Fridge, globals: dark };

/** An 80-character name and a word without spaces, on a 320 px phone: wraps, no sideways scroll. */
const long = {
  ...IDEAS[1]!,
  name: `${LONG_NAME.slice(0, 40)} ${LONG_WORD.slice(0, 39)}`,
};
export const LongName: Story = {
  args: { idea: long },
  globals: { viewport: { value: 'phone320' } },
};
export const LongNameDark: Story = {
  ...LongName,
  globals: { ...LongName.globals, ...dark },
};

/** The named dish scaled down to fit: «As you asked», «Smaller serving to fit · usual is 550 kcal». */
export const WishSmaller: Story = { args: { idea: NAMED_IDEA } };
export const WishSmallerDark: Story = { ...WishSmaller, globals: dark };

/** The usual serving, over what is left: a neutral line, «+N» stays in «Left after». */
const over: typeof NAMED_IDEA = {
  ...NAMED_IDEA,
  totals: { kcal: 620, proteinG: 38, fatG: 18, carbsG: 70 },
  left: { kcal: -420, proteinG: 7, fatG: -6, carbsG: -10 },
  named: { usualKcal: 620, scaled: false, overKcal: 420 },
};
export const WishOver: Story = { args: { idea: over } };
export const WishOverDark: Story = { ...WishOver, globals: dark };

/** From the fridge: «Missing: …» from the ingredients not at home. */
const fridge: typeof NAMED_IDEA = {
  ...NAMED_IDEA,
  ingredients: NAMED_IDEA.ingredients.map((i, n) =>
    n === 2
      ? { ...i, fridgeItemId: 3 }
      : { ...i, missing: n !== 3 || undefined },
  ),
};
export const WishFridgeMissing: Story = { args: { idea: fridge } };
export const WishFridgeMissingDark: Story = {
  ...WishFridgeMissing,
  globals: dark,
};

/** 80 characters, a 40-letter word in the name and in «Missing», 5-digit kcal, on 320 px. */
const word = LONG_WORD.slice(0, 40);
const wishLong: typeof NAMED_IDEA = {
  ...fridge,
  name: `${LONG_NAME.slice(0, 40)} ${word.slice(0, 39)}`,
  named: { usualKcal: 12345.4, scaled: true, overKcal: null },
  ingredients: [
    { ...fridge.ingredients[0]!, name: word, grams: 1250 },
    ...fridge.ingredients.slice(1),
  ],
};
export const WishLong: Story = {
  args: { idea: wishLong },
  globals: { viewport: { value: 'phone320' } },
};
export const WishLongDark: Story = {
  ...WishLong,
  globals: { ...WishLong.globals, ...dark },
};

/** OCT-1504: «Log a serving» wraps inside the card, a 40-character word in the name too. */
export const Fridge320LargeText: Story = {
  args: {
    idea: {
      ...FRIDGE_IDEA,
      name: `${FRIDGE_IDEA.name} ${LONG_WORD.slice(0, 40)}`,
    },
  },
  parameters: { layout: 'fullscreen' },
  decorators: [screenSides, largestText],
  play: () =>
    checkWords(
      document.body,
      '.idea__name, .idea .button',
      '.idea, .idea .button',
    ),
};
