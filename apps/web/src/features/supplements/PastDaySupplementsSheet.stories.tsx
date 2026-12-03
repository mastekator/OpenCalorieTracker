import type { Meta, StoryObj } from '@storybook/react-vite';
import { dayProgress, type Dose, type Supplement } from '@oct/shared';
import {
  dose as fixtureDose,
  D3,
  MELATONIN,
  MG,
  OMEGA,
  SUPPS,
} from './fixtures';
import { PastDaySupplementsSheet } from './PastDaySupplementsSheet';

const DAY = '2026-11-12';
const dose = (n: number, s: Supplement, hhmm: string) =>
  fixtureDose(n, s, DAY, hhmm);
const PARTIAL = [
  dose(1, D3, '08:40'),
  dose(2, OMEGA, '08:40'),
  dose(3, MG, '22:10'),
];
const ALL = [...PARTIAL, dose(4, OMEGA, '20:30'), dose(5, MELATONIN, '23:00')];

const args = (doses: Dose[]) => ({
  doses,
  progress: dayProgress(SUPPS, doses, DAY),
});

const meta = {
  title: 'Screens/Supplements/PastDaySupplementsSheet',
  component: PastDaySupplementsSheet,
  args: {
    open: true,
    onClose: () => {},
    day: DAY,
    supplements: SUPPS,
    ...args(PARTIAL),
    online: true,
    onAdd: () => {},
    onRemove: () => {},
  },
} satisfies Meta<typeof PastDaySupplementsSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

/** 5.5: three of four doses, «−» off where there is no mark. */
export const Partial: Story = {};
export const PartialDark: Story = { globals: dark };
export const PartialRussian: Story = { globals: { locale: 'ru' } };
export const AllTaken: Story = { args: args(ALL) };
export const AllTakenDark: Story = { ...AllTaken, globals: dark };
export const NoMarks: Story = { args: args([]) };
export const NoMarksDark: Story = { ...NoMarks, globals: dark };
/** Offline: «−» and «+» off, the note says why. */
export const Offline: Story = { args: { online: false } };
export const OfflineDark: Story = { ...Offline, globals: dark };
export const OfflineRussian: Story = {
  ...Offline,
  globals: { locale: 'ru' },
};
