import { createHash, randomBytes } from 'node:crypto';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import type {
  AiSource,
  ApiTokenScope,
  AuthMethod,
  Locale,
  Theme,
  Units,
} from '@oct/shared';
import type { AppDeps } from '../app.js';
import type { Config } from '../config.js';
import { ApiError } from '../http/errors.js';

const COOKIE = 'oct_session';
const DAY = 24 * 60 * 60 * 1000;
export const SESSION_TTL = 90 * DAY;
/** Sliding expiry writes at most once an hour per session (AC-5.4). */
export const RENEW_AFTER = 60 * 60 * 1000;

export interface User {
  id: number;
  email: string;
  name: string | null;
  role: 'admin' | 'user';
  locale: Locale;
  theme: Theme;
  units: Units;
  password_from_config: 0 | 1;
  norm_disclaimer_hidden: 0 | 1;
}

export type AuthEnv = {
  Variables: {
    user?: User;
    deviceId?: string;
    sessionId?: number;
    /** Set by tokenAuth on /api/v1 and /mcp only. */
    tokenScope?: ApiTokenScope;
    /** Set by userAi() before an AI call; AI errors report it (ADR-0031 §1). */
    aiSource?: AiSource;
  };
};

/** The User fields, from `users u`. */
export const USER_COLUMNS = `u.id, u.email, u.name, u.role, u.locale, u.theme, u.units,
  u.password_from_config, u.norm_disclaimer_hidden`;

export const tokenHash = (token: string) =>
  createHash('sha256').update(token).digest();

export const cookieOptions = (config: Config) => ({
  httpOnly: true,
  // PUBLIC_URL may be plain http only on localhost, where not every browser keeps Secure cookies.
  secure: !config.publicUrl?.startsWith('http://localhost'),
  sameSite: 'Strict' as const,
  path: '/',
  maxAge: SESSION_TTL / 1000,
});

/**
 * The session token of `Authorization: Bearer`, the native app's way in (ADR-0048 §3). Only the
 * shape startSession issues counts: other schemes and other bearers (a proxy's Basic auth or
 * identity JWT, an `oct_…` API token) are not ours and leave the cookie in charge.
 */
export const bearerToken = (c: Context) =>
  /^Bearer ([\w-]{43})$/i.exec(c.req.header('authorization') ?? '')?.[1];

/** Whether the request names its session in the header; its cookies are then never read. */
export const isBearer = (c: Context) => bearerToken(c) !== undefined;

/** A new session row; its token goes out as the cookie or, to the native app, as a bearer. */
export function createSession(
  c: Context<AuthEnv>,
  db: AppDeps['db'],
  userId: number,
  passkeyId: number | bigint | null = null,
) {
  const token = randomBytes(32).toString('base64url');
  const now = Date.now();
  db.prepare(
    `INSERT INTO sessions (user_id, token_hash, created_at, last_seen_at, expires_at, user_agent, passkey_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    userId,
    tokenHash(token),
    now,
    now,
    now + SESSION_TTL,
    c.req.header('user-agent') ?? null,
    passkeyId,
  );
  return token;
}

export function startSession(
  c: Context<AuthEnv>,
  { config, db }: AppDeps,
  userId: number,
  passkeyId: number | bigint | null = null,
) {
  // A sign-in over an open session replaces it rather than orphaning its row.
  if (c.var.sessionId !== undefined) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(c.var.sessionId);
  }
  setCookie(
    c,
    COOKIE,
    createSession(c, db, userId, passkeyId),
    cookieOptions(config),
  );
}

export function endSession(c: Context<AuthEnv>, { config, db }: AppDeps) {
  // By the id the middleware found, so a cookie and a bearer session end the same way.
  if (c.var.sessionId !== undefined) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(c.var.sessionId);
  }
  if (!isBearer(c)) deleteCookie(c, COOKIE, cookieOptions(config));
}

/**
 * Sets `c.var.user` for a live session, from the cookie or `Authorization: Bearer`, and slides its
 * expiry; never rejects by itself. API tokens (`oct_…`) are not sessions and match no row here.
 */
export const session = ({ config, db }: AppDeps) =>
  createMiddleware<AuthEnv>(async (c, next) => {
    // A bearer request never falls back to the cookie: the CSRF check is skipped for it.
    const bearer = isBearer(c);
    const token = bearer ? bearerToken(c) : getCookie(c, COOKIE);
    if (token) {
      const now = Date.now();
      // Deleting a user cascades to its sessions, so this also covers E-5.4.
      const row = db
        .prepare(
          `SELECT s.id AS session_id, s.last_seen_at, ${USER_COLUMNS}
           FROM sessions s JOIN users u ON u.id = s.user_id
           WHERE s.token_hash = ? AND s.expires_at > ?`,
        )
        .get(tokenHash(token), now) as
        (User & { session_id: number; last_seen_at: number }) | undefined;
      if (row) {
        const { session_id, last_seen_at, ...user } = row;
        if (now - last_seen_at >= RENEW_AFTER) {
          db.prepare(
            'UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?',
          ).run(now, now + SESSION_TTL, session_id);
          if (!bearer) setCookie(c, COOKIE, token, cookieOptions(config));
        }
        c.set('user', user);
        c.set('sessionId', session_id);
      }
    }
    await next();
  });

/**
 * ADR-0076: the web app names the user whose local copy it holds. The cookie may already be another
 * user's (a sign-in in the next tab), so nothing is read or written then. Without the header: as is.
 */
function checkCopyOwner(c: Context, user: User) {
  const owner = c.req.header('X-User-Id');
  if (owner !== undefined && owner !== String(user.id))
    throw new ApiError(409, 'account_changed');
}

export const requireUser = createMiddleware<
  AuthEnv & { Variables: { user: User } }
>(async (c, next) => {
  if (!c.var.user) throw new ApiError(401, 'unauthenticated');
  checkCopyOwner(c, c.var.user);
  await next();
});

export const requireAdmin = createMiddleware<
  AuthEnv & { Variables: { user: User } }
>(async (c, next) => {
  if (!c.var.user) throw new ApiError(401, 'unauthenticated');
  checkCopyOwner(c, c.var.user);
  if (c.var.user.role !== 'admin') throw new ApiError(403, 'forbidden');
  await next();
});

/** AC-0.9: endpoints of a sign-in method switched off in AUTH_METHODS answer 403. */
export const methodEnabled = (config: Config, method: AuthMethod) =>
  createMiddleware(async (_c, next) => {
    if (!config.authMethods.includes(method)) {
      throw new ApiError(403, 'method_disabled');
    }
    await next();
  });
