import type { Meta, StoryObj } from '@storybook/react-vite';
import { dayProgress, type Dose, type Supplement } from '@oct/shared';
import { PastDaySupplementsSheet } from './PastDaySupplementsSheet';

const DAY = '2026-11-12';
const supp = (
  id: number,
  name: string,
  p: Partial<Supplement>,
): Supplement => ({
  id,
  name,
  doseAmount: 1,
  doseUnit: 'capsule',
  timesPerDay: 1,
  note: null,
  position: id,
  activeFrom: '2026-11-01',
  stoppedOn: null,
  rev: 1,
  ...p,
});
const dose = (n: number, s: Supplement, hhmm: string): Dose => ({
  clientId: `d${n}`,
  supplementId: s.id,
  date: DAY,
  takenAt: `${DAY}T${hhmm}:00`,
  doseAmount: s.doseAmount,
  doseUnit: s.doseUnit,
  deleted: false,
});
const D3 = supp(1, 'Vitamin D3', { doseAmount: 2000, doseUnit: 'iu' });
const OMEGA = supp(2, 'Omega-3 Solgar', { timesPerDay: 2 });
const MG = supp(3, 'Magnesium B6', { doseAmount: 2, doseUnit: 'tablet' });
const MELATONIN = supp(4, 'Melatonin', {
  doseAmount: 3,
  doseUnit: 'mg',
  timesPerDay: null,
});
const SUPPS = [D3, OMEGA, MG, MELATONIN];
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
