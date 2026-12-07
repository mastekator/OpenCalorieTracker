import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { CookHistory } from './CookHistory';
import { COOKS } from './fixtures';

const meta = {
  title: 'Screens/Kitchen/CookHistory',
  component: CookHistory,
  args: {
    open: true,
    onClose: fn(),
    load: fn(async () => COOKS),
    onUndo: fn(async (id: number) => ({
      ...COOKS.find((c) => c.id === id)!,
      undoneAt: new Date().toISOString(),
    })),
  },
} satisfies Meta<typeof CookHistory>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** OCT-791 M: a live cook with «Undo», an undone one greyed. */
export const List: Story = {};
export const ListDark: Story = { globals: dark };
export const ListRussian: Story = { globals: { locale: 'ru' } };
export const ListDesktop: Story = { globals: desktop };
export const ListDesktopDark: Story = { globals: { ...desktop, ...dark } };
export const Empty: Story = { args: { load: fn(async () => []) } };
export const EmptyDark: Story = { ...Empty, globals: dark };
export const Loading: Story = {
  args: { load: fn(() => new Promise<never>(() => {})) },
};
export const LoadingDark: Story = { ...Loading, globals: dark };
export const Failed: Story = {
  args: { load: fn(async () => Promise.reject(new Error('offline'))) },
};
export const FailedDark: Story = { ...Failed, globals: dark };
