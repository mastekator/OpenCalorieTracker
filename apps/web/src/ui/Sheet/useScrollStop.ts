import { useLayoutEffect, useRef } from 'react';
import { FOCUSABLE, SCROLL_STOP } from '../useModalDialog';

/**
 * Makes a sheet's content a Tab stop, named by the title, while it scrolls and has no control
 * to focus: otherwise the arrow keys have nothing to scroll (OCT-1326).
 */
export function useScrollStop(open: boolean, titleId: string) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const body = ref.current;
    if (!open || !body) return;
    const dialog = body.closest('dialog');
    const update = () => {
      const stop =
        body.scrollHeight > body.clientHeight &&
        // A dialog nested in the content has its own controls.
        ![...body.querySelectorAll<HTMLElement>(FOCUSABLE)].some(
          (el) => el.tabIndex >= 0 && el.closest('dialog') === dialog,
        );
      if (stop === body.hasAttribute(SCROLL_STOP)) return;
      if (stop) {
        body.setAttribute(SCROLL_STOP, '');
        body.tabIndex = 0;
        body.role = 'region';
        body.setAttribute('aria-labelledby', titleId);
        return;
      }
      // Without its tabindex the content would drop the focus to the page.
      if (document.activeElement === body)
        document.getElementById(titleId)?.focus({ preventScroll: true });
      for (const name of [SCROLL_STOP, 'tabindex', 'role', 'aria-labelledby'])
        body.removeAttribute(name);
    };
    const size =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    const watch = () => {
      size?.disconnect();
      // The content growing doesn't resize the scrolling box, only what is in it.
      for (const el of [body, ...body.children]) size?.observe(el);
      update();
    };
    const content = new MutationObserver(watch);
    content.observe(body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributeFilter: ['disabled', 'href', 'tabindex'],
    });
    watch();
    return () => {
      size?.disconnect();
      content.disconnect();
    };
  }, [open, titleId]);
  return ref;
}
