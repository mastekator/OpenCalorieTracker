import type { Meta, StoryObj } from '@storybook/react-vite';
import { DrinkThumb } from './DrinkThumb';

const meta = {
  title: 'UI/DrinkThumb',
  component: DrinkThumb,
  args: {
    drinkKey: 'custom:3',
    photoId: 'banana.jpg',
    illustration: 'drinks',
    size: 'var(--drink-tile-size)',
  },
} satisfies Meta<typeof DrinkThumb>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

/** An own drink's photo in a circle. */
export const Photo: Story = {};
export const PhotoDark: Story = { globals: dark };
/** No photo, or the drink is deleted: the illustration. */
export const Illustration: Story = { args: { photoId: null } };
export const IllustrationDark: Story = {
  args: { photoId: null },
  globals: dark,
};
/** A photo not in the cache offline falls back to the illustration. */
export const BrokenPhoto: Story = { args: { photoId: 'gone' } };
