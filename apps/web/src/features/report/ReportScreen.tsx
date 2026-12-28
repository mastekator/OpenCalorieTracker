import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { CalendarX2, ChevronDown, RefreshCw } from 'lucide-react';
import {
  ACTIVITY_BASELINE_DAYS,
  addDays,
  ageYears,
  buildReport,
  isCountedDay,
  isLowIntake,
  reportPlan,
  REPORT_MIN_DAYS,
  wholeMeals,
  type ReportData,
  type ReportDataV2,
  type ReportMeal,
  type ReportResponse,
  type ReviewTextV2,
  type Units,
} from '@oct/shared';
import { Redirect, useLocation, useSearch } from 'wouter';
import { ApiError, type ClientErrorCode } from '../../api/client';
import { createReport, getReport, regenerateReport } from '../../api/reports';
import { reportSettingsError } from '../../data/outbox';
import { extraGoesOut, readConsents } from '../../data/aiConsents';
import { cacheReport, cachedReport, removeReport } from '../../data/reports';
import {
  useAiStatus,
  useDb,
  useEnergyDays,
  useNorm,
  useDrinkEntries,
  usePeriod,
  useProfile,
  useSettings,
  useWeighings,
} from '../../data/DataContext';
import { useSession } from '../../app/SessionContext';
import { useAiConsent } from '../ai/AiConsent';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { ScreenState } from '../../ui/ScreenState/ScreenState';
import { Segment } from '../../ui/Segment/Segment';
import { Delayed } from '../../ui/Skeleton/Skeleton';
import { useDesktop } from '../../styles/breakpoints';
import { DayPager } from '../diary/DayPager';
import { useToday } from '../diary/useToday';
import { periodOf } from '../week/period';
import { reportSettingsFrom } from '../settings/ReportSettingsScreen';
import { NormInvite } from '../diary/NormInvite';
import { GOAL_PATH } from '../profile/goalPath';
import { AiReportCard, ReportBar, type AiCardState } from './AiReportCard';
import { PeriodCalendar } from './PeriodCalendar';
import { RangePickerSheet } from './RangePickerSheet';
import { ReportHeader, ReportMeta } from './ReportHeader';
import { ReportNumbers, reportSections } from './ReportNumbers';
import { RetroList, type ReportTarget } from './RetroList';
import { SeriesList } from './SeriesList';
import { ShareButton } from './ShareSheet';
import { TakeawayCard } from './TakeawayCard';
import { WeightPeriodCard } from './WeightPeriodCard';
import { WeightWhyCard } from './WeightWhyCard';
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
  data: ReportDataV2 | undefined;
  units: Units;
  /** «Why the weight moved»; absent until the settings load. */
  why?: ReactNode;
  onPeriod: (from: string, to: string) => void;
  onOpenDay: (date: string) => void;
  onSetNorm: () => void;
  /** Above the cards: the report is without AI. */
  banner?: ReactNode;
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
  units: Units;
  /** The calendar's last cell: the end of the week or month, or `to` of a custom period. */
  end: string;
  /** v2: the main conclusion and «why the weight moved» around the calendar. */
  takeaway?: ReactNode;
  why?: ReactNode;
  /** The review; `nav` makes its items lead to the numbers below. */
  retro?: (nav: RetroNav) => ReactNode;
  ai?: ReactNode;
  /** Under the numbers: who wrote the text. */
  foot?: ReactNode;
  weight?: ReactNode;
  meals?: readonly ReportMeal[];
  onOpenDay: (date: string) => void;
  onSetNorm: () => void;
};
type RetroNav = Pick<
  ComponentProps<typeof RetroList>,
  'targets' | 'onOpen' | 'onProfile'
>;

/** The same in the draft and the saved report, in the phone's order; the desktop's columns are CSS. */
function ReportBody({
  data,
  mode,
  units,
  end,
  takeaway,
  why,
  retro,
  ai,
  foot,
  weight,
  meals,
  onOpenDay,
  onSetNorm,
}: BodyProps) {
  const { t } = useT();
  const root = useRef<HTMLDivElement>(null);
  const open = (target: ReportTarget) => {
    const el = root.current?.querySelector<HTMLElement>(
      `[data-section="${target}"]`,
    );
    if (!el) return;
    if (el instanceof HTMLDetailsElement) el.open = true;
    (el.querySelector('summary') ?? el).focus({ preventScroll: true });
    el.scrollIntoView({
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth',
    });
  };
  const invite = data.v === 1 && !data.norm && (
    <NormInvite onSet={onSetNorm} text={t('report.set_norm')} />
  );
  return (
    <div className="report__cols" ref={root}>
      {(takeaway || invite) && (
        <div className="report__lead">
          {takeaway}
          {invite}
        </div>
      )}
      <section
        className="wcard report__calendar"
        aria-label={t('report.calendar.label')}
        data-section="calendar"
        tabIndex={-1}
      >
        <PeriodCalendar
          days={data.days}
          end={end}
          norm={data.norm && data.norm.kcal}
          onOpenDay={onOpenDay}
        />
        <SeriesList {...data} />
      </section>
      <div className="report__review">
        {why}
        {retro?.({
          targets: new Set([
            ...reportSections(data, !!weight),
            'calendar',
          ]) as ReadonlySet<ReportTarget>,
          onOpen: open,
          // The same screen the target is set on.
          onProfile: onSetNorm,
        })}
        {ai}
      </div>
      <ReportNumbers
        data={data}
        mode={mode}
        units={units}
        onOpenDay={onOpenDay}
        weight={weight}
        meals={meals}
        foot={foot}
      />
    </div>
  );
}

