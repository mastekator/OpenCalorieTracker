import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { ChevronRight } from 'lucide-react';
import { daysBetween, type Units, type Weighing } from '@oct/shared';
import { useT } from '../../i18n';
import { useWeightFormat } from './format';
import {
  goalLabelSpot,
  nearest,
  weightAxis,
  xTicks,
  type Stroke,
} from './weightScale';
import './WeightChart.css';
import { SEP } from '../../i18n/translate';

/** Above this many dots they merge into a band: only the trend is drawn (ADR-0016 §6). */
export const MAX_DOTS = 400;
/** The SVG layer is stretched to the plot; its own units are 0..1000 both ways. */
const S = 1000;

type Props = {
  /** Weighings in the period, by date ascending, at least one. */
  points: readonly Weighing[];
  /** Trend at each of `points` (kg); null below three weighings in the whole history. */
  trend: readonly number[] | null;
  /** First day of the x axis (`axisStart`); the last is today. */
  start: string;
  today: string;
  units: Units;
  /** Goal weight, kg, or with `fat` the goal percentage; the axis widens to show it (AC-9.24). */
  target: number | null;
  /** The whole picture in one phrase for screen readers. */
  label: string;
  /** Date of the picked weighing: tip, line and ring. */
  selected: string | null;
  onSelect: (date: string | null) => void;
  /** Opens the weighing in the edit sheet. */
  onEdit: (date: string) => void;
  /** The planned weight at `start` and `today`, kg: a dashed line (report, OCT-153 2.8). */
  plan?: { fromKg: number; toKg: number } | null;
  /** Dates of weighings ringed in warning, e.g. jumps. */
  marked?: readonly string[];
  /**
   * Body fat (OCT-1098): values are `bodyFatPct` and `trend` is in percent, never converted to
   * pounds; the dots are hollow. Pass only weighings with body fat.
   */
  fat?: boolean;
};

/** The goal label, its plot and the strokes around it in px, kept in step with their sizes. */
function useLabelSizes(ref: RefObject<HTMLSpanElement | null>, on: boolean) {
  const [sizes, setSizes] = useState<ReturnType<typeof labelSizes>>();
  // Before paint, so the label does not jump on the first show.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!on || !el || typeof ResizeObserver === 'undefined') return;
    const measure = () => setSizes(labelSizes(el));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    ro.observe(el.parentElement!);
    return () => ro.disconnect();
  }, [ref, on]);
  return sizes;
}

function labelSizes(el: HTMLElement) {
  const style = getComputedStyle(el);
  const px = (token: string) => parseFloat(style.getPropertyValue(token)) || 0;
  const plot = el.parentElement!.getBoundingClientRect();
  const label = el.getBoundingClientRect();
  const last = el.parentElement!.querySelector('.wchart__last')!;
  return {
    plot: { width: plot.width, height: plot.height },
    label: {
      width: label.width,
      height: label.height,
      gap: px('--space-1'),
    },
    pointR: px('--weight-point-r'),
    ringWidth: px('--weight-ring-width'),
    trendWidth: px('--weight-trend-width'),
    lastR: last.getBoundingClientRect().width / 2,
  };
}

/**
 * Weight over a period (OCT-189 §3): pale dots, the trend line, the dashed goal, values on the
 * right. Lines are one stretched SVG with non-scaling strokes (dots are zero-length round caps),
 * labels and markers are HTML on top, so text never stretches. Touch or drag picks the nearest
 * weighing and shows a tip that opens it; a mouse hovers to pick and clicks to open; the keyboard
 * moves with ←/→ and opens with Enter.
 */
