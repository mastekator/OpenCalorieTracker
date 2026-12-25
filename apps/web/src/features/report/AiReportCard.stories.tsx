import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Button } from '../../ui/Button/Button';
import { AiReportCard, ReportBar } from './AiReportCard';

const meta = {
  title: 'Report/AiReportCard',
  component: AiReportCard,
  decorators: [(Story) => <div style={{ maxWidth: 480 }}>{Story()}</div>],
  args: {
    state: { kind: 'idle' },
  },
} satisfies Meta<typeof AiReportCard>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const TEXT = {
  happened: [
    'You ate 2 181 kcal a day on average, 81 above the target.',
    'Saturdays were above the target in all 5 weeks.',
    'Pizza margherita came up 4 times at 820 kcal a serving.',
  ],
  weight: 'By trend −0.8 kg, slower than the plan of −0.4 kg a week.',
  toTry: [
    'Plan Saturday dinner ahead: it is where most of the extra came from.',
    'Pasta carbonara: add vegetables and make the pasta part smaller.',
  ],
};

/** 1.2: before sending. */
export const Idle: Story = {};
export const IdleDark: Story = { globals: dark };
/** Active calories are allowed: the line names them (OCT-1341). */
export const IdleActivity: Story = {
  args: { state: { kind: 'idle', withActivity: true } },
};
export const IdleActivityRussianDark: Story = {
  ...IdleActivity,
  globals: { ...dark, locale: 'ru' },
};
/** 1.4: being written. */
export const Busy: Story = { args: { state: { kind: 'busy' } } };
export const BusyDark: Story = { ...Busy, globals: dark };
/** 1.7: the provider failed. */
export const Failed: Story = { args: { state: { kind: 'error' } } };
export const FailedDark: Story = { ...Failed, globals: dark };
/** 1.7, 429. */
export const ProviderBusy: Story = {
  args: { state: { kind: 'error', busy: true } },
};
export const ProviderBusyDark: Story = { ...ProviderBusy, globals: dark };
/** 1.6: no AI set up. */
export const Unavailable: Story = { args: { state: { kind: 'unavailable' } } };
export const UnavailableDark: Story = { ...Unavailable, globals: dark };
/** 2.2: the review. */
export const Done: Story = {
  args: {
    state: {
      kind: 'done',
      text: TEXT,
      lowIntake: false,
      by: 'Text: Ollama, llama3.1 · 1 Nov',
      onRegenerate: fn(),
    },
  },
};
export const DoneDark: Story = { ...Done, globals: dark };
export const DoneRussian: Story = { ...Done, globals: { locale: 'ru' } };
/** AC-3.5: the fixed first step below the safe floor. */
export const LowIntake: Story = {
  args: {
    state: {
      kind: 'done',
      text: { ...TEXT, weight: null },
      lowIntake: true,
      by: null,
      onRegenerate: fn(),
    },
  },
};
export const LowIntakeDark: Story = { ...LowIntake, globals: dark };

/** 1E: the bottom panel with the reason above the action (offline, limit, fewer than 3 days). */
export const Bar: StoryObj<typeof ReportBar> = {
  // In the screen's gutter, which the bar reaches past to the edges.
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ paddingInline: 'var(--screen-gutter)' }}>{Story()}</div>
    ),
  ],
  render: () => (
    <ReportBar reason="You’ve made 10 reports today. Try again tomorrow">
      <Button disabled>Create report</Button>
    </ReportBar>
  ),
};
export const BarDark: StoryObj<typeof ReportBar> = { ...Bar, globals: dark };
