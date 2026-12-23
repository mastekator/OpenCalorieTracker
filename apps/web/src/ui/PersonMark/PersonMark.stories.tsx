import type { Meta, StoryObj } from '@storybook/react-vite';
import { Users } from 'lucide-react';
import { List, ListRow } from '../List/List';
import { PersonMark } from './PersonMark';

const meta = {
  title: 'UI/PersonMark',
  component: PersonMark,
  args: { name: 'Alex' },
} satisfies Meta<typeof PersonMark>;
export default meta;
type Story = StoryObj<typeof meta>;
const dark = { globals: { theme: 'dark' } };

export const Small: Story = {};
export const SmallDark: Story = { ...Small, ...dark };
export const Large: Story = { args: { large: true } };
export const LargeDark: Story = { ...Large, ...dark };

/** Instead of a row's icon tile; an ordinary row below for comparison. */
export const InRows: Story = {
  render: () => (
    <List>
      <ListRow icon={<PersonMark name="саша" />}>Саша</ListRow>
      <ListRow icon={<PersonMark name="Mom" />}>Mom</ListRow>
      <ListRow icon={<Users />}>People</ListRow>
    </List>
  ),
};
export const InRowsDark: Story = { ...InRows, ...dark };
