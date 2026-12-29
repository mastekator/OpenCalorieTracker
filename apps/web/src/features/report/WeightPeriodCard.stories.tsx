import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { largestText, pastBox } from '../../../.storybook/largeText';
import { fatMonth, lose, WEIGHT_GAP, weightMonth } from './fixtures';
import { WeightPeriodCard } from './WeightPeriodCard';

const month = (...args: Parameters<typeof weightMonth>) => {
  const { data, weighings } = weightMonth(...args);
  return { data, weighings };
};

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
    today: '2026-11-08',
    onOpenWeight: fn(),
    onSetGoal: fn(),
  },
} satisfies Meta<typeof WeightPeriodCard>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const desktop = { viewport: { value: 'desktop' } };
const w320 = { viewport: { value: 'phone320' } };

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
/** Six weigh-ins over 5 days: the change only, marked as preliminary (ADR-0085). */
export const Preliminary: Story = { args: WEIGHT_GAP.preliminary };
export const PreliminaryDark: Story = { ...Preliminary, globals: dark };
export const PreliminaryRussian: Story = { ...Preliminary, globals: ru };
export const PreliminaryNarrow: Story = { ...Preliminary, globals: w320 };
export const PreliminaryNarrowRussian: Story = {
  ...Preliminary,
  globals: { ...w320, ...ru },
};
/** No weigh-ins in a running period. */
export const NoWeighings: Story = { args: WEIGHT_GAP.none };
export const NoWeighingsDark: Story = { ...NoWeighings, globals: dark };
export const NoWeighingsRussian: Story = { ...NoWeighings, globals: ru };
export const NoWeighingsNarrow: Story = { ...NoWeighings, globals: w320 };
export const NoWeighingsNarrowRussian: Story = {
  ...NoWeighings,
  globals: { ...w320, ...ru },
};
/** Fewer than 3 weigh-ins. */
export const UnderThree: Story = { args: WEIGHT_GAP.underThree };
export const UnderThreeDark: Story = { ...UnderThree, globals: dark };
export const UnderThreeRussian: Story = { ...UnderThree, globals: ru };
export const UnderThreeNarrow: Story = { ...UnderThree, globals: w320 };
export const UnderThreeNarrowRussian: Story = {
  ...UnderThree,
  globals: { ...w320, ...ru },
};
/** Enough weigh-ins, too close together. */
export const ShortSpan: Story = { args: WEIGHT_GAP.shortSpan };
export const ShortSpanDark: Story = { ...ShortSpan, globals: dark };
export const ShortSpanRussian: Story = { ...ShortSpan, globals: ru };
export const ShortSpanNarrow: Story = { ...ShortSpan, globals: w320 };
export const ShortSpanNarrowRussian: Story = {
  ...ShortSpan,
  globals: { ...w320, ...ru },
};
/** The period is over: nothing to log. */
export const Ended: Story = {
  args: { ...WEIGHT_GAP.shortSpan, today: '2026-11-09' },
};
export const EndedDark: Story = { ...Ended, globals: dark };
export const EndedRussian: Story = { ...Ended, globals: ru };
export const EndedNarrow: Story = { ...Ended, globals: w320 };
export const EndedNarrowRussian: Story = {
  ...Ended,
  globals: { ...w320, ...ru },
};

/** OCT-1102: the weight stands, the fat went down: «Body composition» after the tiles. */
export const Body: Story = { args: fatMonth(0, lose(0.4), -0.15) };
export const BodyDark: Story = { ...Body, globals: dark };
export const BodyRussian: Story = { ...Body, globals: ru };
export const BodyDesktop: Story = { ...Body, globals: desktop };
export const BodyDesktopDark: Story = {
  ...Body,
  globals: { ...desktop, ...dark },
};
/** 320 px: long names wrap, values do not; an 80-character text and a 40-character word. */
export const BodyNarrow: Story = {
  args: {
    ...Body.args,
    text: `Mushrooms with sour cream and herbs, baked potatoes and a very large salad today ${'a'.repeat(40)}`,
  },
  globals: { ...w320, ...ru },
};
/** Body fat on two weigh-ins only: too few, no block. */
export const BodyFew: Story = {
  args: fatMonth(0, lose(0.4), -0.15, { fat: 2 }),
};
export const BodyFewDark: Story = { ...BodyFew, globals: dark };
/** «Body composition» is off in «Data in the report». */
export const BodyOff: Story = {
  args: fatMonth(0, lose(0.4), -0.15, { body: false }),
};
export const BodyOffRussian: Story = { ...BodyOff, globals: ru };

/** OCT-1450: 320 px, 200 % text: the tip of the last weighing stays inside the card. */
export const TipNarrowLargestText: Story = {
  ...Slower,
  globals: w320,
  decorators: [largestText],
  play: async ({ canvas, canvasElement, userEvent }) => {
    const plot = await canvas.findByRole('img', { name: /weigh/i });
    plot.focus();
    await userEvent.keyboard('{ArrowRight}');
    const tip = canvasElement.querySelector('.wchart__tip')!;
    await expect(tip).toBeVisible();
    // The tip only: the date labels may enter the card's padding.
    const card = tip.closest('.report-details__card')!.getBoundingClientRect();
    const box = tip.getBoundingClientRect();
    await expect(box.left).toBeGreaterThanOrEqual(card.left - 0.5);
    await expect(box.right).toBeLessThanOrEqual(card.right + 0.5);
    await expect(pastBox(canvasElement, '.wchart__tip')).toEqual([]);
  },
};
