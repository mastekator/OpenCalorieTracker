import type { Meta, StoryObj } from '@storybook/react-vite';
import { largeText } from '../../../.storybook/largeText';
import { BodyScale } from './BodyScale';

const bmi = (value: number) => ({
  text: value.toFixed(1),
  zones: { value, scale: { low: 18.5, high: 25 }, format: String },
});

const meta = {
  title: 'UI/BodyScale',
  component: BodyScale,
  args: { name: 'BMI', ...bmi(22.4) },
} satisfies Meta<typeof BodyScale>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

export const Normal: Story = {};
export const NormalDark: Story = { globals: dark };
export const Russian: Story = {
  args: { name: 'ИМТ' },
  globals: { locale: 'ru' },
};
export const Low: Story = { args: bmi(16.7) };
export const LowDark: Story = { ...Low, globals: dark };
export const High: Story = { args: bmi(25.9) };
export const HighDark: Story = { ...High, globals: dark };
/** The lower bound is already normal, the upper one is already high. */
export const OnLowerBound: Story = { args: bmi(18.5) };
export const OnUpperBound: Story = { args: bmi(25) };
/** Far outside the ranges the marker stays on the track. */
export const FarLow: Story = { args: bmi(9) };
export const FarHigh: Story = { args: bmi(62) };
export const FarHighDark: Story = { ...FarHigh, globals: dark };
export const NoRanges: Story = { args: { zones: undefined } };
export const NoRangesDark: Story = { ...NoRanges, globals: dark };
export const Unknown: Story = { args: { text: null, zones: undefined } };
export const UnknownDark: Story = { ...Unknown, globals: dark };
/** 320 px, 150 % text, long numbers. */
export const NarrowLargeText: Story = {
  args: {
    name: 'Процент жира',
    text: '48,6 %',
    zones: {
      value: 48.6,
      scale: { low: 21, high: 33 },
      format: (v) => `${v} %`,
    },
  },
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
  decorators: [largeText],
};
