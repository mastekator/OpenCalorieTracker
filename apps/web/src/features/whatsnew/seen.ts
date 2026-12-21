import { DEMO } from '../../demo/flag';
import { LAST_USER_KEY } from '../../data/user';

/** -1, 0 or 1 comparing `major.minor.patch` numerically ('0.10.0' > '0.9.1'); missing parts count as 0. Light: Today imports this file, not the entries (ADR-0067). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

const SEEN_KEY = 'oct.whatsNewSeen';

const read = () => {
  try {
    return localStorage.getItem(SEEN_KEY);
  } catch {
    return null;
  }
};

/**
 * Before the first render (ADR-0067 §3): a device that has signed in before but has no mark was
 * updated from a version without «What's new» and gets the card; a fresh install starts as seen.
 */
export function initWhatsNewSeen(version = __APP_VERSION__) {
  try {
    if (localStorage.getItem(SEEN_KEY) !== null) return;
    localStorage.setItem(
      SEEN_KEY,
      localStorage.getItem(LAST_USER_KEY) !== null ? '0' : version,
    );
  } catch {
    // No storage (private mode): no card, nothing to remember.
  }
}

/** The «Updated to X» card on Today: once per version, never in the demo. */
export const shouldShowWhatsNew = (version = __APP_VERSION__, demo = DEMO) => {
  const seen = read();
  return !demo && seen !== null && compareVersions(seen, version) < 0;
};

export function markWhatsNewSeen(version = __APP_VERSION__) {
  try {
    localStorage.setItem(SEEN_KEY, version);
  } catch {
    // The card comes back next time: nothing is lost.
  }
}
