import { useState, type ComponentProps } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import {
  largerText,
  largestText,
  pastBox,
} from '../../../.storybook/largeText';
import { LONG_NAME, LONG_WORD } from '../../features/meals/parts.fixtures';
import { useT } from '../../i18n';
import { Button } from '../Button/Button';
import { DishGroupSheet } from './DishGroupSheet';

type Props = ComponentProps<typeof DishGroupSheet>;

// Opens on load; the button reopens it so focus return is visible.
function Demo(props: Props) {
  const { t } = useT();
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button variant="tonal" onClick={() => setOpen(true)}>
        {t('edit.dish.title')}
      </Button>
      {open && <DishGroupSheet {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

const meta = {
  title: 'UI/DishGroupSheet',
  component: DishGroupSheet,
  render: (args) => <Demo {...args} />,
  args: {
    name: 'Rice with chicken and fried egg',
    grams: 400,
    limits: { min: 1, max: 11111 },
    units: 'metric',
    numbersAt: (grams) => ({
      kcal: grams * 1.7,
      proteinG: grams * 0.08,
      fatG: grams * 0.0725,
      carbsG: grams * 0.1825,
    }),
    onDone: fn(),
    onUngroup: fn(),
    onDelete: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof DishGroupSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const phone320 = { viewport: { value: 'phone320' } };
const russian = { name: 'Рис с курицей и яичницей' };

export const Default: Story = {};
export const Dark: Story = { globals: dark };
export const Russian: Story = { args: russian, globals: ru };
export const RussianDark: Story = {
  args: russian,
  globals: { ...ru, ...dark },
};
export const Desktop: Story = { globals: { viewport: { value: 'desktop' } } };
export const Ounces: Story = { args: { units: 'us' } };

/** In a saved meal: «Split this dish» (OCT-1429). */
export const WithSplit: Story = { args: { onSplit: fn() } };
export const WithSplitDark: Story = { ...WithSplit, globals: dark };
export const WithSplitRussian: Story = {
  args: { ...russian, onSplit: fn() },
  globals: ru,
};
/** In a meal accepted from another person (OCT-1541). */
export const WithQuietSplit: Story = {
  args: { onSplit: fn(), splitQuiet: true },
};
export const WithQuietSplitDark: Story = { ...WithQuietSplit, globals: dark };
/** Another dish has no weight yet, or the AI is at work. */
export const SplitDisabled: Story = {
  args: { onSplit: fn(), splitDisabled: true },
};

/** Over the limit: the error names what the parts allow, the dish can't be taken apart. */
export const Invalid: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await canvas.findByRole('dialog');
    const field = [...canvasElement.ownerDocument.querySelectorAll('input')].at(
      -1,
    )!;
    await userEvent.clear(field);
    await userEvent.type(field, '12000');
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(
      pastBox(canvasElement.ownerDocument.body, '.dish-sheet'),
    ).toEqual([]);
  },
};
export const InvalidDark: Story = { ...Invalid, globals: dark };
export const InvalidRussian: Story = {
  ...Invalid,
  args: russian,
  globals: ru,
};

const fits: Story['play'] = async ({ canvas, canvasElement }) => {
  await canvas.findByRole('dialog');
  await expect(
    pastBox(canvasElement.ownerDocument.body, '.dish-sheet'),
  ).toEqual([]);
};
/** 320 px: 80 characters scroll inside the field, nothing sticks out. */
export const Long320: Story = {
  args: { name: LONG_NAME, onSplit: fn() },
  globals: phone320,
  play: fits,
};
export const LongWord320Russian: Story = {
  args: { name: LONG_WORD, onSplit: fn() },
  globals: { ...phone320, ...ru },
  play: fits,
};
export const Long320LargeText: Story = {
  ...Long320,
  decorators: [largerText],
};
export const Long320LargestTextRussian: Story = {
  ...LongWord320Russian,
  decorators: [largestText],
};
