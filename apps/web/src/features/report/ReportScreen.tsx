import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ChevronDown, RefreshCw } from 'lucide-react';
import {
  buildReport,
  calculateNorm,
  REPORT_MIN_DAYS,
  type ReportData,
  type ReportMeal,
  type ReportResponse,
} from '@oct/shared';
import { Redirect, useLocation, useSearch } from 'wouter';
import { ApiError, type ClientErrorCode } from '../../api/client';
import { createReport, getReport, regenerateReport } from '../../api/reports';
import { cacheReport, cachedReport, removeReport } from '../../data/reports';
import {
  useAiStatus,
  useDb,
  useNorm,
  usePeriod,
  useProfile,
  useSettings,
  useWeighings,
} from '../../data/DataContext';
import { useSession } from '../../app/SessionContext';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { Segment } from '../../ui/Segment/Segment';
import { Delayed } from '../../ui/Skeleton/Skeleton';
import { useDesktop } from '../../styles/breakpoints';
import { DayPager } from '../diary/DayPager';
import { useToday } from '../diary/useToday';
import { periodOf } from '../week/period';
import { NormInvite } from '../diary/NormInvite';
import { AiReportCard, ReportBar, type AiCardState } from './AiReportCard';
import { PeriodCalendar } from './PeriodCalendar';
import { RangePickerSheet } from './RangePickerSheet';
import { ReportNumbers } from './ReportNumbers';
import { SeriesList } from './SeriesList';
import { ShareBar } from './ShareBar';
import { WeightPeriodCard } from './WeightPeriodCard';
import { capital, dateFormat, utc } from './format';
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
  /** The AI card and the bottom panel (OCT-743). */
  ai?: ReactNode;
  bar?: ReactNode;
  /** The weight card (OCT-749); absent without the profile. */
  weight?: ReactNode;
  /** Local entries of the period: the dish sheet's days (OCT-750). */
  meals?: readonly ReportMeal[];
};

type BodyProps = {
  data: ReportData;
  mode: ReportMode;
  /** The calendar's last cell: the end of the week or month, or `to` of a custom period. */
  end: string;
  ai?: ReactNode;
  weight?: ReactNode;
  meals?: readonly ReportMeal[];
  onOpenDay: (date: string) => void;
  onSetNorm: () => void;
};

/** Calendar, series, the AI card and the numbers: the same in the draft and the saved report. */
function ReportBody({
  data,
  mode,
  end,
  ai,
  weight,
  meals,
  onOpenDay,
  onSetNorm,
}: BodyProps) {
  const { t } = useT();
  const desktop = useDesktop();
  const numbers = (part: 'all' | 'main' | 'side') => (
    <ReportNumbers
      data={data}
      mode={mode}
      onOpenDay={onOpenDay}
      weight={weight}
      meals={meals}
      part={part}
    />
  );
  return (
    <div className="report__cols">
      <div className="report__col">
        {!data.norm && (
          <NormInvite onSet={onSetNorm} text={t('report.set_norm')} />
        )}
        <section className="wcard" aria-label={t('report.calendar.label')}>
          <PeriodCalendar
            days={data.days}
            end={end}
            norm={data.norm && data.norm.kcal}
            onOpenDay={onOpenDay}
          />
          <SeriesList {...data} />
        </section>
        {ai}
        {desktop && numbers('side')}
      </div>
      {numbers(desktop ? 'main' : 'all')}
    </div>
  );
}

