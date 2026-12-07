import type { Meta, StoryObj } from '@storybook/react-vite';
import { fireEvent, fn, within } from 'storybook/test';
import type { FoodHit, Product } from '@oct/shared';
import type { HistoryDish } from '../../data/DataContext';
import { FRIDGE } from '../../features/kitchen/fixtures';
import { IngredientPickerSheet } from './IngredientPickerSheet';

const HISTORY: HistoryDish[] = [
  {
    name: 'Korean carrot salad',
    grams: 150,
    kcal: 195,
    proteinG: 2,
    fatG: 15,
    carbsG: 12,
    eatenAt: '2026-11-03T12:00:00.000Z',
  },
  {
    name: 'Carrots, raw',
    grams: 100,
    kcal: 35,
    proteinG: 1,
    fatG: 0,
    carbsG: 7,
    eatenAt: '2026-10-28T12:00:00.000Z',
  },
];

const meta = {
  title: 'UI/IngredientPickerSheet',
  component: IngredientPickerSheet,
  args: {
    search: async (q: string) =>
      HISTORY.filter((d) => d.name.toLowerCase().includes(q.toLowerCase())),
    onPick: fn(),
    onManual: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof IngredientPickerSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

const type =
  (value: string) =>
  async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    fireEvent.change(
      await within(canvasElement.ownerDocument.body).findByRole('searchbox'),
      { target: { value } },
    );
  };

const dark = { theme: 'dark' };

/** Nothing typed: only «Enter manually». */
export const Empty: Story = {};
export const EmptyDark: Story = { globals: dark };
/** «car»: dishes from the diary, then «Enter “car” manually». */
export const Found: Story = { play: type('car') };
export const FoundDark: Story = { play: type('car'), globals: dark };
export const NothingFound: Story = { play: type('quinoa') };
export const Desktop: Story = {
  play: type('car'),
  globals: { viewport: { value: 'desktop' } },
};
/** AI recognition set up: «Photograph the ingredients» above «Enter manually» (OCT-435 1.1). */
export const WithPhoto: Story = {
  args: { photo: { online: true, onPick: fn() } },
};
export const WithPhotoDark: Story = {
  args: { photo: { online: true, onPick: fn() } },
  globals: dark,
};
/** Offline: the row stays, greyed out, «Needs internet» (OCT-435 1.3). */
export const PhotoOffline: Story = {
  args: { photo: { online: false, onPick: fn() } },
};
export const PhotoOfflineDark: Story = {
  args: { photo: { online: false, onPick: fn() } },
  globals: dark,
};
/** In the recipe editor with something at home: «From the fridge» first (OCT-830, OCT-791 A). */
export const FromFridge: Story = {
  args: { fridge: FRIDGE, onPickFridge: fn() },
};
export const FromFridgeDark: Story = {
  args: { fridge: FRIDGE, onPickFridge: fn() },
  globals: dark,
};
/** «car»: the fridge and the history both filtered. */
export const FromFridgeFound: Story = {
  args: { fridge: FRIDGE, onPickFridge: fn() },
  play: type('car'),
};
export const FromFridgeFoundDark: Story = {
  args: { fridge: FRIDGE, onPickFridge: fn() },
  play: type('car'),
  globals: dark,
};

const CARROT: FoodHit = {
  id: 'usda:170393',
  name: 'Carrots, raw',
  kcal100: 41,
  protein100: 0.9,
  fat100: 0.2,
  carbs100: 9.6,
  per: 'g',
  portions: [],
  last: null,
};
const JUICE: Product = {
  code: '4600000000017',
  name: 'Carrot juice',
  brand: 'Sady',
  kcal100: 42,
  protein100: 0.6,
  fat100: 0.1,
  carbs100: 9.5,
  per: 'ml',
  servingG: null,
  servingText: null,
};
/** The fridge and the recipe editor: «Product database», Open Food Facts and «Scan a barcode» (OCT-837). */
const base = {
  foods: async () => ({ foods: [CARROT], more: false }),
  off: async () => ({ products: [JUICE], off: 'found' as const }),
  lookup: async () => ({
    product: JUICE,
    from: 'off' as const,
    off: 'found' as const,
  }),
  onFood: fn(),
  onProduct: fn(),
};
const scan = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  fireEvent.click(
    await within(canvasElement.ownerDocument.body).findByText(
      /Scan a barcode|Сканировать штрихкод/,
    ),
  );
};
export const Base: Story = { args: base };
export const BaseDark: Story = { args: base, globals: dark };
/** «car»: history, the database, then Open Food Facts. */
export const BaseFound: Story = { args: base, play: type('car') };
export const BaseFoundDark: Story = {
  args: base,
  play: type('car'),
  globals: dark,
};
export const BaseFoundDesktop: Story = {
  args: base,
  play: type('car'),
  globals: { viewport: { value: 'desktop' } },
};
export const BaseFoundDesktopDark: Story = {
  args: base,
  play: type('car'),
  globals: { ...dark, viewport: { value: 'desktop' } },
};
/** «Scan a barcode»: the code field with «Find». */
export const Barcode: Story = { args: base, play: scan };
export const BarcodeDark: Story = { args: base, play: scan, globals: dark };
export const BarcodeDesktop: Story = {
  args: base,
  play: scan,
  globals: { viewport: { value: 'desktop' } },
};
export const BarcodeDesktopDark: Story = {
  args: base,
  play: scan,
  globals: { ...dark, viewport: { value: 'desktop' } },
};
