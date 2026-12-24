import type { Meta, StoryObj } from '@storybook/react-vite';
import { SaveBar } from './SaveBar';

const noop = () => {};

const meta = {
  title: 'UI/SaveBar',
  component: SaveBar,
  args: { preview: '1 810 kcal', onSave: noop },
} satisfies Meta<typeof SaveBar>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Above the tab bar while there are edits (8.5). */
export const Preview: Story = {};
/** 8.3: partial profile, saved without a goal. */
export const NoGoal: Story = { args: { preview: null } };
/** Desktop without edits; a field with an error doesn't disable it. */
export const Disabled: Story = { args: { disabled: true } };
export const Saving: Story = { args: { loading: true } };
export const Dark: Story = { globals: { theme: 'dark' } };
export const DisabledDark: Story = {
  args: { disabled: true },
  globals: { theme: 'dark' },
};
export const Russian: Story = {
  args: { preview: '1 810 ккал' },
  globals: { locale: 'ru' },
};
/** D.1: just the Save button in the sticky column. */
export const Desktop: Story = { globals: { viewport: { value: 'desktop' } } };
export const DesktopDark: Story = {
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};
/** OCT-150 P.2: only the dietary restrictions changed. */
export const Same: Story = { args: { preview: '2 760 kcal', same: true } };
export const SameDark: Story = { ...Same, globals: { theme: 'dark' } };
export const SameRussian: Story = {
  args: { preview: '2 760 ккал', same: true },
  globals: { locale: 'ru' },
};
/** D.1: the note under the button. */
export const SameDesktop: Story = {
  ...Same,
  globals: { viewport: { value: 'desktop' } },
};
export const SameDesktopDark: Story = {
  ...Same,
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};
