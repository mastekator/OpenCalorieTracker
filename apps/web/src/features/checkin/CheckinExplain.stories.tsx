import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { largestText, pastWindow } from '../../../.storybook/largeText';
import { useT } from '../../i18n';
import { ExplainNote, type ExplainState } from './CheckinExplain';
import {
  CHECKIN_TODAY,
  EXPLAIN_LONG,
  EXPLAIN_MOVE_LONG,
  explainMove,
  explainText,
} from './checkinFixtures';

const noop = () => {};
const EN = explainText('en');
const EN_MOVE = explainMove('en');
const text = (o: Partial<Extract<ExplainState, { kind: 'text' }>> = {}) =>
  ({
    kind: 'text',
    text: EN,
    meta: 'Google Gemini|gemini-2.5-flash',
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
  render: (args) => <Localized state={args.state} />,
} satisfies Meta<typeof ExplainNote>;
export default meta;

/** The sample text and the «date · Text: provider, model» line follow the toolbar's language. */
function Localized({ state }: { state: ExplainState }) {
  const { t, locale } = useT();
  if (state.kind !== 'text') return <ExplainNote state={state} />;
  const [provider = '', model = ''] = state.meta?.split('|') ?? [];
  return (
    <ExplainNote
      state={{
        ...state,
        text:
          state.text === EN
            ? explainText(locale)
            : state.text === EN_MOVE
              ? explainMove(locale)
              : state.text,
        meta: t('checkin.ai.meta', {
          provider,
          model,
          date: new Intl.DateTimeFormat(locale, {
            day: 'numeric',
            month: 'short',
          }).format(new Date(`${CHECKIN_TODAY}T12:00:00`)),
        }),
      }}
    />
  );
}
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
  args: { state: text({ meta: 'OpenAI|gpt-4.1-mini' }) },
};
/** The setting is off: one tap asks. */
export const Ask: Story = {
  args: {
    state: {
      kind: 'ask',
      withProfile: true,
      withWeight: true,
      withActivity: false,
      onAsk: noop,
    },
  },
};
export const AskDark: Story = { ...Ask, globals: dark };
export const AskRussian: Story = { ...Ask, globals: ru };
/** «Use my profile» is off in the report settings: no weight is sent. */
export const AskNoWeight: Story = {
  args: {
    state: {
      kind: 'ask',
      withProfile: false,
      withWeight: false,
      withActivity: false,
      onAsk: noop,
    },
  },
};
/** The profile goes, but the week has no weight change to send (OCT-1408). */
export const AskProfile: Story = {
  args: {
    state: {
      kind: 'ask',
      withProfile: true,
      withWeight: false,
      withActivity: false,
      onAsk: noop,
    },
  },
};
export const AskProfileDark: Story = { ...AskProfile, globals: dark };
export const AskProfileRussian: Story = { ...AskProfile, globals: ru };
/** Active calories are allowed: the line names them (OCT-1341). */
export const AskActivity: Story = {
  args: {
    state: {
      kind: 'ask',
      withProfile: true,
      withWeight: true,
      withActivity: true,
      onAsk: noop,
    },
  },
};
export const AskActivityDark: Story = { ...AskActivity, globals: dark };
export const AskActivityRussian: Story = { ...AskActivity, globals: ru };
export const AskNoWeightActivity: Story = {
  args: {
    state: {
      kind: 'ask',
      withProfile: false,
      withWeight: false,
      withActivity: true,
      onAsk: noop,
    },
  },
};
export const AskNoWeightActivityRussian: Story = {
  ...AskNoWeightActivity,
  globals: ru,
};
/** Writing: four skeleton lines about the text's height. */
export const Waiting: Story = { args: { state: { kind: 'wait' } } };
export const WaitingDark: Story = { ...Waiting, globals: dark };
export const Error: Story = {
  args: { state: { kind: 'error', onRetry: noop } },
};
export const ErrorDark: Story = { ...Error, globals: dark };
export const ErrorRussian: Story = { ...Error, globals: ru };
/** The AI provider's limit is reached: the reason, Try again stays (OCT-1299). */
export const ErrorQuota: Story = {
  args: { state: { kind: 'error', quota: true, onRetry: noop } },
};
export const ErrorQuotaDark: Story = { ...ErrorQuota, globals: dark };
export const ErrorQuotaRussian320: Story = {
  ...ErrorQuota,
  globals: { ...ru, ...phone320 },
  decorators: [(Story) => <div style={{ maxWidth: 320 }}>{Story()}</div>],
};
export const ErrorQuotaRussian320Dark: Story = {
  ...ErrorQuotaRussian320,
  globals: { ...ru, ...phone320, ...dark },
};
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
/** 320 px, Russian, text at 150 %: «Данные недели изменились» keeps whole words, «Обновить» wraps. */
export const StaleRussian320LargeText: Story = {
  ...Stale,
  beforeEach: () => {
    document.documentElement.style.fontSize = '150%';
    return () => document.documentElement.style.removeProperty('font-size');
  },
  globals: { ...ru, ...phone320 },
  decorators: [(Story) => <div style={{ maxWidth: 320 }}>{Story()}</div>],
};
export const StaleRussian320LargeTextDark: Story = {
  ...StaleRussian320LargeText,
  globals: { ...ru, ...phone320, ...dark },
};

