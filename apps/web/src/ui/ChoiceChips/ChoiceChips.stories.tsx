import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { DIET_AVOIDS, DIET_TYPES } from '@oct/shared';
import { largerText, pastBox, pastWindow } from '../../../.storybook/largeText';
import { useT } from '../../i18n';
import { ChoiceChips } from './ChoiceChips';

// The two groups of the diet block (OCT-150 P.2); `disabled` stands for the offline fieldset (P.7).
function Demo({
  disabled = false,
  optionOff = false,
}: {
  disabled?: boolean;
  /** One chip off on its own (the empty fridge, OCT-791 P4). */
  optionOff?: boolean;
}) {
  const { t } = useT();
  const [type, setType] = useState<(typeof DIET_TYPES)[number]>('vegetarian');
  const [avoid, setAvoid] = useState<(typeof DIET_AVOIDS)[number][]>([
    'gluten_free',
  ]);
  return (
    <fieldset disabled={disabled} style={{ border: 0, padding: 0, margin: 0 }}>
      <p id="type">{t('profile.diet.type')}</p>
      <ChoiceChips
        labelledBy="type"
        options={DIET_TYPES.map((v) => ({
          value: v,
          label: t(`profile.diet.types.${v}`),
        }))}
        value={type}
        onChange={setType}
      />
      <p id="extra">{t('profile.diet.extra')}</p>
      <ChoiceChips
        multiple
        labelledBy="extra"
        options={DIET_AVOIDS.map((v, i) => ({
          value: v,
          label: t(`profile.diet.avoids.${v}`),
          disabled: optionOff && i === DIET_AVOIDS.length - 1,
        }))}
        value={avoid}
        onChange={setAvoid}
      />
    </fieldset>
  );
}

const meta = { title: 'UI/ChoiceChips', component: Demo } satisfies Meta<
  typeof Demo
>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Dark: Story = { globals: { theme: 'dark' } };
export const Russian: Story = { globals: { locale: 'ru' } };
export const Offline: Story = { args: { disabled: true } };
export const OfflineDark: Story = {
  args: { disabled: true },
  globals: { theme: 'dark' },
};
export const Hover: Story = { parameters: { pseudo: { hover: true } } };
export const FocusVisible: Story = {
  parameters: { pseudo: { focusVisible: true } },
};
export const Desktop: Story = { globals: { viewport: { value: 'desktop' } } };
export const OptionOff: Story = { args: { optionOff: true } };
export const OptionOffDark: Story = {
  args: { optionOff: true },
  globals: { theme: 'dark' },
};

/** OCT-1233: people — an icon instead of the tick, a long name is cut on one line. */
export const People: Story = {
  render: () => (
    <>
      <p id="people">Whose fridge</p>
      <ChoiceChips
        labelledBy="people"
        options={[
          { value: 'mine', label: 'Mine' },
          { value: '1', label: 'Anna', person: true },
          {
            value: '2',
            label: 'Without spaces '.repeat(6),
            person: true,
            count: '1,000',
          },
        ]}
        value="1"
        onChange={() => {}}
      />
    </>
  ),
};
export const PeopleDark: Story = { ...People, globals: { theme: 'dark' } };
export const People320LargeText: Story = {
  ...People,
  globals: { viewport: { value: 'phone320' } },
  decorators: [largerText],
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('radio', { name: 'Anna' });
    // The name is cut, the number after it is whole.
    const count = canvasElement.querySelector('.choice-chips__count')!;
    await expect(count.scrollWidth).toBeLessThanOrEqual(count.clientWidth);
    // Not `pastBox`: it counts the cut end of the name too.
    await expect(pastWindow(canvasElement, '.choice-chips *')).toEqual([]);
  },
};

/** OCT-1292: a 40-letter word and an 80-character label, both picked, at 320 px and 175 %. */
function Long() {
  return (
    <ChoiceChips
      multiple
      labelledBy="long"
      options={[
        { value: 'word', label: 'Abcdefghij'.repeat(4) },
        { value: 'label', label: 'Without nuts '.repeat(7).slice(0, 80) },
        { value: 'short', label: 'Fish' },
      ]}
      value={['word', 'label'] as string[]}
      onChange={() => {}}
    />
  );
}
export const LongLabels320LargeText: Story = {
  render: () => (
    <>
      <p id="long">Long labels</p>
      <Long />
    </>
  ),
  globals: { viewport: { value: 'phone320' } },
  decorators: [largerText],
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('.choice-chips svg')).toHaveLength(
        2,
      ),
    );
    await expect(pastBox(canvasElement, '.choice-chips')).toEqual([]);
    await expect(pastBox(canvasElement, '.choice-chips__chip')).toEqual([]);
    for (const tick of canvasElement.querySelectorAll('.choice-chips svg'))
      await expect(getComputedStyle(tick).width).toBe('16px');
  },
};
export const LongLabels320LargeTextDark: Story = {
  ...LongLabels320LargeText,
  globals: { viewport: { value: 'phone320' }, theme: 'dark' },
};
