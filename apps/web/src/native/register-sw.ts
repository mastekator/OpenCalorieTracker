// Stands in for `virtual:pwa-register` in the app build: it has no service worker (ADR-0048 §1).
export const registerSW: typeof import('virtual:pwa-register').registerSW =
  () => async () => {};
