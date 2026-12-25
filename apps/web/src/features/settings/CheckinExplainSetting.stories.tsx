import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { CheckinExplainGroup } from './CheckinExplainSetting';

/** Settings → AI → «Weekly check-in» (OCT-923); shown only with AI connected. */
const meta = {
  title: 'Screens/Settings/AI/CheckinExplain',
  component: CheckinExplainGroup,
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 'var(--content-max-width)' }}>{Story()}</div>
    ),
  ],
  args: { on: true, withWeight: true, withActivity: false, onChange: () => {} },
  render: function Render(args) {
    const [on, setOn] = useState(args.on);
    return <CheckinExplainGroup {...args} on={on} onChange={setOn} />;
  },
} satisfies Meta<typeof CheckinExplainGroup>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const phone320 = { viewport: { value: 'phone320' } };

/** On by default. */
export const On: Story = {};
export const OnDark: Story = { globals: dark };
export const OnRussian: Story = { globals: ru };
export const Off: Story = { args: { on: false } };
export const OffDark: Story = { ...Off, globals: dark };
export const OffRussian: Story = { ...Off, globals: ru };
/** «Use my profile» is off in the report settings: no weight is sent. */
export const NoWeight: Story = { args: { withWeight: false } };
/** Active calories are allowed for the provider: the line names them. */
export const WithActivity: Story = { args: { withActivity: true } };
export const NoWeightWithActivity: Story = {
  args: { withWeight: false, withActivity: true },
};
export const WithActivityRussian320: Story = {
  args: { withActivity: true },
  globals: { ...ru, ...phone320 },
};
export const WithActivityRussian320Dark: Story = {
  args: { withActivity: true },
  globals: { ...ru, ...phone320, ...dark },
};
export const Russian320: Story = { globals: { ...ru, ...phone320 } };
export const Russian320Dark: Story = {
  globals: { ...ru, ...phone320, ...dark },
};
export const OffRussian320: Story = {
  args: { on: false },
  globals: { ...ru, ...phone320 },
};
