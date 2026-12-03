import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { lose, OCTOBER, weightMonth } from './fixtures';
import { WeightPeriodCard } from './WeightPeriodCard';

const month = (...args: Parameters<typeof weightMonth>) => {
  const { data, weighings } = weightMonth(...args);
  return { data, weighings };
};
const FEW = [
  { date: '2026-10-03', weightKg: 81.2 },
  { date: '2026-10-24', weightKg: 80.6 },
];
const fewData = month(0, lose(0.4)).data;

const meta = {
  title: 'Report/WeightPeriodCard',
  component: WeightPeriodCard,
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 'var(--content-max-width)' }}>{Story()}</div>
    ),
  ],
  args: {
    ...month(-0.2, lose(0.4), true),
    units: 'metric',
    onOpenWeight: fn(),
    onSetGoal: fn(),
  },
} satisfies Meta<typeof WeightPeriodCard>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const desktop = { viewport: { value: 'desktop' } };

/** 2.8: slower than the plan, the diary check, a jump, the AI's words. */
export const Slower: Story = {
  args: {
    text: 'By trend you lost 0.7 kg, half the plan: the diary misses about 160 kcal a day.',
  },
};
export const SlowerDark: Story = { ...Slower, globals: dark };
export const SlowerRussian: Story = { ...Slower, globals: ru };
export const SlowerDesktop: Story = { ...Slower, globals: desktop };
export const SlowerDesktopDark: Story = {
  ...Slower,
  globals: { ...desktop, ...dark },
};
/** 2W: on plan. */
export const OnPlan: Story = { args: month(-0.4, lose(0.4)) };
export const OnPlanDark: Story = { ...OnPlan, globals: dark };
export const OnPlanRussian: Story = { ...OnPlan, globals: ru };
/** 2W: faster, with the 1 % a week warning. */
export const Faster: Story = { args: month(-0.9, lose(0.4)) };
export const FasterDark: Story = { ...Faster, globals: dark };
export const FasterRussian: Story = { ...Faster, globals: ru };
/** 2W: against the plan; the diary explains it. */
export const Against: Story = { args: month(0.2, lose(0.4)) };
export const AgainstDark: Story = { ...Against, globals: dark };
/** 2W: the goal is to keep the weight. */
export const Steady: Story = {
  args: month(0.05, { goal: 'maintain', kgPerWeek: 0 }),
};
export const SteadyDark: Story = { ...Steady, globals: dark };
export const SteadyRussian: Story = { ...Steady, globals: ru };
/** 2W: no goal: no verdict, an invite to set one. */
export const NoGoal: Story = { args: month(-0.2, null) };
export const NoGoalDark: Story = { ...NoGoal, globals: dark };
export const NoGoalRussian: Story = { ...NoGoal, globals: ru };
/** 2W: fewer than 3 weigh-ins. */
export const Few: Story = {
  args: {
    data: { ...fewData, weight: { ...fewData.weight!, few: true, count: 2 } },
    weighings: FEW,
  },
};
export const FewDark: Story = { ...Few, globals: dark };
export const FewRussian: Story = { ...Few, globals: ru };
/** 2W: no weigh-ins in the period. */
export const None: Story = { args: { data: OCTOBER, weighings: [] } };
export const NoneDark: Story = { ...None, globals: dark };
export const NoneRussian: Story = { ...None, globals: ru };
