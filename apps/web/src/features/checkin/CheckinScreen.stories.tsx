import type { Meta, StoryObj } from '@storybook/react-vite';
import { fireEvent, within } from 'storybook/test';
import { actualExpenditure, addDays, suggestNorm } from '@oct/shared';
import { useT } from '../../i18n';
import { ExplainNote, type ExplainState } from './CheckinExplain';
import { CheckinView } from './CheckinScreen';
import {
  CHECKIN_NORM,
  CHECKIN_PROFILE,
  CHECKIN_SETTINGS,
  CHECKIN_TODAY,
  checkinDays,
  checkinOf,
  checkinWeighings,
  EXPLAIN_LONG,
  explainText,
} from './checkinFixtures';

/** The «date · Text: provider, model» line from the app's dictionary, in the toolbar's language. */
function Note({
  state,
  provider,
  model,
}: {
  state: Omit<Extract<ExplainState, { kind: 'text' }>, 'meta'>;
  provider: string;
  model: string;
}) {
  const { t, locale } = useT();
  const date = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${CHECKIN_TODAY}T12:00:00`));
  return (
    <ExplainNote
      state={{
        ...state,
        meta: t('checkin.ai.meta', { provider, model, date }),
      }}
    />
  );
}

const meta = {
  title: 'Screens/Weight/Checkin',
  component: CheckinView,
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 'var(--content-max-width)' }}>{Story()}</div>
    ),
  ],
  args: {
    c: checkinOf(),
    today: CHECKIN_TODAY,
    weighings: checkinWeighings(60),
    normKcal: CHECKIN_NORM.kcal,
    adaptiveAt: null,
    snoozedUntil: null,
    units: 'metric',
    online: true,
    onApply: () => {},
    onKeep: () => {},
    maintenance: { kcal: 2390, burn: true },
    maintained: false,
    onMaintain: () => {},
    onContinue: () => {},
    onLogWeight: () => {},
    onSetGoal: () => {},
    onProfile: () => {},
    onReport: () => {},
  },
} satisfies Meta<typeof CheckinView>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const fitKcal = suggestNorm(
  actualExpenditure(checkinDays(2000), checkinWeighings(60), CHECKIN_TODAY),
  CHECKIN_PROFILE,
  null,
  CHECKIN_TODAY,
)!.kcal;
const snoozed = addDays(CHECKIN_TODAY, 7);

/** A target suggestion with Apply and Keep as is. */
export const Suggestion: Story = {};
export const SuggestionDark: Story = { globals: dark };
export const SuggestionRussian: Story = { globals: ru };
/** Offline: Apply is off, the data line under the dates. */
export const Offline: Story = { args: { online: false } };
export const OfflineDark: Story = { ...Offline, globals: dark };
export const Fits: Story = {
  args: {
    c: checkinOf({ norm: { ...CHECKIN_NORM, kcal: fitKcal } }),
    normKcal: fitKcal,
  },
};
export const FitsDark: Story = { ...Fits, globals: dark };
export const FitsRussian: Story = { ...Fits, globals: ru };
/** After «Keep as is»: until next Monday. */
export const Kept: Story = {
  args: {
    c: checkinOf({
      settings: { ...CHECKIN_SETTINGS, normSnoozedUntil: snoozed },
    }),
    snoozedUntil: snoozed,
  },
};
export const KeptDark: Story = { ...Kept, globals: dark };
/** After «Apply». */
export const Applied: Story = {
  args: {
    c: checkinOf({
      norm: { ...CHECKIN_NORM, kcal: 2150 },
      settings: { ...CHECKIN_SETTINGS, adaptiveAt: CHECKIN_TODAY },
    }),
    normKcal: 2150,
    adaptiveAt: CHECKIN_TODAY,
  },
};
export const AppliedDark: Story = { ...Applied, globals: dark };
export const AppliedRussian: Story = { ...Applied, globals: ru };
/** Goal reached: the maintenance target from expenditure, Switch and Continue as is stacked. */
export const GoalReached: Story = {
  args: {
    c: checkinOf({ profile: { ...CHECKIN_PROFILE, targetWeightKg: 88 } }),
  },
};
export const GoalReachedDark: Story = { ...GoalReached, globals: dark };
export const GoalReachedRussian: Story = { ...GoalReached, globals: ru };
/** No expenditure yet: the maintenance target from the formula (E-10). */
export const GoalReachedFormula: Story = {
  args: { ...GoalReached.args, maintenance: { kcal: 2700, burn: false } },
};
export const GoalReachedFormulaDark: Story = {
  ...GoalReachedFormula,
  globals: dark,
};
/** Offline: Switch is off with the existing hint, Continue as is works (E-12). */
export const GoalReachedOffline: Story = {
  args: { ...GoalReached.args, online: false },
};
export const GoalReachedOfflineDark: Story = {
  ...GoalReachedOffline,
  globals: dark,
};
/** A target typed by hand stays: no Switch, only «Continue as is» (AC-9.12). */
export const GoalReachedHandSet: Story = {
  args: { ...GoalReached.args, onMaintain: undefined },
};
export const GoalReachedHandSetDark: Story = {
  ...GoalReachedHandSet,
  globals: dark,
};
export const GoalReachedHandSetRussian: Story = {
  ...GoalReachedHandSet,
  globals: ru,
};
/** Hand-set target offline: no «Needs a network» under «Continue as is». */
export const GoalReachedHandSetOffline: Story = {
  args: { ...GoalReachedHandSet.args, online: false },
};
/** After the switch, for the rest of the week. */
export const Maintenance: Story = {
  args: {
    c: checkinOf({
      profile: { ...CHECKIN_PROFILE, goal: 'maintain', targetWeightKg: null },
    }),
    normKcal: 2390,
    maintained: true,
  },
};
export const MaintenanceDark: Story = { ...Maintenance, globals: dark };
export const MaintenanceRussian: Story = { ...Maintenance, globals: ru };
/** Not enough data: plain rows and what is still needed. */
export const NotEnoughData: Story = {
  args: {
    c: checkinOf({
      days: checkinDays(2000, 3),
      weighings: checkinWeighings(6, -0.05, 3),
    }),
    weighings: checkinWeighings(6, -0.05, 3),
  },
};
export const NotEnoughDataDark: Story = { ...NotEnoughData, globals: dark };
export const NotEnoughDataRussian: Story = {
  ...NotEnoughData,
  globals: ru,
};
/** The data looks unusual. */
export const Unusual: Story = {
  args: { c: checkinOf({ days: checkinDays(400) }) },
};
export const UnusualDark: Story = { ...Unusual, globals: dark };
/** No target, no goal, no weigh-ins this week: the action of each. */
export const NoTargetNoGoal: Story = {
  args: {
    c: checkinOf({
      norm: null,
      profile: { ...CHECKIN_PROFILE, goal: null, targetWeightKg: null },
      weighings: checkinWeighings(60).filter((w) => w.date < '2026-11-16'),
    }),
    normKcal: null,
  },
};
export const NoTargetNoGoalDark: Story = { ...NoTargetNoGoal, globals: dark };
export const NoTargetNoGoalRussian: Story = {
  ...NoTargetNoGoal,
  globals: ru,
};
/** 320 px, Russian, pounds: the longest lines, no horizontal scroll. */
export const Narrow: Story = {
  args: { units: 'us', online: false },
  globals: ru,
  decorators: [(Story) => <div style={{ maxWidth: 320 }}>{Story()}</div>],
};
/** 320 px, Russian, offline: goal reached with the longest button labels. */
export const NarrowGoalReached: Story = {
  ...Narrow,
  args: { ...GoalReachedFormula.args, units: 'us', online: false },
};
/** A row opens «How it works» in the user's numbers. */
export const HowItWorks: Story = {
  play: async ({ canvasElement }) => {
    const row = await within(canvasElement).findByRole('button', {
      name: /Pace to goal|Темп к цели/,
    });
    fireEvent.click(row);
  },
};
export const HowItWorksDark: Story = { ...HowItWorks, globals: dark };
/** OCT-1032: five-digit kcal and no weigh-ins this week at 320 px; «Log weight» wraps under the value. */
export const Extreme320: Story = {
  args: {
    c: checkinOf({
      days: checkinDays(12345),
      weighings: checkinWeighings(60).filter((w) => w.date < '2026-11-16'),
    }),
    weighings: checkinWeighings(60).filter((w) => w.date < '2026-11-16'),
    normKcal: 10000,
  },
  decorators: [(Story) => <div style={{ maxWidth: 320 }}>{Story()}</div>],
};
export const Extreme320Dark: Story = { ...Extreme320, globals: dark };
export const Extreme320Russian: Story = { ...Extreme320, globals: ru };
export const Extreme320RussianDark: Story = {
  ...Extreme320,
  globals: { ...dark, ...ru },
};

/** OCT-923: the explanation under the conclusion, above the report; the conclusion stays above the fold. */
export const Explained: Story = {
  render: (args, { globals }) => (
    <CheckinView
      {...args}
      explain={
        <Note
          state={{
            kind: 'text',
            text: explainText(globals.locale),
            stale: null,
            onRefresh: () => {},
          }}
          provider="Google Gemini"
          model="gemini-2.5-flash"
        />
      }
    />
  ),
};
export const ExplainedDark: Story = { ...Explained, globals: dark };
export const ExplainedRussian: Story = { ...Explained, globals: ru };
export const ExplainedDesktop: Story = {
  ...Explained,
  globals: { viewport: { value: 'desktop' } },
};
/** Writing the explanation: the rest of the screen works. */
export const Explaining: Story = {
  args: { explain: <ExplainNote state={{ kind: 'wait' }} /> },
};
export const ExplainingDark: Story = { ...Explaining, globals: dark };
/** 320 px, Russian: the longest dish name and word, data changed. */
export const Explained320: Story = {
  args: {
    explain: (
      <Note
        state={{
          kind: 'text',
          text: EXPLAIN_LONG,
          stale: 'refresh',
          onRefresh: () => {},
        }}
        provider="OpenAI"
        model="gpt-4.1-mini"
      />
    ),
  },
  globals: { ...ru, viewport: { value: 'phone320' } },
  decorators: [(Story) => <div style={{ maxWidth: 320 }}>{Story()}</div>],
};
export const Explained320Dark: Story = {
  ...Explained320,
  globals: { ...ru, ...dark, viewport: { value: 'phone320' } },
};
