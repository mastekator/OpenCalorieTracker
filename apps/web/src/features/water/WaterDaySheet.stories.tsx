import type { Meta, StoryObj } from '@storybook/react-vite';
import { DataContext } from '../../data/DataContext';
import type { Db, Op } from '../../data/db';
import type { Drink } from '@oct/shared';
import { expect, waitFor } from 'storybook/test';
import {
  largerText,
  largeText,
  pastBox,
  pastWindow,
  checkWords,
  largestText,
} from '../../../.storybook/largeText';
import { entry, SHOTS } from './fixtures';
import { WaterDaySheet } from './WaterDaySheet';

const at = (hhmm: string) => `2026-11-14T${hhmm}:00`;
const water = {
  drinkKey: 'water',
  illustration: 'drinks-water',
  kcal: 0,
} as const;
const latte = {
  drinkKey: 'coffee_milk',
  illustration: 'coffee',
  kcal: 75,
} as const;
// An own drink with a photo, and one whose drink is deleted: the illustration.
const oat = {
  drinkKey: 'custom:1',
  name: 'Oat latte',
  illustration: 'coffee',
  kcal: 96,
} as const;
const ENTRIES = [
  entry({ ...oat, clientId: 'o1', takenAt: at('16:00') }),
  entry({
    ...oat,
    drinkKey: 'custom:9',
    name: 'Old kvass',
    illustration: 'drinks',
    clientId: 'o2',
    takenAt: at('15:00'),
  }),
  entry({ ...water, clientId: 'w1', takenAt: at('12:00') }),
  entry({ ...water, clientId: 'w2', takenAt: at('10:30') }),
  entry({ ...latte, clientId: 'l1', takenAt: at('08:15') }),
] as const;
const OWN: Drink = {
  id: 1,
  name: 'Magic',
  illustration: 'coffee',
  kcal: 56,
  proteinG: 3,
  fatG: 3,
  carbsG: 4,
  countsWater: true,
  photoId: null,
  defaultMl: 160,
  deleted: false,
};
const OFFLINE = [
  entry({ ...water, clientId: 'q1', takenAt: at('14:40') }),
  entry({ ...latte, clientId: 'q2', takenAt: at('13:30') }),
  ...ENTRIES,
];

// Not sent yet: what the sheet reads from the outbox for «waiting to sync».
const QUEUED = new Set(['drink:q1', 'drink:q2']);
// Refused by the server (a clock ahead, say): «not saved» (OCT-573).
const REFUSED = 'drink:r1';
const stubDb = {
  getAll: async (store: string) =>
    store === 'drinks' ? [{ id: 1, photoId: 'banana.jpg' }] : [],
  getAllFromIndex: async (_store: string, _index: string, id: string) =>
    id === REFUSED
      ? [{ kind: 'createDrinkEntry', error: 'date_in_future' } as Partial<Op>]
      : QUEUED.has(id)
        ? [{ kind: 'createDrinkEntry' } as Partial<Op>]
        : [],
} as unknown as Db;

const meta = {
  title: 'Screens/Water/WaterDaySheet',
  component: WaterDaySheet,
  decorators: [(Story) => <DataContext value={stubDb}>{Story()}</DataContext>],
  args: {
    open: true,
    onClose: () => {},
    entries: ENTRIES,
    ml: 500,
    goalMl: 2000,
    units: 'metric',
    online: true,
    onDelete: () => {},
    onEdit: () => {},
  },
} satisfies Meta<typeof WaterDaySheet>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

