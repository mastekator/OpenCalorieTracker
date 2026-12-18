import { useEffect, useRef, useState } from 'react';
import './PullRefresh.css';

/** A pull this far (px, after damping) refreshes on release. */
export const PULL_PX = 64;
const SLOP_PX = 8;

/**
 * Pull to refresh (ADR-0066 §5), app build only: a pull down from the top of the page runs
 * `onRefresh`. Not over an open sheet or dialog, and not for a sideways move (swipe rows, carousels).
 * The page's own scroll is stopped only while the pull is really pulling.
 */
export function PullRefresh({
  onRefresh,
  label,
  busyLabel,
  initialBusy = false,
}: {
  onRefresh: () => Promise<unknown>;
  /** Shown under the spinner while it runs; absent — the spinner only. */
  label?: string;
  /** Read by screen readers while it runs. */
  busyLabel: string;
  /** Stories: the running state. */
  initialBusy?: boolean;
}) {
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(initialBusy);
  const refresh = useRef(onRefresh);
  refresh.current = onRefresh;
  useEffect(() => {
    if (busy) return;
    let from: { x: number; y: number } | undefined;
    let pulling = false;
    let dist = 0;
    const start = (e: TouchEvent) => {
      from = undefined;
      pulling = false;
      dist = 0;
      if (
        e.touches.length !== 1 ||
        window.scrollY > 0 ||
        document.querySelector('dialog[open]')
      )
        return;
      from = { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY };
    };
    const move = (e: TouchEvent) => {
      if (!from) return;
      const dx = e.touches[0]!.clientX - from.x;
      const dy = e.touches[0]!.clientY - from.y;
      if (!pulling) {
        if (Math.abs(dx) < SLOP_PX && Math.abs(dy) < SLOP_PX) return;
        // Sideways or up: not a pull, for the rest of this touch.
        if (dy <= 0 || Math.abs(dx) >= dy) return void (from = undefined);
        pulling = true;
      }
      e.preventDefault();
      dist = Math.max(0, Math.min(dy / 2, PULL_PX * 1.5));
      setPull(dist);
    };
    const end = () => {
      if (!pulling) return void (from = undefined);
      from = undefined;
      pulling = false;
      setPull(0);
      if (dist < PULL_PX) return;
      setBusy(true);
      void refresh
        .current()
        .catch(() => undefined)
        .finally(() => setBusy(false));
    };
    window.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchmove', move, { passive: false });
    window.addEventListener('touchend', end);
    window.addEventListener('touchcancel', end);
    return () => {
      window.removeEventListener('touchstart', start);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', end);
      window.removeEventListener('touchcancel', end);
    };
  }, [busy]);
  // The page's own bounce would fight the pull.
  useEffect(() => {
    const root = document.documentElement.style;
    root.overscrollBehaviorY = 'contain';
    return () => void (root.overscrollBehaviorY = '');
  }, []);
  if (!busy && !pull) return null;
  return (
    <div
      className="pull-refresh"
      style={busy ? undefined : { blockSize: pull }}
      role="status"
      aria-label={busy ? busyLabel : undefined}
    >
      <i
        className={`pull-refresh__spin${busy ? ' pull-refresh__spin--busy' : ''}`}
        aria-hidden="true"
        style={busy ? undefined : { opacity: Math.min(1, pull / PULL_PX) }}
      />
      {busy && label && <span>{label}</span>}
    </div>
  );
}
