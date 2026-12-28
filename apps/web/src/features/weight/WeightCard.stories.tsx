import type { Meta, StoryObj } from '@storybook/react-vite';
import { addDays, type Profile } from '@oct/shared';
import { expect, waitFor } from 'storybook/test';
import { largestText, largeText, pastBox } from '../../../.storybook/largeText';
import { EMPTY_PROFILE } from '../../data/DataContext';
import { WeightCard, type CardWeighing } from './WeightCard';

const TODAY = '2026-11-16';
// Every other day for four weeks, drifting down from 81.4 to 80.2 today.
const DIARY: CardWeighing[] = Array.from({ length: 14 }, (_, i) => ({
  date: addDays(TODAY, 2 * i - 28),
  weightKg: Math.round((81.4 - i * 0.08 + (i % 3) * 0.2) * 10) / 10,
  status: 'synced' as const,
})).concat({ date: TODAY, weightKg: 80.2, status: 'synced' });

const PROFILE = {
  ...EMPTY_PROFILE,
  profile: {
    sex: 'male',
    birthDate: '1990-03-10',
    heightCm: 180,
    weightKg: 80.2,
    activity: 'light',
    goal: 'lose',
    targetWeightKg: 73,
    deadline: null,
  },
  rev: 1,
} satisfies NonNullable<Parameters<typeof WeightCard>[0]['profile']>;

const withGoal = (over: Partial<Profile>) => ({
  ...PROFILE,
  profile: { ...PROFILE.profile, ...over },
});
const last = (status: CardWeighing['status']) =>
  DIARY.map((w, i) => (i === DIARY.length - 1 ? { ...w, status } : w));
// The trend up to yesterday under the 73 kg goal (ADR-0057 §5).
const REACHED = DIARY.map((w) => ({
  ...w,
  weightKg: Math.round((w.weightKg - 8) * 10) / 10,
}));
const keptGoal = (keptAtKg: number | null) => ({ keptAtKg, keep: () => {} });

const meta = {
  title: 'Screens/Weight/WeightCard',
  component: WeightCard,
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 'var(--content-max-width)' }}>{Story()}</div>
    ),
  ],
  args: {
    today: TODAY,
    units: 'metric',
    weighings: DIARY,
    profile: PROFILE,
    online: true,
    onAdd: () => {},
    onOpen: () => {},
    onSetGoal: () => {},
    maintenance: { kcal: 2340, maintain: async () => {} },
    keptGoal: keptGoal(null),
    onRetry: () => {},
  },
} satisfies Meta<typeof WeightCard>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

/** 1.1: weight, change, 30-day chart with the goal dashed, goal left. */
export const Normal: Story = {};
export const NormalDark: Story = { globals: dark };
export const Russian: Story = { globals: { locale: 'ru' } };
/** 1.2 */
export const Empty: Story = { args: { weighings: [] } };
export const EmptyDark: Story = { ...Empty, globals: dark };
/** 1.3 */
export const OneWeighing: Story = { args: { weighings: DIARY.slice(-1) } };
export const OneWeighingDark: Story = { ...OneWeighing, globals: dark };
/** 1.4: the trend reached the goal: «Switch» or «Not now». */
export const GoalReached: Story = { args: { weighings: REACHED } };
export const GoalReachedDark: Story = { ...GoalReached, globals: dark };
/** «Not now» here, «Continue as is» on the check-in or another device: «Goal 73 kg · reached». */
export const GoalKept: Story = {
  args: { weighings: REACHED, keptGoal: keptGoal(73) },
};
export const GoalKeptDark: Story = { ...GoalKept, globals: dark };
/** A long target in Russian at 320 px. */
export const GoalReachedRussian: Story = {
  args: {
    weighings: REACHED,
    maintenance: { kcal: 12345, maintain: async () => {} },
  },
  globals: { locale: 'ru' },
};
/** «Switch» waits for the expenditure (ADR-0057 §5). */
export const GoalReachedLoading: Story = {
  args: { weighings: REACHED, maintenance: undefined },
};
export const GoalReachedLoadingDark: Story = {
  ...GoalReachedLoading,
  globals: dark,
};
export const GoalReachedOffline: Story = {
  args: { weighings: REACHED, online: false },
};
/** 1.5 */
export const NoGoal: Story = {
  args: { profile: withGoal({ goal: null, targetWeightKg: null }) },
};
export const NoGoalDark: Story = { ...NoGoal, globals: dark };
export const Maintain: Story = {
  args: { profile: withGoal({ goal: 'maintain', targetWeightKg: null }) },
};
export const MaintainDark: Story = { ...Maintain, globals: dark };
export const UnderEighteen: Story = {
  args: { profile: withGoal({ birthDate: '2010-01-01' }) },
};
export const Pounds: Story = { args: { units: 'us' } };
export const PoundsDark: Story = { ...Pounds, globals: dark };
/** 1.6 */
export const Loading: Story = { args: { weighings: undefined } };
export const LoadingDark: Story = { ...Loading, globals: dark };
export const Pending: Story = { args: { weighings: last('pending') } };
export const PendingDark: Story = { ...Pending, globals: dark };
export const PendingRussian: Story = { ...Pending, globals: { locale: 'ru' } };
export const Refused: Story = { args: { weighings: last('error') } };
export const RefusedDark: Story = { ...Refused, globals: dark };
/** OCT-457: badge and Retry wrap with a gap between the lines. */
export const RefusedRussian: Story = { ...Refused, globals: { locale: 'ru' } };

/** OCT-1177: 320 px with 150 % text, pounds and an unsent weighing: the chart gives way, the page does not scroll sideways. */
export const Narrow: Story = {
  args: { units: 'us', weighings: last('pending') },
  globals: { viewport: { value: 'phone320' } },
  decorators: [largeText],
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const card = canvasElement.querySelector('.weight-card')!;
      expect(card.scrollWidth).toBe(card.clientWidth);
      const root = document.documentElement;
      expect(root.scrollWidth).toBe(innerWidth);
      // No text of the weight column runs under the chart.
      const spark = card
        .querySelector('.weight-card__spark')!
        .getBoundingClientRect();
      for (const el of card.querySelectorAll('.weight-card__now *')) {
        expect(el.getBoundingClientRect().right).toBeLessThanOrEqual(
          spark.left,
        );
      }
    });
  },
};
export const NarrowDark: Story = {
  ...Narrow,
  globals: { ...Narrow.globals, ...dark },
};
export const NarrowRussian: Story = {
  ...Narrow,
  globals: { ...Narrow.globals, locale: 'ru' },
};
export const NarrowRefusedRussian: Story = {
  ...Narrow,
  args: { units: 'us', weighings: last('error') },
  globals: { ...Narrow.globals, locale: 'ru', theme: 'dark' },
};

/** OCT-1358: 200 % text, no weighings: the text goes under the icon. */
export const EmptyNarrowLargestText: Story = {
  ...Empty,
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('button');
    await expect(pastBox(canvasElement, '.weight-card')).toEqual([]);
  },
};
export const EmptyNarrowLargestTextRussian: Story = {
  ...EmptyNarrowLargestText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};
