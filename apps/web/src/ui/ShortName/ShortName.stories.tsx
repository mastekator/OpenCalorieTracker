import type { Meta, StoryObj } from '@storybook/react-vite';
import { ShortName } from './ShortName';

/** A person's name inside a phrase: one line, a long one is cut on the screen only. */
const meta = {
  title: 'UI/ShortName',
  component: ShortName,
  parameters: { layout: 'padded' },
  args: { text: '{name} is sharing with you', name: 'Anna' },
} satisfies Meta<typeof ShortName>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Short: Story = {};
export const Long: Story = {
  args: {
    name: 'Maximiliana Konstantinopolskaya-Rozhdestvenskaya and sisters',
  },
  globals: { viewport: { value: 'phone320' } },
};
export const LongDark: Story = {
  ...Long,
  globals: { ...Long.globals, theme: 'dark' },
};
