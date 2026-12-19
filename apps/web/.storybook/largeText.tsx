import { useLayoutEffect, type ReactNode } from 'react';

/** Root font at `size`, as with large text in the browser; reset on leaving the story. */
function LargeText({ size, children }: { size: string; children: ReactNode }) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.fontSize = size;
    return () => {
      root.style.fontSize = '';
    };
  }, [size]);
  return children;
}

/** Story decorator: large text at `size` on the narrowest phone. */
export const textAt = (size: string) => (Story: () => ReactNode) => (
  <LargeText size={size}>{Story()}</LargeText>
);

/** 150 % (OCT-1082). */
export const largeText = textAt('150%');
/** 175 % (OCT-1179). */
export const largerText = textAt('175%');

/** Lines the word "Tracker" in `selector` spans: 1 when the product name breaks only at its U+200B (OCT-1180). */
export const trackerLines = (root: HTMLElement, selector: string) => {
  const text = root.querySelector(selector)!.firstChild!;
  const at = text.textContent!.indexOf('Tracker');
  const range = document.createRange();
  range.setStart(text, at);
  range.setEnd(text, at + 'Tracker'.length);
  return new Set([...range.getClientRects()].map((r) => Math.round(r.top)))
    .size;
};

/** No horizontal page scroll, and every `selector` match ends inside the window (OCT-1181). */
export const fitsWindow = (root: HTMLElement, selector: string) => {
  const out = [...root.querySelectorAll(selector)].filter(
    (el) => el.getBoundingClientRect().right > innerWidth + 0.5,
  );
  return (
    out.length === 0 && document.documentElement.scrollWidth === innerWidth
  );
};

/** Words of `el`'s text that break across lines, e.g. a title squeezed letter by letter (OCT-1181). */
export const brokenWords = (el: Element) => {
  const text = el.firstChild!;
  const broken: string[] = [];
  for (const m of text.textContent!.matchAll(/\S+/g)) {
    const range = document.createRange();
    range.setStart(text, m.index);
    range.setEnd(text, m.index + m[0].length);
    const tops = new Set(
      [...range.getClientRects()].map((r) => Math.round(r.top)),
    );
    if (tops.size > 1) broken.push(m[0]);
  }
  return broken;
};