/** 2.3: newest first; a tap on a row edits it (OCT-793), a trash on every row. */
export const Online: Story = {};
export const OnlineDark: Story = { globals: dark };
export const OnlineRussian: Story = { globals: { locale: 'ru' } };
/** 2.4: unsent ones carry «waiting to sync» and can go; sent ones wait for the network. */
export const Offline: Story = {
  args: { entries: OFFLINE, ml: 1000, online: false },
};
export const OfflineDark: Story = { ...Offline, globals: dark };
export const Empty: Story = { args: { entries: [], ml: 0 } };
/** A past day from the diary: its date in the title. */
export const PastDay: Story = { args: { day: '2026-11-12' } };
export const PastDayEmpty: Story = {
  args: { day: '2026-11-12', entries: [], ml: 0 },
};
export const PastDayDark: Story = { ...PastDay, globals: dark };
/** A refused entry: «not saved», and it can go offline too (OCT-573). */
export const Refused: Story = {
  args: {
    entries: [
      entry({ ...water, clientId: 'r1', takenAt: at('14:40') }),
      ...ENTRIES,
    ],
    ml: 750,
    online: false,
  },
};
export const RefusedDark: Story = { ...Refused, globals: dark };
/** OCT-627 2a: an entry from a photo, «Save to my drinks» under it (OCT-660). */
const fromPhoto = {
  args: {
    entries: [
      entry({
        drinkKey: null,
        name: 'Coconut latte',
        illustration: 'drinks',
        ml: 350,
        kcal: 210,
        clientId: 'p1',
        takenAt: at('13:10'),
      }),
      ...ENTRIES,
    ],
    ml: 850,
    onSaveDrink: () => {},
  },
};
export const FromPhoto: Story = fromPhoto;
export const FromPhotoDark: Story = { ...fromPhoto, globals: dark };

/** OCT-1452: a saved name has the caption, a tap on it opens the entry; a new one the button. */
const LONG_NAME =
  'Freshly squeezed orange juice with pulp and ice from the coffee shop, big glass';
const WORD = 'Erdbeermilchshakegeschmacksverstärkerpul';
const photoEntry = (name: string, clientId: string, hhmm: string) =>
  entry({
    drinkKey: null,
    name,
    illustration: 'coffee',
    ml: 220,
    kcal: 124,
    clientId,
    takenAt: at(hhmm),
  });
/** What a tap in the middle of `el` hits, once the sheet has slid in. */
const tapHits = (el: HTMLElement, target: Element) =>
  waitFor(() => {
    el.scrollIntoView({ block: 'center' });
    const { left, top, width, height } = el.getBoundingClientRect();
    const hit = document.elementFromPoint(left + width / 2, top + height / 2);
    if (!hit || !target.contains(hit))
      throw new Error(`hits ${hit?.className}`);
  });
const captionTap: Story['play'] = async ({ canvas }) => {
  for (const caption of await canvas.findAllByText(
    /^(In my drinks|В моих напитках)$/,
  ))
    await tapHits(
      caption,
      caption.closest('li')!.querySelector('.water-day__open')!,
    );
  const [button] = canvas.getAllByRole('button', {
    name: /^(Save to my drinks|Сохранить в мои напитки)/,
  });
  await tapHits(button!, button!);
  await expect(pastWindow(document.body, '.water-day *')).toEqual([]);
  await expect(pastBox(document.body, '.water-day__row')).toEqual([]);
  for (const el of document.querySelectorAll('dialog'))
    await expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
};
const inMyDrinks: Story = {
  args: {
    entries: [
      photoEntry('Latte', 'p1', '16:00'),
      photoEntry('Magic', 'p2', '12:40'),
      entry({ ...water, clientId: 'w1', takenAt: at('08:15') }),
    ],
    own: [{ ...OWN, name: 'magic' }],
    ml: 690,
    onSaveDrink: () => {},
  },
  play: captionTap,
};
export const InMyDrinks: Story = inMyDrinks;
export const InMyDrinksDark: Story = { ...inMyDrinks, globals: dark };
export const InMyDrinksRussian: Story = {
  ...inMyDrinks,
  globals: { locale: 'ru' },
};
export const InMyDrinks320: Story = {
  ...inMyDrinks,
  args: {
    ...inMyDrinks.args,
    entries: [
      photoEntry(LONG_NAME, 'p1', '16:00'),
      photoEntry(WORD, 'p2', '12:40'),
      photoEntry(`${WORD} 2`, 'p3', '12:00'),
      photoEntry('Latte', 'p4', '11:00'),
    ],
    own: [
      { ...OWN, name: LONG_NAME.slice(0, 40) },
      { ...OWN, id: 2, name: WORD },
    ],
  },
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
  decorators: [largerText],
};
export const InMyDrinks320Dark: Story = {
  ...InMyDrinks320,
  globals: { ...InMyDrinks320.globals, ...dark },
};

