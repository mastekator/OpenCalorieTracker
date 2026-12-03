import type { ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { useT } from '../../i18n';
import { NavBar } from '../../ui/NavBar/NavBar';
import { draftOf, EMPTY, NO_NORM, OCTOBER, THIS_WEEK, WEEK } from './fixtures';
import { ReportDraftView } from './ReportScreen';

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
