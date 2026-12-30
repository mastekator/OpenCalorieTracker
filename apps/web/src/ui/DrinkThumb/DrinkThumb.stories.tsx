import type { Meta, StoryObj } from '@storybook/react-vite';
import { entry } from '../../features/water/fixtures';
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
/** A logged entry's own shot, a rounded square, comes before the own drink's photo (OCT-1409). */
const shot = {
  args: { entry: entry({ photo: { id: 'coffee-milk.jpg', full: true } }) },
};
export const EntryShot: Story = shot;
export const EntryShotDark: Story = { ...shot, globals: dark };
/** It did not load: the illustration at once. */
export const EntryShotBroken: Story = {
  args: { entry: entry({ photo: { id: 'gone', full: true } }) },
};
/** No photo, or the drink is deleted: the illustration. */
export const Illustration: Story = { args: { photoId: null } };
export const IllustrationDark: Story = {
  args: { photoId: null },
  globals: dark,
};
/** A photo not in the cache offline falls back to the illustration. */
export const BrokenPhoto: Story = { args: { photoId: 'gone' } };
