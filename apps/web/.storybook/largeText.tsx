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
