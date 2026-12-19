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
/** OCT-1144: «Profile» on — Health's values come into the profile by themselves, no offer. */
export const ProfileOn: Story = {
  args: { on: true, profileOn: true, onToggleProfile: fn() },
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
export const AndroidProfileOn: Story = {
  args: { android: true, on: true, profileOn: true },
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
/** OCT-1129: «Steps» under «Burned calories» in «Read from…». */
export const StepsOn: Story = {
  args: { energyOn: true, stepsOn: true, onToggleSteps: fn() },
};
export const StepsOnDark: Story = {
  ...StepsOn,
  globals: { theme: 'dark' },
};
/** G4: the sheet stresses that steps never leave the phone. */
export const StepsIntro: Story = { args: { intro: 'steps' } };
export const AndroidStepsIntro: Story = {
  args: { android: true, intro: 'steps' },
};
/** 320 px, Russian: the caption wraps, the switch stays right. */
export const StepsNarrow: Story = {
  ...StepsOn,
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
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
/** OCT-1140: «Weigh-ins» both ways — before the system screen. */
export const WeighingsIntro: Story = { args: { intro: 'weighings' } };
export const AndroidWeighingsIntro: Story = {
  args: { android: true, intro: 'weighings' },
};
/** The first transfer of the past year runs. */
export const WeighingsBusy: Story = {
  args: { weighingsOn: true, onToggleWeighings: fn() },
};
/** The first transfer waits for the network. */
export const WeighingsOffline: Story = {
  args: { weighingsOn: true, offline: true },
};
export const WeighingsImported: Story = {
  args: { on: true, weighingsOn: true, imported: { n: 214, m: 198 } },
};
export const WeighingsImportedDark: Story = {
  ...WeighingsImported,
  globals: { theme: 'dark' },
};
/** Nothing in Health for the past year. */
export const WeighingsNone: Story = {
  args: { weighingsOn: true, imported: { n: 0, m: 0 } },
};
export const AndroidWeighingsNone: Story = {
  args: { android: true, weighingsOn: true, imported: { n: 0, m: 0 } },
};
/** Weight refused on the system screen: the switch stays off. */
export const WeighingsDenied: Story = { args: { weighingsDenied: true } };
export const AndroidWeighingsDenied: Story = {
  args: { android: true, weighingsDenied: true },
};
/** Turning «Weigh-ins» off: «Delete N» takes the unedited ones from Health, «Keep» only turns it off. */
export const WeighingsOff: Story = {
  args: {
    weighingsOn: true,
    imported: { n: 214, m: 198 },
    weighingsOff: 214,
    onDeleteWeighings: fn(),
    onKeepWeighings: fn(),
  },
};
/** «Profile» was on: the hint to turn on «Weigh-ins». */
export const WeighingsHint: Story = {
  args: { profileOn: true, hint: true, onHint: fn(), onHintDismiss: fn() },
};
export const WeighingsHintDark: Story = {
  ...WeighingsHint,
  globals: { theme: 'dark' },
};
/** Edge case: 320 px, Russian, the longest texts at once — no horizontal scroll. */
export const WeighingsNarrow: Story = {
  args: {
    on: true,
    profileOn: true,
    hint: true,
    weighingsDenied: true,
    weighingsOn: true,
    offline: true,
  },
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
};
export const WeighingsNarrowDark: Story = {
  args: { weighingsOn: true, imported: { n: 365, m: 365 } },
  globals: { locale: 'ru', viewport: { value: 'phone320' }, theme: 'dark' },
};
export const WeighingsOffNarrow: Story = {
  ...WeighingsOff,
  args: { ...WeighingsOff.args, android: true },
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
};
/** OCT-1145: «Water» both ways, only with the Water module on (OCT-1129). */
export const WaterOn: Story = {
  args: {
    waterModule: true,
    waterOn: true,
    weighingsOn: true,
    imported: { n: 3, m: 2 },
  },
};
export const WaterOnDark: Story = { ...WaterOn, globals: { theme: 'dark' } };
export const AndroidWaterOn: Story = {
  args: { ...WaterOn.args, android: true },
};
export const WaterIntro: Story = {
  args: { waterModule: true, intro: 'water' },
};
export const AndroidWaterIntro: Story = {
  args: { waterModule: true, intro: 'water', android: true },
};
export const WaterDenied: Story = {
  args: { waterModule: true, waterDenied: true },
};
export const AndroidWaterDenied: Story = {
  args: { ...WaterDenied.args, android: true },
};
export const WaterDeniedDark: Story = {
  ...WaterDenied,
  globals: { theme: 'dark' },
};
/** 320 px, Russian, large captions: the switch stays right, no horizontal scroll. */
export const WaterNarrow: Story = {
  args: { waterModule: true, waterOn: true, waterDenied: true, android: true },
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
};
export const WaterNarrowDark: Story = {
  ...WaterNarrow,
  globals: { ...WaterNarrow.globals, theme: 'dark' },
};
/** OCT-1143: the sync line above the groups — the last time and «Refresh». */
const NOW = new Date(2026, 11, 18, 14, 20).getTime();
export const SyncUpdated: Story = {
  args: {
    on: true,
    weighingsOn: true,
    imported: { n: 214, m: 198 },
    now: NOW,
    sync: { at: NOW - 5 * 60_000, state: 'idle' },
    onSync: fn(),
  },
};
export const SyncYesterday: Story = {
  args: {
    energyOn: true,
    now: NOW,
    sync: { at: new Date(2026, 11, 17, 21, 40).getTime(), state: 'idle' },
  },
};
/** A pass runs: the spinner, no button. */
export const SyncBusy: Story = {
  args: { on: true, sync: { at: NOW, state: 'busy' } },
};
/** The pass failed: the warning and «Refresh» again; switches stay as they are. */
export const SyncFailed: Story = {
  args: { on: true, energyOn: true, sync: { at: NOW, state: 'fail' } },
};
export const SyncFailedDark: Story = {
  ...SyncFailed,
  globals: { theme: 'dark' },
};
/** Every type off: no line. */
export const SyncAllOff: Story = {
  args: { sync: { at: NOW, state: 'idle' } },
};
/** Edge case: 320 px, Russian, Android, the long date — «Refresh» stays in place, the text wraps. */
export const SyncNarrow: Story = {
  args: {
    android: true,
    weighingsOn: true,
    imported: { n: 214, m: 198 },
    now: NOW,
    sync: { at: new Date(2026, 8, 30, 21, 40).getTime(), state: 'idle' },
  },
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
};
export const SyncNarrowFailedDark: Story = {
  args: { android: true, on: true, sync: { at: null, state: 'fail' } },
  globals: { locale: 'ru', viewport: { value: 'phone320' }, theme: 'dark' },
};
