import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  burnedAverage,
  burnedBar,
  type BurnedChartStyle,
  type DayTotals,
  type EnergyDay,
} from '@oct/shared';
import { ChartColumn } from 'lucide-react';
import { useT } from '../../i18n';
import { NB } from '../weight/format';
import { barOf, chartScale, trend } from './chartScale';
import './KcalChart.css';

type Props = {
  /** Every day of the period in order, empty days as zeros (`/api/summary` shape). */
  days: readonly DayTotals[];
  /** Daily kcal norm; null hides the norm line, the overrun and the legend for it (7.5). */
  norm: number | null;
  /** Local date; later days are future: no bar, disabled label. */
  today: string;
  mode: 'week' | 'month';
  /** Opens the day in the diary (AC-3.5). */
  onOpenDay: (date: string) => void;
  /** Active energy of the period's days that have it (ADR-0048 §7); none keeps the chart as before. */
  burned?: readonly EnergyDay[];
  /** View of the burned share (design OCT-164); none draws it inside the bar. */
  style?: BurnedChartStyle;
};

/** Month ticks; ticks within 2 days of today give way to today's own (OCT-19 §4). */
const TICKS = [1, 5, 10, 15, 20, 25, 30];
const dayOf = (date: string) => Number(date.slice(8));

/** Column under `x` px of a `width` px plot of `count` columns, capped to the last past day (OCT-168). */
export const dayAt = (
  x: number,
  width: number,
  count: number,
  lastPast: number,
) => Math.max(0, Math.min(Math.floor((x / width) * count) || 0, lastPast));

const isTouch = (e: ReactPointerEvent) =>
  e.pointerType === 'touch' || e.pointerType === 'pen';

/**
 * Kcal by day as HTML/CSS bars (ADR-0010): accent up to the norm, hatched overrun above it,
 * dashed norm line, clipped bars past `2 × norm`. Week: a tap opens the day. Month: the first
 * tap shows the value, the second opens the day. A mouse hover shows the value in both.
 * Touch works on the whole plot, gaps included: a tap picks the nearest day, a drag only moves
 * the tip (OCT-168). The bar buttons stay for the keyboard, a mouse and a screen reader.
 */
