import type { Meta, StoryObj } from '@storybook/react-vite';
import { AboutScreen } from './AboutScreen';

/** OCT-605 / OCT-587 §6: Settings → About with the product data attribution. */
const meta = {
  title: 'Settings/About',
  decorators: [
    (Story) => (
      <div className="screen__body">
        <Story />
      </div>
    ),
  ],
  parameters: { layout: 'fullscreen' },
  render: () => <AboutScreen />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: 'dark' } };
const ru = { globals: { locale: 'ru' } };

export const Default: Story = {};
export const DefaultDark: Story = dark;
export const Russian: Story = ru;
export const RussianDark: Story = { globals: { locale: 'ru', theme: 'dark' } };
