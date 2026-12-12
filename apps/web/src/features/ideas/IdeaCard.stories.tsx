import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { LONG_NAME, LONG_WORD } from '../supplements/fixtures';
import { FRIDGE_IDEA, IDEAS } from './fixtures';
import { IdeaCard } from './IdeaCard';

const meta = {
  title: 'Ideas/IdeaCard',
  component: IdeaCard,
  args: { idea: IDEAS[0]!, kcalOnly: false, onLog: fn(), onRecipe: fn() },
} satisfies Meta<typeof IdeaCard>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** The most protein of three: the badge. */
export const Default: Story = {};
export const DefaultDark: Story = { globals: dark };
export const DefaultDesktop: Story = { globals: desktop };

/** Over fat: «F +4» in warning, as text. */
export const Over: Story = { args: { idea: IDEAS[2]! } };
export const OverDark: Story = { ...Over, globals: dark };

/** Over protein: «P +12» in the plain colour, it is no fault. */
export const ProteinOver: Story = {
  args: {
    idea: { ...IDEAS[1]!, left: { ...IDEAS[1]!.left!, proteinG: -12 } },
  },
};
export const ProteinOverDark: Story = { ...ProteinOver, globals: dark };

/** Kcal-only norm: no P/F/C, no badge. */
export const KcalOnly: Story = {
  args: { kcalOnly: true, idea: { ...IDEAS[0]!, left: { kcal: 132 } } },
};
export const KcalOnlyDark: Story = { ...KcalOnly, globals: dark };

/** The form changed since: dimmed. */
export const Dim: Story = { args: { dim: true } };
export const DimDark: Story = { ...Dim, globals: dark };

/** From the fridge: per serving, «2 servings · K kcal in total», fridge icons, «not at home». */
export const Fridge: Story = { args: { idea: FRIDGE_IDEA } };
export const FridgeDark: Story = { ...Fridge, globals: dark };

/** An 80-character name and a word without spaces, on a 320 px phone: wraps, no sideways scroll. */
const long = {
  ...IDEAS[1]!,
  name: `${LONG_NAME.slice(0, 40)} ${LONG_WORD.slice(0, 39)}`,
};
export const LongName: Story = {
  args: { idea: long },
  globals: { viewport: { value: 'phone320' } },
};
export const LongNameDark: Story = {
  ...LongName,
  globals: { ...LongName.globals, ...dark },
};
