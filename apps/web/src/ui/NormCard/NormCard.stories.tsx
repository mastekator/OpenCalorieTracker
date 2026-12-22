import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import {
  largerText,
  pastBox,
  pastWindow,
  textRect,
  wrapped,
} from '../../../.storybook/largeText';
import { useT } from '../../i18n';
import { NormCard } from './NormCard';

const noop = () => {};
const norm = { kcal: 2760, protein: 128, fat: 92, carbs: 355 };

// Sample screen copy (OCT-22 §6); the keys arrive with the profile screen (OCT-87).
const missing = {
  en: 'Add your height and activity to see your goal',
  ru: 'Укажите рост и активность — и норма появится',
};

function Empty() {
  const { locale } = useT();
  return (
    <NormCard state="empty" message={missing[locale === 'ru' ? 'ru' : 'en']} />
  );
}

const meta: Meta<typeof NormCard> = {
  title: 'UI/NormCard',
  component: NormCard,
  args: { state: 'norm', norm, badge: 'calc', onHow: noop },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 'var(--content-max-width)' }}>
        <Story />
      </div>
    ),
  ],
};
export default meta;
type Story = StoryObj<typeof NormCard>;

/** 8.4 */
export const Calculated: Story = {};
/** 8.5: editing, preview of the unsaved goal. */
export const Draft: Story = {
  args: {
    state: 'norm',
    norm: { kcal: 1810, protein: 144, fat: 60, carbs: 173 },
    badge: 'draft',
    onHow: noop,
  },
};
/** 8.9 */
export const Manual: Story = {
  args: {
    state: 'norm',
    norm: { kcal: 2000, protein: 130, fat: 67, carbs: 220 },
    badge: 'manual',
    onHow: noop,
  },
};
/** A goal applied from the actual expenditure (ADR-0045 §3). */
export const Adaptive: Story = { args: { badge: 'adaptive' } };
export const AdaptiveDark: Story = { ...Adaptive, globals: { theme: 'dark' } };
export const AdaptiveRussian: Story = {
  ...Adaptive,
  globals: { locale: 'ru' },
};
/** 8.3: partial profile. */
export const EmptyState: Story = { render: () => <Empty /> };
/** 8.1: first visit, AI configured — two equal paths. */
export const First: Story = {
  args: { state: 'first', onAgent: noop, onForm: noop },
};
/** 8.2: first visit without AI — the form only. */
export const FirstNoAi: Story = { args: { state: 'first', onForm: noop } };
export const Dark: Story = { globals: { theme: 'dark' } };
export const DraftDark: Story = { ...Draft, globals: { theme: 'dark' } };
export const FirstDark: Story = { ...First, globals: { theme: 'dark' } };
export const Russian: Story = { globals: { locale: 'ru' } };
export const FirstRussian: Story = { ...First, globals: { locale: 'ru' } };
export const HowHover: Story = { parameters: { pseudo: { hover: true } } };

const phone320 = { viewport: { value: 'phone320' } };
const phone320Ru = { ...phone320, locale: 'ru' };

/** OCT-1295: at 320 px the two paths stay inside the card's padding, with their whole text. */
export const First320: Story = {
  ...First,
  globals: phone320,
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('.norm-card__path')).toHaveLength(
        2,
      ),
    );
    // The row is the padding's inner edge: the card's own edge is further off.
    for (const box of ['.norm-card__paths', '.norm-card__path'])
      await expect(pastBox(canvasElement, box)).toEqual([]);
    // The text keeps the button's own padding too: WebKit let the title run over it.
    for (const path of canvasElement.querySelectorAll('.norm-card__path'))
      await expect(textRect(path).right).toBeLessThanOrEqual(
        path.getBoundingClientRect().right -
          parseFloat(getComputedStyle(path).paddingRight) +
          0.5,
      );
    await expect(pastWindow(canvasElement, '.norm-card *')).toEqual([]);
  },
};
export const First320Dark: Story = {
  ...First320,
  globals: { ...phone320, theme: 'dark' },
};
export const First320Russian: Story = { ...First320, globals: phone320Ru };
export const First320LargeText: Story = {
  ...First320,
  decorators: [largerText],
};
export const First320LargeTextRussian: Story = {
  ...First320LargeText,
  globals: phone320Ru,
};

/** OCT-1295: the longest real grams keep their unit in the legend; a tight column wraps whole. */
export const LongGrams320: Story = {
  args: {
    state: 'norm',
    norm: { kcal: 6000, protein: 1500, fat: 0, carbs: 0 },
    badge: 'manual',
    onHow: noop,
  },
  globals: phone320,
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(
        canvasElement.querySelectorAll('.macro-split__grams'),
      ).toHaveLength(3),
    );
    await expect(wrapped(canvasElement, '.macro-split__grams')).toEqual([]);
    for (const box of ['.norm-card', '.macro-split__legend'])
      await expect(pastBox(canvasElement, box)).toEqual([]);
    await expect(pastWindow(canvasElement, '.norm-card *')).toEqual([]);
  },
};
export const LongGrams320Dark: Story = {
  ...LongGrams320,
  globals: { ...phone320, theme: 'dark' },
};
export const LongGrams320Russian: Story = {
  ...LongGrams320,
  globals: phone320Ru,
};
export const LongGrams320LargeText: Story = {
  ...LongGrams320,
  decorators: [largerText],
};
export const LongGrams320LargeTextRussian: Story = {
  ...LongGrams320LargeText,
  globals: phone320Ru,
};
