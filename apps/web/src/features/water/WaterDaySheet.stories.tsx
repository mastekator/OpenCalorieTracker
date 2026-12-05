import type { Meta, StoryObj } from '@storybook/react-vite';
import { DataContext } from '../../data/DataContext';
import type { Db, Op } from '../../data/db';
import { entry } from './fixtures';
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
