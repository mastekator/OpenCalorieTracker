import { z } from 'zod';
import {
  API_VERSION,
  configResponseSchema,
  type ConfigResponse,
} from '@oct/shared';

/** What `/api/config` of an address says about it, for the app (ADR-0048 §4). */
export type ServerCheck =
  | { kind: 'ok'; config: ConfigResponse }
  | { kind: 'not_oct' }
  | { kind: 'old_server'; v: string; min: string }
  | { kind: 'old_app' };

/** `x.y.z` against `x.y.z`; pre-release tags are not used in our versions. */
function older(a: string, b: string) {
  const pa = a.split(/[.-]/).map(Number);
  const pb = b.split(/[.-]/).map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d < 0;
  }
  return false;
}

/** The answer of `/api/config`, already JSON-parsed (or anything else the address returned). */
export function checkServer(body: unknown, app = __APP_VERSION__): ServerCheck {
  // Loose first: a server older than `minClientVersion` is old, not foreign.
  const loose = z
    .object({ apiVersion: z.number().int(), version: z.string().catch('?') })
    .safeParse(body);
  if (!loose.success) return { kind: 'not_oct' };
  if (loose.data.apiVersion < API_VERSION)
    return { kind: 'old_server', v: loose.data.version, min: app };
  const config = configResponseSchema.safeParse(body);
  if (!config.success) return { kind: 'not_oct' };
  if (older(app, config.data.minClientVersion)) return { kind: 'old_app' };
  return { kind: 'ok', config: config.data };
}

/** Typed address → one form: a scheme (https by default), no spaces or trailing `/`. */
export function normalizeAddress(input: string) {
  // A scheme pasted after the prefilled `https://` wins over it.
  const s = input
    .trim()
    .replace(/^(?:https?:\/\/)+(?=https?:\/\/)/i, '')
    .replace(/\/+$/, '');
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
}

/**
 * An address of the home network, where plain http is allowed with a warning (ADR-0048 §4):
 * private IPv4, loopback, `localhost`, `.local`, IPv6 ULA (fc00::/7) and link-local (fe80::/10).
 */
export function isLanAddress(url: string) {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (host === 'localhost' || host.endsWith('.local')) return true;
  if (host.startsWith('[')) {
    const ip = host.slice(1, -1);
    return ip === '::1' || /^f[cd]/.test(ip) || /^fe[89ab]/.test(ip);
  }
  const ip = host.split('.').map(Number);
  if (ip.length !== 4 || !/^[\d.]+$/.test(host)) return false;
  const [a, b = 0] = ip;
  return (
    a === 10 ||
    a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254)
  );
}

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

/** RFC 7636 S256: base64url(SHA-256(verifier)). */
export async function challengeOf(verifier: string) {
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(verifier),
  );
  return base64url(new Uint8Array(hash));
}

/** A fresh PKCE pair: a verifier of 32 random bytes and its S256 challenge. */
export async function pkce() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  return { verifier, challenge: await challengeOf(verifier) };
}
