import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { addDays } from '@oct/shared';
import { largeText } from '../../../.storybook/largeText';
import { EMPTY_PROFILE } from '../../data/DataContext';
import { ScalesCard } from './ScalesCard';

const TODAY = '2026-11-16';
/** `count` weekly weighings, the last one `ago` days back. */
const weekly = (weightKg: number, fat: number | null, count = 4, ago = 0) =>
  Array.from({ length: count }, (_, i) => ({
    date: addDays(TODAY, (i - count + 1) * 7 - ago),
    weightKg,
    bodyFatPct: fat,
  }));
const PROFILE = {
  ...EMPTY_PROFILE.profile,
  sex: 'male' as const,
  birthDate: '1984-03-10',
  heightCm: 178,
};

const meta = {
  title: 'Screens/Weight/ScalesCard',
  component: ScalesCard,
  args: {
    today: TODAY,
    units: 'metric',
    weighings: weekly(82, 21.2),
    profile: PROFILE,
    onProfile: fn(),
  },
} satisfies Meta<typeof ScalesCard>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const phone320 = { viewport: { value: 'phone320' } };
const open: Story['play'] = async ({ canvas, userEvent }) => {
  await userEvent.click(
    await canvas.findByText(/^(Where the ranges come from|Откуда границы)$/),
  );
};

/** W: weight and BMI read high while body fat is normal. */
export const FatKnown: Story = {};
export const FatKnownDark: Story = { globals: dark };
export const FatKnownRussian: Story = { globals: ru };
export const FatKnownRussianDark: Story = { globals: { ...ru, ...dark } };
/** X: the explanation open. */
export const Sources: Story = { play: open };
export const SourcesDark: Story = { ...Sources, globals: dark };
export const SourcesRussian320: Story = {
  ...Sources,
  globals: { ...ru, ...phone320 },
};
/** Y1 */
export const NoFat: Story = { args: { weighings: weekly(82, null) } };
export const NoFatDark: Story = { ...NoFat, globals: dark };
export const NoFatRussian: Story = { ...NoFat, globals: ru };
/** Y2 */
export const NoHeight: Story = {
  args: { profile: { ...PROFILE, heightCm: null } },
};
export const NoHeightDark: Story = { ...NoHeight, globals: dark };
export const NoHeightRussian: Story = { ...NoHeight, globals: ru };
/** Y3 */
export const AllLow: Story = {
  args: {
    weighings: weekly(47, 17),
    profile: { ...PROFILE, sex: 'female', heightCm: 168 },
  },
};
export const AllLowDark: Story = { ...AllLow, globals: dark };
export const NoSex: Story = { args: { profile: { ...PROFILE, sex: null } } };
export const NoSexRussianDark: Story = {
  ...NoSex,
  globals: { ...ru, ...dark },
};
/** An adult or not is unknown: numbers without ranges. */
export const NoBirthDate: Story = {
  args: { profile: { ...PROFILE, birthDate: null } },
};
export const NoBirthDateRussianDark: Story = {
  ...NoBirthDate,
  globals: { ...ru, ...dark },
};
/** Several fields are missing: one request. */
export const EmptyProfile: Story = {
  args: { profile: EMPTY_PROFILE.profile },
};
export const EmptyProfileRussian320: Story = {
  ...EmptyProfile,
  globals: { ...ru, ...phone320 },
};
/** The last body fat reading is over 30 days old: its date shows. */
export const OldReading: Story = {
  args: { weighings: weekly(82, 21.2, 4, 40) },
};
export const OldReadingRussianDark: Story = {
  ...OldReading,
  globals: { ...ru, ...dark },
};
/** One reading: no trend yet, so no «by trend». */
export const SingleReading: Story = {
  args: { weighings: weekly(82, 21.2, 1) },
};
/** E6: 320 px, pounds, markers at the edge. */
export const Edge320Pounds: Story = {
  args: { weighings: weekly(286, 48.6), units: 'us' },
  globals: phone320,
};
/** E7: 320 px with 150 % text. */
export const Large320: Story = { globals: phone320, decorators: [largeText] };
export const Large320RussianDark: Story = {
  args: { units: 'us' },
  globals: { ...ru, ...dark, ...phone320 },
  decorators: [largeText],
};
