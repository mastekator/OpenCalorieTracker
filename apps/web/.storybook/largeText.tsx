import { useLayoutEffect, type ReactNode } from 'react';

/** Root font at 150 %, as with large text in the browser; reset on leaving the story. */
function LargeText({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.fontSize = '150%';
    return () => {
      root.style.fontSize = '';
    };
  }, []);
  return children;
}

/** Story decorator: large text on the narrowest phone (OCT-1082). */
export const largeText = (Story: () => ReactNode) => (
  <LargeText>{Story()}</LargeText>
);
