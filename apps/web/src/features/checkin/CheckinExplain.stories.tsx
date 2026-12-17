import type { Meta, StoryObj } from '@storybook/react-vite';
import { ExplainNote, type ExplainState } from './CheckinExplain';
import { EXPLAIN_LONG, explainText } from './checkinFixtures';

const noop = () => {};
const text = (o: Partial<Extract<ExplainState, { kind: 'text' }>> = {}) =>
  ({
    kind: 'text',
    text: explainText('en'),
    meta: 'Nov 23 · Text: Google Gemini, gemini-2.5-flash',
    stale: null,
    onRefresh: noop,
    ...o,
  }) as const;

/** OCT-923: the «In words» card under the check-in's conclusion, every state. */
const meta = {
  title: 'Screens/Weight/Checkin/Explanation',
  component: ExplainNote,
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 'var(--content-max-width)' }}>{Story()}</div>
    ),
  ],
  args: { state: text() },
  // The sample text follows the toolbar's language.
  render: (args, { globals }) => (
    <ExplainNote
      state={
        args.state.kind === 'text' && args.state.text === explainText('en')
          ? { ...args.state, text: explainText(globals.locale) }
          : args.state
      }
    />
  ),
} satisfies Meta<typeof ExplainNote>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const phone320 = { viewport: { value: 'phone320' } };

/** The text with the date and the model that answered. */
export const Text: Story = {};
export const TextDark: Story = { globals: dark };
export const TextRussian: Story = { globals: ru };
/** The fallback model answered: its name in the same line (ADR-0052). */
export const Fallback: Story = {
  args: { state: text({ meta: 'Nov 23 · Text: OpenAI, gpt-4.1-mini' }) },
};
/** The setting is off: one tap asks. */
export const Ask: Story = {
  args: { state: { kind: 'ask', withWeight: true, onAsk: noop } },
};
export const AskDark: Story = { ...Ask, globals: dark };
export const AskRussian: Story = { ...Ask, globals: ru };
/** «Use my profile» is off in the report settings: no weight is sent. */
export const AskNoWeight: Story = {
  args: { state: { kind: 'ask', withWeight: false, onAsk: noop } },
};
/** Writing: four skeleton lines about the text's height. */
export const Waiting: Story = { args: { state: { kind: 'wait' } } };
export const WaitingDark: Story = { ...Waiting, globals: dark };
export const Error: Story = {
  args: { state: { kind: 'error', onRetry: noop } },
};
export const ErrorDark: Story = { ...Error, globals: dark };
export const ErrorRussian: Story = { ...Error, globals: ru };
/** The week's 3 calls are used up: no Try again. */
export const ErrorLimit: Story = { args: { state: { kind: 'error' } } };
/** The week's data changed after the text: Update. */
export const Stale: Story = { args: { state: text({ stale: 'refresh' }) } };
export const StaleDark: Story = { ...Stale, globals: dark };
export const StaleRussian: Story = { ...Stale, globals: ru };
/** Offline: the saved text, no Update. */
export const StaleOffline: Story = {
  args: { state: text({ stale: 'offline' }) },
};
export const StaleLimit: Story = { args: { state: text({ stale: 'limit' }) } };
/** 320 px, Russian: an 80-character dish name and a 40-character word, nothing clipped. */
export const Long320: Story = {
  args: { state: text({ text: EXPLAIN_LONG, stale: 'refresh' }) },
  globals: { ...ru, ...phone320 },
  decorators: [(Story) => <div style={{ maxWidth: 320 }}>{Story()}</div>],
};
export const Long320Dark: Story = {
  ...Long320,
  globals: { ...ru, ...phone320, ...dark },
};
