import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { FridgeItemSheet } from './FridgeItemSheet';
import { FRIDGE } from './fixtures';

const meta = {
  title: 'Screens/Kitchen/FridgeItemSheet',
  component: FridgeItemSheet,
  args: {
    online: true,
    draft: { name: 'Kefir 1%', source: 'manual' },
    onSave: fn(async () => {}),
    onDelete: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof FridgeItemSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** OCT-791 F: a new item entered by hand — how much is at home, per 100 g folded. */
export const New: Story = {};
export const NewDark: Story = { globals: dark };
export const NewRussian: Story = { globals: { locale: 'ru' } };
export const NewDesktop: Story = { globals: desktop };
/** From history: per 100 g worked out from the dish. */
export const FromHistory: Story = {
  args: {
    draft: {
      name: 'Rice',
      source: 'history',
      per100: { kcal: 130, proteinG: 2.5, fatG: 0.5, carbsG: 28.5 },
    },
  },
};
/** Editing: the source row and «Delete item». */
export const Edit: Story = { args: { item: FRIDGE[0] } };
export const EditDark: Story = { args: { item: FRIDGE[0] }, globals: dark };
/** OCT-791 F2: pieces — «Weight of one piece, g — optional». */
export const Pieces: Story = { args: { item: FRIDGE[1] } };
export const PiecesDark: Story = { args: { item: FRIDGE[1] }, globals: dark };
/** Offline: Save greyed, the reason on top. */
export const Offline: Story = { args: { item: FRIDGE[0], online: false } };
export const OfflineDark: Story = {
  args: { item: FRIDGE[0], online: false },
  globals: dark,
};
