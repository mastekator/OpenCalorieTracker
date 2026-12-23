import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** A click comes a moment after the finger is lifted (iOS); later than this there will be none. */
export const CLICK_WAIT_MS = 350;

/**
 * Search results for `q` that stay as they are while anything is pressed: an answer that moves
 * or replaces a row before the release would lose the click (OCT-1332). New text is not held.
 */
export function useHeld<T>(q: string, value: T): T {
  const [held, setHeld] = useState<{ q: string; value: T } | null>(null);
  // What is on screen: a second press keeps what the first one held.
  const shown = useRef({ q, value });
  useLayoutEffect(() => {
    if (held?.q !== q) shown.current = { q, value };
  });
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const hold = () => {
      clearTimeout(timer);
      setHeld(shown.current);
    };
    const free = () => {
      clearTimeout(timer);
      setHeld(null);
    };
    const lifted = () => {
      clearTimeout(timer);
      timer = setTimeout(free, CLICK_WAIT_MS);
    };
    // On window: the rows below the results move too, and the release may be outside the sheet.
    // The click is taken bubbling: after the row's own onClick.
    window.addEventListener('pointerdown', hold, true);
    window.addEventListener('click', free);
    window.addEventListener('pointerup', lifted);
    window.addEventListener('pointercancel', free);
    window.addEventListener('contextmenu', free);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', hold, true);
      window.removeEventListener('click', free);
      window.removeEventListener('pointerup', lifted);
      window.removeEventListener('pointercancel', free);
      window.removeEventListener('contextmenu', free);
    };
  }, []);
  return held?.q === q ? held.value : value;
}
