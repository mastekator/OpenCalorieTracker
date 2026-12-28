import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import {
  brokenWords,
  cutValues,
  largestText,
  pastBox,
} from '../../../.storybook/largeText';
import { List } from '../List/List';
import { IngredientRow } from './IngredientRow';

const meta = {
  title: 'UI/IngredientRow',
  component: IngredientRow,
  decorators: [(Story) => <List>{Story()}</List>],
  args: {
    name: 'Long-grain rice',
    kcal: 1440,
    grams: '400',
    onGramsChange: fn(),
    onEdit: fn(),
  },
} satisfies Meta<typeof IngredientRow>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

export const Default: Story = {};
export const DefaultDark: Story = { globals: dark };
/** Salt, spices «to taste»: 0 g is allowed and not counted. */
export const ZeroGrams: Story = {
  args: { name: 'Salt', kcal: 0, grams: '0' },
};
export const Invalid: Story = {
  args: { grams: '-5', error: 'From 0 to 5,000 g' },
};
export const InvalidDark: Story = {
  args: { grams: '-5', error: 'From 0 to 5,000 g' },
  globals: dark,
};
export const Ounces: Story = { args: { grams: '8.8', units: 'us' } };
export const OuncesDark: Story = {
  args: { grams: '8.8', units: 'us' },
  globals: dark,
};

export const LongName: Story = {
  args: { name: 'Pork shoulder, boneless, trimmed of most of the fat' },
};
/** From an AI draft: grams are an estimate (OCT-160 §9). */
export const Estimate: Story = { args: { estimate: true } };
export const EstimateDark: Story = { args: { estimate: true }, globals: dark };
/** The AI couldn't estimate it: 0 g, warning background and the reason. */
export const Unsure: Story = {
  args: {
    name: 'Salt',
    kcal: 0,
    grams: '0',
    estimate: true,
    unsure: '“Salt” — couldn’t estimate, enter it or keep 0 g',
  },
};
export const UnsureDark: Story = { ...Unsure, globals: dark };
/** Found by barcode in the manual sheet: the share it was picked in (OCT-435 2.3). */
export const Barcode: Story = {
  args: {
    name: 'Sugar cookies',
    kcal: 880,
    grams: '200',
    barcode: true,
    share: '½ pack · 200 g',
  },
};
export const BarcodeDark: Story = { ...Barcode, globals: dark };
/** Grams edited by hand: the share caption is gone, the badge stays. */
export const BarcodeEdited: Story = {
  args: { ...Barcode.args, grams: '180', kcal: 792, share: undefined },
};

/** Weight read from a scale on a photo of the ingredients (OCT-435 3.2). */
export const FromScale: Story = {
  args: { name: 'Wheat flour', kcal: 1710, grams: '512', from: 'scale' },
};
export const FromScaleDark: Story = { ...FromScale, globals: dark };
export const FromPackage: Story = {
  args: { name: 'Butter 82.5%', kcal: 1346, grams: '180', from: 'package' },
};
/** Gross → edible line under the kcal (OCT-435 3.2, AC-B7). */
export const Edible: Story = {
  args: {
    name: 'Carrots',
    kcal: 126,
    grams: '360',
    estimate: true,
    note: '400 g with peel → edible 360 g · 90% · USDA',
  },
};
export const EdibleDark: Story = { ...Edible, globals: dark };
export const EdibleRussian: Story = {
  args: {
    name: 'Морковь',
    kcal: 126,
    grams: '360',
    estimate: true,
    note: '400 г с кожурой → съедобно 360 г · 90 % · USDA',
  },
  globals: { locale: 'ru' },
};
export const EdibleRussianDark: Story = {
  ...EdibleRussian,
  globals: { locale: 'ru', ...dark },
};
export const WontFit: Story = {
  args: {
    name: 'Carrot',
    grams: '360',
    kcal: 148,
    estimate: true,
    wontFit: true,
  },
};
export const WontFitDark: Story = { ...WontFit, globals: dark };
/** Lit for about a second on mount; remount the story to see it again. */
export const Highlight: Story = { args: { highlight: true } };
export const HighlightDark: Story = { ...Highlight, globals: dark };

/** OCT-1438: 200 % text: the weight goes under the name, both are whole. */
export const LongName320LargestText: Story = {
  args: {
    name: 'Pork shoulder without bone, trimmed of most of the fat and cut into large pieces',
    kcal: 1440,
    grams: '5000',
  },
  globals: { viewport: { value: 'phone320' } },
  parameters: { layout: 'padded' },
  decorators: [largestText],
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('textbox');
    await expect(cutValues(canvasElement, '.stepper__input')).toEqual([]);
    await expect(pastBox(canvasElement, '.ingredient-row')).toEqual([]);
    // A long word would run out of a narrow name column, under the field.
    await expect(pastBox(canvasElement, '.ingredient-row__main')).toEqual([]);
    const main = canvasElement.querySelector('.ingredient-row__main')!;
    const box = canvasElement.querySelector('.stepper__box')!;
    await expect(box.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      main.getBoundingClientRect().bottom,
    );
    await expect(
      brokenWords(canvasElement.querySelector('.ingredient-row__kcal')!),
    ).toEqual([]);
  },
};
export const LongName320LargestTextRussian: Story = {
  ...LongName320LargestText,
  args: {
    name: 'Свиная лопатка без кости, почти без жира, нарезанная крупными кусками для плова!',
    kcal: 1440,
    grams: '5000',
  },
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};
export const LongWord320LargestText: Story = {
  ...LongName320LargestText,
  args: {
    name: 'Rindfleischetikettierungsueberwachungsge',
    kcal: 1440,
    grams: '5000',
  },
};
export const LongWord320LargestTextRussian: Story = {
  ...LongName320LargestText,
  args: {
    name: 'Высококачественнопереработанномолочность',
    kcal: 1440,
    grams: '5000',
  },
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};
/** «Not counted in kcal»: the longest words of the row, only with 0 g. */
export const ZeroGrams320LargestText: Story = {
  ...LongName320LargestText,
  args: { name: 'Salt', kcal: 0, grams: '0' },
};
export const ZeroGrams320LargestTextRussian: Story = {
  ...ZeroGrams320LargestText,
  args: { name: 'Соль', kcal: 0, grams: '0' },
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};
/** Normal text: the weight stays beside the name. */
export const LongName320: Story = {
  ...LongName320LargestText,
  decorators: [],
  play: async ({ canvas, canvasElement }) => {
    const box = (await canvas.findByRole('textbox')).parentElement!;
    const main = canvasElement.querySelector('.ingredient-row__main')!;
    await expect(box.getBoundingClientRect().left).toBeGreaterThan(
      main.getBoundingClientRect().right,
    );
    await expect(pastBox(canvasElement, '.ingredient-row')).toEqual([]);
  },
};
