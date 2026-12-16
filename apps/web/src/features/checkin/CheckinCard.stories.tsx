import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import { largeText } from '../../../.storybook/largeText';
import { CheckinCard } from './CheckinCard';

const meta = {
  title: 'Screens/Today/CheckinCard',
  component: CheckinCard,
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 'var(--content-max-width)' }}>{Story()}</div>
    ),
  ],
  args: {
    from: '2026-11-16',
    to: '2026-11-22',
    state: 'suggestion',
    onOpen: () => {},
    onDismiss: () => {},
  },
} satisfies Meta<typeof CheckinCard>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };

/** A suggestion is ready. */
export const Offer: Story = {};
export const OfferDark: Story = { globals: dark };
export const OfferRussian: Story = { globals: ru };
export const OfferRussianDark: Story = { globals: { ...dark, ...ru } };
/** The target fits. */
export const Fits: Story = { args: { state: 'norm_fits' } };
export const FitsDark: Story = { ...Fits, globals: dark };
export const FitsRussian: Story = { ...Fits, globals: ru };
/** The goal weight is reached. */
export const Goal: Story = { args: { state: 'goal_reached' } };
export const GoalDark: Story = { ...Goal, globals: dark };
export const GoalRussian: Story = { ...Goal, globals: ru };
/** Not enough data, or no target to compare with. */
export const Few: Story = { args: { state: 'insufficient' } };
export const FewDark: Story = { ...Few, globals: dark };
export const FewRussian: Story = { ...Few, globals: ru };
/** The longest line on the narrowest phone: wraps, no sideways scroll. */
export const NarrowRussian: Story = {
  args: { state: 'insufficient', from: '2026-12-28', to: '2027-01-03' },
  decorators: [(Story) => <div style={{ maxWidth: 320 }}>{Story()}</div>],
  globals: ru,
};
/** OCT-1032: a range within one month on the narrowest phone stays on one line. */
export const Narrow320: Story = {
  args: { state: 'suggestion' },
  decorators: [(Story) => <div style={{ maxWidth: 320 }}>{Story()}</div>],
};
export const Narrow320Dark: Story = { ...Narrow320, globals: dark };
export const Narrow320Russian: Story = { ...Narrow320, globals: ru };
export const Narrow320RussianDark: Story = {
  ...Narrow320,
  globals: { ...dark, ...ru },
};

/** OCT-1082: large text at 320 px — ✕ stays inside the card at full tap size. */
export const LargeText320: Story = {
  args: { state: 'insufficient', from: '2026-12-28', to: '2027-01-03' },
  globals: { viewport: { value: 'phone320' } },
  decorators: [largeText],
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector('.ci__x')).toBeTruthy(),
    );
    const card = canvasElement.querySelector('.ci')!.getBoundingClientRect();
    const x = canvasElement.querySelector('.ci__x')!.getBoundingClientRect();
    await expect(x.right).toBeLessThanOrEqual(card.right);
    await expect(x.width).toBeGreaterThanOrEqual(44);
    await expect(x.height).toBeGreaterThanOrEqual(44);
  },
};
export const LargeText320Dark: Story = {
  ...LargeText320,
  globals: { ...LargeText320.globals, ...dark },
};
export const LargeText320Russian: Story = {
  ...LargeText320,
  globals: { ...LargeText320.globals, ...ru },
};
