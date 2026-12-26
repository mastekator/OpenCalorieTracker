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
const ai = { kind: 'ai' as const, online: true, onPick: fn() };
const barcode = { kind: 'barcode' as const, online: true, onPick: fn() };
/** AI recognition set up: «Take a photo» right under the search (OCT-1055). */
export const WithPhoto: Story = { args: { photo: ai } };
export const WithPhotoDark: Story = { args: { photo: ai }, globals: dark };
/** No AI, barcode lookup on: «Photograph a barcode», no promise of labels. */
export const WithPhotoBarcode: Story = { args: { photo: barcode } };
export const WithPhotoBarcodeDark: Story = {
  args: { photo: barcode },
  globals: dark,
};
/** Something typed: the results first, both rows below them. */
export const WithPhotoFound: Story = { args: { photo: ai }, play: type('car') };
export const WithPhotoFoundDark: Story = {
  args: { photo: ai },
  play: type('car'),
  globals: dark,
};
/** Offline: the row stays, greyed out, «Needs internet» (OCT-435 1.3). */
export const PhotoOffline: Story = {
  args: { photo: { ...barcode, online: false } },
};
export const PhotoOfflineDark: Story = {
  args: { photo: { ...barcode, online: false } },
  globals: dark,
};
const LONG = [
  {
    ...FRIDGE[0]!,
    id: 101,
    name: 'Chicken breast fillet, skinless and boneless, chilled, from the farm shop nearby',
  },
  { ...FRIDGE[1]!, id: 102, name: 'Hühnerbrustfiletstreifenvorratspackungen' },
];
/** An 80-character name and a 40-character word wrap; 320 px scrolls only down. */
export const LongNames: Story = {
  args: { photo: ai, fridge: LONG, onPickFridge: fn() },
};
export const LongNamesDark: Story = {
  args: { photo: ai, fridge: LONG, onPickFridge: fn() },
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
/** More than one fridge: whose it is instead of «From the fridge» (AC-C.3). */
export const NamedFridge: Story = {
  args: { fridge: FRIDGE, fridgeName: 'Anna', onPickFridge: fn() },
};
export const NamedFridgeDark: Story = {
  args: NamedFridge.args,
  globals: dark,
};
export const NamedFridgeRussian: Story = {
  args: { fridge: FRIDGE, fridgeName: 'Мой', onPickFridge: fn() },
  globals: { locale: 'ru' },
};
/** A 53-character name wraps in full, with an 80-character item and a 40-character word below. */
export const NamedFridgeLong320: Story = {
  args: {
    fridge: LONG,
    fridgeName: 'Александра-Константина Вознесенская-Преображенская-мл',
    onPickFridge: fn(),
  },
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
};
export const NamedFridgeLong320Dark: Story = {
  args: NamedFridgeLong320.args,
  globals: { ...dark, viewport: { value: 'phone320' } },
};
/** The longest word a name can be: it breaks, the icon keeps its size. */
export const NamedFridgeWord320: Story = {
  args: { ...NamedFridgeLong320.args, fridgeName: 'Абвгдежзик'.repeat(4) },
  globals: { viewport: { value: 'phone320' } },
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
/** The fridge and the recipe editor: «Product database», Open Food Facts and barcode digits (OCT-837). */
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
  const body = within(canvasElement.ownerDocument.body);
  // A valid EAN-13: only those read as a barcode in the search.
  fireEvent.change(await body.findByRole('searchbox'), {
    target: { value: '4006381333931' },
  });
  fireEvent.click(
    await body.findByRole('button', {
      name: /Look up barcode|Найти по штрихкоду/,
    }),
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
/** Digits typed in the search: the code field, looked up at once. */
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

const LOIN: FoodHit = {
  ...CARROT,
  id: 'usda:167820',
  name: 'Pork loin, raw',
  kcal100: 143,
  protein100: 21,
  fat100: 5.7,
  carbs100: 0,
};
/** Nothing is exactly «Pork bones»: said on top, with «Enter manually», the similar ones below (OCT-1391). */
const noExact = {
  ...base,
  off: undefined,
  foods: async () => ({ foods: [LOIN], more: false, exact: false }),
  photo: ai,
};
const LOIN_RU = {
  ...noExact,
  foods: async () => ({
    foods: [{ ...LOIN, name: 'Свиная корейка, сырая' }],
    more: false,
    exact: false,
  }),
};
const phone320 = { viewport: { value: 'phone320' } };
export const NoExact: Story = { args: noExact, play: type('Pork bones') };
export const NoExactDark: Story = { ...NoExact, globals: dark };
export const NoExactRussian: Story = {
  args: LOIN_RU,
  play: type('Свиные кости'),
  globals: { locale: 'ru' },
};
export const NoExactRussianDark: Story = {
  ...NoExactRussian,
  globals: { ...dark, locale: 'ru' },
};
/** Nothing similar either: one message, not two. */
export const NoExactEmpty: Story = {
  args: {
    ...noExact,
    foods: async () => ({ foods: [], more: false, exact: false }),
  },
  play: type('Pork bones'),
};
export const NoExactEmptyDark: Story = { ...NoExactEmpty, globals: dark };
/** 80 characters typed at 320 px. */
export const NoExactLong320: Story = {
  args: LOIN_RU,
  play: type(
    'Свиные кости для бульона с остатками мяса, рубленые, с фермы у дома, замороженны',
  ),
  globals: { ...phone320, locale: 'ru' },
};
export const NoExactLong320Dark: Story = {
  ...NoExactLong320,
  globals: { ...dark, ...phone320, locale: 'ru' },
};
/** A 40-character word breaks instead of scrolling the sheet sideways. */
export const NoExactWord320: Story = {
  args: noExact,
  play: type('Porkbonesandmarrowforaverylongslowbroths'),
  globals: phone320,
};
export const NoExactWord320Dark: Story = {
  ...NoExactWord320,
  globals: { ...dark, ...phone320 },
};
