import { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { PILAF_READY } from '../../features/kitchen/fixtures';
import { ReadySwitch } from './ReadySwitch';

const ready = { dish: PILAF_READY, leftG: 3400 };

const meta = {
  title: 'UI/ReadySwitch',
  component: ReadySwitch,
  args: {
    ready,
    on: true,
    onChange: fn(),
    name: 'Chicken pilaf',
    grams: 535,
    units: 'metric',
    now: new Date('2026-11-19T12:00:00.000Z'),
  },
  render: function Live(args) {
    const [on, setOn] = useState(args.on);
    return (
      <ReadySwitch
        {...args}
        on={on}
        onChange={(next) => {
          args.onChange(next);
          setOn(next);
        }}
      />
    );
  },
} satisfies Meta<typeof ReadySwitch>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const name80 =
  'Chicken pilaf with barberries, chickpeas, sweet carrots and whole garlic, homema';
const word40 = 'Featherstonehaughcholmondeleywolfeschleg';

export const On: Story = {};
export const OnDark: Story = { globals: dark };
export const OnRussian: Story = { globals: ru };
export const Off: Story = { args: { on: false } };
export const OffDark: Story = { args: { on: false }, globals: dark };
export const OffRussian: Story = { args: { on: false }, globals: ru };
export const Given: Story = { args: { grams: 356.3, givenG: 178.2 } };
export const Last: Story = { args: { ready: { ...ready, leftG: 535 } } };
export const LastGiven: Story = {
  args: { grams: 356.8, givenG: 178.2, ready: { ...ready, leftG: 535 } },
};
export const Over: Story = { args: { ready: { ...ready, leftG: 420 } } };
export const OverDark: Story = {
  args: { ready: { ...ready, leftG: 420 } },
  globals: dark,
};
/** The same portion in the diary: the dish is finished, nothing to warn about. */
export const OverSaved: Story = {
  args: { ready: { ...ready, leftG: 420 }, saved: true },
};
export const Theirs: Story = {
  args: { ready: { ...ready, person: 5, whose: 'Anna', shared: true } },
};
/** 320 px: a long owner’s name and a word without spaces wrap, the switch stays on the right. */
export const Narrow: Story = {
  args: {
    name: name80,
    grams: 356.3,
    givenG: 178.2,
    ready: {
      dish: { ...PILAF_READY, cookedAt: '2025-12-30T12:00:00.000Z' },
      leftG: 3400,
      person: 5,
      whose: word40,
      shared: true,
    },
  },
  globals: { viewport: { value: 'phone320' } },
};
/** The whole row is the switch, not only the knob. */
export const TapOnText: Story = {
  play: async ({ canvasElement, args }) => {
    const toggle = await within(canvasElement).findByRole('switch');
    await userEvent.click(canvasElement.querySelector('.ready-switch__title')!);
    await expect(toggle.getAttribute('aria-checked')).toBe('false');
    await expect(args.onChange).toHaveBeenCalledWith(false);
  },
};