export function WeightChart({
  points,
  trend,
  start,
  today,
  units,
  target,
  label,
  selected,
  onSelect,
  onEdit,
  plan = null,
  marked = [],
  fat = false,
}: Props) {
  const { t, locale } = useT();
  const f = useWeightFormat(units);
  const root = useRef<HTMLDivElement>(null);
  // The press in progress: the pick before it, the weighing pressed, a drag to another one.
  const press = useRef<{
    before: string | null;
    date: string;
    moved: boolean;
  } | null>(null);

  // A tapped tip closes on a tap outside the chart or on Esc.
  useEffect(() => {
    if (!selected) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) onSelect(null);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [selected, onSelect]);

  const goalLabel = useRef<HTMLSpanElement>(null);
  const sizes = useLabelSizes(goalLabel, target !== null);

  const span = Math.max(daysBetween(start, today), 1);
  const days = points.map((p) => daysBetween(start, p.date));
  const xOf = (day: number) => day / span;
  const values = points.map((p) => (fat ? p.bodyFatPct! : f.shown(p.weightKg)));
  const trendValues = (fat ? trend : trend?.map(f.shown)) ?? [];
  const valueText = (p: Weighing) =>
    fat ? f.fat(p.bodyFatPct!) : f.weight(p.weightKg);
  const goal = target === null || fat ? target : f.shown(target);
  const planValues = plan ? [f.shown(plan.fromKg), f.shown(plan.toKg)] : [];
  const axis = weightAxis([
    ...values,
    ...trendValues,
    ...planValues,
    ...(goal === null ? [] : [goal]),
  ]);
  const yOf = (v: number) => (axis.hi - v) / (axis.hi - axis.lo);
  const at = (i: number) => `${xOf(days[i]!) * S} ${yOf(values[i]!) * S}`;
  const pct = (share: number) => `${share * 100}%`;

  const last = points.length - 1;
  const sel =
    selected === null ? -1 : points.findIndex((p) => p.date === selected);

  const pick = (e: ReactPointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = nearest(days, ((e.clientX - r.left) / (r.width || 1)) * span);
    const date = points[i]!.date;
    if (date !== selected) onSelect(date);
    return date;
  };

  const labelSpot = () => {
    // Not measured yet: nothing is painted before the layout effect.
    if (goal === null || !sizes) return { side: 'left', below: false };
    const { plot, label, pointR, ringWidth, trendWidth, lastR } = sizes;
    const px = (i: number, v: number) =>
      [xOf(days[i]!) * plot.width, yOf(v) * plot.height] as const;
    const dots = values.map((v, i) => px(i, v));
    const strokes: Stroke[] = [{ points: [dots[last]!], r: lastR }];
    if (points.length <= MAX_DOTS)
      for (const dot of dots)
        strokes.push({ points: [dot], r: pointR + (fat ? ringWidth : 0) });
    strokes.push({
      points: trendValues.map((v, i) => px(i, v)),
      r: trendWidth / 2,
    });
    return goalLabelSpot(plot, label, yOf(goal) * plot.height, strokes);
  };
  const spot = labelSpot();

  const formats = {
    day: { day: 'numeric' },
    day_month: { day: 'numeric', month: 'short' },
    month: { month: 'short' },
    year: { year: 'numeric' },
  } as const;
  const ticks = xTicks(start, today).map(({ date, kind }) => {
    const x = xOf(daysBetween(start, date));
    // Days centre on their date, flush near an edge; months and years start at their tick.
    const align =
      kind === 'day' || kind === 'day_month'
        ? x < 0.06
          ? 'start'
          : x > 0.94
            ? 'end'
            : 'center'
        : x > 0.9
          ? null
          : 'tick';
    const text = new Intl.DateTimeFormat(locale, {
      timeZone: 'UTC',
      ...formats[kind],
    }).format(new Date(`${date}T00:00:00Z`));
    return { date, x, align, text };
  });

  const axisLabel = (v: number) =>
    axis.step < 1 ? f.n1(v) : new Intl.NumberFormat(locale).format(v);

  return (
    <div ref={root} className={fat ? 'wchart wchart--fat' : 'wchart'}>
      <div className="wchart__body">
        <div
          className="wchart__area"
          // Not on the plot: the tip lies beside it, so moving onto the tip would close it.
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse' && !press.current) onSelect(null);
          }}
        >
          <div
            className="wchart__plot"
            role="img"
            aria-label={label}
            tabIndex={0}
            onPointerDown={(e) => {
              // Keeps the moves coming when the finger leaves the plot (absent in jsdom).
              e.currentTarget.setPointerCapture?.(e.pointerId);
              press.current = { before: selected, date: pick(e), moved: false };
            }}
            onPointerMove={(e) => {
              const p = press.current;
              if (p) {
                if (pick(e) !== p.date) p.moved = true;
              } else if (e.pointerType === 'mouse') pick(e);
            }}
            onPointerUp={(e) => {
              const p = press.current;
              press.current = null;
              if (!p) return;
              const date = pick(e);
              // A mouse opens at once; a finger opens on a second tap of the same weighing.
              if (e.pointerType === 'mouse' || (!p.moved && p.before === date))
                onEdit(date);
            }}
            onPointerCancel={() => {
              // The browser took the gesture for a scroll: put the pick back.
              if (press.current) onSelect(press.current.before);
              press.current = null;
            }}
            onKeyDown={(e) => {
              const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
              if (step) {
                e.preventDefault();
                const i =
                  sel < 0 ? last : Math.min(Math.max(sel + step, 0), last);
                onSelect(points[i]!.date);
              } else if (e.key === 'Enter' && sel >= 0)
                onEdit(points[sel]!.date);
              else if (e.key === 'Escape' && sel >= 0) onSelect(null);
            }}
          >
            <svg
              className="wchart__svg"
              viewBox={`0 0 ${S} ${S}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {axis.ticks.map((v) => (
                <line
                  key={v}
                  className="wchart__grid"
                  x1={0}
                  x2={S}
                  y1={yOf(v) * S}
                  y2={yOf(v) * S}
                />
              ))}
              {goal !== null && (
                <line
                  className="wchart__goal"
                  x1={0}
                  x2={S}
                  y1={yOf(goal) * S}
                  y2={yOf(goal) * S}
                />
              )}
              {plan && (
                <line
                  className="wchart__plan"
                  x1={0}
                  x2={S}
                  y1={yOf(planValues[0]!) * S}
                  y2={yOf(planValues[1]!) * S}
                />
              )}
              {points.length > 1 && points.length <= MAX_DOTS && (
                <path
                  className="wchart__dots"
                  d={points.map((_, i) => `M${at(i)}h0`).join('')}
                />
              )}
              {fat && points.length > 1 && points.length <= MAX_DOTS && (
                <path
                  className="wchart__holes"
                  d={points.map((_, i) => `M${at(i)}h0`).join('')}
                />
              )}
              {trend && points.length > 1 && (
                <path
                  className="wchart__trend"
                  d={trendValues
                    .map(
                      (v, i) =>
                        `${i ? 'L' : 'M'}${xOf(days[i]!) * S} ${yOf(v) * S}`,
                    )
                    .join('')}
                />
              )}
            </svg>
            <div className="wchart__ticks" aria-hidden="true">
              {ticks.map(({ date, x }) => (
                <i key={date} style={{ left: pct(x) }} />
              ))}
            </div>
            {goal !== null && (
              <span
                ref={goalLabel}
                className={`wchart__goal-label wchart__goal-label--${
                  spot
                    ? `${spot.side} wchart__goal-label--${spot.below ? 'below' : 'above'}`
                    : 'none'
                }`}
                aria-hidden="true"
                style={{ top: pct(yOf(goal)) }}
              >
                {t('weight_screen.goal', {
                  weight: fat ? f.fat01(goal) : f.n01(goal),
                })}
              </span>
            )}
            {sel >= 0 && (
              <span
                className="wchart__cross"
                aria-hidden="true"
                style={{ left: pct(xOf(days[sel]!)) }}
              />
            )}
            <span
              className="wchart__last"
              aria-hidden="true"
              style={{
                left: pct(xOf(days[last]!)),
                top: pct(yOf(values[last]!)),
              }}
            />
            {points.map(
              (p, i) =>
                marked.includes(p.date) && (
                  <span
                    key={p.date}
                    className="wchart__mark"
                    aria-hidden="true"
                    style={{
                      left: pct(xOf(days[i]!)),
                      top: pct(yOf(values[i]!)),
                    }}
                  />
                ),
            )}
            {sel >= 0 && (
              <span
                className="wchart__ring"
                aria-hidden="true"
                style={{
                  left: pct(xOf(days[sel]!)),
                  top: pct(yOf(values[sel]!)),
                }}
              />
            )}
          </div>
          {sel >= 0 && (
            <button
              type="button"
              className="wchart__tip"
              tabIndex={-1}
              aria-hidden="true"
              style={{
                left: pct(xOf(days[sel]!)),
                top: pct(yOf(values[sel]!)),
                translate: `${-Math.round(xOf(days[sel]!) * 100)}% 0`,
              }}
              onClick={() => onEdit(points[sel]!.date)}
            >
              {f.day(points[sel]!.date)}
              {SEP}
              <b>{valueText(points[sel]!)}</b>
              <span className="wchart__tip-go">
                {t('weight_screen.edit')}
                <ChevronRight aria-hidden="true" />
              </span>
            </button>
          )}
        </div>
        <span className="wchart__live" aria-live="polite">
          {sel >= 0 &&
            `${f.day(points[sel]!.date)}${SEP}${valueText(points[sel]!)}`}
        </span>
        <ol className="wchart__axis" aria-hidden="true">
          {axis.ticks.map((v) => (
            <li key={v} style={{ top: pct(yOf(v)) }}>
              {axisLabel(v)}
            </li>
          ))}
        </ol>
        <ol className="wchart__months" aria-hidden="true">
          {ticks.map(
            ({ date, x, align, text }) =>
              align && (
                <li
                  key={date}
                  className={`wchart__x--${align}`}
                  style={{ left: pct(x) }}
                >
                  {text}
                </li>
              ),
          )}
        </ol>
      </div>
    </div>
  );
}
