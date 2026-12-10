import type { ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { useT } from '../../i18n';
import { NavBar } from '../../ui/NavBar/NavBar';
import {
  BY_WEIGHT,
  draftOf,
  EMPTY,
  lose,
  NO_NORM,
  OCTOBER,
  REVIEW_V2,
  THIS_WEEK,
  WEEK,
  weightMonth,
} from './fixtures';
import { AiReportCard, ReportBar } from './AiReportCard';
import { Button } from '../../ui/Button/Button';
import { ReportDraftView, ReportSavedView } from './ReportScreen';
import { ShareButton } from './ShareSheet';
import { WeightWhyCard } from './WeightWhyCard';
import { WeightPeriodCard } from './WeightPeriodCard';

function InScreen({ children }: { children: ReactNode }) {
  const { t } = useT();
  return (
    <div className="screen screen--wide">
      <NavBar
        title={t('report.title')}
        back={{ href: '#', label: t('nav.week') }}
      />
      <main className="screen__body">{children}</main>
    </div>
  );
}

const meta = {
  title: 'Report/ReportDraft',
  component: ReportDraftView,
  decorators: [(Story) => <InScreen>{Story()}</InScreen>],
  parameters: { layout: 'fullscreen' },
  args: {
    from: '2026-11-02',
    to: '2026-11-08',
    today: '2026-11-16',
    data: WEEK,
    units: 'metric',
    onPeriod: fn(),
    onOpenDay: fn(),
    onSetNorm: fn(),
  },
} satisfies Meta<typeof ReportDraftView>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** 1.2: last week. */
export const Week: Story = {};
export const WeekDark: Story = { globals: dark };
export const WeekRussian: Story = { globals: { locale: 'ru' } };
/** 1.4 layout: a month. */
export const Month: Story = {
  args: { from: '2026-10-01', to: '2026-10-31', data: OCTOBER },
};
export const MonthDark: Story = { ...Month, globals: dark };
export const MonthDesktop: Story = { ...Month, globals: desktop };
export const MonthDesktopDark: Story = {
  ...Month,
  globals: { ...desktop, ...dark },
};
/** 1.3: a custom period. */
export const Custom: Story = {
  args: {
    from: '2026-10-20',
    to: '2026-10-31',
    data: draftOf(
      '2026-10-20',
      OCTOBER.days.slice(19).map((d) => (d.meals ? d.kcal : null)),
    ),
  },
};
export const CustomDark: Story = { ...Custom, globals: dark };
/** 1.5: this week so far. */
export const ThisWeek: Story = {
  args: {
    from: '2026-11-16',
    to: '2026-11-18',
    today: '2026-11-18',
    data: THIS_WEEK,
  },
};
export const ThisWeekDark: Story = { ...ThisWeek, globals: dark };
/** The local copy is loading. */
export const Loading: Story = { args: { data: undefined } };
export const LoadingDark: Story = { ...Loading, globals: dark };
/** 2.7: no norm: the invite, a calendar in two states, no comparisons. */
export const NoNorm: Story = { args: { data: NO_NORM } };
export const NoNormDark: Story = { ...NoNorm, globals: dark };
/** A period with no entries: only «No data» and the disclaimer. */
export const Empty: Story = { args: { data: EMPTY } };
export const EmptyDark: Story = { ...Empty, globals: dark };

/** 1.2 with the AI card and the bottom panel. */
export const WithAi: Story = {
  args: {
    ai: <AiReportCard state={{ kind: 'idle' }} />,
    bar: (
      <ReportBar>
        <Button>Create report</Button>
      </ReportBar>
    ),
  },
};
export const WithAiDark: Story = { ...WithAi, globals: dark };
export const WithAiDesktop: Story = { ...WithAi, globals: desktop };
export const WithAiDesktopDark: Story = {
  ...WithAi,
  globals: { ...desktop, ...dark },
};
/** Desktop: the panel and its reason in the head (OCT-765). */
export const WithAiDesktopOffline: Story = {
  ...WithAiDesktop,
  args: {
    ...WithAi.args,
    bar: (
      <ReportBar reason="Can’t create a review offline">
        <Button disabled>Create report</Button>
      </ReportBar>
    ),
  },
};

/** October, slower than the plan, with a jump (2.8). */
const OCT_WEIGHT = weightMonth(-0.2, lose(0.4), true);
const WEIGHT_TEXT =
  'By trend you lost 0.7 kg, half the plan: the diary misses about 160 kcal a day.';

const SAVED = {
  id: 7,
  from: '2026-10-01',
  to: '2026-10-31',
  createdAt: Date.parse('2026-11-01T09:00:00Z'),
  updatedAt: Date.parse('2026-11-01T09:00:00Z'),
  useProfile: true,
  status: 'ready' as const,
  error: null,
  data: OCT_WEIGHT.data,
  text: {
    happened: [
      'You ate 2 181 kcal a day on average.',
      'Saturdays were above the target.',
      'Oatmeal came up 18 times.',
    ],
    weight: WEIGHT_TEXT,
    toTry: ['Plan Saturday dinner ahead.', 'Add vegetables to the pasta.'],
  },
  provider: 'Ollama',
  model: 'llama3.1',
  stale: false,
};

/** 2.1: a saved report with the weight card under calories (2.8); 2.6: the diary changed since. */
export const Saved: StoryObj<typeof ReportSavedView> = {
  render: (args) => <ReportSavedView {...args} />,
  args: {
    units: 'metric',
    report: SAVED,
    weight: (
      <WeightPeriodCard
        data={OCT_WEIGHT.data}
        weighings={OCT_WEIGHT.weighings}
        units="metric"
        text={WEIGHT_TEXT}
        onOpenWeight={fn()}
        onSetGoal={fn()}
      />
    ),
    today: '2026-11-16',
    card: {
      kind: 'done',
      text: SAVED.text,
      lowIntake: false,
      by: 'Text: Ollama, llama3.1 · 1 Nov',
      onRegenerate: fn(),
    },
    bar: (
      <ReportBar>
        <ShareButton
          data={OCT_WEIGHT.data}
          review={SAVED.text}
          title="October 2026"
          units="metric"
          mode="month"
        />
      </ReportBar>
    ),
    onRegenerate: fn(),
    onOpenDay: fn(),
    onSetNorm: fn(),
  },
};
export const SavedDark: StoryObj<typeof ReportSavedView> = {
  ...Saved,
  globals: dark,
};
export const SavedDesktop: StoryObj<typeof ReportSavedView> = {
  ...Saved,
  globals: desktop,
};
export const SavedRussian: StoryObj<typeof ReportSavedView> = {
  ...Saved,
  globals: { locale: 'ru' },
};
export const SavedDesktopDark: StoryObj<typeof ReportSavedView> = {
  ...Saved,
  globals: { ...desktop, ...dark },
};
/** Without the profile: no weight card. */
export const SavedNoProfile: StoryObj<typeof ReportSavedView> = {
  ...Saved,
  args: {
    ...Saved.args,
    report: { ...SAVED, useProfile: false },
    weight: undefined,
  },
};
export const SavedStale: StoryObj<typeof ReportSavedView> = {
  ...Saved,
  args: { ...Saved.args, report: { ...SAVED, stale: true } },
};
export const SavedStaleDark: StoryObj<typeof ReportSavedView> = {
  ...SavedStale,
  globals: dark,
};
/** 1.4 after «Create report»: being written, «Cancel» at the bottom. */
export const SavedPending: StoryObj<typeof ReportSavedView> = {
  ...Saved,
  args: {
    ...Saved.args,
    report: { ...SAVED, status: 'pending', text: null },
    card: { kind: 'busy' },
    bar: (
      <ReportBar>
        <Button variant="plain">Cancel</Button>
      </ReportBar>
    ),
  },
};
export const SavedPendingDark: StoryObj<typeof ReportSavedView> = {
  ...SavedPending,
  globals: dark,
};

/** OCT-925: a v2 report with the AI's text. */
export const SavedV2: StoryObj<typeof ReportSavedView> = {
  ...Saved,
  args: {
    ...Saved.args,
    report: { ...SAVED, data: BY_WEIGHT.slower, text: REVIEW_V2 },
    card: {
      kind: 'done',
      text: null,
      lowIntake: false,
      by: 'Text: Ollama, llama3.1 · 1 Nov',
      onRegenerate: fn(),
    },
    why: (
      <WeightWhyCard
        saved
        data={BY_WEIGHT.slower}
        text={REVIEW_V2}
        units="metric"
        onEnableWeight={fn()}
        onOpenWeight={fn()}
        onSetGoal={fn()}
      />
    ),
    weight: undefined,
  },
};
export const SavedV2Dark: StoryObj<typeof ReportSavedView> = {
  ...SavedV2,
  globals: dark,
};
export const SavedV2Russian: StoryObj<typeof ReportSavedView> = {
  ...SavedV2,
  globals: { locale: 'ru' },
};
export const SavedV2Desktop: StoryObj<typeof ReportSavedView> = {
  ...SavedV2,
  globals: desktop,
};
