import {
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type SyntheticEvent,
} from 'react';
import { viaKeyboard } from './keyboard';

/** Set on a Sheet's scrolling content while it is a Tab stop itself (useScrollStop). */
export const SCROLL_STOP = 'data-scroll-stop';
// A hidden file input or a disabled radio with a tabindex can't take the focus: counted, it
// would hold Tab on the item before it.
export const FOCUSABLE =
  'button:not(:disabled), [href], input:not(:disabled, [hidden]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"], :disabled)';

// Safari (iOS and macOS) doesn't focus a button on click, so the opener would be
// <body>: remember what was pressed last and return focus there instead.
let pressed: HTMLElement | null = null;
if (typeof document !== 'undefined') {
  document.addEventListener(
    'pointerdown',
    (event) => {
      pressed =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>(FOCUSABLE)
          : null;
    },
    true,
  );
}

// WebKit focuses the dialog itself when a button inside it is tapped: that is not a spot either.
const onDialog = () => document.activeElement instanceof HTMLDialogElement;

/** Focus has no spot: on the page, or on the dialog while the button pressed last is gone. */
export const focusLost = () =>
  document.activeElement === document.body ||
  (onDialog() && pressed?.isConnected === false);

// A sheet that replaces another in the same commit (one closes, the next opens)
// can't see the real opener: focus has already left. The closing dialog leaves its
// opener and where focus last was inside it; the next one to open in the same
// tick takes them over. `back` is that spot of the dialog under the closing one:
// when it reopens, focus goes there instead of data-autofocus. A spot is an index
// among the focusables, as a Sheet remounts its content on reopen. The scroll stop is
// not counted: it comes and goes with the content's height.
type Spot = { dialog: HTMLDialogElement; at: number };
type Handoff = {
  opener: HTMLElement | null;
  inner: Spot | null;
  back: Spot | null;
};
let handoff: Handoff | null = null;
const SPOTS = `:is(${FOCUSABLE}):not([${SCROLL_STOP}])`;

function pass(next: Handoff) {
  handoff = next;
  // A dialog opened later, by a new action, must not inherit it.
  queueMicrotask(() => {
    if (handoff === next) handoff = null;
  });
}

// Focus moved by the app, e.g. returned to where the user was. iOS Safari rings a programmatically
// focused button even after a tap: base.css hides it while data-pointer-focus is
// set (until blur). `still`: after a tap the page does not scroll to it.
export function restore(el: HTMLElement, still = false) {
  // Only after a key may the returned focus show a ring.
  if (!viaKeyboard()) {
    el.dataset.pointerFocus = '';
    el.addEventListener('blur', () => delete el.dataset.pointerFocus, {
      once: true,
    });
  }
  el.focus({ preventScroll: still && !viaKeyboard() });
}

// Background scroll lock shared by every open modal: a nested ConfirmDialog over a
// sheet keeps it until the last one closes. `overflow: hidden` doesn't stop iOS
// Safari (or the PWA) from scrolling the page under a swipe, so body gets fixed
// at the current offset and the offset is restored on unlock.
let locks = 0;
let saved: { y: number; style: string } | null = null;

function lockScroll() {
  if (locks++ > 0) return;
  const body = document.body;
  const y = window.scrollY;
  // Desktop: the page's scrollbar disappears with it, pad so the layout doesn't shift.
  const bar = window.innerWidth - document.documentElement.clientWidth;
  saved = { y, style: body.getAttribute('style') ?? '' };
  Object.assign(body.style, {
    position: 'fixed',
    top: `${-y}px`,
    insetInline: '0',
    width: '100%',
  });
  if (bar > 0) body.style.paddingInlineEnd = `${bar}px`;
}

function unlockScroll() {
  if (locks === 0 || --locks > 0 || !saved) return;
  const { y, style } = saved;
  saved = null;
  if (style) document.body.setAttribute('style', style);
  else document.body.removeAttribute('style');
  // 'instant': a smooth scroll-behavior would show the page sliding back.
  window.scrollTo({ top: y, behavior: 'instant' });
}

let closedAt = -Infinity;
/** A dialog closed a moment ago: the second tap of a double one lands on the screen under it. */
export const justClosed = () => performance.now() - closedAt < 400;

// Open dialogs in the order they opened: the last one is on top, wherever it is in the DOM.
const opened: HTMLDialogElement[] = [];
const watchers = new Set<() => void>();

/** The dialog on top, the only part of the page that is not inert. */
export const topDialog = () => opened.at(-1);

