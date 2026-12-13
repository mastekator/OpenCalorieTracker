import { Fragment, useLayoutEffect, useRef } from 'react';
import './WheelPicker.css';

export type WheelOption = { value: number; text: string };
export type WheelColumn = {
  key: string;
  /** Accessible name of the column: Day, Month, Height… */
  label: string;
  /** Only allowed values: the wheel cannot show anything else. */
  options: WheelOption[];
  value: number;
  unit?: string;
  align?: 'start' | 'center' | 'end';
};

type Props = {
  columns: WheelColumn[];
  /** Fires only on a user's scroll, tap or key, never on the starting position. */
  onChange: (key: string, value: number) => void;
  disabled?: boolean;
};

/** iOS-like wheel: native scrolling with scroll-snap, one spinbutton per column (OCT-984). */
export function WheelPicker({ columns, onChange, disabled }: Props) {
  return (
    <div className={`wheel${disabled ? ' wheel--off' : ''}`}>
      {columns.map((c) => (
        <Fragment key={c.key}>
          <Column
            column={c}
            disabled={disabled}
            onPick={(v) => onChange(c.key, v)}
          />
          {c.unit && <span className="wheel__unit">{c.unit}</span>}
        </Fragment>
      ))}
    </div>
  );
}

const reducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, n));
// Degrees of tilt per row away from the middle, and the perspective that gives a drum look.
const TILT_DEG = 24;
const PERSPECTIVE = '600px';
// Fallback for browsers without scrollend (Safari before 18).
const SETTLE_MS = 100;

function Column({
  column,
  disabled,
  onPick,
}: {
  column: WheelColumn;
  disabled?: boolean;
  onPick: (value: number) => void;
}) {
  const { label, options, value, align = 'center' } = column;
  const ref = useRef<HTMLDivElement>(null);
  const touched = useRef(false);
  const smooth = useRef(false);
  const frame = useRef(0);
  const timer = useRef(0);
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const last = options.length - 1;
  // Read by the scroll timer, which may outlive the render that set it.
  const latest = useRef({ options, value, onPick });
  latest.current = { options, value, onPick };

  const rowHeight = (el: HTMLElement) =>
    el.firstElementChild?.getBoundingClientRect().height ?? 0;

  const draw = () => {
    frame.current = 0;
    const el = ref.current;
    const h = el && rowHeight(el);
    if (!el || !h) return;
    const pos = el.scrollTop / h;
    const flat = reducedMotion();
    const rows = el.children;
    for (
      let k = Math.max(0, Math.floor(pos) - 4);
      k < Math.min(rows.length, pos + 5);
      k++
    ) {
      const d = k - pos;
      const s = (rows[k]?.firstElementChild as HTMLElement).style;
      s.transform = flat
        ? ''
        : `perspective(${PERSPECTIVE}) rotateX(${-d * TILT_DEG}deg) scale(${1 - Math.min(Math.abs(d), 3) * 0.05})`;
      s.opacity = String(Math.max(0.25, 1 - Math.abs(d) * 0.3));
    }
  };

  // Keep the scroll position on the value: on mount, after a key, a tap or a clamped date.
  useLayoutEffect(() => {
    const sync = () => {
      const el = ref.current;
      const h = el && rowHeight(el);
      if (!el || !h) return false;
      if (Math.round(el.scrollTop / h) !== index)
        el.scrollTo({
          top: index * h,
          behavior: smooth.current && !reducedMotion() ? 'smooth' : 'auto',
        });
      smooth.current = false;
      draw();
      return true;
    };
    if (sync()) return;
    // Not laid out yet: a Sheet opens its dialog after the children's layout effects.
    const f = requestAnimationFrame(sync);
    return () => cancelAnimationFrame(f);
  }, [index, options.length]);

  const settle = () => {
    clearTimeout(timer.current);
    const el = ref.current;
    const h = el && rowHeight(el);
    if (!el || !h || !touched.current) return;
    const { options, value, onPick } = latest.current;
    const o =
      options[clamp(Math.round(el.scrollTop / h), 0, options.length - 1)];
    if (o && o.value !== value) onPick(o.value);
  };

  const onScroll = () => {
    if (!frame.current) frame.current = requestAnimationFrame(draw);
    clearTimeout(timer.current);
    if (touched.current) timer.current = window.setTimeout(settle, SETTLE_MS);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step: Record<string, number> = {
      ArrowUp: index + 1,
      ArrowDown: index - 1,
      PageUp: index + 5,
      PageDown: index - 5,
      Home: 0,
      End: last,
    };
    const to = step[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const o = options[clamp(to, 0, last)];
    if (o && o.value !== value) onPick(o.value);
  };

  const touch = () => {
    touched.current = true;
  };
  const current = options[index];

  return (
    <div
      ref={ref}
      className={`wheel__col wheel__col--${align}`}
      role="spinbutton"
      aria-label={label}
      aria-valuenow={current?.value}
      aria-valuetext={current?.text}
      aria-valuemin={options[0]?.value}
      aria-valuemax={options[last]?.value}
      aria-disabled={disabled || undefined}
      tabIndex={disabled ? undefined : 0}
      onScroll={onScroll}
      // Snap has settled; the timer in onScroll covers browsers without scrollend.
      onScrollEnd={settle}
      onPointerDown={touch}
      onWheel={touch}
      onTouchStart={touch}
      onKeyDown={disabled ? undefined : onKeyDown}
    >
      {options.map((o) => (
        <div
          key={o.value}
          className="wheel__row"
          onClick={
            disabled
              ? undefined
              : () => {
                  smooth.current = true;
                  // Tapping the middle row confirms the start value too (OCT-984).
                  onPick(o.value);
                }
          }
        >
          <span>{o.text}</span>
        </div>
      ))}
    </div>
  );
}
