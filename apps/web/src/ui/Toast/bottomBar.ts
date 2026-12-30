const NAME = '--bottom-bar-offset';
/** What the block covers while pinned: unlike the offset, it does not grow when a sticky block is back in the flow. */
const PINNED = '--bottom-bar-pinned';
let current: HTMLElement | null = null;

/**
 * `ref` of the block pinned to the bottom of a screen (its Save, Share, Next…): while it is shown,
 * a phone's toast sits above it (Toast.css) and keyboard focus stops above it (layout.css). One block
 * at a time.
 */
export function bottomBar(el: HTMLElement | null) {
  if (!el || typeof ResizeObserver === 'undefined') return;
  const root = document.documentElement.style;
  // The edge the toast stands on: on iOS it is not always the window's height.
  const edge = document.createElement('div');
  edge.style.cssText = 'position:fixed;bottom:0;height:0;visibility:hidden';
  document.body.append(edge);
  current = el;
  const clear = () => {
    root.removeProperty(NAME);
    root.removeProperty(PINNED);
  };
  const measure = () => {
    if (current !== el) return;
    const bar = el.getBoundingClientRect();
    if (!bar.height) return clear();
    const offset = edge.getBoundingClientRect().bottom - bar.top;
    root.setProperty(NAME, `${offset}px`);
    const { position, bottom } = getComputedStyle(el);
    if (position === 'fixed' || position === 'sticky')
      root.setProperty(PINNED, `${bar.height + parseFloat(bottom)}px`);
    else root.removeProperty(PINNED);
  };
  // The ancestors too: content that grows above moves the block without resizing it.
  const ro = new ResizeObserver(measure);
  for (let box: Element | null = el; box; box = box.parentElement)
    ro.observe(box);
  // Capture: a screen may scroll inside, and such a scroll does not bubble.
  const scroll = { passive: true, capture: true };
  window.addEventListener('scroll', measure, scroll);
  window.addEventListener('resize', measure);
  return () => {
    ro.disconnect();
    window.removeEventListener('scroll', measure, scroll);
    window.removeEventListener('resize', measure);
    edge.remove();
    // The next screen's block may already have set its own.
    if (current !== el) return;
    current = null;
    clear();
  };
}
