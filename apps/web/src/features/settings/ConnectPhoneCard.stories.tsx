import type { Meta, StoryObj } from '@storybook/react-vite';
import { ConnectPhoneCard } from './ConnectPhoneCard';

/** OCT-739 / ADR-0048 §4: Settings → Connect a phone. The QR stays dark on white in both themes. */
const meta = {
  title: 'Settings/Connect a phone',
  component: ConnectPhoneCard,
  decorators: [
    (Story) => (
      <div className="screen__body">
        <Story />
      </div>
    ),
  ],
  parameters: { layout: 'fullscreen' },
  args: { publicUrl: 'https://food.example.com' },
} satisfies Meta<typeof ConnectPhoneCard>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: 'dark' } };
const desktop = { globals: { viewport: { value: 'desktop' } } };

export const Default: Story = {};
export const DefaultDark: Story = dark;
export const Desktop: Story = desktop;
export const DesktopDark: Story = {
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};
export const Russian: Story = { globals: { locale: 'ru' } };

/** An 80+ character address with a 40+ character label: wraps anywhere, no sideways scroll. */
export const LongAddress: Story = {
  args: {
    publicUrl:
      'https://caloriesforthewholefamilyandfriendsathome.home.example.com/oct/server-one',
  },
};
export const LongAddressDark: Story = { ...LongAddress, ...dark };

/** No PUBLIC_URL: the hint for the admin instead of the QR and the steps. */
export const NoAddress: Story = { args: { publicUrl: null } };
export const NoAddressDark: Story = { ...NoAddress, ...dark };
export const NoAddressRussian: Story = {
  ...NoAddress,
  globals: { locale: 'ru' },
};
