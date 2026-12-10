import type { Meta, StoryObj } from '@storybook/react-vite';
import { fireEvent, within } from 'storybook/test';
import type { DrinkEditResult } from '../../data/outbox';
import { DrinkEntrySheet } from './DrinkEntrySheet';
import { entry, useRow } from './fixtures';

// Device-clock times; «now» is 22:30 on the entry's day.
const at = (h: number, m: number) => new Date(2026, 10, 14, h, m).toISOString();
const BEER = entry({
  clientId: 'b1',
  date: '2026-11-14',
  takenAt: at(22, 5),
  drinkKey: null,
  name: 'Beer',
  illustration: 'drinks',
  ml: 500,
  countsWater: false,
  kcal: 215,
  proteinG: 3,
  fatG: 0,
  carbsG: 18,
});

const meta = {
  title: 'Screens/Water/DrinkEntrySheet',
  component: DrinkEntrySheet,
  args: {
    entry: BEER,
    tiles: [],
    units: 'metric',
    today: '2026-11-14',
    locked: false,
    onSave: async (): Promise<DrinkEditResult> => 'done',
    onDelete: () => {},
    onClose: () => {},
    now: () => new Date(2026, 10, 14, 22, 30),
  },
  // The Water card's row in the story locale.
  render: function Render(args) {
    return <DrinkEntrySheet {...args} tiles={useRow()} />;
  },
} satisfies Meta<typeof DrinkEntrySheet>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const set = (label: RegExp, value: string) => async () => {
  const field = await within(document.body).findByLabelText(label);
  fireEvent.change(field, { target: { value } });
};

/** Opened: the entry as logged, «Save» off until something changes. */
export const Opened: Story = {};
export const OpenedDark: Story = { globals: dark };
export const OpenedRussian: Story = { globals: { locale: 'ru' } };
/** The owner's example: 500 → 330 ml, the old kcal struck through, «Save» on. */
export const Changed: Story = { play: set(/^(Amount|Объём)$/, '330') };
export const ChangedDark: Story = { ...Changed, globals: dark };
/** Out of range: the field turns red, «Save» off. */
export const AmountError: Story = { play: set(/^(Amount|Объём)$/, '0') };
export const AmountErrorDark: Story = { ...AmountError, globals: dark };
/** Today, past now: «No later than 22:30». */
export const TimeError: Story = { play: set(/^(Time|Время)$/, '23:30') };
/** A past day: «now» doesn't limit the time, the water line names the date. */
export const PastDay: Story = {
  args: { today: '2026-11-15', entry: { ...BEER, countsWater: true } },
};
/** A sent entry offline: the fields are off, the note says why. */
export const Offline: Story = { args: { locked: true } };
export const OfflineDark: Story = { ...Offline, globals: dark };
/** The app, an entry waiting to sync: the fields are off, the delete is on. */
export const Unsent: Story = { args: { locked: true, deletable: true } };
export const UnsentDark: Story = { ...Unsent, globals: dark };
/** The save failed: an alert on top, the sheet stays. */
export const SaveError: Story = {
  args: { onSave: async () => 'offline' },
  play: async () => {
    await set(/^(Amount|Объём)$/, '330')();
    fireEvent.click(
      await within(document.body).findByRole('button', {
        name: /^(Save|Сохранить)$/,
      }),
    );
  },
};
export const SaveErrorDark: Story = { ...SaveError, globals: dark };
/** US units: fl oz and 8 / 12 / 16 chips. */
export const FluidOunces: Story = { args: { units: 'us' } };
