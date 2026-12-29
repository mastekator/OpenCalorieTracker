import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import {
  checkSegments,
  checkSteadySegment,
  largerText,
  largestText,
  largeText,
} from '../../../.storybook/largeText';
import { useT } from '../../i18n';
import { Segment } from './Segment';

// Two options as on the invite screen; a third, long one checks wrapping;
// four are the amount modes, 2×2 when they do not fit one row.
function Demo({
  count,
  initial = 0,
  disabled,
}: {
  count: 2 | 3 | 4 | 'periods';
  initial?: number;
  disabled?: boolean;
}) {
  const { t } = useT();
  const options =
    count === 'periods'
      ? (['month', 'quarter', 'year', 'all'] as const).map((p) => ({
          value: p,
          label: t(`weight_screen.${p}`),
        }))
      : count === 4
        ? (['pack', 'serving', 'piece', 'grams'] as const).map((m) => ({
            value: m,
            label: t(`edit.amount.${m}`),
          }))
        : [
            { value: 'passkey', label: t('reg.method.passkey') },
            { value: 'password', label: t('reg.method.password') },
            { value: 'long', label: t('errors.ai_no_vision') }, // long label: wraps, not cut
          ].slice(0, count);
  const [value, setValue] = useState(options[initial]!.value);
  return (
    <Segment
      label={t('reg.method.title')}
      options={options}
      value={value}
      onChange={setValue}
      disabled={disabled}
    />
  );
}

const meta = {
  title: 'UI/Segment',
  component: Demo,
  args: { count: 2 },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const TwoOptions: Story = {};
export const SecondSelected: Story = { args: { initial: 1 } };
export const ThreeOptions: Story = { args: { count: 3 } };
export const FourOptions: Story = { args: { count: 4 } };
export const FourOptionsRu: Story = {
  args: { count: 4 },
  globals: { locale: 'ru' },
};
export const Hover: Story = { parameters: { pseudo: { hover: true } } };
export const FocusVisible: Story = {
  parameters: { pseudo: { focusVisible: true } },
};
/** While a model test runs: the kind switch can't change. */
export const Disabled: Story = { args: { disabled: true } };
export const DisabledDark: Story = {
  args: { disabled: true },
  globals: { theme: 'dark' },
};

// OCT-1083: at 320 px short labels (weight periods) stay in one row, long ones go 2×2;
// with large text the periods go 2×2 too. Every option keeps a 44 px tap target.
const rows = (n: number) => async () => {
  await waitFor(() =>
    expect(document.querySelectorAll('.segment__option').length).toBe(4),
  );
  const opts = [...document.querySelectorAll('.segment__option')].map((o) =>
    o.getBoundingClientRect(),
  );
  await expect(new Set(opts.map((o) => Math.round(o.top))).size).toBe(n);
  for (const o of opts) await expect(o.height).toBeGreaterThanOrEqual(44);
  await expect(document.documentElement.scrollWidth).toBe(innerWidth);
};
const phone320 = { viewport: { value: 'phone320' } };
export const Periods320: Story = {
  args: { count: 'periods' },
  globals: { ...phone320, locale: 'ru' },
  play: rows(1),
};
export const Periods320En: Story = {
  args: { count: 'periods' },
  globals: phone320,
  play: rows(1),
};
export const Periods320LargeText: Story = {
  args: { count: 'periods' },
  globals: { ...phone320, locale: 'ru' },
  decorators: [largeText],
  play: rows(2),
};
export const Periods320LargeTextDark: Story = {
  ...Periods320LargeText,
  globals: { ...Periods320LargeText.globals, theme: 'dark' },
};
export const FourOptionsRu320: Story = {
  args: { count: 4 },
  globals: { ...phone320, locale: 'ru' },
  play: rows(2),
};

/** Long words at 320 px with large text: whole, and no option on another (OCT-1482). */
const wordsLarge = (size: typeof largerText, globals = {}): Story => ({
  args: { count: 4 },
  globals: { ...phone320, ...globals },
  decorators: [size],
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('.segment__option').length).toBe(4),
    );
    await checkSegments(canvasElement);
    await checkSteadySegment(canvasElement);
  },
});
const en = { locale: 'en' };
const ru = { locale: 'ru' };
export const FourOptions320LargeText = wordsLarge(largeText, en);
export const FourOptions320LargerText = wordsLarge(largerText, en);
export const FourOptions320LargestText = wordsLarge(largestText, en);
export const FourOptionsRu320LargeText = wordsLarge(largeText, ru);
export const FourOptionsRu320LargerText = wordsLarge(largerText, ru);
export const FourOptionsRu320LargestText = wordsLarge(largestText, ru);
export const FourOptionsRu320LargestTextDark = wordsLarge(largestText, {
  ...ru,
  theme: 'dark',
});
