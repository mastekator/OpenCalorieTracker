import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, fn, within } from 'storybook/test';
import {
  checkFields,
  cutValues,
  largerText,
  largestText,
} from '../../../.storybook/largeText';
import { MORE_KEY, QuickKcalSheet } from './QuickKcalSheet';

const meta = {
  title: 'UI/QuickKcalSheet',
  component: QuickKcalSheet,
  args: { onSave: fn(), onClose: fn(), now: new Date(2026, 10, 29, 19, 40) },
  // Each story starts with «Protein, fat, carbs, label» folded.
  beforeEach: () => localStorage.removeItem(MORE_KEY),
} satisfies Meta<typeof QuickKcalSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Types into the fields by label; `more` opens the macros first. */
const fill =
  (values: {
    kcal?: string;
    p?: string;
    f?: string;
    c?: string;
    label?: string;
  }) =>
  async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const set = async (name: RegExp, value?: string) => {
      if (value !== undefined)
        fireEvent.change(await body.findByRole('textbox', { name }), {
          target: { value },
        });
    };
    await set(/^(Kcal|Ккал)$/, values.kcal);
    if (values.p ?? values.f ?? values.c ?? values.label) {
      (await body.findByRole('button', { name: /^(Protein|Белки)/ })).click();
      await set(/^(Protein|Белки)/, values.p);
      await set(/^(Fat|Жиры)/, values.f);
      await set(/^(Carbs|Углеводы)/, values.c);
      await set(/^(Label|Подпись)/, values.label);
    }
  };

const dark = { theme: 'dark' };

/** 1.2: kcal focused, Save off; meal type from the time of day. */
export const Empty: Story = {};
export const EmptyDark: Story = { globals: dark };

/** 1.3: 600 typed, the third tap is Save. */
export const Typed: Story = { play: fill({ kcal: '600' }) };
export const TypedDark: Story = { ...Typed, globals: dark };

/** 2.1: macros and label open; macros give ~990 — a soft note, Save stays on. */
export const Mismatch: Story = {
  play: fill({ kcal: '600', p: '30', f: '70', c: '60', label: 'Dinner out' }),
};
export const MismatchDark: Story = { ...Mismatch, globals: dark };

/** 2.2: over 10,000 — the line and the text turn danger, Save off. */
export const TooMuch: Story = { play: fill({ kcal: '12000' }) };
export const TooMuchDark: Story = { ...TooMuch, globals: dark };

/** 2.3: macros only — «Enter kcal», no auto-count. */
export const NeedKcal: Story = { play: fill({ p: '30', f: '20', c: '80' }) };
export const NeedKcalDark: Story = { ...NeedKcal, globals: dark };

/** 00:00–03:59: the day choice, yesterday by default (OCT-4). */
export const LateNight: Story = {
  args: { now: new Date(2026, 10, 29, 1, 15) },
  globals: { locale: 'ru' },
};

/** Inside a meal being edited (OCT-644): no meal type or day; the name typed in «Add dish manually» is the label. */
export const InMeal: Story = {
  args: { onSave: undefined, onAdd: fn(), label: 'Cafe dinner' },
};
export const InMealDark: Story = { ...InMeal, globals: dark };

const edit = {
  onSave: undefined,
  onAdd: fn(),
  onDelete: fn(),
  initial: {
    source: 'quick',
    name: 'Cafe dinner',
    kcal: 600,
    proteinG: 30,
    fatG: 20,
    carbsG: 70,
  },
} satisfies Story['args'];
/** Editing a quick dish of the meal (OCT-615): «Quick entry», its values, the source line, «Delete entry». */
export const Edit: Story = { args: edit };
export const EditDark: Story = { ...Edit, globals: dark };
/** In a saved meal: «Split this dish». */
export const EditWithSplit: Story = {
  args: { ...edit, onSplit: fn() },
};
export const EditWithSplitDark: Story = { ...EditWithSplit, globals: dark };
/** In a meal accepted from another person (OCT-1541). */
export const EditWithQuietSplit: Story = {
  args: { ...edit, onSplit: fn(), splitQuiet: true },
};
export const EditWithQuietSplitDark: Story = {
  ...EditWithQuietSplit,
  globals: dark,
};

/** Protein, fat and carbs with large text at 320 px (OCT-1446). */
const macrosLarge = (size: typeof largerText): Story => ({
  globals: { viewport: { value: 'phone320' } },
  decorators: [size],
  play: async (ctx) => {
    await fill({ kcal: '600', p: '12.5', f: '12.5', c: '12.5' })(ctx);
    await checkFields(ctx.canvasElement.ownerDocument.body);
  },
});
/** Five digits, over the limit: the number and the error fit the sheet. */
export const FiveDigits320LargestText: Story = {
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: async (ctx) => {
    await fill({ kcal: '12000' })(ctx);
    const body = ctx.canvasElement.ownerDocument.body;
    await checkFields(body);
    await expect(cutValues(body, '.quick__input')).toEqual([]);
  },
};
export const Macros320LargerText = macrosLarge(largerText);
export const Macros320LargestText = macrosLarge(largestText);
export const Macros320LargestTextDark: Story = {
  ...Macros320LargestText,
  globals: { ...Macros320LargestText.globals, ...dark },
};
