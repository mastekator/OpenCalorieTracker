import type { Meta, StoryObj } from '@storybook/react-vite';
import { fireEvent, within } from 'storybook/test';
import { actualExpenditure, addDays, suggestNorm } from '@oct/shared';
import { CheckinView } from './CheckinScreen';
import {
  CHECKIN_NORM,
  CHECKIN_PROFILE,
  CHECKIN_SETTINGS,
  CHECKIN_TODAY,
  checkinDays,
  checkinOf,
  checkinWeighings,
} from './checkinFixtures';

const meta = {
  title: 'Screens/Weight/Checkin',
  component: CheckinView,
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 'var(--content-max-width)' }}>{Story()}</div>
    ),
  ],
  args: {
    c: checkinOf(),
    today: CHECKIN_TODAY,
    weighings: checkinWeighings(60),
    normKcal: CHECKIN_NORM.kcal,
    adaptiveAt: null,
    snoozedUntil: null,
    units: 'metric',
    online: true,
    onApply: () => {},
    onKeep: () => {},
    onLogWeight: () => {},
    onProfile: () => {},
    onReport: () => {},
  },
} satisfies Meta<typeof CheckinView>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const fitKcal = suggestNorm(
  actualExpenditure(checkinDays(2000), checkinWeighings(60), CHECKIN_TODAY),
  CHECKIN_PROFILE,
  null,
  CHECKIN_TODAY,
)!.kcal;
const snoozed = addDays(CHECKIN_TODAY, 7);

/** A target suggestion with Apply and Keep as is. */
export const Suggestion: Story = {};
export const SuggestionDark: Story = { globals: dark };
export const SuggestionRussian: Story = { globals: ru };
/** Offline: Apply is off, the data line under the dates. */
export const Offline: Story = { args: { online: false } };
export const OfflineDark: Story = { ...Offline, globals: dark };
export const Fits: Story = {
  args: {
    c: checkinOf({ norm: { ...CHECKIN_NORM, kcal: fitKcal } }),
    normKcal: fitKcal,
  },
};
export const FitsDark: Story = { ...Fits, globals: dark };
export const FitsRussian: Story = { ...Fits, globals: ru };
/** After «Keep as is»: until next Monday. */
export const Kept: Story = {
  args: {
    c: checkinOf({
      settings: { ...CHECKIN_SETTINGS, normSnoozedUntil: snoozed },
    }),
    snoozedUntil: snoozed,
  },
};
export const KeptDark: Story = { ...Kept, globals: dark };
/** After «Apply». */
export const Applied: Story = {
  args: {
    c: checkinOf({
      norm: { ...CHECKIN_NORM, kcal: 2150 },
      settings: { ...CHECKIN_SETTINGS, adaptiveAt: CHECKIN_TODAY },
    }),
    normKcal: 2150,
    adaptiveAt: CHECKIN_TODAY,
  },
};
export const AppliedDark: Story = { ...Applied, globals: dark };
export const AppliedRussian: Story = { ...Applied, globals: ru };
/** Goal reached: an ordinary conclusion here, its buttons come with OCT-906. */
export const GoalReached: Story = {
  args: {
    c: checkinOf({ profile: { ...CHECKIN_PROFILE, targetWeightKg: 88 } }),
  },
};
export const GoalReachedDark: Story = { ...GoalReached, globals: dark };
/** Not enough data: plain rows and what is still needed. */
export const NotEnoughData: Story = {
  args: {
    c: checkinOf({
      days: checkinDays(2000, 3),
      weighings: checkinWeighings(6, -0.05, 3),
    }),
    weighings: checkinWeighings(6, -0.05, 3),
  },
};
export const NotEnoughDataDark: Story = { ...NotEnoughData, globals: dark };
export const NotEnoughDataRussian: Story = {
  ...NotEnoughData,
  globals: ru,
};
/** The data looks unusual. */
export const Unusual: Story = {
  args: { c: checkinOf({ days: checkinDays(400) }) },
};
export const UnusualDark: Story = { ...Unusual, globals: dark };
/** No target, no goal, no weigh-ins this week: the action of each. */
export const NoTargetNoGoal: Story = {
  args: {
    c: checkinOf({
      norm: null,
      profile: { ...CHECKIN_PROFILE, goal: null, targetWeightKg: null },
      weighings: checkinWeighings(60).filter((w) => w.date < '2026-11-16'),
    }),
    normKcal: null,
  },
};
export const NoTargetNoGoalDark: Story = { ...NoTargetNoGoal, globals: dark };
export const NoTargetNoGoalRussian: Story = {
  ...NoTargetNoGoal,
  globals: ru,
};
/** 320 px, Russian, pounds: the longest lines, no horizontal scroll. */
export const Narrow: Story = {
  args: { units: 'us', online: false },
  globals: ru,
  decorators: [(Story) => <div style={{ width: 320 }}>{Story()}</div>],
};
/** A row opens «How it works» in the user's numbers. */
export const HowItWorks: Story = {
  play: async ({ canvasElement }) => {
    const row = await within(canvasElement).findByRole('button', {
      name: /Pace to goal|Темп к цели/,
    });
    fireEvent.click(row);
  },
};
export const HowItWorksDark: Story = { ...HowItWorks, globals: dark };
