import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor, within } from 'storybook/test';
import { largestText } from '../../../.storybook/largeText';
import { MacroSheet } from './MacroSheet';
import {
  EDGE_DAY,
  LATTE,
  quick,
  SIX_SOURCES,
  sourceDrink,
  sourceMeal,
  SOURCES_DAY,
} from './sources.fixtures';

const meta = {
  title: 'Diary/MacroSheet',
  component: MacroSheet,
  args: {
    macro: 'fat',
    onClose: fn(),
    day: null,
    meals: SOURCES_DAY,
    drinks: [LATTE],
    norm: { kcal: 2230, proteinG: 156, fatG: 69, carbsG: 246 },
    units: 'metric',
    onMeal: fn(),
    onDrink: fn(),
  },
} satisfies Meta<typeof MacroSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const desktop = { viewport: { value: 'desktop' } };
const narrow = { viewport: { value: 'phone320' } };

/** Over the norm, five rows and «Everything else», parts of a burger, a quick entry without macros. */
export const Over: Story = {};
export const OverDark: Story = { globals: dark };
export const OverRussian: Story = { globals: ru };
export const OverDesktop: Story = { globals: desktop };
export const OverDesktopDark: Story = { globals: { ...desktop, ...dark } };

/** Six sources are all listed; the last one is «< 1 g»; a past day has its date in the title. */
export const SixSources: Story = {
  args: {
    day: '2026-12-31',
    meals: SIX_SOURCES,
    drinks: [LATTE],
  },
};
export const SixSourcesRussian: Story = { ...SixSources, globals: ru };
export const NoNorm: Story = { args: { norm: null } };
export const NoNormDark: Story = { ...NoNorm, globals: dark };

export const EmptyDay: Story = { args: { meals: [], drinks: [] } };
export const EmptyDayDark: Story = { ...EmptyDay, globals: dark };
export const QuickOnly: Story = {
  args: {
    meals: [sourceMeal('b', 'breakfast', [quick('Lunch out', 780)])],
    drinks: [],
  },
};
export const QuickOnlyRussian: Story = { ...QuickOnly, globals: ru };
/** Entries, but 0 g of this macro; the quick entry is still counted. */
export const Zero: Story = {
  args: {
    meals: [sourceMeal('b', 'breakfast', [quick('Lunch out', 780)])],
    drinks: [sourceDrink('Tea with sugar', 300, 40, [0, 0, 10])],
  },
};
export const ZeroDark: Story = { ...Zero, globals: dark };

/** Nothing ends outside the sheet and no text is cut. */
const fits: Story['play'] = async ({ canvasElement }) => {
  const body = within(canvasElement.ownerDocument.body);
  const dialog = await body.findByRole('dialog');
  await waitFor(() => expect(dialog.querySelector('li')).toBeTruthy());
  await document.fonts.ready;
  const edge = dialog.getBoundingClientRect();
  const out = [...dialog.querySelectorAll('.sheet__body *')].filter((el) => {
    const box = el.getBoundingClientRect();
    return (
      !el.closest('.micros-sr') &&
      box.width > 0 &&
      (box.right > edge.right + 0.5 || box.left < edge.left - 0.5)
    );
  });
  await expect(out.map((el) => el.className)).toEqual([]);
  const scroller = dialog.querySelector('.sheet__body')!;
  await expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth);
};
/** A name of 80 characters, a word of 40, large numbers, 320 px. */
export const Edge320: Story = {
  args: { meals: EDGE_DAY },
  globals: narrow,
  play: fits,
};
export const Edge320LargeText: Story = {
  ...Edge320,
  globals: { ...narrow, ...ru },
  decorators: [largestText],
};
