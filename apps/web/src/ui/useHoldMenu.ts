import {
  useEffect,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';

/** Holding an item this long opens its menu (OCT-147 1.2, OCT-144 1.4). */
export const HOLD_MS = 500;
/** A hold that moves further is a scroll of the row. */
const HOLD_SLOP_PX = 10;

/**
 * A tap does the item's action; a hold, right click, Shift+F10 or the menu key open its menu.
 * `bind(item, onTap)` goes on the item's button; `open` serves a separate «⋯» button.
 * The anchor is the button's parent element.
 */
export function useHoldMenu<T>(onOpen: (item: T, anchor: HTMLElement) => void) {
  const hold = useRef<{
    x: number;
    y: number;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  // A hold that opened the menu: the click that ends it does nothing.
  const held = useRef(false);
  const stop = () => {
    if (hold.current) clearTimeout(hold.current.timer);
    hold.current = null;
  };
  useEffect(() => stop, []);
  const open = (item: T, anchor: HTMLElement) => {
    stop();
    held.current = true;
    onOpen(item, anchor);
  };
  const bind = (item: T, onTap: () => void) => ({
    'aria-keyshortcuts': 'Shift+F10',
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      held.current = false;
      if (event.button !== 0) return;
      const anchor = event.currentTarget.parentElement!;
      stop();
      hold.current = {
        x: event.clientX,
        y: event.clientY,
        timer: setTimeout(() => open(item, anchor), HOLD_MS),
      };
    },
    onPointerMove: (event: PointerEvent) => {
      const h = hold.current;
      if (
        h &&
        Math.hypot(event.clientX - h.x, event.clientY - h.y) > HOLD_SLOP_PX
      )
        stop();
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onPointerLeave: stop,
    onContextMenu: (event: MouseEvent<HTMLElement>) => {
      event.preventDefault();
      open(item, event.currentTarget.parentElement!);
    },
    // Shift+F10 and the menu key, as a native context menu.
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (
        event.key !== 'ContextMenu' &&
        !(event.shiftKey && event.key === 'F10')
      )
        return;
      event.preventDefault();
      open(item, event.currentTarget.parentElement!);
    },
    onClick: (event: { detail: number }) => {
      // detail 0: Enter or Space, never the end of a hold.
      if (held.current && event.detail !== 0)
        return void (held.current = false);
      onTap();
    },
  });
  return { bind, open };
}
