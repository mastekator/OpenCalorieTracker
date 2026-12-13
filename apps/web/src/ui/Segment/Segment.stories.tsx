import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useT } from '../../i18n';
import { Segment } from './Segment';

// Two options as on the invite screen; a third, long one checks wrapping;
// four are the amount modes, 2×2 when they do not fit one row.
function Demo({
  count,
  initial = 0,
  disabled,
}: {
  count: 2 | 3 | 4;
  initial?: number;
  disabled?: boolean;
}) {
  const { t } = useT();
  const options =
    count === 4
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