/** Report before it is sent (OCT-153 1.2): period choice, calendar and series from the local copy. */
export function ReportDraftView({
  from,
  to,
  today,
  data,
  units,
  why,
  onPeriod,
  onOpenDay,
  onSetNorm,
  banner,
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
  const empty = !!data && !data.summary.daysWithMeals;
  const top = desktop && !!data && !empty && bar;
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
      {data && <ReportMeta data={data} units={units} />}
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
      {data && empty ? (
        <div className="wcard">
          <ScreenState
            icon={<CalendarX2 aria-hidden="true" />}
            title={t('report.empty.title')}
            action={
              <Button variant="tonal" onClick={() => setPicking(true)}>
                {t('report.empty.pick')}
              </Button>
            }
          >
            {t('report.empty.body')}
          </ScreenState>
        </div>
      ) : data ? (
        <>
          {banner}
          <ReportBody
            data={data}
            mode={mode}
            end={mode === 'custom' ? to : periodOf(mode, from).to}
            takeaway={
              <TakeawayCard
                data={data}
                text={null}
                units={units}
                onSetNorm={onSetNorm}
              />
            }
            why={why}
            units={units}
            retro={(nav) => (
              <RetroList data={data} text={null} units={units} {...nav} />
            )}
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

/** The period's meals with a dish with parts as one row, like the server's snapshot. */
function useWholePeriod(from: string, to: string) {
  const meals = usePeriod(from, to);
  return useMemo(() => meals && wholeMeals(meals), [meals]);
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
  const db = useDb();
  const withConsent = useAiConsent();
  const userId = useSession().user?.id;
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<ClientErrorCode | null>(null);
  const meals = useWholePeriod(from, to);
  const drinks = useDrinkEntries(from, to);
  const weighings = useWeighings();
  const profile = useProfile();
  const units = useUnits();
  // «Data in the report»: until the settings load nothing personal is shown.
  const settings = useSettings();
  const withWeight = !!settings && settings.reportWeight !== false;
  const withBody = withWeight && settings.reportBody !== false;
  const withProfile = !!settings && settings.reportProfile !== false;
  const withActivity = !!settings && settings.reportActivity !== false;
  const energy = useEnergyDays(addDays(from, -ACTIVITY_BASELINE_DAYS), to);
  const norm = useNorm(today);
  const data = useMemo(() => {
    if (
      !meals ||
      !drinks ||
      !weighings ||
      !energy ||
      !profile ||
      norm === undefined
    )
      return undefined;
    const p = profile.profile;
    // The same input as the server's snapshot (reports/routes.ts reportInput).
    const report = buildReport({
      from,
      to,
      today,
      meals,
      drinks,
      weighings: withWeight ? weighings : [],
      norm: norm && {
        kcal: norm.kcal,
        proteinG: norm.proteinG,
        fatG: norm.fatG,
        carbsG: norm.carbsG,
      },
      plan: reportPlan(p, today),
      // shortcut: the local profile has no updated_at, so the draft never marks «norm changed»; the saved report does (OCT-743).
      profileUpdatedOn: null,
      weight: withWeight,
      body: withBody,
      profile: withProfile,
      person: {
        sex: p.sex,
        age: p.birthDate ? ageYears(p.birthDate, today) : null,
        heightCm: p.heightCm,
        weightKg: p.weightKg,
        activity: p.activity,
      },
      // The real weighings even with «Weight» off: they only forbid advice (E-12).
      activity: withActivity ? { energy, profile: p, norm, weighings } : null,
    });
    return {
      ...report,
      lowIntake: isLowIntake(report.summary.average, p.sex),
    };
  }, [
    from,
    to,
    today,
    meals,
    drinks,
    weighings,
    energy,
    profile,
    norm,
    withWeight,
    withBody,
    withProfile,
    withActivity,
  ]);

  const create = async () => {
    setSending(true);
    setError(null);
    try {
      const unsent = await reportSettingsError(db);
      if (unsent) {
        setError(unsent);
        return setSending(false);
      }
      const { id } = await withConsent(
        'report',
        () => createReport({ from, to, today, locale }),
        withActivity ? { data: 'activity', ask: !!data?.activity } : undefined,
      );
      navigate(`${REPORTS_PATH}/${id}`);
    } catch (err) {
      setError(declinedOr(err));
      setSending(false);
    }
  };
  const unavailable =
    status?.recognition === 'not_configured' || error === 'ai_not_configured';
  const tooFew = !!data && data.summary.daysWithMeals < REPORT_MIN_DAYS;
  const ai: AiCardState =
    error === 'too_many_attempts'
      ? { kind: 'error', busy: true }
      : {
          kind: 'idle',
          withActivity:
            !!data?.activity &&
            !!userId &&
            extraGoesOut(readConsents(userId), 'activity'),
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
      banner={unavailable && <NoAiBanner />}
      ai={!unavailable && <AiReportCard state={ai} />}
      meals={meals}
      units={units}
      why={
        data &&
        settings && (
          <WeightWhyCard
            data={data}
            text={null}
            units={units}
            today={today}
            onEnableWeight={() =>
              navigate(reportSettingsFrom(reportPath(from, to)))
            }
            onOpenWeight={() => navigate('/weight')}
            onSetGoal={() => navigate(GOAL_PATH)}
            onProfile={() => navigate('/profile')}
          />
        )
      }
      weight={
        data?.weight && (
          <WeightPeriodCard
            data={data}
            weighings={weighings}
            units={units}
            today={today}
            onOpenWeight={() => navigate('/weight')}
            onSetGoal={() => navigate(GOAL_PATH)}
          />
        )
      }
      bar={
        // No AI: nothing to create, the numbers can still be shared (1.6).
        unavailable ? (
          data && (
            <ReportBar>
              <ShareButton
                data={data}
                review={null}
                units={units}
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
/** How often an open report being written asks the server (ADR-0030 §3). */
export const POLL_MS = 2000;

const codeOf = (err: unknown): ClientErrorCode =>
  err instanceof ApiError ? err.code : 'internal';
/** «Not now» on the consent sheet is no error: the button stays for another try. */
const declinedOr = (err: unknown) => {
  const code = codeOf(err);
  return code === 'ai_consent_required' ? null : code;
};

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
  units: Units;
  why?: ReactNode;
  weight?: ReactNode;
  meals?: readonly ReportMeal[];
  today: string;
  card: AiCardState;
  /** Above the cards: no AI, or it failed. */
  banner?: ReactNode;
  bar?: ReactNode;
  onRegenerate: () => void;
  regenerateDisabled?: boolean;
  onOpenDay: (date: string) => void;
  onSetNorm: () => void;
};

/** The v2 text of a report; while it is written anew or has failed, the old one is not shown. */
const textV2 = (
  report: ReportResponse,
  card: AiCardState,
): ReviewTextV2 | null =>
  card.kind === 'done' && report.text && 'v' in report.text
    ? report.text
    : null;

/** Made before ADR-0059: the old blocks and an offer to create it again (E-2.3). */
const isOld = ({ data, text, status }: ReportResponse) =>
  data.v === 1 || (status === 'ready' && !!text && !('v' in text));

function NoAiBanner() {
  const { t } = useT();
  return <Banner>{t('report.no_ai.note')}</Banner>;
}

/** A saved report (OCT-153 2.1–2.6): the snapshot's numbers and the AI text. */
export function ReportSavedView({
  report,
  units,
  why,
  today,
  card,
  weight,
  meals,
  banner,
  bar,
  onRegenerate,
  regenerateDisabled,
  onOpenDay,
  onSetNorm,
}: SavedProps) {
  const { t, locale } = useT();
  const desktop = useDesktop();
  const { from, to, data } = report;
  const old = isOld(report);
  const v2 = !old && data.v === 2 ? data : null;
  const text = textV2(report, card);
  const writing = card.kind === 'busy';
  const mode = reportMode(from, to, today);
  const created = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
  }).format(report.createdAt);
  return (
    <div className="report">
      {(old || (report.stale && !banner)) && report.status !== 'pending' && (
        <Banner
          tone="notice"
          icon={old ? undefined : <RefreshCw aria-hidden="true" />}
          title={t(old ? 'report.old' : 'report.stale')}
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
        <ReportHeader
          kicker={t('report.created', { date: created })}
          period={periodTitle(from, to, mode, locale)}
          data={data}
          units={units}
        />
        {desktop && bar}
      </div>
      {banner}
      <ReportBody
        data={data}
        mode={mode}
        end={mode === 'custom' ? to : periodOf(mode, from).to}
        takeaway={
          v2 && (
            <TakeawayCard
              data={v2}
              text={text}
              units={units}
              writing={writing}
              onSetNorm={onSetNorm}
            />
          )
        }
        why={why}
        units={units}
        retro={(nav) =>
          v2 && (
            <RetroList
              data={v2}
              text={text}
              units={units}
              writing={writing}
              {...nav}
            />
          )
        }
        // v2 says the other states in its own blocks; what is left is who wrote the text.
        ai={!v2 && <AiReportCard state={card} />}
        foot={v2 && card.kind === 'done' && <AiReportCard state={card} />}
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
  const search = useSearch();
  const settings = useSettings();
  const weighings = useWeighings();
  const units = useUnits();
  const [report, setReport] = useState<ReportResponse>();
  const meals = useWholePeriod(report?.from ?? today, report?.to ?? today);
  const energy = useEnergyDays(report?.from ?? today, report?.to ?? today);
  const [loadError, setLoadError] = useState<ClientErrorCode | null>(null);
  const [error, setError] = useState<ClientErrorCode | null>(null);
  const [sending, setSending] = useState(false);
  const withConsent = useAiConsent();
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
      const unsent = await reportSettingsError(db);
      if (unsent) return setError(unsent);
      await withConsent(
        'report',
        () => regenerateReport(id, today),
        settings && settings.reportActivity !== false
          ? {
              data: 'activity',
              ask: !!energy?.some((d) => isCountedDay(d, today)),
            }
          : undefined,
      );
      setReport({ ...report, status: 'pending', error: null, stale: false });
      setRound((r) => r + 1);
    } catch (err) {
      setError(declinedOr(err));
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
  const text = report.text && 'happened' in report.text ? report.text : null;
  const card: AiCardState =
    // A finished text stays when only the new attempt found no AI.
    error === 'ai_not_configured' && report.status !== 'ready'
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
      : (error ?? loadError ?? report.error);
  const reason = !online ? t('report.offline') : code && t(`errors.${code}`);
  const old = isOld(report);
  const retry = (
    <Button
      variant={old ? undefined : 'tonal'}
      small={!old}
      onClick={() => void regenerate()}
      loading={sending}
      disabled={!online || error === 'report_limit_reached'}
    >
      {t('report.retry')}
    </Button>
  );
  const banner = old ? null : card.kind === 'error' ? (
    <Banner tone="warning" title={t('report.error.note')} actions={retry}>
      {reason ?? (card.busy && t('report.error.busy'))}
    </Banner>
  ) : (
    card.kind === 'unavailable' && <NoAiBanner />
  );
  const bar =
    card.kind === 'busy' ? (
      <ReportBar reason={reason}>
        <Button variant="plain" onClick={() => void cancel()} disabled={off}>
          {t('report.cancel')}
        </Button>
      </ReportBar>
    ) : old && card.kind === 'error' ? (
      <ReportBar reason={reason}>{retry}</ReportBar>
    ) : (
      (!old || card.kind === 'done') && (
        // Without AI the banner above tells the reason.
        <ReportBar reason={card.kind === 'done' && reason}>
          <ShareButton
            data={report.data}
            review={card.kind === 'done' ? report.text : null}
            units={units}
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
      units={units}
      why={
        !old &&
        report.data.v === 2 && (
          <WeightWhyCard
            saved
            data={report.data}
            text={textV2(report, card)}
            units={units}
            today={today}
            onEnableWeight={() =>
              navigate(
                reportSettingsFrom(
                  `${REPORTS_PATH}/${id}${search && `?${search}`}`,
                ),
              )
            }
            onRegenerate={
              settings && settings.reportWeight !== false
                ? () => void regenerate()
                : undefined
            }
            regenerateDisabled={
              off || card.kind === 'busy' || error === 'report_limit_reached'
            }
            onOpenWeight={() => navigate('/weight')}
            onSetGoal={() => navigate(GOAL_PATH)}
            onProfile={() => navigate('/profile')}
          />
        )
      }
      weight={
        // v1 kept its own flag; a v2 snapshot says it itself.
        (report.data.v === 1 ? report.useProfile : report.data.weight) && (
          <WeightPeriodCard
            data={report.data}
            weighings={weighings}
            units={units}
            today={today}
            text={text?.weight}
            onOpenWeight={() => navigate('/weight')}
            onSetGoal={() => navigate(GOAL_PATH)}
          />
        )
      }
      today={today}
      card={card}
      banner={banner}
      bar={bar}
      onRegenerate={() => void regenerate()}
      regenerateDisabled={off}
      onOpenDay={(date) => navigate(`/diary/${date}`)}
      onSetNorm={() => navigate('/profile')}
    />
  );
}