export function KcalChart({
  days,
  norm,
  today,
  mode,
  onOpenDay,
  burned = [],
  style,
}: Props) {
  const { t, num, locale } = useT();
  const [tip, setTip] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  // The touch gesture in progress: the tip before it, the day under the finger, a drag across days.
  const gesture = useRef<{
    before: string | null;
    date: string;
    moved: boolean;
  } | null>(null);
  // pointerType of the last pointerdown until its click: a touch click is handled on the plot.
  const lastDown = useRef<string | null>(null);
  // A tapped tip closes on a tap outside the chart or on Esc (OCT-19 7.3).
  useEffect(() => {
    if (!tip) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setTip(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setTip(null);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [tip]);
  const past = days.filter((d) => d.date <= today);
  const burnedOf = new Map(burned.map((d) => [d.date, d.activeKcal]));
  const hasBurned = burned.length > 0;
  const average = burnedAverage(burned, today);
  // Every view but «inside the bar» draws burned in its own band on its own scale.
  const view = hasBurned ? (style ?? 'inBar') : 'inBar';
  const apart = view !== 'inBar';
  const lines = view === 'lines';
  const top = chartScale(
    [
      ...past.map((d) => d.kcal),
      ...(apart ? [] : burned.map((d) => d.activeKcal)),
    ],
    norm,
  );
  const burnedTop = Math.max(1, ...burned.map((d) => d.activeKcal)) * 1.08;
  // «Lines»: a day without meals or burned data is a gap, today a point apart (still in progress).
  const eatenAt = (d: DayTotals) =>
    d.date > today || d.meals === 0 ? null : barOf(d.kcal, norm, top).height;
  const burnedAt = (d: DayTotals) => {
    const b = d.date > today ? undefined : burnedOf.get(d.date);
    return b === undefined ? null : b / burnedTop;
  };
  const beforeToday = (at: (d: DayTotals) => number | null) =>
    days.map((d) => (d.date < today ? at(d) : null));
  const dot = (d: DayTotals, at: number | null, burnedDot = false) =>
    at !== null && (
      <span
        className={`kchart__dot${burnedDot ? ' kchart__dot--burned' : ''}${d.date === today ? ' kchart__dot--today' : ''}`}
        style={{ bottom: `${at * 100}%` }}
      />
    );
  const trendBox = `0 0 ${days.length} 100`;
  const empty = past.every((d) => d.meals === 0);
  const format = (date: string, options: Intl.DateTimeFormatOptions) => {
    const s = new Intl.DateTimeFormat(locale, {
      ...options,
      timeZone: 'UTC',
    }).format(new Date(`${date}T00:00:00Z`));
    // «пн» → «Пн», as in the design.
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const dayName = (date: string) =>
    format(date, { weekday: 'short', day: 'numeric', month: 'short' });
  const todayN = days.some((d) => d.date === today) ? dayOf(today) : null;
  const tick = (date: string) =>
    date === today ||
    (TICKS.includes(dayOf(date)) &&
      (todayN === null || Math.abs(todayN - dayOf(date)) > 2));

  /** Gives way to today's label too when the text is large (KcalChart.css). */
  const near = (date: string) =>
    todayN !== null && date !== today && Math.abs(todayN - dayOf(date)) < 5;

  const tipText = (tip: string, b: number | undefined) =>
    b === undefined ? tip : t('chart.tip_burned', { tip, b: num(b) });
  const tipIndex = days.findIndex((d) => d.date === tip);
  const tipDay = days[tipIndex];
  // The date stays on one line when the tip wraps.
  const tipName = tipDay && dayName(tipDay.date).replaceAll(' ', NB);
  const n = { norm: norm === null ? '' : num(norm) };
  const dateAt = (e: ReactPointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    // Past days lead the period, and the handlers run only when there is one.
    return past[
      dayAt(e.clientX - r.left, r.width, days.length, past.length - 1)
    ]!.date;
  };

  return (
    <div ref={root} className={`kchart kchart--${mode} kchart--${view}`}>
      <div
        className="kchart__plot"
        onPointerDown={(e) => {
          lastDown.current = e.pointerType;
          if (!isTouch(e) || past.length === 0) return;
          // Keeps the move events coming when the finger leaves the bar (absent in jsdom).
          e.currentTarget.setPointerCapture?.(e.pointerId);
          const date = dateAt(e);
          gesture.current = { before: tip, date, moved: false };
          setTip(date);
        }}
        onPointerMove={(e) => {
          const g = gesture.current;
          if (!g) return;
          const date = dateAt(e);
          if (date === g.date) return;
          gesture.current = { ...g, date, moved: true };
          setTip(date);
        }}
        onPointerUp={() => {
          const g = gesture.current;
          gesture.current = null;
          if (g && !g.moved && (mode === 'week' || g.before === g.date))
            onOpenDay(g.date);
        }}
        onPointerCancel={() => {
          // The browser took the gesture for a scroll: open nothing, put the tip back.
          if (gesture.current) setTip(gesture.current.before);
          gesture.current = null;
          lastDown.current = null;
        }}
        // Bubbles after the bar's own onClick, so the bar still sees the touch flag.
        onClick={() => {
          lastDown.current = null;
        }}
      >
        {lines && (
          <svg
            className="kchart__trend"
            viewBox={trendBox}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              className="kchart__trend-area"
              d={trend(beforeToday(eatenAt), 100, 100, true)}
            />
            <path d={trend(beforeToday(eatenAt), 100, 100)} />
          </svg>
        )}
        {norm !== null && (
          <span
            className="kchart__norm"
            style={{ bottom: `${(norm / top) * 100}%` }}
          />
        )}
        <ol
          className="kchart__bars"
          role="list"
          aria-label={
            hasBurned
              ? norm === null
                ? t('chart.a11y_burned_no_norm')
                : t('chart.a11y_burned', n)
              : norm === null
                ? t('chart.a11y_no_norm')
                : t('chart.a11y', n)
          }
        >
          {days.map((d) => {
            const day = dayName(d.date);
            if (d.date > today)
              return (
                <li key={d.date} className="kchart__col">
                  <span role="img" aria-label={t('chart.future', { day })} />
                </li>
              );
            const bar = barOf(d.kcal, norm, top);
            const k = num(d.kcal);
            const b = burnedOf.get(d.date);
            const layer = apart ? null : burnedBar(d.kcal, b, top);
            const eatenLabel =
              norm === null
                ? t('chart.bar_no_norm', { day, k })
                : bar.over
                  ? t('chart.bar_over', { day, k, ...n, n: num(d.kcal - norm) })
                  : t('chart.bar', { day, k, ...n });
            const label = !hasBurned
              ? eatenLabel
              : b === undefined
                ? t('chart.bar_burned_none', { bar: eatenLabel })
                : t('chart.bar_burned', { bar: eatenLabel, b: num(b) });
            return (
              <li key={d.date} className="kchart__col">
                <button
                  type="button"
                  className="kchart__hit"
                  aria-label={label}
                  aria-current={d.date === today ? 'date' : undefined}
                  data-tip={d.date === tip || undefined}
                  onClick={() => {
                    if (
                      lastDown.current === 'touch' ||
                      lastDown.current === 'pen'
                    )
                      return;
                    if (mode === 'week' || tip === d.date) onOpenDay(d.date);
                    else setTip(d.date);
                  }}
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') setTip(d.date);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'mouse') setTip(null);
                  }}
                >
                  {lines && dot(d, eatenAt(d))}
                  <span
                    hidden={lines}
                    className={`kchart__bar${d.kcal > 0 ? '' : ' kchart__bar--zero'}`}
                    style={{ height: `${bar.height * 100}%` }}
                  >
                    {bar.over && (
                      <span
                        className="kchart__over"
                        style={{ height: `${(1 - bar.fill) * 100}%` }}
                      />
                    )}
                    {layer && layer.inside > 0 && (
                      <span
                        className="kchart__burned"
                        style={{ height: `${layer.inside * 100}%` }}
                      />
                    )}
                    {bar.clipped && <span className="kchart__clip" />}
                  </span>
                  {layer && layer.above > 0 && (
                    <span
                      className="kchart__burned-over"
                      style={{
                        bottom: `${bar.height * 100}%`,
                        height: `${layer.above * 100}%`,
                      }}
                    />
                  )}
                </button>
              </li>
            );
          })}
        </ol>
        {empty && (
          <span className="kchart__empty">
            <ChartColumn aria-hidden="true" />
            {t(mode === 'week' ? 'chart.empty.week' : 'chart.empty.month')}
          </span>
        )}
        {tipDay && (
          <span
            className="kchart__tip"
            aria-hidden="true"
            style={{
              left: `${((tipIndex + 0.5) / days.length) * 100}%`,
              translate: `${-Math.round(((tipIndex + 0.5) / days.length) * 100)}% 0`,
            }}
          >
            {tipText(
              norm === null
                ? t('chart.tip_no_norm', {
                    day: tipName!,
                    k: num(tipDay.kcal),
                  })
                : t('chart.tip', {
                    day: tipName!,
                    k: num(tipDay.kcal),
                    ...n,
                  }),
              burnedOf.get(tipDay.date),
            )}
          </span>
        )}
      </div>
      {view === 'bands' && (
        <p className="kchart__band-title" aria-hidden="true">
          {t('chart.style.bands.band')}
        </p>
      )}
      {apart && (
        // The bar buttons above already read out burned per day.
        <div
          className={`kchart__band kchart__band--${view}`}
          aria-hidden="true"
        >
          {lines && (
            <svg
              className="kchart__trend kchart__trend--burned"
              viewBox={trendBox}
              preserveAspectRatio="none"
            >
              <path d={trend(beforeToday(burnedAt), 100, 100)} />
            </svg>
          )}
          <ol className="kchart__down">
            {days.map((d) => {
              const at = burnedAt(d);
              return (
                <li key={d.date} className="kchart__col">
                  {lines
                    ? dot(d, at, true)
                    : d.date <= today &&
                      (at !== null || view === 'bands') && (
                        <span
                          className={`kchart__down-bar${at === null ? ' kchart__down-bar--none' : ''}`}
                          style={{ height: `${(at ?? 0) * 100}%` }}
                        />
                      )}
                </li>
              );
            })}
          </ol>
        </div>
      )}
      <ol className="kchart__axis" aria-hidden="true">
        {days.map((d) => {
          const state =
            d.date === today
              ? ' kchart__label--today'
              : d.date > today
                ? ' kchart__label--future'
                : '';
          if (mode === 'month')
            return (
              <li
                key={d.date}
                className={`kchart__label${state}${near(d.date) ? ' kchart__label--near' : ''}`}
              >
                {tick(d.date) ? dayOf(d.date) : ''}
              </li>
            );
          const over = barOf(d.kcal, norm, top).over;
          return (
            <li key={d.date} className={`kchart__label${state}`}>
              {format(d.date, { weekday: 'short' })}
              <b>{dayOf(d.date)}</b>
              <em className={over ? 'kchart__over-value' : undefined}>
                {d.date > today ? '' : num(d.kcal)}
              </em>
            </li>
          );
        })}
      </ol>
      <div className="kchart__legend" aria-hidden="true">
        <span>
          <i className="kchart__key" />
          {t('chart.legend.eaten')}
        </span>
        {hasBurned && (
          <span>
            <i className="kchart__key kchart__key--burned" />
            {t('chart.legend.burned')}
          </span>
        )}
        {norm !== null && (
          <>
            <span>
              <i className="kchart__key kchart__key--norm" />
              {t('chart.legend.norm', n)}
            </span>
            {/* Lines draw no overrun hatching, so no key for it. */}
            {!lines && (
              <span>
                <i className="kchart__key kchart__key--over" />
                {t('chart.legend.over')}
              </span>
            )}
          </>
        )}
      </div>
      {average && (
        <p className="kchart__avg">
          <b>{t('chart.burned_avg', { k: num(average.kcal) })}</b>
          {t('chart.burned_avg_days', { count: average.days })}
        </p>
      )}
    </div>
  );
}
