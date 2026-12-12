import type { Meta, StoryObj } from '@storybook/react-vite';
import { DishMicros } from './DishMicros';

const meta = {
  title: 'UI/DishMicros',
  component: DishMicros,
  args: {
    source: 'food',
    amount: '250\u00a0g',
    micros: {
      fiberG: 6.1,
      sodiumMg: 410,
      potassiumMg: 820,
      calciumMg: 48,
      ironMg: 3.1,
      magnesiumMg: 98,
      vitCMg: 0,
    },
  },
  argTypes: {
    source: {
      control: 'inline-radio',
      options: ['food', 'barcode', 'recipe', 'ai', 'manual'],
    },
  },
  decorators: [(Story) => <div style={{ maxWidth: 420 }}>{Story()}</div>],
} satisfies Meta<typeof DishMicros>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };
const ru = { locale: 'ru' };

/** Food database: the source line and all eight rows; vitamin D is «no data». */
export const Database: Story = {};
export const DatabaseDark: Story = { globals: dark };
export const DatabaseDesktop: Story = { globals: desktop };
export const DatabaseRussian: Story = { globals: ru };
export const OpenFoodFacts: Story = { args: { source: 'barcode' } };
export const OpenFoodFactsDark: Story = {
  args: { source: 'barcode' },
  globals: dark,
};
/** Recognized from a photo: fiber is an AI estimate, no micronutrients. */
const ai = { source: 'ai', micros: { fiberG: 4 } };
export const Photo: Story = { args: ai };
export const PhotoDark: Story = { args: ai, globals: dark };
export const PhotoRussian: Story = { args: ai, globals: ru };
export const PhotoNoFiber: Story = {
  args: { source: 'ai', micros: undefined },
};
/** Entered by hand without fiber: no source line, everything «no data». */
const none = { source: 'manual', micros: undefined };
export const NoData: Story = { args: none };
export const NoDataDark: Story = { args: none, globals: dark };

/** A recipe with a gap in its data: «≥» on the values it has (ADR-0063 §1). */
const partial = {
  source: 'recipe',
  micros: {
    fiberG: 5.2,
    potassiumMg: 1240,
    known: { fiberG: 0.8, potassiumMg: 0.8 },
  },
};
export const RecipePartial: Story = { args: partial };
export const RecipePartialDark: Story = { args: partial, globals: dark };