const at320: Story['decorators'] = [
  (Story) => <div style={{ maxWidth: 320 }}>{Story()}</div>,
];
/** The AI got the activity: its step is a paragraph of its own (OCT-1378). */
export const Move: Story = { args: { state: text({ text: EN_MOVE }) } };
export const MoveDark: Story = { ...Move, globals: dark };
export const MoveRussian: Story = { ...Move, globals: ru };
/** 320 px: `move` of 200 characters with a 40-character word. */
export const MoveLong320: Story = {
  args: { state: text({ text: { ...EXPLAIN_LONG, move: EXPLAIN_MOVE_LONG } }) },
  globals: { ...ru, ...phone320 },
  decorators: at320,
};
export const MoveLong320Dark: Story = {
  ...MoveLong320,
  globals: { ...ru, ...phone320, ...dark },
};
/** Written without the activity that may go now: one tap adds it. */
export const AddActivity: Story = {
  args: { state: text({ activity: 'add', onAddActivity: noop }) },
};
export const AddActivityDark: Story = { ...AddActivity, globals: dark };
export const AddActivityRussian: Story = { ...AddActivity, globals: ru };
export const AddActivity320: Story = {
  ...AddActivity,
  globals: phone320,
  decorators: at320,
};
export const AddActivity320RussianDark: Story = {
  ...AddActivity320,
  globals: { ...ru, ...phone320, ...dark },
};
/** Allowed, but offline or out of updates. */
export const NextActivity: Story = {
  args: { state: text({ activity: 'next' }) },
};
export const NextActivity320RussianDark: Story = {
  ...NextActivity,
  globals: { ...ru, ...phone320, ...dark },
  decorators: at320,
};
/** The week changed and activity was never asked about: both lines. */
export const StaleAddActivity: Story = {
  args: {
    state: text({ stale: 'refresh', activity: 'add', onAddActivity: noop }),
  },
};
export const StaleAddActivity320Russian: Story = {
  ...StaleAddActivity,
  globals: { ...ru, ...phone320 },
  decorators: at320,
};
export const StaleNextActivity: Story = {
  args: { state: text({ stale: 'limit', activity: 'next' }) },
};
/** 320 px, text at 150 %: the button wraps under the line. */
export const AddActivity320LargeTextRussian: Story = {
  ...StaleRussian320LargeText,
  args: AddActivity.args,
};
/** 320 px, text at 200 %: every line of the wrapped button starts at the text's edge (OCT-1381). */
export const AddActivity320LargestText: Story = {
  ...AddActivity320,
  decorators: [largestText, ...at320],
  play: async ({ canvasElement, canvas }) => {
    const button = await canvas.findByRole('button');
    const range = document.createRange();
    range.selectNodeContents(button);
    const lefts = [...range.getClientRects()].map((r) => Math.round(r.left));
    // «Include activity» still fits one line; the Russian label takes two.
    if (button.textContent === 'Учитывать активность')
      await expect(lefts.length).toBeGreaterThan(1);
    const text = canvasElement.querySelector('.ain__meta')!;
    const edge = Math.round(text.getBoundingClientRect().left);
    await expect(new Set(lefts)).toEqual(new Set([edge]));
    await expect(pastWindow(canvasElement, '.ain *')).toEqual([]);
  },
};
export const AddActivity320LargestTextDark: Story = {
  ...AddActivity320LargestText,
  globals: { ...phone320, ...dark },
};
export const AddActivity320LargestTextRussian: Story = {
  ...AddActivity320LargestText,
  globals: { ...ru, ...phone320 },
};
export const AddActivity320LargestTextRussianDark: Story = {
  ...AddActivity320LargestText,
  globals: { ...ru, ...phone320, ...dark },
};
