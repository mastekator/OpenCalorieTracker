const NAME = '--bottom-bar-offset';
let current: HTMLElement | null = null;

/**
 * `ref` of the block pinned to the bottom of a screen (its Save, Share, Next…): while it is shown,
 * a phone's toast sits above it (Toast.css). One block at a time.
 */
export function bottomBar(el: HTMLElement | null) {
  if (!el || typeof ResizeObserver === 'undefined') return;
  const root = document.documentElement.style;
  // The edge the toast stands on: on iOS it is not always the window's height.
  const edge = document.createElement('div');
  edge.style.cssText = 'position:fixed;bottom:0;height:0;visibility:hidden';
  document.body.append(edge);
  current = el;
  const measure = () => {
    if (current !== el) return;
    const bar = el.getBoundingClientRect();
    if (!bar.height) return root.removeProperty(NAME);
    const offset = edge.getBoundingClientRect().bottom - bar.top;
    root.setProperty(NAME, `${offset}px`);
  };
  // The ancestors too: content that grows above moves the block without resizing it.
  const ro = new ResizeObserver(measure);
  for (let box: Element | null = el; box; box = box.parentElement)
    ro.observe(box);
  window.addEventListener('scroll', measure, { passive: true });
  window.addEventListener('resize', measure);
  return () => {
    ro.disconnect();
    window.removeEventListener('scroll', measure);
    window.removeEventListener('resize', measure);
    edge.remove();
    // The next screen's block may already have set its own.
    if (current !== el) return;
    current = null;
    root.removeProperty(NAME);
  };
}
