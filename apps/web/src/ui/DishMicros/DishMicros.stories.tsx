import type { MicroKey } from '@oct/shared';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import {
  largerText,
  largeText,
  pastBox,
  pastWindow,
  textRect,
} from '../../../.storybook/largeText';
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
      options: ['food', 'barcode', 'recipe', 'ai', 'label', 'manual'],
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
/** A plain food from a photo (ADR-0074): «≈», «≥» and the salt note at sodium. */
const estimate = {
  source: 'ai',
  micros: {
    fiberG: 3.1,
    sodiumMg: 1.2,
    potassiumMg: 429.6,
    calciumMg: 6,
    ironMg: 0.3,
    magnesiumMg: 32.4,
    vitCMg: 10.4,
    photo: {},
  },
};
export const Estimate: Story = { args: estimate };
export const EstimateDark: Story = { args: estimate, globals: dark };
export const EstimateRussian: Story = { args: estimate, globals: ru };
/** A composite dish (OCT-1270): what it was counted from; not all found — marked, with the share. */
const ingredient = (name: string, grams: number, known = true) => ({
  name,
  grams,
  known,
});
const composite = {
  source: 'ai',
  amount: '400\u00a0g',
  micros: {
    fiberG: 3.4,
    sodiumMg: 68,
    potassiumMg: 344,
    calciumMg: 39,
    ironMg: 3.6,
    magnesiumMg: 52,
    vitCMg: 50,
    vitDMcg: 0.2,
    photo: {
      items: [
        ingredient('Лапша', 230),
        ingredient('Баранина', 110),
        ingredient('Перец болгарский', 30),
        ingredient('Морковь', 30),
      ],
    },
  },
};
const compositePartial = {
  ...composite,
  micros: {
    ...composite.micros,
    known: { sodiumMg: 0.7, potassiumMg: 0.7, ironMg: 0.7, vitCMg: 0.65 },
    photo: {
      items: [
        ingredient('Broth', 110, false),
        ingredient('Noodles', 160),
        ingredient('Lamb', 50),
        ingredient('Bell pepper', 30),
        ingredient('Carrot', 30),
        ingredient('Chili sauce', 20, false),
      ],
    },
  },
};
export const Composite: Story = { args: composite, globals: ru };
export const CompositeDark: Story = {
  args: composite,
  globals: { ...ru, ...dark },
};
export const CompositePartial: Story = { args: compositePartial };
export const CompositePartialDark: Story = {
  args: compositePartial,
  globals: dark,
};
export const CompositePartialRussian: Story = {
  args: compositePartial,
  globals: ru,
};
export const CompositePartialOunces: Story = {
  args: { ...compositePartial, amount: '14.1\u00a0oz', units: 'us' },
};
/** Recognized from a photo: the model's fiber only, no estimate of the rest. */
const ai = { source: 'ai', micros: { fiberG: 4 } };
export const Photo: Story = { args: ai };
export const PhotoDark: Story = { args: ai, globals: dark };
export const PhotoRussian: Story = { args: ai, globals: ru };
export const PhotoNoFiber: Story = {
  args: { source: 'ai', micros: undefined },
};
/** Entered by hand without fiber: the manual source line, everything «no data». */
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

