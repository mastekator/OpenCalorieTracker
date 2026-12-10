import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { BY_WEIGHT, NO_NORM, REVIEW_V2 } from './fixtures';
import { TakeawayCard } from './TakeawayCard';

const meta = {
  title: 'Report/TakeawayCard',
  component: TakeawayCard,
  decorators: [(Story) => <div style={{ maxWidth: 480 }}>{Story()}</div>],
  args: {
    data: BY_WEIGHT.slower,
    text: null,
    units: 'metric',
    onSetNorm: fn(),
  },
} satisfies Meta<typeof TakeawayCard>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const w320 = { viewport: { value: 'phone320' } };

/** Without AI. */
export const Template: Story = { args: { data: BY_WEIGHT.slower } };
export const TemplateDark: Story = { ...Template, globals: dark };
export const TemplateRussian: Story = { ...Template, globals: ru };
export const TemplateNarrow: Story = { ...Template, globals: w320 };
/** The AI's conclusion. */
export const WithAi: Story = { args: { text: REVIEW_V2 } };
export const WithAiDark: Story = { ...WithAi, globals: dark };
export const WithAiRussian: Story = { ...WithAi, globals: ru };
export const WithAiNarrow: Story = { ...WithAi, globals: w320 };
/** A dish name of 80 characters. */
export const LongWord: Story = {
  args: { text: { ...REVIEW_V2, takeaway: REVIEW_V2.weight!.items[1]!.text } },
};
export const LongWordDark: Story = { ...LongWord, globals: dark };
export const LongWordRussian: Story = { ...LongWord, globals: ru };
export const LongWordNarrow: Story = { ...LongWord, globals: w320 };
/** Below the safe minimum. */
export const LowIntake: Story = {
  args: { data: { ...BY_WEIGHT.off, lowIntake: true } },
};
export const LowIntakeDark: Story = { ...LowIntake, globals: dark };
export const LowIntakeRussian: Story = { ...LowIntake, globals: ru };
export const LowIntakeNarrow: Story = { ...LowIntake, globals: w320 };
/** No target: an invite instead of the numbers. */
export const NoNorm: Story = { args: { data: NO_NORM } };
export const NoNormDark: Story = { ...NoNorm, globals: dark };
export const NoNormRussian: Story = { ...NoNorm, globals: ru };
export const NoNormNarrow: Story = { ...NoNorm, globals: w320 };
/** The AI is writing. */
export const Writing: Story = { args: { writing: true } };
export const WritingDark: Story = { ...Writing, globals: dark };
export const WritingRussian: Story = { ...Writing, globals: ru };
export const WritingNarrow: Story = { ...Writing, globals: w320 };
