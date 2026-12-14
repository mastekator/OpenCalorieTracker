import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { HealthView } from './HealthScreen';

/** OCT-736, OCT-737: «Apple Health» and Health Connect in the app build — writing meals, our sheet before the system one, refusal. */
const meta = {
  title: 'Settings/Health',
  component: HealthView,
  args: {
    available: true,
    android: false,
    on: false,
    denied: false,
    onToggle: fn(),
    onContinue: fn(),
    onNotNow: fn(),
    onOpenSettings: fn(),
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 'var(--content-max-width)' }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof HealthView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Off: Story = {};
/** OCT-1026: «Read into profile» on, Health has other values — «Update» or «Not now». */
export const ProfileOffer: Story = {
  args: {
    on: true,
    profileOn: true,
    offer: [
      { field: 'weightKg', health: 72.4, app: 73.1 },
      { field: 'heightCm', health: 172, app: null },
      { field: 'birthDate', health: '1991-04-12', app: '1990-04-12' },
      { field: 'sex', health: 'female', app: 'male' },
    ],
    onToggleProfile: fn(),
    onUpdate: fn(),
    onDismiss: fn(),
  },
};
/** One value differs, in US units. */
export const ProfileOfferWeightUs: Story = {
  args: {
    profileOn: true,
    units: 'us',
    offer: [{ field: 'weightKg', health: 72.4, app: 73.1 }],
  },
};
/** Edge case: 320 px and long values, no horizontal scroll. */
export const ProfileOfferNarrow: Story = {
  args: {
    profileOn: true,
    offer: [
      { field: 'weightKg', health: 299.9, app: 30 },
      { field: 'heightCm', health: 250, app: 100 },
      { field: 'birthDate', health: '1928-09-30', app: '2008-12-31' },
      { field: 'sex', health: 'female', app: null },
    ],
  },
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
};
/** Before the system screen for «Read into profile». */
export const ProfileIntro: Story = { args: { intro: 'profile' } };
export const On: Story = { args: { on: true } };
/** Before the system screen: «Continue» asks the OS, «Not now» leaves the switch off. */
export const Intro: Story = { args: { intro: 'meals' } };
/** Writing refused on the system screen: the switch stays off. */
export const Denied: Story = { args: { denied: true } };
/** No Health on this device (an iPad). */
export const Unavailable: Story = { args: { available: false } };
/** OCT-737: Health Connect on Android — the same screen, its own words. */
export const AndroidOn: Story = { args: { android: true, on: true } };
export const AndroidIntro: Story = { args: { android: true, intro: 'meals' } };
export const AndroidProfileIntro: Story = {
  args: { android: true, intro: 'profile' },
};
export const AndroidProfileOffer: Story = {
  args: {
    android: true,
    on: true,
    profileOn: true,
    offer: [{ field: 'heightCm', health: 172, app: 170 }],
  },
};
/** OCT-1027: «Burned calories» on, under «Read into profile». */
export const EnergyOn: Story = {
  args: { on: true, profileOn: true, energyOn: true, onToggleEnergy: fn() },
};
/** Before the system screen for «Burned calories». */
export const EnergyIntro: Story = { args: { intro: 'energy' } };
/** Turning «Burned calories» off: «Delete» clears what was sent, «Keep» only turns it off. */
export const EnergyOff: Story = {
  args: {
    energyOn: true,
    energyOff: true,
    onDeleteEnergy: fn(),
    onKeepEnergy: fn(),
  },
};
/** OCT-1027: the stacked confirm fits 320 px with large text. */
export const EnergyOffNarrow: Story = {
  ...EnergyOff,
  globals: { viewport: { value: 'phone320' } },
};
export const AndroidEnergyIntro: Story = {
  args: { android: true, intro: 'energy' },
};
export const AndroidDenied: Story = { args: { android: true, denied: true } };
/** Android 9–13 without a current Health Connect: install or update it from Google Play. */
export const AndroidInstall: Story = {
  args: { android: true, available: false, installRequired: true },
};
/** Health Connect can't run on this device: no button. */
export const AndroidUnavailable: Story = {
  args: { android: true, available: false },
};
