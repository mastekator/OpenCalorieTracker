import type { Meta, StoryObj } from '@storybook/react-vite';
import { DoseMark } from './DoseMark';

const meta = {
  title: 'UI/DoseMark',
  component: DoseMark,
  args: { done: 0, planned: 1 },
} satisfies Meta<typeof DoseMark>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

export const OnceNotTaken: Story = {};
export const OnceNotTakenDark: Story = { globals: dark };
export const TwiceOneTaken: Story = { args: { done: 1, planned: 2 } };
export const TwiceOneTakenDark: Story = { ...TwiceOneTaken, globals: dark };
export const FourTimesThree: Story = { args: { done: 3, planned: 4 } };
export const Taken: Story = { args: { done: 1, planned: 1 } };
export const TakenDark: Story = { ...Taken, globals: dark };
export const AsNeeded: Story = { args: { done: 0, planned: null } };
export const AsNeededDark: Story = { ...AsNeeded, globals: dark };
export const OverPlan: Story = { args: { done: 3, planned: 2 } };
/** The pop after a tap; off with prefers-reduced-motion. */
export const Pulse: Story = { args: { done: 1, planned: 2, pulse: true } };
