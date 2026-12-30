import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, waitFor, within } from 'storybook/test';
import { largestText, largeText, pastBox } from '../../../.storybook/largeText';
import type { DrinkEditResult } from '../../data/outbox';
import { DrinkEntrySheet } from './DrinkEntrySheet';
import { entry, SHOTS, useRow } from './fixtures';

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

/** The Amount and Time fields, once the sheet is up. */
const fields = async () => {
  const time = await within(document.body).findByLabelText(/^(Time|Время)$/);
  const amount = await within(document.body).findByLabelText(
    /^(Amount|Объём)$/,
  );
  return [amount.closest('.field')!, time.closest('.field')!] as const;
};

/** The whole time shows: its box is at least as wide as its content (OCT-1154). */
const timeFits = async (time: Element) => {
  const box = time.querySelector<HTMLElement>('.field__box')!;
  const shown = box.getBoundingClientRect().width;
  box.style.width = 'max-content';
  const needed = box.getBoundingClientRect().width;
  box.style.width = '';
  await expect(shown).toBeGreaterThanOrEqual(needed);
};

/** Opened: the entry as logged, «Save» off until something changes. */
export const Opened: Story = {
  // OCT-1154: with the usual text size both fields share one row, the time whole.
  play: async () => {
    const [amount, time] = await fields();
    await expect(time.getBoundingClientRect().top).toBe(
      amount.getBoundingClientRect().top,
    );
    await timeFits(time);
  },
};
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

/** OCT-1091: a scanned drink with its package micros; «From the package» edits them. */
const JUICE = entry({
  ...BEER,
  name: 'Orange juice OrangeMangoPassionfruitGuavaJuiceBlended, chilled, 100 % fruit pulp',
  countsWater: true,
  kcal: 225,
  proteinG: 3.5,
  fatG: 0.5,
  carbsG: 51,
  barcode: '4006381333931',
  micros: {
    fiberG: 1,
    vitCMg: 187.5,
    potassiumMg: 1000,
    magnesiumMg: 55,
    calciumMg: 1100,
    label: ['vitCMg', 'calciumMg'],
  },
});
const micros = { packMicros: {} };
export const Micros: Story = { args: { entry: JUICE, ...micros } };
export const MicrosDark: Story = { ...Micros, globals: dark };
export const MicrosRussian: Story = { ...Micros, globals: { locale: 'ru' } };
/** 320 px with an 80-char name, a 40-char word and every key: nothing clips. */
export const MicrosNarrow: Story = {
  ...Micros,
  globals: { viewport: { value: 'phone320' } },
};
export const MicrosNarrowDark: Story = {
  ...Micros,
  globals: { viewport: { value: 'phone320' }, theme: 'dark' },
};
/** A photo drink without data: «no data» and «Add from the package». */
export const MicrosNone: Story = { args: { ...micros } };
export const MicrosNoneRussianDark: Story = {
  ...MicrosNone,
  globals: { locale: 'ru', theme: 'dark' },
};
/** A drink from a photo (ADR-0074): estimates with «≈» and «≥», the salt note at sodium. */
const PHOTO = entry({
  ...BEER,
  name: 'Whole milk',
  ml: 250,
  countsWater: true,
  kcal: 153,
  proteinG: 8,
  fatG: 8,
  carbsG: 12,
  micros: {
    fiberG: 0,
    sodiumMg: 97.5,
    potassiumMg: 375,
    calciumMg: 307.5,
    ironMg: 0,
    magnesiumMg: 29.7,
    vitCMg: 0,
    vitDMcg: 2.8,
    photo: {},
  },
});
export const MicrosPhoto: Story = { args: { entry: PHOTO, ...micros } };
export const MicrosPhotoDark: Story = { ...MicrosPhoto, globals: dark };
export const MicrosPhotoRussian: Story = {
  ...MicrosPhoto,
  globals: { locale: 'ru' },
};
/** A mixed drink (OCT-1270): what the estimate was counted from. */
const LATTE = entry({
  ...PHOTO,
  name: 'Latte',
  micros: {
    ...PHOTO.micros,
    known: { calciumMg: 0.8, potassiumMg: 0.8 },
    photo: {
      items: [
        { name: 'Milk', grams: 190, known: true },
        { name: 'Coffee', grams: 45, known: true },
        { name: 'Caramel syrup', grams: 15, known: false },
      ],
    },
  },
});
export const MicrosComposite: Story = { args: { entry: LATTE, ...micros } };
export const MicrosCompositeDark: Story = {
  ...MicrosComposite,
  globals: dark,
};
/** The «From the package» step of the sheet. */
export const MicrosPackage: Story = {
  ...MicrosNone,
  play: async () => {
    fireEvent.click(
      await within(document.body).findByRole('button', {
        name: /^(Add from the package|Добавить с упаковки)$/,
      }),
    );
  },
};
export const MicrosPackageNarrowDark: Story = {
  ...MicrosPackage,
  globals: { viewport: { value: 'phone320' }, theme: 'dark' },
};

