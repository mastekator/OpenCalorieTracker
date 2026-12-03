import { useSyncExternalStore } from 'react';

/** For matchMedia only; must match the @media query in styles/layout.css. */
export const DESKTOP_MEDIA = '(min-width: 1024px)';

const desktopQuery = () =>
  typeof matchMedia === 'function' ? matchMedia(DESKTOP_MEDIA) : null;

/** The desktop layout is on; read synchronously, so the first paint already has it. */
export function useDesktop() {
  return useSyncExternalStore(
    (change) => {
      const q = desktopQuery();
      q?.addEventListener('change', change);
      return () => q?.removeEventListener('change', change);
    },
    () => desktopQuery()?.matches ?? false,
  );
}
