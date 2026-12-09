import { registerPlugin } from '@capacitor/core';

/** Why a probe got no answer: no network, an untrusted certificate, or the server itself. */
export type ProbeError = 'offline' | 'cert' | 'down';

/** Sign-in through the system browser and the session in the OS secure storage (ADR-0048 §3–4). */
export interface AuthSessionPlugin {
  /** Opens `url` in the system browser; resolves with the `code` of the `opencalorietracker://auth` callback. */
  start(options: {
    url: string;
  }): Promise<{ code: string } | { cancelled: true }>;
  /** Keychain on iOS, EncryptedSharedPreferences on Android. */
  getToken(): Promise<{ token?: string | null }>;
  setToken(options: { token: string }): Promise<void>;
  clearToken(): Promise<void>;
  /** A native GET (10 s timeout), outside the WebView's CORS; the body is cut at 64 KB. */
  probe(options: {
    url: string;
  }): Promise<{ status: number; body: string } | { error: ProbeError }>;
}

export const AuthSession = registerPlugin<AuthSessionPlugin>('AuthSession');
