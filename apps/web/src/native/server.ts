// The app's server (ADR-0048 §1): its address is kept across launches, the session in the OS secure storage.
const KEY = 'oct-native-server';
let token: string | undefined;

const UNCONFIRMED_KEY = 'oct.signInUnconfirmed';

export const serverUrl = () => localStorage.getItem(KEY);

/**
 * One form, no trailing slash, so `serverUrl() + path` is always a valid URL. A different server drops
 * the session: a token left by an offline sign-out must never reach another host. The first address
 * too: on iOS the secure storage outlives a reinstall, the address in localStorage does not.
 */
export async function setServerUrl(url: string) {
  const next = url.trim().replace(/\/+$/, '');
  const prev = serverUrl();
  localStorage.setItem(KEY, next);
  if (prev !== next) await forgetToken();
}

export const sessionToken = () => token;

/** The session from the app's secure storage; never written to localStorage. */
export function setToken(value: string | undefined) {
  token = value;
}

/**
 * A new token whose user is not known yet: until then the last user's copy must not open, it would
 * send its queue under this token (ADR-0076 §4). Set before the token is saved.
 */
export const markSignInUnconfirmed = () =>
  localStorage.setItem(UNCONFIRMED_KEY, '1');
export const isSignInUnconfirmed = () =>
  localStorage.getItem(UNCONFIRMED_KEY) !== null;
/** The signed-in user's copy is the current one now, or the token is gone. */
export const confirmSignIn = () => localStorage.removeItem(UNCONFIRMED_KEY);

/**
 * The auth-session plugin, in the app build only. Wrapped: a Capacitor plugin proxy answers `then`
 * as a native method, so awaiting the bare plugin never settles.
 */
export async function authSession() {
  // Inline, not NATIVE from ./flag: Rollup drops a dead dynamic import only when the test is in place.
  if (import.meta.env.MODE !== 'native') return undefined;
  return { plugin: (await import('@oct/auth-session')).AuthSession };
}

/** At start: the session saved by the last sign-in, before the first request. */
export async function loadToken() {
  const plugin = (await authSession())?.plugin;
  if (plugin) setToken((await plugin.getToken()).token ?? undefined);
}

/**
 * Sign-out or a rejected session: gone from memory and the secure storage. The unsent queue stays,
 * but not the runner's copy: it would go out under whichever session comes next.
 */
export async function forgetToken() {
  token = undefined;
  // Inline, not NATIVE from ./flag: Rollup drops a dead dynamic import only when the test is in place.
  if (import.meta.env.MODE === 'native')
    await import('./outboxMirror').then((m) => m.clearMirror()).catch(() => {});
  await (await authSession())?.plugin.clearToken();
  confirmSignIn();
}

/** `fetch` of an API path on the saved server: Bearer instead of the cookie. */
export async function nativeFetch(path: string, init: RequestInit = {}) {
  const base = serverUrl();
  // No address yet: a network failure, never a request to the app's own origin.
  if (!base) throw new TypeError('no server address');
  // The code exchange is a sign-in: an old session has no business there.
  const sent = path === '/api/auth/native/token' ? undefined : token;
  const headers = new Headers(init.headers);
  if (sent) headers.set('Authorization', `Bearer ${sent}`);
  const res = await fetch(base + path, {
    ...init,
    headers,
    credentials: 'omit',
  });
  // A late 401 of a request sent before a new sign-in must not wipe the new session.
  if (res.status === 401 && sent && sent === token) await forgetToken();
  return res;
}
