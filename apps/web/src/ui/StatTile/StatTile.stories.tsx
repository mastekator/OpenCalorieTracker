import type { Meta, StoryObj } from '@storybook/react-vite';
import { StatGrid, StatTile } from './StatTile';

const meta = {
  title: 'UI/StatTile',
  component: StatTile,
  args: {
    label: 'Daily average',
    value: '2,181',
    unit: 'kcal',
    sub: 'target 2,100',
  },
} satisfies Meta<typeof StatTile>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Dark: Story = { globals: { theme: 'dark' } };
/** Without a target (E-2.1): no second line. */
export const NoSub: Story = { args: { sub: undefined } };
/** The kcal card's four tiles (2.3). */
export const Grid: Story = {
  render: (args) => (
    <StatGrid>
      <StatTile {...args} />
      <StatTile label="This month" value="61,070" unit="kcal" sub="of 65,100" />
      <StatTile
        label="Above target"
        value="8"
        unit="d"
        sub="by more than 10%"
      />
      <StatTile
        label="Below target"
        value="3"
        unit="d"
        sub="by more than 10%"
      />
    </StatGrid>
  ),
};
export const GridDark: Story = { ...Grid, globals: { theme: 'dark' } };
