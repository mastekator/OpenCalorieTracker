import { useSyncExternalStore } from 'react';
import { NATIVE } from '../native/flag';
import { isInAppBrowser } from './link';

/** Which install sheet an iPhone gets; null: no hint (not iOS, or already installed). */
export type InstallPlatform = 'safari' | 'other-browser';

type Env = {
  ua: string;
  /** `navigator.standalone` or `display-mode: standalone`. */
  standalone: boolean;
  /** `navigator.maxTouchPoints`: iPadOS Safari reports a Mac user agent. */
  touchPoints: number;
};

// iOS browsers other than Safari; EdgiOS also carries `Version/`.
const OTHER_IOS = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|YaBrowser|DuckDuckGo/;

/** Design OCT-25 §10. shortcut: a user-agent heuristic; an unknown webview gets the Safari steps, which is harmless. */
export function installPlatform({
  ua,
  standalone,
  touchPoints,
}: Env): InstallPlatform | null {
  const ios =
    /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);
  if (!ios || standalone) return null;
  const safari =
    /Version\/[\d.]+.*Safari\//.test(ua) &&
    !OTHER_IOS.test(ua) &&
    !isInAppBrowser(ua);
  return safari ? 'safari' : 'other-browser';
}

/** Android keeps its own date dialog instead of the wheel (OCT-984). */
export const isAndroid = (ua = navigator.userAgent) => /Android/.test(ua);

/** Nothing inside the iOS app: its webview looks like a browser on an iPhone (OCT-1528). */
export const currentInstallPlatform = () =>
  NATIVE
    ? null
    : installPlatform({
        ua: navigator.userAgent,
        standalone:
          (navigator as { standalone?: boolean }).standalone === true ||
          window.matchMedia?.('(display-mode: standalone)').matches === true,
        touchPoints: navigator.maxTouchPoints,
      });

const HIDE_KEY = 'oct.installHintHiddenAt';
// shortcut: legacy key from v0.5.x, remove after v0.7
const LEGACY_HIDE_KEY = 'install-hint-hidden-at';
export const HIDE_MS = 30 * 24 * 60 * 60 * 1000;

/** × on the card hides it for 30 days on this device (AC-1.4); a broken value counts as not hidden. */
export function isInstallHidden(now: number) {
  const at =
    localStorage.getItem(HIDE_KEY) ??
    localStorage.getItem(LEGACY_HIDE_KEY) ??
    NaN;
  const age = now - Number(at);
  return age >= 0 && age < HIDE_MS;
}

export function hideInstall(now: number) {
  localStorage.setItem(HIDE_KEY, String(now));
  localStorage.removeItem(LEGACY_HIDE_KEY);
}

/** Where the app lives, for «Copy address»: the base path, not a guess about the host. */
export const appUrl = () =>
  new URL(import.meta.env.BASE_URL, location.href).href;

// Android and desktop: the system install dialog (AC-1.6).
type InstallPromptEvent = Event & { prompt: () => Promise<unknown> };
let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const set = (event: InstallPromptEvent | null) => {
  deferred = event;
  listeners.forEach((l) => l());
};

/** Call before the first render: the browser fires `beforeinstallprompt` once, early. */
export function listenInstallPrompt() {
  addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    set(event as InstallPromptEvent);
  });
  addEventListener('appinstalled', () => set(null));
}

/** For the «Install» row in Settings: shown only when the browser offered installing. */
export function useInstallPrompt() {
  const event = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => deferred,
  );
  return {
    canInstall: event !== null,
    install: async () => {
      if (!event) return;
      set(null); // an event prompts once, whatever the answer
      await event.prompt();
    },
  };
}
