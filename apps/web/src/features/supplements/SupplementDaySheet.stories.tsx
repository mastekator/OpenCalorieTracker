import type { Meta, StoryObj } from '@storybook/react-vite';
import { checkWords, largestText } from '../../../.storybook/largeText';
import { DataContext } from '../../data/DataContext';
import type { Db, Op } from '../../data/db';
import { dose, MELATONIN, OMEGA } from './fixtures';
import { SupplementDaySheet } from './SupplementDaySheet';

const DAY = '2026-11-14';
const DOSES = [dose(1, OMEGA, DAY, '08:15'), dose(2, OMEGA, DAY, '20:30')];
// Not sent yet: what the sheet reads from the outbox for «waiting to sync».
const QUEUED = 'dose:q1';
const stubDb = {
  getAll: async () => [],
  getAllFromIndex: async (_store: string, _index: string, id: string) =>
    id === QUEUED ? [{ kind: 'createDose' } as Partial<Op>] : [],
} as unknown as Db;

const meta = {
  title: 'Screens/Supplements/SupplementDaySheet',
  component: SupplementDaySheet,
  decorators: [(Story) => <DataContext value={stubDb}>{Story()}</DataContext>],
  args: {
    open: true,
    onClose: () => {},
    supplement: OMEGA,
    doses: DOSES,
    online: true,
    onDelete: () => {},
    onMark: () => {},
    onEdit: () => {},
  },
} satisfies Meta<typeof SupplementDaySheet>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

/** 1.4: newest first, a trash on every dose, «Log another dose», «Edit supplement». */
export const Online: Story = {};
export const OnlineDark: Story = { globals: dark };
export const OnlineRussian: Story = { globals: { locale: 'ru' } };
/** 1.6: the unsent dose is «waiting to sync» and the only one with a trash. */
export const Offline: Story = {
  args: {
    doses: [...DOSES, { ...dose(3, OMEGA, DAY, '21:40'), clientId: 'q1' }],
    online: false,
  },
};
export const OfflineDark: Story = { ...Offline, globals: dark };
export const OfflineRussian: Story = {
  ...Offline,
  globals: { locale: 'ru' },
};
export const OfflineRussianDark: Story = {
  ...Offline,
  globals: { locale: 'ru', ...dark },
};
/** Nothing logged yet: just «Log another dose». */
export const Empty: Story = { args: { doses: [] } };
export const EmptyDark: Story = { ...Empty, globals: dark };
/** «As needed»: «Taken: N today», no plan in the subtitle. */
export const AsNeeded: Story = {
  args: {
    supplement: MELATONIN,
    doses: [dose(4, MELATONIN, DAY, '23:00')],
  },
};
export const AsNeededDark: Story = { ...AsNeeded, globals: dark };

/** OCT-1500: the words of «waiting to sync» are whole, and it does not cover the dose. */
export const Offline320LargeText: Story = {
  ...Offline,
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: ({ canvasElement }) =>
    checkWords(
      canvasElement.ownerDocument.body,
      '.supp-doses .badge',
      '.supp-doses__row:has(.badge), .supp-doses__main:has(.badge) > .supp-doses__dose',
    ),
};