/** OCT-1118: large text at 320 px, the long name clamped to 3 lines. */
export const LongNameLargeTextNarrow: Story = {
  ...Micros,
  decorators: [largeText],
  globals: { viewport: { value: 'phone320' } },
};
export const LongNameLargeTextNarrowDark: Story = {
  ...LongNameLargeTextNarrow,
  globals: { viewport: { value: 'phone320' }, theme: 'dark' },
};

/** W2: a log from Health, before any edit: the note says Health won't touch it after. */
const FROM_HEALTH = { ...BEER, clientId: 'hk:w1', healthId: 'hk:w1' };
export const FromHealth: Story = { args: { entry: FROM_HEALTH } };
export const FromHealthDark: Story = { ...FromHealth, globals: dark };
export const FromHealthConnectRussian: Story = {
  args: { entry: { ...FROM_HEALTH, clientId: 'hc:w1', healthId: 'hc:w1' } },
  globals: { locale: 'ru' },
};
/** 320 px, RU, large text: the note wraps, nothing scrolls sideways. */
export const FromHealthLargeTextNarrow: Story = {
  ...FromHealth,
  decorators: [largeText],
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};
export const FromHealthLargeTextNarrowDark: Story = {
  ...FromHealthLargeTextNarrow,
  globals: { viewport: { value: 'phone320' }, locale: 'ru', theme: 'dark' },
};
/** Once edited, Health no longer owns it: no note. */
export const FromHealthEdited: Story = {
  args: { entry: { ...FROM_HEALTH, healthEdited: true } },
};
/** OCT-1154: large text at 320 px: the whole time shows, Time wraps under Amount. */
export const TimeLargeTextNarrow: Story = {
  decorators: [largeText],
  globals: { viewport: { value: 'phone320' } },
  play: async () => {
    const [, time] = await fields();
    await timeFits(time);
    const root = document.documentElement;
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  },
};
export const TimeLargeTextNarrowDark: Story = {
  ...TimeLargeTextNarrow,
  globals: { viewport: { value: 'phone320' }, theme: 'dark' },
};

/** OCT-1409: the entry's photo is a button; the «Drink» row keeps the illustration. */
const heroFits = async () => {
  await waitFor(() =>
    expect(document.querySelector('.drink-entry__photo')).not.toBeNull(),
  );
  await expect(pastBox(document.body, '.drink-entry__hero')).toEqual([]);
  for (const el of document.querySelectorAll('.sheet__body'))
    await expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
};
const viewer = async () => {
  fireEvent.click(
    await within(document.body).findByRole('button', {
      name: /^(Open photo full screen|Открыть фото на весь экран): /,
    }),
  );
  await within(document.body).findByRole('dialog', {
    name: /^(Drink photo|Фото напитка): /,
  });
};
export const WithPhoto: Story = { args: { entry: SHOTS[0]! }, play: heroFits };
export const WithPhotoDark: Story = { ...WithPhoto, globals: dark };
/** Locked: the photo still opens. */
export const WithPhotoOffline: Story = {
  args: { entry: SHOTS[0]!, locked: true },
};
/** The preview did not load. */
export const PhotoUnavailable: Story = {
  args: { entry: { ...SHOTS[0]!, photo: { id: 'gone', full: true } } },
  play: async () => {
    await within(document.body).findByRole('img', {
      name: /^(Photo unavailable|Фото недоступно)$/,
    });
  },
};
export const PhotoUnavailableDark: Story = {
  ...PhotoUnavailable,
  globals: dark,
};
export const PhotoOpen: Story = { args: { entry: SHOTS[0]! }, play: viewer };
/** The period is over: only the preview is left. */
export const PhotoExpired: Story = {
  args: {
    entry: { ...SHOTS[1]!, photo: { id: 'coffee-milk.jpg', full: false } },
  },
  play: viewer,
};
/** 320 px, 200 % text: an 80-character name and a 40-character word. */
export const PhotoLongName320: Story = {
  args: { entry: SHOTS[1]! },
  play: heroFits,
  decorators: [largestText],
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
};
export const PhotoLongName320Dark: Story = {
  ...PhotoLongName320,
  globals: { ...PhotoLongName320.globals, ...dark },
};
export const PhotoLongWord320: Story = {
  ...PhotoLongName320,
  args: {
    entry: { ...SHOTS[2]!, photo: { id: 'coffee-milk.jpg', full: true } },
  },
};
