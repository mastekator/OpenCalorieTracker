import { useRef, useState, type PointerEvent } from 'react';

/** Pointer travel before a press on the handle becomes a drag, px. */
const DRAG_SLOP = 6;

type Options = {
  /** 0-based position of this row among the rows with a handle. */
  index: number;
  /** Dragging the handle over another row's middle. */
  onMove: (to: number) => void;
  /** Tap on the handle (also Enter / Space / VoiceOver), not the click that ends a drag. */
  onTap: () => void;
  /** The pointer is released after a drag. */
  onEnd?: () => void;
};

/**
 * Drag a list row by its handle (OCT-160 2.4, OCT-144 2.1). Spread `handle` on the handle button;
 * the row is its closest <li>, its siblings are the <li>s that hold a handle too.
 */
export function useDragReorder({ index, onMove, onTap, onEnd }: Options) {
  const dragged = useRef(false);
  const [dragging, setDragging] = useState(false);
  // Read by the window listeners of a drag in progress, which outlive this render.
  const latest = useRef({ index, onMove, onEnd });
  latest.current = { index, onMove, onEnd };

  // Listeners on window, not pointer capture: reordering moves this row in the DOM, which drops a capture.
  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    const self = e.currentTarget.closest('li');
    const startY = e.clientY;
    let moved = false;
    dragged.current = false;
    const move = (ev: globalThis.PointerEvent) => {
      if (!moved && Math.abs(ev.clientY - startY) < DRAG_SLOP) return;
      if (!moved) setDragging(true);
      moved = true;
      const rows = [...(self?.parentElement?.children ?? [])].filter((r) =>
        r.querySelector('[data-reorder]'),
      );
      // Rows above the pointer, not counting this one: where this one belongs.
      const to = rows.filter((r) => {
        if (r === self) return false;
        const box = r.getBoundingClientRect();
        return box.top + box.height / 2 < ev.clientY;
      }).length;
      if (to !== latest.current.index) latest.current.onMove(to);
    };
    const end = () => {
      dragged.current = moved;
      // Only the click that ends this drag is swallowed; a release off the handle sends none.
      if (moved) setTimeout(() => (dragged.current = false), 0);
      setDragging(false);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (moved) latest.current.onEnd?.();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  return {
    dragging,
    handle: {
      'data-reorder': '',
      onPointerDown,
      onClick: () => {
        // The click that ends a drag is not a tap.
        if (dragged.current) dragged.current = false;
        else onTap();
      },
    },
  };
}
