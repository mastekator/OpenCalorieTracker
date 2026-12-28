import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, within } from 'storybook/test';
import { actualExpenditure, addDays, suggestNorm } from '@oct/shared';
import {
  brokenNumbers,
  largestText,
  largeText,
  pastBox,
} from '../../../.storybook/largeText';
import { useT } from '../../i18n';
import { ExplainNote, type ExplainState } from './CheckinExplain';
import { CheckinView } from './CheckinScreen';
import {
  CHECKIN_ENERGY,
  CHECKIN_NORM,
  CHECKIN_PROFILE,
  CHECKIN_SETTINGS,
  CHECKIN_TODAY,
  checkinAfterGap,
  checkinDays,
  checkinEnergy,
  checkinOf,
  checkinWaits,
  checkinWeighings,
  EXPLAIN_LONG,
  explainMove,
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
    activityLevel: CHECKIN_PROFILE.activity,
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
/** The target stays for now, one story per reason (OCT-1443). */
export const WaitSpikeUp: Story = { args: { c: checkinWaits('spike_up') } };
export const WaitSpikeUpDark: Story = { ...WaitSpikeUp, globals: dark };
export const WaitSpikeUpRussian: Story = { ...WaitSpikeUp, globals: ru };
export const WaitSpikeDown: Story = { args: { c: checkinWaits('spike_down') } };
export const WaitSpikeDownRussian: Story = { ...WaitSpikeDown, globals: ru };
export const WaitNotTried: Story = { args: { c: checkinWaits('not_tried') } };
export const WaitNotTriedRussian: Story = { ...WaitNotTried, globals: ru };
export const WaitNotTriedRussianDark: Story = {
  ...WaitNotTried,
  globals: { ...dark, ...ru },
};
export const WaitNotRepeated: Story = {
  args: { c: checkinWaits('not_repeated') },
};
export const WaitNotRepeatedRussian: Story = {
  ...WaitNotRepeated,
  globals: ru,
};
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
const threeAt75 = checkinWeighings(3).map((w) => ({ ...w, weightKg: 75 }));
/** Three weigh-ins, no pace yet: the trend is 75 kg, not the 80 kg goal (OCT-1417). */
export const GoalReachedNoPace: Story = {
  args: {
    c: checkinOf({ weighings: threeAt75 }),
    maintenance: { kcal: 2700, burn: false },
  },
};
export const GoalReachedNoPaceDark: Story = {
  ...GoalReachedNoPace,
  globals: dark,
};
export const GoalReachedNoPaceRussian: Story = {
  ...GoalReachedNoPace,
  globals: ru,
};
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
  },
};
export const NotEnoughDataDark: Story = { ...NotEnoughData, globals: dark };
export const NotEnoughDataRussian: Story = {
  ...NotEnoughData,
  globals: ru,
};
/** One weigh-in in the week after a long gap: no change to show, 320 px (OCT-1408). */
export const WeightFew: Story = {
  args: {
    c: checkinOf({ weighings: checkinAfterGap('2026-11-22') }),
  },
  decorators: [(Story) => <div style={{ maxWidth: 320 }}>{Story()}</div>],
};
export const WeightFewDark: Story = { ...WeightFew, globals: dark };
export const WeightFewRussian: Story = { ...WeightFew, globals: ru };
export const WeightFewRussianDark: Story = {
  ...WeightFew,
  globals: { ...dark, ...ru },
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

/** OCT-1340: «Activity» after «Week»; slower than the plan, so every level that may have a step shows it. */
const active = (
  energy: Parameters<typeof checkinEnergy>[0] | keyof typeof CHECKIN_ENERGY,
  o: Parameters<typeof checkinOf>[0] = {},
) => ({
  c: checkinOf({
    energy:
      typeof energy === 'string'
        ? CHECKIN_ENERGY[energy]
        : checkinEnergy(energy, 23456),
    ...o,
  }),
});
/** Less than usual: the quietest day in the step. */
export const ActivityDropped: Story = { args: active('dropped') };
export const ActivityDroppedDark: Story = { ...ActivityDropped, globals: dark };
export const ActivityDroppedRussian: Story = {
  ...ActivityDropped,
  globals: ru,
};
export const ActivityDroppedRussianDark: Story = {
  ...ActivityDropped,
  globals: { ...ru, ...dark },
};
/** Less than the target assumes: the link to the level in the profile. */
export const ActivityProfileLow: Story = { args: active('profile_low') };
export const ActivityProfileLowDark: Story = {
  ...ActivityProfileLow,
  globals: dark,
};
export const ActivityProfileLowRussian: Story = {
  ...ActivityProfileLow,
  globals: ru,
};
export const ActivityProfileLowRussianDark: Story = {
  ...ActivityProfileLow,
  globals: { ...ru, ...dark },
};
/** As usual while the weight is behind the plan: a step without a day. */
export const ActivityUsual: Story = { args: active('usual') };
export const ActivityUsualDark: Story = { ...ActivityUsual, globals: dark };
export const ActivityUsualRussian: Story = { ...ActivityUsual, globals: ru };
export const ActivityUsualRussianDark: Story = {
  ...ActivityUsual,
  globals: { ...ru, ...dark },
};
/** More than usual: no step. */
export const ActivityAbove: Story = { args: active('above') };
export const ActivityAboveDark: Story = { ...ActivityAbove, globals: dark };
export const ActivityAboveRussian: Story = { ...ActivityAbove, globals: ru };
export const ActivityAboveRussianDark: Story = {
  ...ActivityAbove,
  globals: { ...ru, ...dark },
};
/** The watch was probably off: no conclusion, no step. */
export const ActivityGap: Story = { args: active('gap') };
export const ActivityGapDark: Story = { ...ActivityGap, globals: dark };
export const ActivityGapRussian: Story = { ...ActivityGap, globals: ru };
export const ActivityGapRussianDark: Story = {
  ...ActivityGap,
  globals: { ...ru, ...dark },
};
/** Under 4 days: no average. */
export const ActivityFew: Story = { args: active('few') };
export const ActivityFewDark: Story = { ...ActivityFew, globals: dark };
export const ActivityFewRussian: Story = { ...ActivityFew, globals: ru };
export const ActivityFewRussianDark: Story = {
  ...ActivityFew,
  globals: { ...ru, ...dark },
};
/** No usual level yet. */
export const ActivityNoBaseline: Story = { args: active('no_baseline') };
export const ActivityNoBaselineDark: Story = {
  ...ActivityNoBaseline,
  globals: dark,
};
export const ActivityNoBaselineRussian: Story = {
  ...ActivityNoBaseline,
  globals: ru,
};
export const ActivityNoBaselineRussianDark: Story = {
  ...ActivityNoBaseline,
  globals: { ...ru, ...dark },
};
/** Goal «gain», above usual, behind the plan: the step is about food. */
export const ActivityGain: Story = {
  args: active('above', {
    profile: { ...CHECKIN_PROFILE, goal: 'gain', targetWeightKg: 100 },
  }),
};
export const ActivityGainDark: Story = { ...ActivityGain, globals: dark };
export const ActivityGainRussian: Story = { ...ActivityGain, globals: ru };
export const ActivityGainRussianDark: Story = {
  ...ActivityGain,
  globals: { ...ru, ...dark },
};

const openActivity: Story['play'] = async ({ canvasElement }) => {
  fireEvent.click(
    await within(canvasElement).findByRole('button', {
      name: /^(Activity|Активность)/,
    }),
  );
};
/** «How it works» with the movement in the target. */
export const ActivityHow: Story = { ...ActivityProfileLow, play: openActivity };
export const ActivityHowDark: Story = { ...ActivityHow, globals: dark };
export const ActivityHowRussian: Story = { ...ActivityHow, globals: ru };
/** «How it works» before there is a usual level. */
export const ActivityHowNoBaseline: Story = {
  ...ActivityNoBaseline,
  play: openActivity,
};
export const ActivityHowNoBaselineRussianDark: Story = {
  ...ActivityHowNoBaseline,
  globals: { ...ru, ...dark },
};

/** The explanation words the step itself: the row has none; «Check the level» stays (OCT-1378). */
export const ActivityMove: Story = {
  args: { ...active('profile_low'), stepTold: true },
  render: (args, { globals }) => (
    <CheckinView
      {...args}
      explain={
        <Note
          state={{
            kind: 'text',
            text: explainMove(globals.locale),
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
export const ActivityMoveDark: Story = { ...ActivityMove, globals: dark };
export const ActivityMove320Russian: Story = {
  ...ActivityMove,
  globals: { ...ru, viewport: { value: 'phone320' } },
  decorators: [(Story) => <div style={{ maxWidth: 320 }}>{Story()}</div>],
};

const narrow: Story['decorators'] = [
  (Story) => <div style={{ maxWidth: 320 }}>{Story()}</div>,
];
/** 320 px: five-digit kcal, the longest explanation and a 40-character word. */
export const ActivityExtreme320: Story = {
  args: {
    ...active([12345, 12345, 10240, 12345, null, 12345, 12345], {
      days: checkinDays(12345),
    }),
    explain: Explained320.args!.explain,
  },
  decorators: narrow,
};
export const ActivityExtreme320Russian: Story = {
  ...ActivityExtreme320,
  globals: ru,
};
export const ActivityExtreme320RussianDark: Story = {
  ...ActivityExtreme320,
  globals: { ...ru, ...dark },
};
export const ActivityProfileLow320Russian: Story = {
  ...ActivityProfileLow,
  globals: ru,
  decorators: narrow,
};
export const ActivityHow320Russian: Story = {
  ...ActivityExtreme320Russian,
  play: openActivity,
};

/** Large text at 320 px: nothing in the sheet is cut, a number that does not fit goes under its label. */
const sheetFits =
  (open: Story['play']): Story['play'] =>
  async (context) => {
    await open!(context);
    const sheet = await within(document.body).findByRole('dialog');
    await expect(pastBox(sheet, '.burn-how')).toEqual([]);
    await expect(
      brokenNumbers(sheet.querySelector('.burn-how__calc')!),
    ).toEqual([]);
  };
const phone320 = { viewport: { value: 'phone320' } };
export const ActivityHow320LargeTextRussian: Story = {
  ...ActivityExtreme320,
  decorators: [largeText],
  globals: { ...ru, ...phone320 },
  play: sheetFits(openActivity),
};
export const ActivityHow320LargestTextRussian: Story = {
  ...ActivityProfileLow,
  decorators: [largestText],
  globals: { ...ru, ...phone320 },
  play: sheetFits(openActivity),
};
export const ActivityHow320LargestTextRussianDark: Story = {
  ...ActivityHow320LargestTextRussian,
  globals: { ...ru, ...dark, ...phone320 },
};
/** The longest reason at 320 px and the largest text: nothing is cut. */
export const Wait320LargestTextRussian: Story = {
  args: { c: checkinWaits('not_tried', 12345), normKcal: 11111 },
  decorators: [largestText],
  globals: { ...ru, ...phone320 },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText(/За 3 недели|over 3 weeks/);
    await expect(pastBox(canvasElement, '.offer')).toEqual([]);
  },
};
export const Wait320LargestText: Story = {
  ...Wait320LargestTextRussian,
  globals: phone320,
};
/** The same sheet of the expenditure row (`BurnCard`). */
export const BurnHow320LargestTextRussian: Story = {
  decorators: [largestText],
  globals: { ...ru, ...phone320 },
  play: sheetFits(async ({ canvasElement }) => {
    fireEvent.click(
      await within(canvasElement).findByRole('button', {
        name: /^(Actual expenditure|Фактический расход)/,
      }),
    );
  }),
};
/** The same sheet of the pace row. */
export const PaceHow320LargestTextRussian: Story = {
  decorators: [largestText],
  globals: { ...ru, ...phone320 },
  play: sheetFits(async ({ canvasElement }) => {
    fireEvent.click(
      await within(canvasElement).findByRole('button', {
        name: /^(Pace to goal|Темп к цели)/,
      }),
    );
  }),
};
