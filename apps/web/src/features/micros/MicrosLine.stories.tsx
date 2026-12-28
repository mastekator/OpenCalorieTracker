import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor } from 'storybook/test';
import { largestText, textRect } from '../../../.storybook/largeText';
import { FULL_DAY, LOW_DAY, PHOTO_DAY, PSYLLIUM } from './fixtures';
import { MicrosLine } from './MicrosLine';

const meta = {
  title: 'Micros/MicrosLine',
  component: MicrosLine,
  args: {
    meals: FULL_DAY,
    profile: { sex: 'female', birthDate: '1994-05-01' },
    date: '2026-12-03',
    onOpen: fn(),
  },
  // The line sits at the bottom of a day card and reaches its edges.
  decorators: [
    (Story) => (
      <div
        style={{
          maxWidth: 400,
          padding: 'var(--space-5)',
          borderRadius: 'var(--radius-lg)',
          background: 'var(--color-surface)',
        }}
      >
        {Story()}
      </div>
    ),
  ],
} satisfies Meta<typeof MicrosLine>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

/** B: fiber with its % of the reference. */
export const Fiber: Story = {};
export const FiberDark: Story = { globals: dark };
/** The sum includes a photo estimate: «≈» before the grams (ADR-0074 §6). */
export const Photo: Story = { args: { meals: PHOTO_DAY } };
export const PhotoDark: Story = { ...Photo, globals: dark };
/** Fiber known for part of the day's kcal. */
export const PartialFiber: Story = {
  args: {
    meals: [
      { ...LOW_DAY[0]!, items: LOW_DAY[0]!.items.slice(0, 1) },
      ...FULL_DAY,
    ],
  },
};
/** No dish has fiber: «no data», never «0 g». */
export const NoFiber: Story = {
  args: {
    meals: [
      { ...FULL_DAY[0]!, items: [{ ...FULL_DAY[0]!.items[0]!, micros: null }] },
    ],
  },
};
export const NoFiberDark: Story = { ...NoFiber, globals: dark };
/** C: no entries yet. */
export const Empty: Story = { args: { meals: [] } };
export const EmptyDark: Story = { ...Empty, globals: dark };
/** A marked supplement with fiber, no meals: the line counts it as the sheet does (E-6, OCT-1079). */
export const SupplementsOnly: Story = { args: { meals: [], doses: PSYLLIUM } };
export const SupplementsOnlyDark: Story = {
  ...SupplementsOnly,
  globals: dark,
};
/** Food plus a supplement: the % matches the sheet's fiber row. */
export const WithSupplements: Story = { args: { doses: PSYLLIUM } };
export const WithSupplementsDark: Story = {
  ...WithSupplements,
  globals: dark,
};

/** OCT-1466: 320 px at 200 %: the text stays in its block, off the chevron, and nothing scrolls sideways. */
const narrow = (locale: 'ru' | 'en', args: Story['args'] = {}): Story => ({
  args,
  globals: { locale, viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const text = canvasElement.querySelector('.micros-line__text')!;
      const box = text.getBoundingClientRect();
      const chevron = canvasElement
        .querySelector('.micros-line > .lucide')!
        .getBoundingClientRect();
      for (const line of text.children) {
        const { left, right } = textRect(line);
        expect(left).toBeGreaterThanOrEqual(box.left - 0.5);
        expect(right).toBeLessThanOrEqual(box.right + 0.5);
        expect(right).toBeLessThanOrEqual(chevron.left);
      }
      const root = document.documentElement;
      expect(root.scrollWidth).toBe(root.clientWidth);
    });
  },
});
const inDark = (story: Story): Story => ({
  ...story,
  globals: { ...story.globals, ...dark },
});
export const Narrow320Ru: Story = narrow('ru');
export const Narrow320RuDark: Story = inDark(Narrow320Ru);
export const Narrow320En: Story = narrow('en');
export const Narrow320EnDark: Story = inDark(Narrow320En);
export const Narrow320NoFiberRu: Story = narrow('ru', NoFiber.args);
export const Narrow320NoFiberRuDark: Story = inDark(Narrow320NoFiberRu);
export const Narrow320NoFiberEn: Story = narrow('en', NoFiber.args);
export const Narrow320NoFiberEnDark: Story = inDark(Narrow320NoFiberEn);
export const Narrow320EmptyRu: Story = narrow('ru', Empty.args);
export const Narrow320EmptyRuDark: Story = inDark(Narrow320EmptyRu);
export const Narrow320EmptyEn: Story = narrow('en', Empty.args);
export const Narrow320EmptyEnDark: Story = inDark(Narrow320EmptyEn);
