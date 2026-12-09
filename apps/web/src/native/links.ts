import { isLanAddress, normalizeAddress } from './connect';

/** `opencalorietracker://capture` and `opencalorietracker://connect?url=…` (ADR-0048 §8). */
export type DeepLink = { kind: 'capture' } | { kind: 'connect'; url: string };

/** null for the sign-in callback, other hosts and an address the app would not connect to. */
export function parseDeepLink(raw: string): DeepLink | null {
  let link: URL;
  try {
    link = new URL(raw);
  } catch {
    return null;
  }
  if (link.protocol !== 'opencalorietracker:') return null;
  if (link.host === 'capture') return { kind: 'capture' };
  if (link.host !== 'connect') return null;
  const url = normalizeAddress(link.searchParams.get('url') ?? '');
  try {
    const { protocol, hostname } = new URL(url);
    // Plain http only on the home network, as on the address screen (ADR-0048 §4).
    if (!hostname || (protocol === 'http:' && !isLanAddress(url))) return null;
  } catch {
    return null;
  }
  return { kind: 'connect', url };
}

let launchRead = false;

/** Links that open the app: the launch one once per start, then each link while it runs. */
export function listenDeepLinks(on: (link: DeepLink) => void) {
  if (import.meta.env.MODE !== 'native') return () => {};
  let stopped = false;
  let remove: (() => Promise<void>) | undefined;
  const handle = (url: string | undefined) => {
    const link = url ? parseDeepLink(url) : null;
    if (link && !stopped) on(link);
  };
  void (async () => {
    const [{ App }, { Capacitor }] = await Promise.all([
      import('@capacitor/app'),
      import('@capacitor/core'),
    ]);
    // iOS also keeps the launch link as an `appUrlOpen` for the first listener: read it once, not twice.
    if (!launchRead && Capacitor.getPlatform() !== 'ios') {
      launchRead = true;
      handle((await App.getLaunchUrl())?.url);
    }
    const listener = await App.addListener('appUrlOpen', (e) => handle(e.url));
    if (stopped) await listener.remove();
    else remove = () => listener.remove();
  })();
  return () => {
    stopped = true;
    void remove?.();
  };
}
