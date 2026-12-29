import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import {
  pastBox,
  checkWords,
  largestText,
} from '../../../.storybook/largeText';
import { List } from '../List/List';
import {
  CHEESECAKE,
  OTHER_PILAF,
  PILAF,
  SALAD,
} from '../../features/kitchen/fixtures';
import { RecipeRow } from './RecipeRow';

const meta = {
  title: 'UI/RecipeRow',
  component: RecipeRow,
  decorators: [(Story) => <List>{Story()}</List>],
  args: { recipe: PILAF, href: '/kitchen/1' },
} satisfies Meta<typeof RecipeRow>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

/** Photo; kcal per 100 g and per serving. */
export const Photo: Story = {};
export const PhotoDark: Story = { globals: dark };
/** No photo: the illustration on its round tile; no servings: per 100 g only. */
export const Illustration: Story = { args: { recipe: SALAD } };
export const IllustrationDark: Story = {
  args: { recipe: SALAD },
  globals: dark,
};
/** A photo that does not load (offline, not cached) falls back to the illustration. */
export const BrokenPhoto: Story = {
  args: { recipe: { ...PILAF, photoId: 'gone' } },
};
export const LongName: Story = {
  args: {
    recipe: {
      ...SALAD,
      name: 'Chicken with vegetables baked in the oven with rosemary and garlic',
    },
  },
};

/** OCT-352 2.2: no ingredients — kcal per serving and the «no ingredients» mark. */
export const NoIngredients: Story = { args: { recipe: CHEESECAKE } };
export const NoIngredientsDark: Story = {
  args: { recipe: CHEESECAKE },
  globals: dark,
};

/** «Can cook» filter, «almost»: what is missing under the kcal (OCT-830). */
export const Missing: Story = {
  args: { note: 'Missing: rice, carrots' },
};
export const MissingDark: Story = {
  args: { note: 'Missing: rice, carrots' },
  globals: dark,
};

/** OCT-1398: a 40-letter word wraps inside the card. */
export const MissingLongWord: Story = {
  args: { note: 'Missing: Superlongnamewithoutanyspacesatallforty0, rice' },
  globals: { viewport: { value: 'phone320' } },
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByText(/Superlong/);
    await expect(pastBox(canvasElement, '.recipe-row__main')).toEqual([]);
  },
};
export const MissingLongWordDark: Story = {
  ...MissingLongWord,
  globals: { ...MissingLongWord.globals, ...dark },
};

/** OCT-1233 A2: another person's recipe — the icon and the name, read out as «Author: …». */
export const Theirs: Story = {
  args: { recipe: OTHER_PILAF, href: '/kitchen/people/1/21' },
};
export const TheirsDark: Story = { ...Theirs, globals: dark };
export const TheirsRussian: Story = { ...Theirs, globals: { locale: 'ru' } };

/** OCT-1233 A3: the user's own recipe that others don't see. */
export const Hidden: Story = { args: { recipe: { ...PILAF, hidden: true } } };
export const HiddenDark: Story = { ...Hidden, globals: dark };
export const HiddenRussian: Story = { ...Hidden, globals: { locale: 'ru' } };

/** OCT-1500: with large text the words in the badge stay whole. */
export const Hidden320LargeText: Story = {
  ...Hidden,
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: ({ canvasElement }) =>
    checkWords(canvasElement.ownerDocument.body, '.badge', '.recipe-row__main'),
};
export const NoIngredients320LargeText: Story = {
  ...Hidden320LargeText,
  args: { recipe: CHEESECAKE },
};
