import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { buildReport, calculateNorm, type ReportData } from '@oct/shared';
import { Redirect, useLocation, useSearch } from 'wouter';
import {
  useNorm,
  usePeriod,
  useProfile,
  useWeighings,
} from '../../data/DataContext';
import { useT } from '../../i18n';
import { Segment } from '../../ui/Segment/Segment';
import { Delayed } from '../../ui/Skeleton/Skeleton';
import { DayPager } from '../diary/DayPager';
import { useToday } from '../diary/useToday';
import { periodOf } from '../week/period';
import { NormInvite } from '../diary/NormInvite';
import { PeriodCalendar } from './PeriodCalendar';
import { RangePickerSheet } from './RangePickerSheet';
import { ReportNumbers } from './ReportNumbers';
import { SeriesList } from './SeriesList';
import { dateFormat, utc } from './format';
import {
  isReportPeriod,
  reportMode,
  reportPath,
  reportPeriod,
  type ReportMode,
} from './period';
import '../week/WeekCards.css';
import './ReportScreen.css';

type ViewProps = {
  from: string;
  to: string;
  today: string;
  /** The draft (ADR-0030 §1); undefined while the local copy loads. */
  data: ReportData | undefined;
  onPeriod: (from: string, to: string) => void;
  onOpenDay: (date: string) => void;
  onSetNorm: () => void;
};

/** Report before it is sent (OCT-153 1.2): period choice, calendar and series from the local copy. */
export function ReportDraftView({
  from,
  to,
  today,
  data,
  onPeriod,
  onOpenDay,
  onSetNorm,
}: ViewProps) {
  const { t, locale } = useT();
  const [picking, setPicking] = useState(false);
  const mode = reportMode(from, to, today);
  const go = (m: ReportMode, date: string) => {
    if (m === 'custom') return setPicking(true);
    const p = reportPeriod(m, date, today);
    onPeriod(p.from, p.to);
  };
  const range = dateFormat(locale, {
    day: 'numeric',
    month: 'short',
  }).formatRange(utc(from), utc(to));

  return (
    <div className="report">
      <div className="report__head">
        <Segment
          label={t('report.mode.label')}
          options={[
            { value: 'week', label: t('report.mode.week') },
            { value: 'month', label: t('report.mode.month') },
            { value: 'custom', label: t('report.mode.custom') },
          ]}
          value={mode}
          onChange={(m) => go(m, to)}
        />
        {mode === 'custom' ? (
          <button
            type="button"
            className="report__range"
            onClick={() => setPicking(true)}
          >
            <span className="report__range-title">
              {t('report.custom.title')}
              <ChevronDown aria-hidden="true" />
            </span>
            <span className="report__range-sub">{range}</span>
          </button>
        ) : (
          <DayPager
            mode={mode}
            date={from}
            today={today}
            onChange={(d) => go(mode, d)}
          />
        )}
        {data && (
          <p className="report__meta">
            {t('report.meta', {
              count: data.days.length,
              n: data.summary.daysWithMeals,
            })}
          </p>
        )}
      </div>
      {data ? (
        <div className="report__cols">
          <div className="report__col">
            {!data.norm && (
              <NormInvite onSet={onSetNorm} text={t('report.set_norm')} />
            )}
            <section className="wcard" aria-label={t('report.calendar.label')}>
              <PeriodCalendar
                days={data.days}
                end={mode === 'custom' ? to : periodOf(mode, from).to}
                norm={data.norm && data.norm.kcal}
                onOpenDay={onOpenDay}
              />
              <SeriesList {...data} />
            </section>
          </div>
          <ReportNumbers data={data} mode={mode} onOpenDay={onOpenDay} />
        </div>
      ) : (
        <Delayed>
          <p role="status" className="report__loading">
            {t('common.loading')}
          </p>
        </Delayed>
      )}
      <RangePickerSheet
        open={picking}
        from={from}
        to={to}
        today={today}
        onClose={() => setPicking(false)}
        onDone={(f, t2) => {
          setPicking(false);
          onPeriod(f, t2);
        }}
      />
    </div>
  );
}

/** `/report?from&to`: the draft, built on the device — offline and without AI (ADR-0030 §1, §5). */
export function ReportScreen() {
  const today = useToday();
  const params = new URLSearchParams(useSearch());
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  if (!isReportPeriod(from, to, today)) {
    const week = reportPeriod('week', today, today);
    return <Redirect to={reportPath(week.from, week.to)} replace />;
  }
  return <Draft from={from} to={to} today={today} />;
}

function Draft({
  from,
  to,
  today,
}: {
  from: string;
  to: string;
  today: string;
}) {
  const [, navigate] = useLocation();
  const meals = usePeriod(from, to);
  const weighings = useWeighings();
  const profile = useProfile();
  const norm = useNorm(today);
  const data = useMemo(() => {
    if (!meals || !weighings || !profile || norm === undefined)
      return undefined;
    const p = profile.profile;
    const calc = calculateNorm(p, today);
    // The same input as the server's snapshot (reports/routes.ts reportInput).
    return buildReport({
      from,
      to,
      today,
      meals,
      weighings,
      norm: norm && {
        kcal: norm.kcal,
        proteinG: norm.proteinG,
        fatG: norm.fatG,
        carbsG: norm.carbsG,
      },
      plan: p.goal
        ? {
            goal: p.goal,
            kgPerWeek: calc.status === 'ok' ? (calc.pace?.kgPerWeek ?? 0) : 0,
          }
        : null,
      // shortcut: the local profile has no updated_at, so the draft never marks «norm changed»; the saved report does (OCT-743).
      profileUpdatedAt: null,
    });
  }, [from, to, today, meals, weighings, profile, norm]);
  return (
    <ReportDraftView
      from={from}
      to={to}
      today={today}
      data={data}
      onPeriod={(f, t) => navigate(reportPath(f, t), { replace: true })}
      onOpenDay={(date) => navigate(`/diary/${date}`)}
      onSetNorm={() => navigate('/profile')}
    />
  );
}
