import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn, within } from 'storybook/test';
import {
  activeMonth,
  activityReason,
  BY_WEIGHT,
  LONG_DISH,
  REVIEW_V2,
  WEIGHT_GAP,
} from './fixtures';
import { expectRowsReadable } from './compareCheck';
import { WeightWhyCard } from './WeightWhyCard';

const meta = {
  title: 'Report/WeightWhyCard',
  component: WeightWhyCard,
  decorators: [(Story) => <div style={{ maxWidth: 480 }}>{Story()}</div>],
  args: {
    data: BY_WEIGHT.slower,
    text: null,
    units: 'metric',
    today: '2026-11-08',
    onEnableWeight: fn(),
    onOpenWeight: fn(),
    onSetGoal: fn(),
    onProfile: fn(),
  },
} satisfies Meta<typeof WeightWhyCard>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const w320 = { viewport: { value: 'phone320' } };

const HUGE = {
  ...BY_WEIGHT.slower,
  weight: {
    ...BY_WEIGHT.slower.weight!,
    change: -100.2,
    diary: { expectedKg: -100.3, missedKcalPerDay: null },
  },
};

/** Slower than the plan, templates. */
export const Slower: Story = { args: { data: BY_WEIGHT.slower } };
export const SlowerDark: Story = { ...Slower, globals: dark };
export const SlowerRussian: Story = { ...Slower, globals: ru };
export const SlowerNarrow: Story = { ...Slower, globals: w320 };
/** The AI's words, its own reason, a step and the longest names. */
export const WithAi: Story = {
  args: { data: BY_WEIGHT.slower, text: REVIEW_V2 },
};
export const WithAiDark: Story = { ...WithAi, globals: dark };
export const WithAiRussian: Story = { ...WithAi, globals: ru };
export const WithAiNarrow: Story = { ...WithAi, globals: w320 };
/** Three-digit weights at every text size: a number goes under its label, words stay whole (OCT-1471). */
export const LargeText: Story = {
  args: { data: HUGE },
  beforeEach: () => () =>
    document.documentElement.style.removeProperty('font-size'),
  play: async ({ canvasElement }) => {
    // The dictionary loads first.
    await within(canvasElement).findByRole('heading', { level: 2 });
    await expectRowsReadable(canvasElement);
  },
  globals: w320,
};
export const LargeTextDark: Story = {
  ...LargeText,
  globals: { ...w320, ...dark, ...ru },
};
/** On plan: what helped. */
export const OnPlan: Story = { args: { data: BY_WEIGHT.onPlan } };
export const OnPlanDark: Story = { ...OnPlan, globals: dark };
export const OnPlanRussian: Story = { ...OnPlan, globals: ru };
export const OnPlanNarrow: Story = { ...OnPlan, globals: w320 };
/** «Maintain» and the weight holds. */
export const Holds: Story = { args: { data: BY_WEIGHT.holds } };
export const HoldsDark: Story = { ...Holds, globals: dark };
export const HoldsRussian: Story = { ...Holds, globals: ru };
export const HoldsNarrow: Story = { ...Holds, globals: w320 };
/** Against the plan. */
export const Against: Story = { args: { data: BY_WEIGHT.against } };
export const AgainstDark: Story = { ...Against, globals: dark };
export const AgainstRussian: Story = { ...Against, globals: ru };
export const AgainstNarrow: Story = { ...Against, globals: w320 };
/** Faster than the plan: a warning. */
export const Faster: Story = { args: { data: BY_WEIGHT.faster } };
export const FasterDark: Story = { ...Faster, globals: dark };
export const FasterRussian: Story = { ...Faster, globals: ru };
export const FasterNarrow: Story = { ...Faster, globals: w320 };
/** Weight is off in the settings. */
export const Off: Story = { args: { data: BY_WEIGHT.off } };
export const OffDark: Story = { ...Off, globals: dark };
export const OffRussian: Story = { ...Off, globals: ru };
export const OffNarrow: Story = { ...Off, globals: w320 };
/** A report saved without weight, weight on by now. */
export const OnAgain: Story = {
  args: { data: BY_WEIGHT.off, saved: true, onRegenerate: fn() },
};
export const OnAgainDark: Story = { ...OnAgain, globals: dark };
export const OnAgainRussian: Story = { ...OnAgain, globals: ru };
export const OnAgainNarrow: Story = { ...OnAgain, globals: w320 };
/** No network or the daily limit is reached. */
export const OnAgainDisabled: Story = {
  args: { ...OnAgain.args, regenerateDisabled: true },
};
/** Six weigh-ins over 5 days: the change only, marked as preliminary (ADR-0085). */
export const Preliminary: Story = {
  args: { data: WEIGHT_GAP.preliminary.data },
};
export const PreliminaryDark: Story = { ...Preliminary, globals: dark };
export const PreliminaryRussian: Story = { ...Preliminary, globals: ru };
export const PreliminaryNarrow: Story = { ...Preliminary, globals: w320 };
export const PreliminaryNarrowRussian: Story = {
  ...Preliminary,
  globals: { ...w320, ...ru },
};
/** No weigh-ins in a running period. */
export const NoWeighings: Story = { args: { data: WEIGHT_GAP.none.data } };
export const NoWeighingsDark: Story = { ...NoWeighings, globals: dark };
export const NoWeighingsRussian: Story = { ...NoWeighings, globals: ru };
export const NoWeighingsNarrow: Story = { ...NoWeighings, globals: w320 };
export const NoWeighingsNarrowRussian: Story = {
  ...NoWeighings,
  globals: { ...w320, ...ru },
};
/** Fewer than 3 weigh-ins. */
export const UnderThree: Story = { args: { data: WEIGHT_GAP.underThree.data } };
export const UnderThreeDark: Story = { ...UnderThree, globals: dark };
export const UnderThreeRussian: Story = { ...UnderThree, globals: ru };
export const UnderThreeNarrow: Story = { ...UnderThree, globals: w320 };
export const UnderThreeNarrowRussian: Story = {
  ...UnderThree,
  globals: { ...w320, ...ru },
};
/** Enough weigh-ins, too close together. */
export const ShortSpan: Story = { args: { data: WEIGHT_GAP.shortSpan.data } };
export const ShortSpanDark: Story = { ...ShortSpan, globals: dark };
export const ShortSpanRussian: Story = { ...ShortSpan, globals: ru };
export const ShortSpanNarrow: Story = { ...ShortSpan, globals: w320 };
export const ShortSpanNarrowRussian: Story = {
  ...ShortSpan,
  globals: { ...w320, ...ru },
};
/** The period is over: nothing to log. */
export const Ended: Story = {
  args: { data: WEIGHT_GAP.shortSpan.data, today: '2026-11-09' },
};
export const EndedDark: Story = { ...Ended, globals: dark };
export const EndedRussian: Story = { ...Ended, globals: ru };
export const EndedNarrow: Story = { ...Ended, globals: w320 };
export const EndedNarrowRussian: Story = {
  ...Ended,
  globals: { ...w320, ...ru },
};
/** No goal to compare with. */
export const NoGoal: Story = { args: { data: BY_WEIGHT.noGoal } };
export const NoGoalDark: Story = { ...NoGoal, globals: dark };
export const NoGoalRussian: Story = { ...NoGoal, globals: ru };
export const NoGoalNarrow: Story = { ...NoGoal, globals: w320 };
/** A goal, but the profile is not enough for a planned pace. */
export const NoPace: Story = { args: { data: BY_WEIGHT.noPace } };
export const NoPaceDark: Story = { ...NoPace, globals: dark };
export const NoPaceRussian: Story = { ...NoPace, globals: ru };
export const NoPaceNarrow: Story = { ...NoPace, globals: w320 };
export const NoPaceNarrowRussian: Story = {
  ...NoPace,
  globals: { ...w320, ...ru },
};
/** OCT-1339: less movement is the likeliest reason, its step is the card's. */
export const Activity: Story = { args: { data: activityReason('dropped') } };
export const ActivityDark: Story = { ...Activity, globals: dark };
export const ActivityRussian: Story = { ...Activity, globals: ru };
export const ActivityNarrow: Story = {
  ...Activity,
  globals: { ...w320, ...ru },
};
/** Behind other reasons: no step about movement. */
export const ActivitySecond: Story = {
  args: { data: activityReason('dropped', { first: false }) },
};
export const ActivitySecondDark: Story = { ...ActivitySecond, globals: dark };
export const ActivitySecondRussian: Story = { ...ActivitySecond, globals: ru };
export const ActivitySecondNarrow: Story = {
  ...ActivitySecond,
  globals: { ...w320, ...ru },
};
/** Below the profile's level: the link under the step. */
export const ActivityProfileLow: Story = {
  args: { data: activityReason('profile_low') },
};
export const ActivityProfileLowDark: Story = {
  ...ActivityProfileLow,
  globals: dark,
};
export const ActivityProfileLowRussian: Story = {
  ...ActivityProfileLow,
  globals: ru,
};
export const ActivityProfileLowNarrow: Story = {
  ...ActivityProfileLow,
  globals: { ...w320, ...ru },
};
/** Gaining: a step about food. */
export const ActivityGain: Story = {
  args: { data: activityReason('above', { goal: 'gain' }) },
};
export const ActivityGainDark: Story = { ...ActivityGain, globals: dark };
export const ActivityGainRussian: Story = { ...ActivityGain, globals: ru };
export const ActivityGainNarrow: Story = {
  ...ActivityGain,
  globals: { ...w320, ...ru },
};
/** On plan and more movement than usual: «What helped». */
export const ActivityHelped: Story = {
  args: { data: activeMonth('above', { perWeek: -0.4 }) },
};
export const ActivityHelpedDark: Story = { ...ActivityHelped, globals: dark };
export const ActivityHelpedRussian: Story = { ...ActivityHelped, globals: ru };
export const ActivityHelpedNarrow: Story = {
  ...ActivityHelped,
  globals: { ...w320, ...ru },
};
/** The AI's words about activity with the longest names. */
export const ActivityLong: Story = {
  args: {
    data: activityReason('profile_low'),
    text: {
      ...REVIEW_V2,
      weight: {
        items: [
          {
            ref: { finding: 'activity_profile_low' },
            text: `${LONG_DISH}: less movement than planned.`,
            step: null,
            likelihood: 'medium',
          },
        ],
        step: `A walk after ${LONG_DISH}.`,
      },
    },
  },
  globals: w320,
};