/** Calls `fn` when a dialog opens or closes; returns the unsubscribe. */
export function watchDialogs(fn: () => void) {
  watchers.add(fn);
  return () => void watchers.delete(fn);
}
const changed = () => watchers.forEach((fn) => fn());

/** Asks the top dialog to close, as its own close would; false when none is open. */
export function requestDialogClose() {
  const top = opened.at(-1);
  top?.dispatchEvent(new Event('cancel', { cancelable: true }));
  return top !== undefined;
}

/**
 * Native modal <dialog> driven by `open`: focus goes inside (an element with
 * data-autofocus, e.g. the title so a tap doesn't light a focus ring, else the first focusable), Tab cycles inside, Esc asks
 * onClose, and on close focus returns to the element that opened it.
 * While open the page behind doesn't scroll.
 * The dialog never closes itself: the screen decides (e.g. confirm unsaved).
 */
export function useModalDialog(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  const ask = useRef(onClose);
  useLayoutEffect(() => {
    ask.current = onClose;
  });

  // Layout, not passive: the content and the open dialog land in one commit, so there is
  // no moment where the content is in the DOM inside a still-closed (display: none) dialog.
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const from = handoff;
    handoff = null;
    const active = document.activeElement;
    const opener = from
      ? from.opener
      : active instanceof HTMLElement &&
          active !== document.body &&
          !(onDialog() && active.contains(pressed))
        ? active
        : pressed;
    // Where focus is inside, kept as it moves: at close the content may already be
    // unmounted and the next sheet's autoFocus may hold focus. pointerdown too, as
    // Safari doesn't focus a tapped button.
    let at = -1;
    const track = (event: Event) => {
      const el =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>(FOCUSABLE)
          : null;
      if (el && el !== dialog)
        at = [...dialog.querySelectorAll(SPOTS)].indexOf(el);
    };
    dialog.addEventListener('focusin', track);
    dialog.addEventListener('pointerdown', track);
    // Chrome on Android closes it by itself on a repeated Back without a touch in between:
    // open it again and ask. Still open means a late event of an earlier close.
    const closed = () => {
      if (dialog.open) return;
      dialog.showModal();
      ask.current();
    };
    dialog.addEventListener('close', closed);
    dialog.showModal();
    opened.push(dialog);
    changed();
    lockScroll();
    const back = from?.back?.dialog === dialog ? from.back.at : -1;
    const spot = dialog.querySelectorAll<HTMLElement>(SPOTS)[back];
    if (spot) restore(spot);
    else
      // A field marked in the content (a form's main input) beats the title.
      (
        dialog.querySelector<HTMLElement>(':not(h2)[data-autofocus]') ??
        dialog.querySelector<HTMLElement>('[data-autofocus]') ??
        dialog.querySelector<HTMLElement>(FOCUSABLE)
      )?.focus();
    return () => {
      dialog.removeEventListener('focusin', track);
      dialog.removeEventListener('pointerdown', track);
      dialog.removeEventListener('close', closed);
      const inner = at === -1 ? null : { dialog, at };
      dialog.close();
      closedAt = performance.now();
      opened.splice(opened.indexOf(dialog), 1);
      changed();
      unlockScroll();
      pass({ opener, inner, back: from?.inner ?? null });
      if (opener) restore(opener);
    };
  }, [open]);

  const onKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    const dialog = ref.current;
    if (!dialog) return;
    if (event.key === 'Escape') {
      // Handled here (not in `cancel`) so Chrome can't force-close it on a repeated Esc.
      event.preventDefault();
      event.stopPropagation(); // a nested dialog must not close its parent too
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    // Cycle ourselves: Safari skips buttons on Tab by default and would leave the dialog.
    event.preventDefault();
    event.stopPropagation();
    // tabIndex -1 drops roving-tabindex items (a radiogroup is one Tab stop).
    const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (el) => el.tabIndex >= 0,
    );
    const at = items.indexOf(document.activeElement as HTMLElement);
    const step = event.shiftKey ? -1 : 1;
    // From outside the list (-1), Shift+Tab lands on the last item.
    items
      .at(at === -1 && step === -1 ? -1 : (at + step) % items.length)
      ?.focus();
  };

  // Other close requests (Android back): keep the dialog open, ask the screen.
  const onCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    // React passes it up to the dialog this one is nested in, and that must stay open.
    event.stopPropagation();
    // Not cancelable: the browser closes the dialog anyway, `close` asks.
    if (event.cancelable) onClose();
  };

  return { ref, onKeyDown, onCancel };
}