/** Report before it is sent (OCT-153 1.2): period choice, calendar and series from the local copy. */
export function ReportDraftView({
  from,
  to,
  today,
  data,
  onPeriod,
  onOpenDay,
  onSetNorm,
  ai,
  bar,
  weight,
  meals,
}: ViewProps) {
  const { t, locale } = useT();
  const desktop = useDesktop();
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

  // Desktop: the actions sit in the head, on the phone they are pinned at the bottom (OCT-765).
  const top = desktop && !!data && bar;
  const head = (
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
  );
  return (
    <div className="report">
      {top ? (
        <div className="report__top">
          {head}
          {bar}
        </div>
      ) : (
        head
      )}
      {data ? (
        <>
          <ReportBody
            data={data}
            mode={mode}
            end={mode === 'custom' ? to : periodOf(mode, from).to}
            ai={ai}
            weight={weight}
            meals={meals}
            onOpenDay={onOpenDay}
            onSetNorm={onSetNorm}
          />
          {!top && bar}
        </>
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
  const { t, locale } = useT();
  const [, navigate] = useLocation();
  const online = useOnline();
  const { status } = useAiStatus();
  const [useProfileOn, setUseProfile] = useState(
    () => localStorage.getItem(USE_PROFILE_KEY) !== '0',
  );
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<ClientErrorCode | null>(null);
  const meals = usePeriod(from, to);
  const weighings = useWeighings();
  const profile = useProfile();
  const units = useUnits();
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
            targetKg: p.targetWeightKg,
          }
        : null,
      // shortcut: the local profile has no updated_at, so the draft never marks «norm changed»; the saved report does (OCT-743).
      profileUpdatedOn: null,
    });
  }, [from, to, today, meals, weighings, profile, norm]);

  const create = async () => {
    setSending(true);
    setError(null);
    try {
      const { id } = await createReport({
        from,
        to,
        today,
        useProfile: useProfileOn,
        locale,
      });
      navigate(`${REPORTS_PATH}/${id}`);
    } catch (err) {
      setError(codeOf(err));
      setSending(false);
    }
  };
  const unavailable =
    status?.recognition === 'not_configured' || error === 'ai_not_configured';
  const tooFew = !!data && data.summary.daysWithMeals < REPORT_MIN_DAYS;
  const ai: AiCardState = unavailable
    ? { kind: 'unavailable' }
    : error === 'too_many_attempts'
      ? { kind: 'error', busy: true }
      : {
          kind: 'idle',
          useProfile: useProfileOn,
          onUseProfile: (on) => {
            setUseProfile(on);
            localStorage.setItem(USE_PROFILE_KEY, on ? '1' : '0');
          },
        };
  const reason = tooFew
    ? t('errors.report_too_few_days')
    : !online
      ? t('report.offline')
      : error && error !== 'too_many_attempts'
        ? t(`errors.${error}`)
        : null;
  return (
    <ReportDraftView
      ai={<AiReportCard state={ai} />}
      meals={meals}
      weight={
        data &&
        useProfileOn && (
          <WeightPeriodCard
            data={data}
            weighings={weighings}
            units={units}
            onOpenWeight={() => navigate('/weight')}
            onSetGoal={() => navigate('/profile')}
          />
        )
      }
      bar={
        // No AI: nothing to create, the numbers can still be shared (1.6).
        unavailable ? (
          data && (
            <ReportBar>
              <ShareBar
                data={data}
                review={null}
                title={periodTitle(
                  from,
                  to,
                  reportMode(from, to, today),
                  locale,
                )}
                mode={reportMode(from, to, today)}
              />
            </ReportBar>
          )
        ) : (
          <ReportBar reason={reason}>
            <Button
              onClick={() => void create()}
              loading={sending}
              disabled={tooFew || !online || error === 'report_limit_reached'}
            >
              {t('report.create')}
            </Button>
          </ReportBar>
        )
      }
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

export const REPORTS_PATH = '/reports';

function useUnits() {
  const settings = useSettings();
  const { user } = useSession();
  return settings?.units ?? user?.units ?? 'metric';
}
const USE_PROFILE_KEY = 'oct.reportUseProfile';
/** How often an open report being written asks the server (ADR-0030 §3). */
export const POLL_MS = 2000;

const codeOf = (err: unknown): ClientErrorCode =>
  err instanceof ApiError ? err.code : 'internal';

/** «October 2026», or «20 Oct – 9 Nov 2026» for a week or a custom period. */
export function periodTitle(
  from: string,
  to: string,
  mode: ReportMode,
  locale: string,
) {
  if (mode === 'month')
    return `${capital(dateFormat(locale, { month: 'long' }).format(utc(from)))} ${from.slice(0, 4)}`;
  return dateFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).formatRange(utc(from), utc(to));
}

type SavedProps = {
  report: ReportResponse;
  weight?: ReactNode;
  meals?: readonly ReportMeal[];
  today: string;
  card: AiCardState;
  bar?: ReactNode;
  onRegenerate: () => void;
  regenerateDisabled?: boolean;
  onOpenDay: (date: string) => void;
  onSetNorm: () => void;
};

/** A saved report (OCT-153 2.1–2.6): the snapshot's numbers and the AI text. */
export function ReportSavedView({
  report,
  today,
  card,
  weight,
  meals,
  bar,
  onRegenerate,
  regenerateDisabled,
  onOpenDay,
  onSetNorm,
}: SavedProps) {
  const { t, locale } = useT();
  const desktop = useDesktop();
  const { from, to, data } = report;
  const mode = reportMode(from, to, today);
  const created = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
  }).format(report.createdAt);
  return (
    <div className="report">
      {report.stale && report.status !== 'pending' && (
        <Banner
          tone="notice"
          icon={<RefreshCw aria-hidden="true" />}
          title={t('report.stale')}
          actions={
            <Button
              variant="tonal"
              small
              onClick={onRegenerate}
              disabled={regenerateDisabled}
            >
              {t('report.ai.regenerate')}
            </Button>
          }
        />
      )}
      <div className={desktop && bar ? 'report__top' : undefined}>
        <div className="report__head report__head--saved">
          <p className="report__kicker">
            {t('report.created', { date: created })}
          </p>
          <h2 className="report__period">
            {periodTitle(from, to, mode, locale)}
          </h2>
          <p className="report__meta">
            {t('report.meta', {
              count: data.days.length,
              n: data.summary.daysWithMeals,
            })}
          </p>
        </div>
        {desktop && bar}
      </div>
      <ReportBody
        data={data}
        mode={mode}
        end={mode === 'custom' ? to : periodOf(mode, from).to}
        ai={<AiReportCard state={card} />}
        weight={weight}
        meals={meals}
        onOpenDay={onOpenDay}
        onSetNorm={onSetNorm}
      />
      {!desktop && bar}
    </div>
  );
}

