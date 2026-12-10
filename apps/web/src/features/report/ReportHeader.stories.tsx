import type { Meta, StoryObj } from '@storybook/react-vite';
import { BY_WEIGHT } from './fixtures';
import { ReportHeader } from './ReportHeader';

const meta = {
  title: 'Report/ReportHeader',
  component: ReportHeader,
  args: {
    kicker: 'Report · created Nov 1',
    period: 'October 2026',
    data: BY_WEIGHT.slower,
    units: 'metric',
  },
} satisfies Meta<typeof ReportHeader>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Personal: Story = {};
export const PersonalDark: Story = { globals: { theme: 'dark' } };
export const PersonalRussian: Story = { globals: { locale: 'ru' } };
export const PersonalNarrow: Story = {
  globals: { viewport: { value: 'phone320' } },
};
export const UsUnits: Story = { args: { units: 'us' } };
/** «Data in the report» off: no line about the user. */
export const NoPersonal: Story = { args: { data: BY_WEIGHT.off } };
