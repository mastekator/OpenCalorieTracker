// The app's server (ADR-0048 §1): its address is kept across launches, the session only in memory.
const KEY = 'oct-native-server';
let token: string | undefined;

export const serverUrl = () => localStorage.getItem(KEY);

/** One form, no trailing slash, so `serverUrl() + path` is always a valid URL. */
export function setServerUrl(url: string) {
  localStorage.setItem(KEY, url.trim().replace(/\/+$/, ''));
}

/** The session from the app's secure storage; never written to localStorage. */
export function setToken(value: string | undefined) {
  token = value;
}

/** `fetch` of an API path on the saved server: Bearer instead of the cookie. */
export async function nativeFetch(path: string, init: RequestInit = {}) {
  const base = serverUrl();
  // No address yet: a network failure, never a request to the app's own origin.
  if (!base) throw new TypeError('no server address');
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return fetch(base + path, { ...init, headers, credentials: 'omit' });
}
