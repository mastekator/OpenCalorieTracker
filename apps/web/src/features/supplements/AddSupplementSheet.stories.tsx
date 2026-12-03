import type { Meta, StoryObj } from '@storybook/react-vite';
import { AddSupplementSheet } from './AddSupplementSheet';

const meta = {
  title: 'Screens/Supplements/AddSupplementSheet',
  component: AddSupplementSheet,
  args: { open: true, onClose: () => {}, onManual: () => {} },
} satisfies Meta<typeof AddSupplementSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 2.2: how to add — for now only «Enter manually». */
export const Default: Story = {};
export const Dark: Story = { globals: { theme: 'dark' } };
export const Desktop: Story = { globals: { viewport: { value: 'desktop' } } };
export const Ru: Story = { globals: { locale: 'ru' } };
