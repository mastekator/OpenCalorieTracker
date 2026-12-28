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
/** The target stays for now. */
export const Wait: Story = { args: { state: 'wait' } };
export const WaitDark: Story = { ...Wait, globals: dark };
export const WaitRussian: Story = { ...Wait, globals: ru };
export const WaitRussianDark: Story = { ...Wait, globals: { ...dark, ...ru } };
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
    // Each date stays on one line; only the dash may end a line (OCT-1092).
    const cap = canvasElement.querySelector('.offer__cap')!;
    const text = cap.firstChild!.textContent!;
    const dash = text.lastIndexOf('–');
    const dates: [number, number][] = [
      [text.indexOf('·') + 2, dash + 1],
      [dash + 2, text.length],
    ];
    for (const [start, end] of dates) {
      const r = document.createRange();
      r.setStart(cap.firstChild!, start);
      r.setEnd(cap.firstChild!, end);
      const tops = new Set(
        [...r.getClientRects()].map((c) => Math.round(c.top)),
      );
      await expect(tops.size).toBe(1);
    }
    const el = canvasElement.querySelector('.ci')!;
    await expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
      document.documentElement.clientWidth,
    );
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
