import type { Meta, StoryObj } from '@storybook/react-vite';
import { SaveDrinkButton } from './SaveDrinkButton';

const meta = {
  title: 'Screens/Water/SaveDrinkButton',
  component: SaveDrinkButton,
  args: { onClick: () => {} },
} satisfies Meta<typeof SaveDrinkButton>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

/** OCT-627 1a: under a Drink row on review and a photo entry in «Water today». */
export const Save: Story = {};
export const SaveDark: Story = { globals: dark };
/** OCT-627 1d: saved, no action. */
export const Saved: Story = { args: { saved: true } };
export const SavedDark: Story = { ...Saved, globals: dark };
