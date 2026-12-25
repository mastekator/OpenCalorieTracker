import {
  memo,
  useCallback,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { CircleAlert, CloudOff, Plus, Upload, Weight } from 'lucide-react';
import {
  ageYears,
  trendChange,
  weightTrend,
  type DayTotals,
  type ProfileResponse,
  type Units,
} from '@oct/shared';
import { useLocation } from 'wouter';
import { useSession } from '../../app/SessionContext';
import { DEMO } from '../../demo/flag';
import { NATIVE } from '../../native/flag';
import { SyncPull } from '../settings/HealthScreen';
import { HEALTH_PATH, IMPORT_PATH } from '../settings/IntegrationsScreen';
import {
  useDb,
  useNorm,
  useProfile,
  useSettings,
  useWeighings,
} from '../../data/DataContext';
import { saveProfile } from '../../api/profile';
import { deleteWeighing, putWeighing } from '../../data/outbox';
import { useT } from '../../i18n';
import { Badge } from '../../ui/Badge/Badge';
import { Button } from '../../ui/Button/Button';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { ScreenState } from '../../ui/ScreenState/ScreenState';
import { Segment } from '../../ui/Segment/Segment';
import { Skeleton } from '../../ui/Skeleton/Skeleton';
import { useToast } from '../../ui/Toast/Toast';
import { useToday } from '../diary/useToday';
import { CHECKIN_PATH } from '../checkin/CheckinScreen';
import { BurnCard } from './BurnCard';
import { FatEmpty, FatPanel } from './FatPanel';
import {
  NormOffer,
  useBurnDays,
  useKeptGoal,
  useMaintenance,
} from './NormOffer';
import type { KeptGoal } from '../profile/goalReached';
import { DESKTOP_MEDIA } from '../../styles/breakpoints';
import { healthSource, NB, useWeightFormat } from './format';
import { HealthMark, type HealthSource } from '../../ui/HealthMark/HealthMark';
import { ScalesCard } from './ScalesCard';
import { WeighInSheet } from './WeighInSheet';
import {
  fatGoal,
  goalTarget,
  WeightGoal,
  type CardWeighing,
  type Maintenance,
} from './WeightCard';
import { WeightChart } from './WeightChart';
import {
  axisStart,
  periodStart,
  PERIODS,
  type WeightPeriod,
} from './weightScale';
import { List, ListRow } from '../../ui/List/List';
import '../../ui/List/List.css';
import './WeightCard.css';
import './WeightScreen.css';
import { SEP } from '../../i18n/translate';

/** The weight card's tab, «Weight» or «Body fat», kept on this device (OCT-1098). */
export const CHART_MODE_KEY = 'oct.weightChart';
/** The history-state key of the CSV the import row hands to the import screen (OCT-1100). */
export const IMPORT_FILE_STATE = 'weighingsFile';
type ChartMode = 'weight' | 'fat';

type Props = {
  /** Local today, `YYYY-MM-DD`. */
  today: string;
  units: Units;
  /** The weight diary by date ascending; undefined while loading. */
  weighings: readonly CardWeighing[] | undefined;
  /** Undefined while loading. */
  profile: ProfileResponse | undefined;
  online: boolean;
  onAdd: () => void;
  /** Opens a weighing in the edit sheet. */
  onEdit: (date: string) => void;
  onSetGoal: () => void;
  /** The profile from its top: missing fields and the norm, not the goal. */
  onProfile: () => void;
  maintenance?: Maintenance;
  keptGoal?: KeptGoal;
  /** Day totals for «Actual expenditure»; undefined while loading or not shown. */
  days?: readonly DayTotals[];
  /** Today's kcal norm, null without one; undefined while loading. */
  normKcal?: number | null;
  /** The norm offer inside «Actual expenditure». */
  offer?: ReactNode;
  /** «Import weigh-ins from CSV» at the end of the list (OCT-1093 I). */
  onImport?: () => void;
  /** «Remove goal» on the reached body fat goal; false when it was not saved. */
  onRemoveFatGoal?: () => Promise<boolean>;
  /** Opens the Health screen; only in the app. */
  onHealth?: () => void;
};

/** True on a wide screen, kept in step with the window (D.1). */
function useDesktop() {
  return useSyncExternalStore(
    (onChange) => {
      const m = window.matchMedia?.(DESKTOP_MEDIA);
      m?.addEventListener('change', onChange);
      return () => m?.removeEventListener('change', onChange);
    },
    () => !!window.matchMedia?.(DESKTOP_MEDIA).matches,
  );
}

/** The weight screen (OCT-189 §3): summary, chart by period, every weighing by month. */
export function WeightView({
  today,
  units,
  weighings,
  profile,
  online,
  onAdd,
  onEdit,
  onSetGoal,
  onProfile,
  maintenance,
  keptGoal,
  days,
  normKcal,
  offer,
  onImport,
  onRemoveFatGoal,
  onHealth,
}: Props) {
  const { t } = useT();
  const f = useWeightFormat(units);
  const [period, setPeriod] = useState<WeightPeriod>('quarter');
  // The weighing picked on the chart or hovered in the list: they light up each other.
  const [selected, setSelected] = useState<string | null>(null);
  // Leaving a row drops only the pick that row made, not one from the chart.
  const hovered = useRef<string | null>(null);
  const onHover = useCallback((date: string | null) => {
    const left = hovered.current;
    hovered.current = date;
    setSelected((now) => date ?? (now === left ? null : now));
  }, []);
  // Once over the whole history, so the start of a period does not jump (ADR-0016 §6).
  const trend = useMemo(() => weighings && weightTrend(weighings), [weighings]);
  const [mode, setMode] = useState<ChartMode>(() =>
    localStorage.getItem(CHART_MODE_KEY) === 'fat' ? 'fat' : 'weight',
  );

  const card = useRef<HTMLElement>(null);
  // The button goes away with the goal: its focus moves to «Body fat» (OCT-1327).
  const removeFatGoal =
    onRemoveFatGoal &&
    (async () => {
      const button = document.activeElement;
      if (!(await onRemoveFatGoal())) return;
      const now = document.activeElement;
      // Not when the user has moved on meanwhile.
      if (now === button || now === document.body)
        card.current
          ?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')
          ?.focus();
    });

  const add = (
    <Button onClick={onAdd}>
      <Plus aria-hidden="true" />
      {t('weight_card.add')}
    </Button>
  );

  // The same row at the end of the list and on the empty screen, where it matters most (OCT-1106).
  const importRow = onImport && (
    <div className="weight-screen__import">
      <List>
        <ListRow
          icon={<Upload />}
          description={
            online
              ? t('weight_screen.import_hint')
              : t('integr.import.need_net')
          }
          disabled={!online}
          onClick={() => online && onImport()}
        >
          {t('weight_screen.import')}
        </ListRow>
      </List>
    </div>
  );

  if (!weighings || !profile)
    return (
      <div className="weight-screen" aria-busy="true">
        <div className="weight-screen__card">
          <Skeleton height="var(--text-large-title-size)" width="40%" />
          <Skeleton />
          <Skeleton height="var(--chart-height)" />
        </div>
      </div>
    );

  if (!weighings.length)
    return (
      <div className="weight-screen__empty">
        <ScreenState
          icon={<Weight />}
          title={t('weight_screen.empty_title')}
          action={add}
        >
          {t('weight_screen.empty_body')}
        </ScreenState>
        {importRow}
      </div>
    );

  // The switch shows once any weighing has body fat or with a body fat goal; else as before.
  const hasFat = weighings.some((w) => w.bodyFatPct != null);
  const hasFatTab = hasFat || fatGoal(profile, today) !== null;
  const showFat = hasFatTab && mode === 'fat';
  const latest = weighings.at(-1)!;
  const start = periodStart(today, period);
  const from = start ?? weighings[0]!.date;
  const first = weighings.findIndex((w) => w.date >= from);
  const points = first < 0 ? [] : weighings.slice(first);
  const target = goalTarget(profile, today);
  const change = trendChange(weighings, from);
  const per = t(`weight_screen.per_${period}`);
  const diff =
    change === null ? null : `${f.signed(f.shown(change))}${NB}${f.unit}`;
  // The history is shorter than the period: say from when (OCT-446 §5).
  const firstDate = weighings[0]!.date;
  const since =
    start === null || firstDate > start
      ? firstDate.slice(0, 4) === today.slice(0, 4)
        ? f.short(firstDate)
        : f.shortYear(firstDate)
      : null;
  const label = t(since ? 'weight_screen.chart_since' : 'weight_screen.chart', {
    period: per,
    date: since ?? '',
    weight: f.weight(latest.weightKg),
    trend: diff === null ? '' : t('weight_screen.chart_trend', { diff }),
    goal:
      target === null
        ? ''
        : t('weight_screen.chart_goal', {
            weight: `${f.n01(f.shown(target))}${NB}${f.unit}`,
          }),
  });

  const periodPicker = (
    <Segment
      label={t('weight_screen.period')}
      options={PERIODS.map((value) => ({
        value,
        label: t(`weight_screen.${value}`),
        aria: value === 'quarter' ? t('weight_screen.quarter_aria') : undefined,
      }))}
      value={period}
      onChange={(p) => {
        setPeriod(p);
        setSelected(null);
      }}
    />
  );

  return (
    <div className="weight-screen">
      <section
        ref={card}
        className="weight-screen__card"
        aria-label={t(
          showFat ? 'weight_screen.fat_title' : 'weight_card.title',
        )}
      >
        {hasFatTab && (
          <Segment
            label={t('weight_screen.mode')}
            options={(['weight', 'fat'] as const).map((value) => ({
              value,
              label: t(`weight_screen.mode_${value}`),
            }))}
            value={mode}
            onChange={(m) => {
              setMode(m);
              localStorage.setItem(CHART_MODE_KEY, m);
              setSelected(null);
            }}
          />
        )}
        {showFat && !hasFat ? (
          <FatEmpty
            today={today}
            units={units}
            profile={profile}
            onSetGoal={onSetGoal}
            onAdd={onAdd}
            onHealth={onHealth}
          />
        ) : showFat ? (
          <FatPanel
            today={today}
            units={units}
            weighings={weighings}
            period={period}
            periodPicker={periodPicker}
            selected={selected}
            onSelect={setSelected}
            onEdit={onEdit}
            profile={profile}
            online={online}
            onSetGoal={onSetGoal}
            onRemoveGoal={removeFatGoal}
          />
        ) : (
          <>
            <div className="weight-card__now">
              <p className="weight-card__big">
                <b>{f.n1(f.shown(latest.weightKg))}</b>
                <span>
                  {f.unit}
                  {SEP}
                  {f.when(latest.date, today)}
                </span>
              </p>
              <p className="weight-card__muted">
                {f.since(latest, weighings.at(-2))}
              </p>
            </div>
            {periodPicker}
            {points.length === 0 ? (
              <p className="weight-card__muted weight-screen__none">
                {t('weight_screen.none', { period: per })}
              </p>
            ) : (
              <WeightChart
                points={points}
                trend={trend ? trend.slice(first) : null}
                start={axisStart(points[0]!.date, start, today)}
                today={today}
                units={units}
                target={target}
                label={label}
                selected={selected}
                onSelect={setSelected}
                onEdit={onEdit}
              />
            )}
            {points.length > 0 && (
              <p className="weight-card__muted">
                {diff === null
                  ? t('weight_screen.trend_soon')
                  : since
                    ? t('weight_screen.trend_since', { date: since, diff })
                    : t('weight_screen.trend', { period: per, diff })}
              </p>
            )}
            {points.length > 0 && (
              <p className="weight-screen__legend" aria-hidden="true">
                <span>
                  <i className="weight-screen__key" />
                  {t('weight_screen.legend_points')}
                </span>
                {trend && (
                  <span>
                    <i className="weight-screen__key weight-screen__key--trend" />
                    {t('weight_screen.legend_trend')}
                  </span>
                )}
                {target !== null && (
                  <span>
                    <i className="weight-screen__key weight-screen__key--goal" />
                    {t('weight_screen.legend_goal')}
                  </span>
                )}
              </p>
            )}
            <WeightGoal
              today={today}
              units={units}
              profile={profile}
              latest={latest}
              online={online}
              onSetGoal={onSetGoal}
              maintenance={maintenance}
              keptGoal={keptGoal}
              weighings={weighings}
            />
          </>
        )}
      </section>
      <div className="weight-screen__add">{add}</div>
      <ScalesCard
        today={today}
        units={units}
        weighings={weighings}
        profile={profile.profile}
        onProfile={onProfile}
      />
      {days &&
        normKcal !== undefined &&
        // Not for minors, like the goal (ADR-0045 §4).
        !(
          profile.profile.birthDate !== null &&
          ageYears(profile.profile.birthDate, today) < 18
        ) && (
          <BurnCard
            today={today}
            days={days}
            weighings={weighings}
            normKcal={normKcal}
            units={units}
            online={online}
            onSetNorm={onProfile}
            offer={offer}
            checkinHref={CHECKIN_PATH}
          />
        )}
      <WeightList
        weighings={weighings}
        units={units}
        selected={selected}
        onHover={onHover}
        onEdit={onEdit}
      />
      {importRow}
    </div>
  );
}

/**
 * «All weigh-ins» by month, newest first, each with its change since the one before.
 * Off-screen months are skipped by the browser (`content-visibility`), no virtualizing library
 * (ADR-0016 §6). shortcut: thousands of rows are still in the DOM; window the months with an
 * IntersectionObserver if 10 years of daily entries lag on slow phones.
 */
const WeightList = memo(function WeightList({
  weighings,
  units,
  selected,
  onHover,
  onEdit,
}: {
  weighings: readonly CardWeighing[];
  units: Units;
  selected: string | null;
  onHover: (date: string | null) => void;
  onEdit: (date: string) => void;
}) {
  const { t, locale } = useT();
  const f = useWeightFormat(units);
  const desktop = useDesktop();
  // Formatted once per diary change, so a hover or a period switch re-renders two rows, not all.
  const months = useMemo(() => {
    const thisYear = weighings.at(-1)?.date.slice(0, 4);
    const monthName = new Intl.DateTimeFormat(locale, {
      timeZone: 'UTC',
      month: 'long',
    });
    const out: { key: string; title: string; rows: RowProps[] }[] = [];
    for (let i = weighings.length - 1; i >= 0; i--) {
      const w = weighings[i]!;
      const prev = weighings[i - 1];
      const key = w.date.slice(0, 7);
      if (out.at(-1)?.key !== key) {
        const name = monthName.format(new Date(`${key}-01T00:00:00Z`));
        const year = key.slice(0, 4);
        out.push({
          key,
          title:
            name.charAt(0).toLocaleUpperCase(locale) +
            name.slice(1) +
            (year === thisYear ? '' : ` ${year}`),
          rows: [],
        });
      }
      out.at(-1)!.rows.push({
        date: w.date,
        // The table has no month titles: a row of another year shows the year (no weekday, to fit).
        day:
          desktop && !w.date.startsWith(thisYear!)
            ? f.shortYear(w.date)
            : f.day(w.date),
        diff: prev
          ? f.signed(f.shown(w.weightKg) - f.shown(prev.weightKg))
          : '',
        weight: f.weight(w.weightKg),
        fat: w.bodyFatPct == null ? '' : f.fat(w.bodyFatPct),
        status: w.status,
        source: healthSource(w),
      });
    }
    return out;
  }, [weighings, units, locale, desktop]);

  if (desktop)
    // OCT-1129 N: one table with the Source column. shortcut: no content-visibility per month
    // here (table rows cannot be contained); window the rows if years of daily entries lag.
    return (
      <section className="weight-screen__list">
        <h2 className="list__title">{t('weight_card.all')}</h2>
        {/* OCT-1173: scrolls inside the card when even When and Weight do not fit (large text). */}
        <div className="weight-screen__table-wrap">
          <table className="weight-screen__table">
            <thead>
              <tr>
                <th scope="col">{t('weight.table.when')}</th>
                <th scope="col" className="weight-screen__num">
                  {t('weight.table.weight')}
                </th>
                <th scope="col" className="weight-screen__num">
                  {t('weight.table.fat')}
                </th>
                <th scope="col">{t('weight.table.source')}</th>
              </tr>
            </thead>
            <tbody>
              {months.flatMap(({ rows }) =>
                rows.map((row) => (
                  <WeightTableRow
                    key={row.date}
                    {...row}
                    selected={row.date === selected}
                    onHover={onHover}
                    onEdit={onEdit}
                  />
                )),
              )}
            </tbody>
          </table>
        </div>
      </section>
    );

  return (
    <section className="weight-screen__list">
      <h2 className="list__title">{t('weight_card.all')}</h2>
      {months.map(({ key, title, rows }) => (
        <section
          key={key}
          className="weight-screen__month"
          style={{ '--rows': rows.length } as CSSProperties}
        >
          <h3 className="list__title">{title}</h3>
          <ul className="list__rows">
            {rows.map((row) => (
              <WeightRow
                key={row.date}
                {...row}
                selected={row.date === selected}
                onHover={onHover}
                onEdit={onEdit}
              />
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
});

type RowProps = {
  date: string;
  /** «Thu, Nov 12» */
  day: string;
  /** Change since the weighing before, «−0.8»; empty for the first. */
  diff: string;
  weight: string;
  /** «25.4%»; empty without body fat. */
  fat: string;
  status: CardWeighing['status'];
  source: HealthSource | null;
};

type RowEvents = {
  selected: boolean;
  onHover: (date: string | null) => void;
  onEdit: (date: string) => void;
};

/** Not sent / not saved, next to the date. */
function StatusBadge({ status }: { status: CardWeighing['status'] }) {
  const { t } = useT();
  if (status === 'synced') return null;
  return status === 'pending' ? (
    <Badge>
      <CloudOff aria-hidden="true" />
      {t('meal.status.pending')}
    </Badge>
  ) : (
    <Badge tone="err">
      <CircleAlert aria-hidden="true" />
      {t('meal.status.error')}
    </Badge>
  );
}

/** What a screen reader says for a row: date, weight, fat, change, source, status (OCT-1093 §8). */
function useRowLabel({ day, weight, fat, diff, source, status }: RowProps) {
  const { t } = useT();
  return [
    day,
    weight,
    fat && t('weight_screen.row_fat', { fat }),
    diff,
    source && t(`weight.source.${source}_from`),
    status !== 'synced' &&
      t(status === 'pending' ? 'meal.status.pending' : 'meal.status.error'),
  ]
    .filter(Boolean)
    .join(', ');
}

/**
 * A row picks its weighing only when the mouse itself moves. A scroll brings a row under a still
 * mouse, and browsers send enter for it, WebKit also move: it would take the chart's pick.
 */
function useRowHover({
  date,
  onHover,
}: Pick<RowProps & RowEvents, 'date' | 'onHover'>) {
  const at = useRef({ x: 0, y: 0 });
  return {
    onPointerEnter: (e: PointerEvent) => {
      at.current = { x: e.clientX, y: e.clientY };
    },
    onPointerMove: (e: PointerEvent) => {
      const { x, y } = at.current;
      if (e.pointerType !== 'mouse' || (e.clientX === x && e.clientY === y))
        return;
      at.current = { x: e.clientX, y: e.clientY };
      onHover(date);
    },
    onPointerLeave: (e: PointerEvent) => {
      if (e.pointerType === 'mouse') onHover(null);
    },
  };
}

const WeightTableRow = memo(function WeightTableRow(
  props: RowProps & RowEvents,
) {
  const { date, day, weight, fat, status, source, selected, onEdit } = props;
  const label = useRowLabel(props);
  const hover = useRowHover(props);
  return (
    <tr data-selected={selected || undefined} {...hover}>
      <td>
        <span className="weight-screen__when">
          {/* Its hit area covers the whole row (CSS). */}
          <button
            type="button"
            className="weight-screen__cell-button"
            aria-label={label}
            onClick={() => onEdit(date)}
          >
            {day}
          </button>
          <StatusBadge status={status} />
        </span>
      </td>
      <td className="weight-screen__num">
        <b>{weight}</b>
      </td>
      <td
        className="weight-screen__num weight-screen__none-cell"
        data-none={!fat || undefined}
      >
        {fat || '—'}
      </td>
      <td data-none={!source || undefined} className="weight-screen__none-cell">
        {source ? <HealthMark source={source} /> : '—'}
      </td>
    </tr>
  );
});

const WeightRow = memo(function WeightRow(props: RowProps & RowEvents) {
  const { date, day, diff, weight, fat, status, source, selected, onEdit } =
    props;
  const { t } = useT();
  const label = useRowLabel(props);
  const hover = useRowHover(props);
  return (
    <li className="list__item">
      <button
        type="button"
        className="list-row list-row--interactive weight-screen__row"
        data-selected={selected || undefined}
        // VoiceOver reads date, weight, fat, change, source, status, not the visual order.
        aria-label={label}
        onClick={() => onEdit(date)}
        {...hover}
      >
        <span className="list-row__label">
          <span className="weight-screen__day">{day}</span>
          {(fat || source) && (
            <span className="list-row__description weight-screen__sub">
              {fat && <span>{t('weight_screen.row_fat', { fat })}</span>}
              {source && <HealthMark source={source} />}
            </span>
          )}
          {status !== 'synced' && (
            <span className="list-row__description">
              <StatusBadge status={status} />
            </span>
          )}
        </span>
        <span className="weight-screen__values">
          <span className="weight-screen__diff">{diff}</span>
          <b className="weight-screen__weight">{weight}</b>
        </span>
      </button>
    </li>
  );
});

/** The weight screen with its data and the log / edit sheet. */
export function WeightScreen({ onSetGoal }: { onSetGoal: () => void }) {
  const today = useToday();
  const db = useDb();
  const online = useOnline();
  const { user } = useSession();
  const settings = useSettings();
  const units = settings?.units ?? user?.units ?? 'metric';
  const profile = useProfile();
  const weighings = useWeighings();
  const norm = useNorm(today);
  const days = useBurnDays(today);
  const maintenance = useMaintenance(today);
  const keptGoal = useKeptGoal();
  // undefined: closed; null: a new weighing; a date: that weighing.
  const [sheet, setSheet] = useState<string | null | undefined>();
  const [, navigate] = useLocation();
  const file = useRef<HTMLInputElement>(null);
  const { t } = useT();
  const toast = useToast();
  // No Undo: to lose, the server refuses a goal that is not below the current body fat.
  const removeFatGoal = async (p: ProfileResponse) => {
    try {
      await saveProfile(db, {
        profile: { ...p.profile, targetFatPct: null },
        manual: p.manual,
      });
      toast({ text: t('weight_screen.fat_goal.removed') });
      return true;
    } catch {
      toast({ text: t('save.error') });
      return false;
    }
  };

  return (
    <>
      {NATIVE && <SyncPull />}
      {/* Picked here, in the tap's gesture; the import opens on its columns step (OCT-1100). */}
      {/* The demo has no import route (ADR-0043 §5), so no row either. */}
      {!DEMO && (
        <input
          ref={file}
          type="file"
          accept=".csv,text/csv"
          hidden
          aria-hidden="true"
          tabIndex={-1}
          data-testid="weighings-file"
          onChange={(event) => {
            const picked = event.target.files?.[0];
            event.target.value = '';
            if (picked)
              navigate(IMPORT_PATH, { state: { [IMPORT_FILE_STATE]: picked } });
          }}
        />
      )}
      <WeightView
        today={today}
        units={units}
        weighings={weighings}
        profile={profile}
        online={online}
        onAdd={() => setSheet(null)}
        onEdit={setSheet}
        onSetGoal={onSetGoal}
        onProfile={() => navigate('/profile')}
        days={days}
        offer={<NormOffer today={today} days={days} />}
        normKcal={norm === undefined ? undefined : (norm?.kcal ?? null)}
        maintenance={maintenance}
        keptGoal={keptGoal}
        onRemoveFatGoal={profile && (() => removeFatGoal(profile))}
        onHealth={NATIVE ? () => navigate(HEALTH_PATH) : undefined}
        onImport={DEMO ? undefined : () => file.current?.click()}
      />
      {profile && weighings && (
        <WeighInSheet
          open={sheet !== undefined}
          onClose={() => setSheet(undefined)}
          today={today}
          units={units}
          weighings={weighings}
          profile={profile}
          edit={sheet ?? undefined}
          onPut={(date, kg, fat) => putWeighing(db, date, kg, fat)}
          onDelete={(date) => deleteWeighing(db, date)}
        />
      )}
    </>
  );
}
