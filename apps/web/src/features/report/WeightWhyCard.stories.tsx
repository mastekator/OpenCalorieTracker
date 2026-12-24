import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { BY_WEIGHT, REVIEW_V2 } from './fixtures';
import { WeightWhyCard } from './WeightWhyCard';

const meta = {
  title: 'Report/WeightWhyCard',
  component: WeightWhyCard,
  decorators: [(Story) => <div style={{ maxWidth: 480 }}>{Story()}</div>],
  args: {
    data: BY_WEIGHT.slower,
    text: null,
    units: 'metric',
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
/** Too few weigh-ins. */
export const Few: Story = { args: { data: BY_WEIGHT.few } };
export const FewDark: Story = { ...Few, globals: dark };
export const FewRussian: Story = { ...Few, globals: ru };
export const FewNarrow: Story = { ...Few, globals: w320 };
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