// OCT-1129 W1/W3: logs other apps wrote to Health carry the mark; an edited one loses it.
const health = (prefix: 'hk' | 'hc') =>
  [
    entry({ ...water, clientId: 'h1', takenAt: at('16:40'), ml: 300 }),
    entry({ ...water, clientId: 'w2', takenAt: at('14:05') }),
    entry({ ...latte, clientId: 'l1', takenAt: at('11:20'), ml: 200 }),
    entry({ ...water, clientId: 'h2', takenAt: at('09:10'), ml: 500 }),
    entry({ ...water, clientId: 'h3', takenAt: at('08:00') }),
  ].map((e, i) =>
    i === 0 || i === 3
      ? { ...e, healthId: `${prefix}:${e.clientId}`, healthEdited: false }
      : i === 4
        ? { ...e, healthId: `${prefix}:h3`, healthEdited: true }
        : e,
  );
export const FromHealth: Story = { args: { entries: health('hk'), ml: 1250 } };
export const FromHealthDark: Story = { ...FromHealth, globals: dark };
export const FromHealthConnect: Story = {
  args: { entries: health('hc'), ml: 1250 },
};
export const FromHealthConnectDark: Story = {
  ...FromHealthConnect,
  globals: dark,
};

/** OCT-1129 O7: an 80-character name and a 40-character word at 320 px, the mark wraps whole, nothing scrolls sideways. */
const noSideScroll: Story['play'] = async ({ canvas }) => {
  await canvas.findAllByText(/^(Apple Health|Здоровье)$/);
  for (const el of [
    document.documentElement,
    ...document.querySelectorAll('dialog'),
  ])
    if (el.scrollWidth > el.clientWidth)
      throw new Error(`scrolls sideways: ${el.scrollWidth}px`);
  // OCT-1163: names wrap instead of clipping; time and the mark stay on one line.
  for (const row of document.querySelectorAll('.water-day__entry')) {
    const name = row.querySelector<HTMLElement>('.water-day__name')!;
    await expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
    for (const el of [
      row.querySelector('.water-day__nowrap')!,
      ...row.querySelectorAll('.water-day__sub > :not(:first-child)'),
    ]) {
      const lh = parseFloat(getComputedStyle(el).lineHeight);
      await expect(el.getBoundingClientRect().height).toBeLessThan(lh * 1.5);
    }
  }
};
const LONG = [
  {
    ...water,
    name: 'Freshly squeezed orange juice with pulp and ice from the coffee shop, big glass',
    drinkKey: 'custom:3',
    clientId: 'x1',
    takenAt: at('16:40'),
    ml: 1000,
    kcal: 450,
  },
  {
    ...water,
    name: 'Erdbeermilchshakegeschmacksverstärkerpul',
    drinkKey: 'custom:4',
    clientId: 'x2',
    takenAt: at('14:05'),
    ml: 2000,
    kcal: 1300,
  },
  { ...water, clientId: 'x3', takenAt: at('09:10'), ml: 500 },
].map((e) => ({
  ...entry(e),
  healthId: `hk:${e.clientId}`,
  healthEdited: false,
}));
export const FromHealth320: Story = {
  args: { entries: LONG, ml: 3500 },
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
  decorators: [largeText],
  play: noSideScroll,
};
export const FromHealth320Dark: Story = {
  ...FromHealth320,
  globals: { ...FromHealth320.globals, ...dark },
};

/** OCT-1500: with large text the words of «waiting to sync» and «not saved» stay whole. */
export const Badges320LargeText: Story = {
  args: {
    entries: [...Refused.args!.entries!.slice(0, 1), ...OFFLINE],
    online: false,
  },
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: ({ canvasElement }) =>
    checkWords(
      canvasElement.ownerDocument.body,
      '.water-day .badge',
      '.water-day__entry',
    ),
};

/** OCT-1409: the shot in place of the illustration; one that did not load and none leave the illustration. */
const shots: Story = {
  args: { entries: SHOTS, ml: 1000 },
  play: async ({ canvasElement }) => {
    const body = canvasElement.ownerDocument.body;
    await waitFor(() =>
      expect(body.querySelectorAll('.drink-thumb--shot')).toHaveLength(2),
    );
    await expect(pastBox(body, '.water-day__row')).toEqual([]);
    for (const el of body.querySelectorAll('dialog'))
      await expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
  },
};
export const Shots: Story = shots;
export const ShotsDark: Story = { ...shots, globals: dark };
export const Shots320LargeText: Story = {
  ...shots,
  decorators: [largestText],
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
};
export const Shots320LargeTextDark: Story = {
  ...Shots320LargeText,
  globals: { ...Shots320LargeText.globals, ...dark },
};
