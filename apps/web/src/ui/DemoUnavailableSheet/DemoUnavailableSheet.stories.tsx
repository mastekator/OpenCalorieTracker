import type { Meta, StoryObj } from '@storybook/react-vite';
import { DemoUnavailableSheet } from './DemoUnavailableSheet';

/** «Not in the demo» (design OCT-204): the first line follows the action the user tried. */
const meta = {
  title: 'UI/DemoUnavailableSheet',
  component: DemoUnavailableSheet,
  args: {
    action: 'agent',
    onClose: () => {},
    framed: false,
    siteUrl: '/OpenCalorieTracker/',
  },
  globals: { viewport: { value: 'phone360' } },
} satisfies Meta<typeof DemoUnavailableSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

export const Agent: Story = {};
export const AgentDark: Story = { globals: dark };
export const Refine: Story = { args: { action: 'refine' } };
export const RefineDark: Story = { args: { action: 'refine' }, globals: dark };
export const Barcode: Story = { args: { action: 'barcode' } };
export const Recipe: Story = { args: { action: 'recipe' } };
export const Check: Story = { args: { action: 'check' } };
export const CheckRussianDark: Story = {
  args: { action: 'check' },
  globals: { locale: 'ru', ...dark },
};
export const Ingredients: Story = { args: { action: 'ingredients' } };
export const Server: Story = { args: { action: 'server' } };
/** Inside the site's frame «Get your own» is a button that asks the site. */
export const InFrame: Story = {
  args: { framed: true },
  globals: { viewport: { value: 'demoFrame' } },
};
export const Russian: Story = { globals: { locale: 'ru' } };
