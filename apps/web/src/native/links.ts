import { isLanAddress, normalizeAddress } from './connect';
import { E2E_SEEDS, type E2eSeed } from './e2eHealth';

/**
 * `opencalorietracker://capture` and `opencalorietracker://connect?url=…` (ADR-0048 §8);
 * `e2e/health?seed=…` puts test samples into Health for native e2e, debug builds only (ADR-0066 §7).
 */
export type DeepLink =
  | { kind: 'capture' }
  | { kind: 'connect'; url: string }
  | { kind: 'e2eHealth'; seed: E2eSeed };

const SCHEME = /^opencalorietracker:\/\//i;

/** null for the sign-in callback, other hosts and an address the app would not connect to. */
export function parseDeepLink(raw: string): DeepLink | null {
  let link: URL;
  try {
    if (!SCHEME.test(raw)) return null;
    // As https: Android WebView before 130 finds no host in a URL of another scheme.
    link = new URL(raw.replace(SCHEME, 'https://'));
  } catch {
    return null;
  }
  if (link.host === 'capture') return { kind: 'capture' };
  if (link.host === 'e2e') {
    const seed = link.searchParams.get('seed') as E2eSeed;
    return link.pathname === '/health' && E2E_SEEDS.includes(seed)
      ? { kind: 'e2eHealth', seed }
      : null;
  }
  if (link.host !== 'connect') return null;
  let url: string;
  try {
    const { protocol, hostname, username, password, origin } = new URL(
      normalizeAddress(link.searchParams.get('url') ?? ''),
    );
    // A login in the address shows one host and sends requests to another.
    if (!hostname || username || password) return null;
    url = origin;
    // Plain http only on the home network, as on the address screen (ADR-0048 §4).
    if (protocol === 'http:' && !isLanAddress(url)) return null;
  } catch {
    return null;
  }
  return { kind: 'connect', url };
}

/**
 * Each link that opens the app, the launch one included: both platforms keep it as an `appUrlOpen`
 * for the first listener (Android's BridgeActivity replays the launch intent), so `getLaunchUrl`
 * would open it twice.
 */
export function listenDeepLinks(on: (link: DeepLink) => void) {
  if (import.meta.env.MODE !== 'native') return () => {};
  let stopped = false;
  let remove: (() => Promise<void>) | undefined;
  void (async () => {
    const { App } = await import('@capacitor/app');
    const listener = await App.addListener('appUrlOpen', (e) => {
      const link = parseDeepLink(e.url);
      if (link && !stopped) on(link);
    });
    if (stopped) await listener.remove();
    else remove = () => listener.remove();
  })();
  return () => {
    stopped = true;
    void remove?.();
  };
}
