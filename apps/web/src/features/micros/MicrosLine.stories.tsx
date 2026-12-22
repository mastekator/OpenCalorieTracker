import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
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
