import { useLayoutEffect, type ReactNode } from 'react';

/** For stories: the root font as with large text in the browser; reset on leaving the story. */
export function LargeText({
  size,
  children,
}: {
  size: '150%' | '175%';
  children: ReactNode;
}) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.fontSize = size;
    return () => {
      root.style.fontSize = '';
    };
  }, [size]);
  return children;
}

/** «Undo» is under the row's text, at the end, and no text sticks out of its row. */
export function undoUnderText(button: HTMLElement) {
  const item = button.closest('.list__item')!;
  const row = item.querySelector('.list-row')!.getBoundingClientRect();
  const undo = button.getBoundingClientRect();
  if (undo.top < row.bottom - 1) throw new Error('«Undo» is beside the text');
  if (row.width < item.clientWidth - 1) throw new Error('the row is squeezed');
  if (undo.right < row.right - 32) throw new Error('«Undo» is not at the end');
  for (const el of item.querySelectorAll(
    '.list-row__label, .list-row__label *',
  ))
    if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 1)
      if (getComputedStyle(el).textOverflow !== 'ellipsis')
        throw new Error(`cut: ${el.textContent}`);
}
