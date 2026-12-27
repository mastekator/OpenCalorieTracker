import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  MayContainDisclaimer,
  MayContainLine,
  UnclearLine,
} from './MayContainLine';

const meta = {
  title: 'UI/MayContainLine',
  component: MayContainLine,
  args: { mark: { items: ['dairy'], allergy: false } },
  decorators: [
    (Story) => (
      <div style={{ display: 'grid', gap: 'var(--space-3)', maxWidth: 360 }}>
        <MayContainDisclaimer />
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MayContainLine>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 1.1 A regular line with the disclaimer above the list. */
export const Regular: Story = {};
export const RegularDark: Story = { globals: { theme: 'dark' } };
export const Russian: Story = { globals: { locale: 'ru' } };
/** 1.2 Allergy: gluten and the user's own item first, the allergy tail; a long list wraps. */
export const Allergy: Story = {
  args: {
    mark: { items: ['dairy', 'eggs', 'gluten', 'peanuts'], allergy: true },
  },
};
export const AllergyDark: Story = { ...Allergy, globals: { theme: 'dark' } };
export const AllergyRussian: Story = {
  args: {
    mark: { items: ['dairy', 'eggs', 'gluten', 'арахис'], allergy: true },
  },
  globals: { locale: 'ru' },
};
export const AllergyRussianDark: Story = {
  ...AllergyRussian,
  globals: { locale: 'ru', theme: 'dark' },
};
/** OCT-1305: the same line for an ingredient whose name says too little. */
export const Unclear: Story = { render: () => <UnclearLine /> };
export const UnclearRussianDark: Story = {
  ...Unclear,
  globals: { locale: 'ru', theme: 'dark' },
};