/** Package micros (ADR-0064 §2): part — a tag on those values; all — one line, no tags. */
const labelPart = {
  source: 'barcode',
  amount: '500\u00a0ml',
  micros: {
    potassiumMg: 40,
    vitCMg: 100,
    sodiumMg: 20,
    label: ['vitCMg', 'sodiumMg'] as MicroKey[],
  },
};
const labelAll = {
  ...labelPart,
  micros: {
    vitCMg: 100,
    sodiumMg: 20,
    label: ['vitCMg', 'sodiumMg'] as MicroKey[],
  },
};
/** The dish itself is from a label photo: only the source line. */
const labelDish = { ...labelAll, source: 'label' };
const narrow = { viewport: { value: 'phone320' }, locale: 'ru' };
export const LabelPart: Story = { args: labelPart };
export const LabelPartDark: Story = { args: labelPart, globals: dark };
export const LabelPartNarrow: Story = { args: labelPart, globals: narrow };
/** 320 px, large text, long values with the tag (OCT-1117): names and values never overlap. */
const labelLong = {
  ...labelPart,
  micros: {
    potassiumMg: 1240,
    vitCMg: 1000,
    calciumMg: 1200,
    sodiumMg: 1450,
    label: ['vitCMg', 'calciumMg', 'sodiumMg'] as MicroKey[],
  },
};
/** Every name and value stays inside the card, and a value never lies on its name. */
const noOverlap: Story['play'] = async ({ canvasElement }) => {
  const c = within(canvasElement);
  await c.findByText(/^(Клетчатка|Fiber)$/);
  // The card, not the list: a list too wide for the card grows past it.
  const el = canvasElement.querySelector('.dish-micros')!;
  const box = el.getBoundingClientRect();
  const pad = parseFloat(getComputedStyle(el).paddingInlineEnd);
  const card = { left: box.left + pad, right: box.right - pad };
  for (const dt of canvasElement.querySelectorAll('dt')) {
    const name = textRect(dt);
    const value = textRect(dt.nextElementSibling!);
    for (const r of [name, value]) {
      await expect(r.left).toBeGreaterThanOrEqual(card.left - 0.5);
      await expect(r.right).toBeLessThanOrEqual(card.right + 0.5);
    }
    await expect(
      name.right <= value.left || name.bottom <= value.top + 0.5,
    ).toBe(true);
  }
};
export const LabelPart320LargeText: Story = {
  args: labelLong,
  globals: narrow,
  decorators: [largeText],
  play: noOverlap,
};
export const LabelPart320LargeTextEnglish: Story = {
  args: labelLong,
  globals: { ...narrow, locale: 'en' },
  decorators: [largeText],
  play: noOverlap,
};
export const LabelPart320LargeTextDark: Story = {
  args: labelLong,
  globals: { ...narrow, theme: 'dark' },
  decorators: [largeText],
  play: noOverlap,
};
const estimateLong = {
  ...estimate,
  micros: { ...estimate.micros, sodiumMg: 12450, potassiumMg: 12429.6 },
};
export const Estimate320LargeText: Story = {
  args: estimateLong,
  globals: narrow,
  decorators: [largerText],
  play: noOverlap,
};
export const Estimate320LargeTextEnglish: Story = {
  args: estimateLong,
  globals: { ...narrow, locale: 'en' },
  decorators: [largerText],
  play: noOverlap,
};
export const Estimate320LargeTextDark: Story = {
  args: estimateLong,
  globals: { ...narrow, theme: 'dark' },
  decorators: [largerText],
  play: noOverlap,
};
/** Ten ingredients, an 80-character name, a 40-letter word (OCT-1270): nothing leaves the card. */
const compositeLong = {
  ...composite,
  micros: {
    ...compositePartial.micros,
    photo: {
      items: [
        ingredient(
          'Говядина тушёная с луком и морковью в томатном соусе по-домашнему с зеленью укр.',
          12450,
        ),
        ingredient('Супердлинноеназваниеингредиентабезпробел', 1200, false),
        ...['Рис', 'Лук', 'Морковь', 'Масло', 'Чеснок', 'Зира', 'Барбарис'].map(
          (name, i) => ingredient(name, 90 - i * 10),
        ),
        ingredient('Соль', 0.3, false),
      ],
    },
  },
};
const compositeFits: Story['play'] = async (ctx) => {
  await noOverlap(ctx);
  const root = ctx.canvasElement;
  await expect(root.querySelectorAll('.dish-micros li')).toHaveLength(10);
  await expect(pastBox(root, '.dish-micros__from')).toEqual([]);
  await expect(pastWindow(root, '.dish-micros *')).toEqual([]);
};
export const Composite320: Story = {
  args: compositeLong,
  globals: narrow,
  play: compositeFits,
};
export const Composite320LargeText: Story = {
  args: compositeLong,
  globals: narrow,
  decorators: [largerText],
  play: compositeFits,
};
export const Composite320LargeTextEnglish: Story = {
  args: compositeLong,
  globals: { ...narrow, locale: 'en' },
  decorators: [largerText],
  play: compositeFits,
};
export const Composite320LargeTextDark: Story = {
  args: compositeLong,
  globals: { ...narrow, theme: 'dark' },
  decorators: [largerText],
  play: compositeFits,
};
export const LabelAll: Story = { args: labelAll };
export const LabelAllDark: Story = { args: labelAll, globals: dark };
export const LabelAllNarrow: Story = { args: labelAll, globals: narrow };
export const LabelDish: Story = { args: labelDish };
export const LabelDishDark: Story = { args: labelDish, globals: dark };
/** Entered by hand with fiber: the manual source line. */
const manual = { source: 'manual', micros: { fiberG: 3 } };
export const Manual: Story = { args: manual };
export const ManualDark: Story = { args: manual, globals: dark };

/** «From the package» offered (ADR-0064 §6): some keys missing → «Add». */
const addPack = { source: 'barcode', onPack: () => {} };
export const AddFromPackage: Story = { args: addPack };
export const AddFromPackageDark: Story = { args: addPack, globals: dark };
export const AddFromPackageNarrow: Story = { args: addPack, globals: narrow };
/** All eight known, some from the package → «Edit». */
const editPack = {
  source: 'barcode',
  onPack: () => {},
  micros: { ...meta.args.micros, vitDMcg: 2, label: ['vitDMcg'] as MicroKey[] },
};
export const EditFromPackage: Story = { args: editPack };
export const EditFromPackageDark: Story = { args: editPack, globals: dark };