/**
 * `/reports/:id`: polls while the text is being written, stops on leaving and once ready or failed.
 * Every answer is kept on this device; without a connection the kept copy opens (ADR-0030 §5).
 */
export function SavedReportScreen({ id }: { id: number }) {
  const { t, locale } = useT();
  const db = useDb();
  const today = useToday();
  const online = useOnline();
  const [, navigate] = useLocation();
  const weighings = useWeighings();
  const units = useUnits();
  const [report, setReport] = useState<ReportResponse>();
  const meals = usePeriod(report?.from ?? today, report?.to ?? today);
  const [loadError, setLoadError] = useState<ClientErrorCode | null>(null);
  const [error, setError] = useState<ClientErrorCode | null>(null);
  const [sending, setSending] = useState(false);
  // Bumped after «Create again» to start polling anew.
  const [round, setRound] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pending = false;
    const load = () =>
      getReport(id, ctrl.signal).then(
        (r) => {
          setReport(r);
          setLoadError(null);
          void cacheReport(db, r);
          pending = r.status === 'pending';
          if (pending) timer = setTimeout(load, POLL_MS);
        },
        (err: unknown) => {
          if (ctrl.signal.aborted) return;
          const code = codeOf(err);
          setLoadError(code);
          if (code === 'network' && !pending)
            void cachedReport(db, id).then(
              (kept) => kept && !ctrl.signal.aborted && setReport(kept),
            );
          // A dropped connection or a restart (5xx) mid-writing must not freeze the card on «Writing…».
          const gone =
            err instanceof ApiError &&
            (err.status === 401 || err.status === 404);
          if (pending && !gone) timer = setTimeout(load, POLL_MS);
        },
      );
    void load();
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [db, id, round]);

  if (!report)
    return loadError ? (
      <Banner tone="danger" title={t(`errors.${loadError}`)} />
    ) : (
      <Delayed>
        <p role="status" className="report__loading">
          {t('common.loading')}
        </p>
      </Delayed>
    );

  const regenerate = async () => {
    setSending(true);
    setError(null);
    try {
      await regenerateReport(id, today);
      setReport({ ...report, status: 'pending', stale: false });
      setRound((r) => r + 1);
    } catch (err) {
      setError(codeOf(err));
    } finally {
      setSending(false);
    }
  };
  const cancel = async () => {
    setSending(true);
    try {
      await removeReport(db, id);
      navigate(reportPath(report.from, report.to), { replace: true });
    } catch (err) {
      setError(codeOf(err));
      setSending(false);
    }
  };

  const off = !online || sending;
  const mode = reportMode(report.from, report.to, today);
  // shortcut: a v2 text is not drawn until the v2 screen (OCT-937); the card keeps its foot only.
  const text = report.text && 'happened' in report.text ? report.text : null;
  const card: AiCardState =
    error === 'ai_not_configured'
      ? { kind: 'unavailable' }
      : report.status === 'pending'
        ? { kind: 'busy' }
        : report.status === 'failed' || !report.text
          ? { kind: 'error', busy: error === 'too_many_attempts' }
          : {
              kind: 'done',
              text,
              lowIntake: !!report.data.lowIntake,
              by:
                report.provider && report.model
                  ? t('report.ai.by', {
                      provider: report.provider,
                      model: report.model,
                      date: new Intl.DateTimeFormat(locale, {
                        day: 'numeric',
                        month: 'short',
                      }).format(report.updatedAt),
                    })
                  : null,
              onRegenerate: () => void regenerate(),
              regenerateDisabled: off,
            };
  const code =
    card.kind === 'unavailable' || (card.kind === 'error' && card.busy)
      ? null
      : (error ?? loadError);
  const reason = !online ? t('report.offline') : code && t(`errors.${code}`);
  const bar =
    card.kind === 'busy' ? (
      <ReportBar reason={reason}>
        <Button variant="plain" onClick={() => void cancel()} disabled={off}>
          {t('report.cancel')}
        </Button>
      </ReportBar>
    ) : card.kind === 'error' ? (
      <ReportBar reason={reason}>
        <Button
          onClick={() => void regenerate()}
          loading={sending}
          disabled={!online || error === 'report_limit_reached'}
        >
          {t('report.retry')}
        </Button>
      </ReportBar>
    ) : (
      card.kind === 'done' && (
        <ReportBar reason={reason}>
          <ShareBar
            data={report.data}
            review={card.text}
            title={periodTitle(report.from, report.to, mode, locale)}
            mode={mode}
          />
        </ReportBar>
      )
    );
  return (
    <ReportSavedView
      report={report}
      meals={meals}
      weight={
        report.useProfile && (
          <WeightPeriodCard
            data={report.data}
            weighings={weighings}
            units={units}
            text={text?.weight}
            onOpenWeight={() => navigate('/weight')}
            onSetGoal={() => navigate('/profile')}
          />
        )
      }
      today={today}
      card={card}
      bar={bar}
      onRegenerate={() => void regenerate()}
      regenerateDisabled={off}
      onOpenDay={(date) => navigate(`/diary/${date}`)}
      onSetNorm={() => navigate('/profile')}
    />
  );
}
