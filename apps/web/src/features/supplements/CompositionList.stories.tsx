import type { Meta, StoryObj } from '@storybook/react-vite';
import { CompositionList } from './CompositionList';
import { EDGE, MULTI } from './fixtures';

const meta = {
  title: 'Screens/Supplements/CompositionList',
  component: CompositionList,
  args: {
    rows: [],
    dose: null,
    editing: false,
    onAdd: () => {},
    onEdit: () => {},
    onRemove: () => {},
  },
} satisfies Meta<typeof CompositionList>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const narrow = { viewport: { value: 'phone320' } };

/** A: empty, the hint says why. */
export const Empty: Story = {};
export const EmptyDark: Story = { globals: dark };
export const EmptyRu: Story = { globals: ru };

/** B: editing, per one tablet, changes apply to future marks. */
export const Filled: Story = {
  args: { rows: MULTI.slice(0, 6), dose: '1 tablet', editing: true },
};
export const FilledDark: Story = { ...Filled, globals: dark };
export const FilledRu: Story = {
  args: { ...Filled.args, dose: '1 таблетку' },
  globals: ru,
};

/** J: 25 lines. */
export const Multivitamin: Story = { args: { rows: MULTI, dose: '1 tablet' } };
export const MultivitaminDark: Story = { ...Multivitamin, globals: dark };

/** The 40-row limit hides «Add an ingredient». */
export const Full: Story = {
  args: {
    rows: Array.from({ length: 40 }, (_, i) => ({
      name: `Extract ${i + 1}`,
      amount: 10,
      unit: 'mg' as const,
    })),
  },
};

/** Q: no horizontal scroll at 320 px, names up to two lines. */
export const EdgeNarrow: Story = {
  args: { rows: EDGE, dose: '1 tablet' },
  globals: narrow,
};
export const EdgeNarrowDark: Story = {
  ...EdgeNarrow,
  globals: { ...narrow, ...dark },
};
export const EdgeNarrowRu: Story = {
  ...EdgeNarrow,
  globals: { ...narrow, ...ru },
};
