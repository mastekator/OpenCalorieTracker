import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';
import {
  oauthAuthorizeQuerySchema,
  oauthConsentRequestSchema,
  type OauthClientInfo,
  type ApiTokenScope,
  type OauthConsentResponse,
  type OauthGrant,
} from '@oct/shared';
import type { AppDeps } from '../app.js';
import { requireUser, tokenHash, type AuthEnv } from '../auth/session.js';
import type { Config } from '../config.js';
import { clientIp } from '../http/client-ip.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { integrationsPolicy } from '../integrations/routes.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
export const CODE_TTL_MS = MINUTE;
export const ACCESS_TTL_MS = HOUR;
/** A rotated-away refresh token within this time is a retry or a lost response, not a leak. */
export const REFRESH_REUSE_MS = 30_000;
export const REFRESH_TTL_MS = 90 * DAY;
/** Client registrations per IP per hour (ADR-0063 §1). */
export const REGISTER_LIMIT = 10;
/** Most IPs the registration limit remembers; a spoofed X-Forwarded-For cannot grow it past this. */
const REGISTER_IPS = 10_000;
/** A client nobody consented to within this time is removed. */
export const UNUSED_CLIENT_MS = DAY;

/** OAuth works only behind https (ADR-0063 §3). */
export const oauthEnabled = (config: Pick<Config, 'publicUrl'>) =>
  config.publicUrl?.startsWith('https:') === true;

/** The resource metadata URL that /mcp names in WWW-Authenticate (RFC 9728). */
export const resourceMetadataUrl = (publicUrl: string) =>
  `${publicUrl}/.well-known/oauth-protected-resource/mcp`;

const secret = () => randomBytes(32).toString('base64url');
const sameBytes = (a: Buffer, b: Buffer) =>
  a.length === b.length && timingSafeEqual(a, b);

const redirectUriSchema = z
  .string()
  .max(2000)
  .refine((v) => {
    if (!URL.canParse(v)) return false;
    const u = new URL(v);
    if (u.hash) return false;
    // Desktop clients listen on loopback over plain http.
    return (
      u.protocol === 'https:' ||
      (u.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname))
    );
  });
const registerSchema = z.object({
  client_name: z.string().optional(),
  redirect_uris: z.array(redirectUriSchema).min(1).max(5),
});

interface Client {
  id: string;
  name: string;
  redirect_uris: string;
}

/** Removes expired codes and clients nobody connected within a day; run by the hourly sweep. */
export function sweepOauth(db: Database, now: number) {
  db.prepare('DELETE FROM oauth_codes WHERE expires_at <= ?').run(now);
  db.prepare(
    `DELETE FROM oauth_clients WHERE created_at <= ?
     AND NOT EXISTS (SELECT 1 FROM oauth_grants g WHERE g.client_id = oauth_clients.id)`,
  ).run(now - UNUSED_CLIENT_MS);
}

type AuthorizeParam =
  | 'client_id'
  | 'redirect_uri'
  | 'response_type'
  | 'code_challenge'
  | 'code_challenge_method'
  | 'resource';

/** Checks of an authorization request; `fatal` means the redirect_uri is not trusted, so no redirect. */
function checkAuthorize(
  db: Database,
  publicUrl: string,
  q: Partial<Record<AuthorizeParam, string>>,
): { client: Client; error?: string } | { fatal: true } {
  const client = db
    .prepare('SELECT id, name, redirect_uris FROM oauth_clients WHERE id = ?')
    .get(q.client_id ?? '') as Client | undefined;
  if (
    !client ||
    !(JSON.parse(client.redirect_uris) as string[]).includes(
      q.redirect_uri ?? '',
    )
  )
    return { fatal: true };
  const ok =
    q.response_type === 'code' &&
    q.code_challenge_method === 'S256' &&
    /^[\w-]{43}$/.test(q.code_challenge ?? '') &&
    (q.resource === undefined || isOurResource(publicUrl, q.resource));
  return ok ? { client } : { client, error: 'invalid_request' };
}

const isOurResource = (publicUrl: string, resource: string) =>
  resource.replace(/\/$/, '') === `${publicUrl}/mcp`;

const withParams = (
  uri: string,
  params: Record<string, string | undefined>,
) => {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(params))
    if (v !== undefined) u.searchParams.set(k, v);
  return u.toString();
};

/** Token endpoint body: a form by the spec, JSON from lenient clients. */
async function formParams(c: Context) {
  const body: Record<string, unknown> = (
    c.req.header('content-type') ?? ''
  ).includes('application/json')
    ? await c.req.json().catch(() => ({}))
    : await c.req.parseBody().catch(() => ({}));
  return (k: string) => {
    const v = body[k];
    return typeof v === 'string' && v.length <= 2000 ? v : undefined;
  };
}

/** RFC 6749 §5.2 error: the shape OAuth clients read, not our ErrorBody. */
const oauthError = (c: Context, error: string, status: 400 | 401 = 400) =>
  c.json({ error }, status);

/**
 * A new access token for the grant (a 1-hour api_tokens row only /mcp accepts) and a rotated
 * refresh token; the replaced one is kept to catch its replay (ADR-0063 §2).
 */
function issueTokens(db: Database, grantId: number, now: number) {
  const g = db
    .prepare(
      `SELECT g.user_id, g.scope, c.name FROM oauth_grants g
       JOIN oauth_clients c ON c.id = g.client_id WHERE g.id = ?`,
    )
    .get(grantId) as { user_id: number; scope: ApiTokenScope; name: string };
  const access = `oct_${secret()}`;
  const refresh = secret();
  db.transaction(() => {
    db.prepare(
      'DELETE FROM api_tokens WHERE grant_id = ? AND expires_at <= ?',
    ).run(grantId, now);
    db.prepare(
      `INSERT INTO api_tokens (user_id, name, scope, token_hash, created_at, expires_at, grant_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      g.user_id,
      g.name,
      g.scope,
      tokenHash(access),
      now,
      now + ACCESS_TTL_MS,
      grantId,
    );
    db.prepare(
      `UPDATE oauth_grants SET prev_refresh_hash = refresh_hash, refresh_hash = ?,
       refresh_expires_at = ? WHERE id = ?`,
    ).run(tokenHash(refresh), now + REFRESH_TTL_MS, grantId);
  })();
  return {
    access_token: access,
    token_type: 'Bearer',
    expires_in: ACCESS_TTL_MS / 1000,
    refresh_token: refresh,
  };
}

/** The authorization server and resource metadata, outside /api (ADR-0063 §1). */
export function oauthRoutes({ db, config }: AppDeps) {
  // shortcut: per-process window like tokenAuth; a restart resets it.
  const registrations = new Map<string, { start: number; count: number }>();
  const open = cors({ origin: '*' });
  // 404 without https, 403 while the admin forbids tokens; every OAuth path checks both.
  const available = createMiddleware(async (c, next) => {
    if (!oauthEnabled(config)) throw new ApiError(404, 'not_found');
    if (!c.req.path.startsWith('/.well-known/'))
      if (!integrationsPolicy(db, config).tokens)
        throw new ApiError(403, 'integrations_disabled');
    await next();
  });
  const origin = () => config.publicUrl!;
  const resourceMetadata = (c: Context) =>
    c.json({
      resource: `${origin()}/mcp`,
      authorization_servers: [origin()],
      bearer_methods_supported: ['header'],
    });

  return (
    new Hono()
      // Exact paths: other /.well-known files (app links) are not ours to block.
      .use('/.well-known/oauth-protected-resource', open, available)
      .use('/.well-known/oauth-protected-resource/mcp', open, available)
      .use('/.well-known/oauth-authorization-server', open, available)
      .use('/oauth/token', open)
      .use('/oauth/register', open)
      .use('/oauth/revoke', open)
      .use('/oauth/*', available)
      .get('/.well-known/oauth-protected-resource', resourceMetadata)
      .get('/.well-known/oauth-protected-resource/mcp', resourceMetadata)
      .get('/.well-known/oauth-authorization-server', (c) =>
        c.json({
          issuer: origin(),
          authorization_endpoint: `${origin()}/oauth/authorize`,
          token_endpoint: `${origin()}/oauth/token`,
          registration_endpoint: `${origin()}/oauth/register`,
          revocation_endpoint: `${origin()}/oauth/revoke`,
          response_types_supported: ['code'],
          grant_types_supported: ['authorization_code', 'refresh_token'],
          code_challenge_methods_supported: ['S256'],
          token_endpoint_auth_methods_supported: ['none'],
          revocation_endpoint_auth_methods_supported: ['none'],
          authorization_response_iss_parameter_supported: true,
        }),
      )
      .post('/oauth/register', async (c) => {
        const ip = clientIp(c, config.trustProxyHops);
        const now = Date.now();
        let w = registrations.get(ip);
        if (!w || now - w.start >= HOUR) {
          // Entries stay in start order (delete before set), so stale ones are at the front.
          for (const [k, v] of registrations)
            if (now - v.start >= HOUR) registrations.delete(k);
            else break;
          registrations.delete(ip);
          if (registrations.size >= REGISTER_IPS)
            registrations.delete(registrations.keys().next().value as string);
          w = { start: now, count: 0 };
          registrations.set(ip, w);
        }
        if (++w.count > REGISTER_LIMIT) {
          c.header(
            'Retry-After',
            String(Math.max(1, Math.ceil((w.start + HOUR - now) / 1000))),
          );
          throw new ApiError(429, 'rate_limited');
        }
        const parsed = registerSchema.safeParse(
          await c.req.json().catch(() => null),
        );
        if (!parsed.success)
          return c.json({ error: 'invalid_client_metadata' }, 400);
        const { redirect_uris } = parsed.data;
        const name =
          parsed.data.client_name?.trim().slice(0, 60) ||
          new URL(redirect_uris[0]!).host;
        const id = secret();
        db.prepare(
          'INSERT INTO oauth_clients (id, name, redirect_uris, created_at) VALUES (?, ?, ?, ?)',
        ).run(id, name, JSON.stringify(redirect_uris), now);
        return c.json(
          {
            client_id: id,
            client_id_issued_at: Math.floor(now / 1000),
            client_name: name,
            redirect_uris,
            token_endpoint_auth_method: 'none',
            grant_types: ['authorization_code', 'refresh_token'],
            response_types: ['code'],
          },
          201,
        );
      })
      .get('/oauth/authorize', async (c, next) => {
        const r = checkAuthorize(db, origin(), c.req.query());
        // An untrusted redirect_uri gets no redirect (RFC 6749 §4.1.2.1).
        if ('fatal' in r) throw new ApiError(400, 'validation_failed');
        if (r.error)
          return c.redirect(
            withParams(c.req.query('redirect_uri')!, {
              error: r.error,
              state: c.req.query('state'),
            }),
          );
        // The SPA fallback serves index.html; the consent page reads the same query.
        await next();
        // A framed consent page could be clickjacked into "Allow".
        c.header('X-Frame-Options', 'DENY');
        c.header('Content-Security-Policy', "frame-ancestors 'none'");
      })
      .post('/oauth/token', async (c) => {
        const p = await formParams(c);
        const now = Date.now();
        if (
          p('resource') !== undefined &&
          !isOurResource(origin(), p('resource')!)
        )
          return oauthError(c, 'invalid_target');
        if (p('grant_type') === 'authorization_code') {
          const hash = tokenHash(p('code') ?? '');
          const code = db
            .prepare(
              `DELETE FROM oauth_codes WHERE code_hash = ?
             RETURNING grant_id, challenge, redirect_uri, expires_at`,
            )
            .get(hash) as
            | {
                grant_id: number;
                challenge: string;
                redirect_uri: string;
                expires_at: number;
              }
            | undefined;
          // Deleted on first use: a replayed code is just unknown.
          if (!code || code.expires_at <= now)
            return oauthError(c, 'invalid_grant');
          const clientId = db
            .prepare('SELECT client_id FROM oauth_grants WHERE id = ?')
            .pluck()
            .get(code.grant_id);
          const verifier = p('code_verifier') ?? '';
          const challenge = createHash('sha256')
            .update(verifier)
            .digest('base64url');
          if (
            clientId !== p('client_id') ||
            code.redirect_uri !== p('redirect_uri') ||
            !/^[\w.~-]{43,128}$/.test(verifier) ||
            !sameBytes(Buffer.from(challenge), Buffer.from(code.challenge))
          )
            return oauthError(c, 'invalid_grant');
          return c.json(issueTokens(db, code.grant_id, now));
        }
        if (p('grant_type') === 'refresh_token') {
          const hash = tokenHash(p('refresh_token') ?? '');
          const grant = db
            .prepare(
              'SELECT id, client_id, refresh_expires_at FROM oauth_grants WHERE refresh_hash = ?',
            )
            .get(hash) as
            | { id: number; client_id: string; refresh_expires_at: number }
            | undefined;
          if (!grant) {
            const rotated = db
              .prepare(
                'SELECT id FROM oauth_grants WHERE prev_refresh_hash = ?',
              )
              .pluck()
              .get(hash) as number | undefined;
            // The last rotation is the newest access token; none left counts as long ago.
            const rotatedAt =
              rotated === undefined
                ? null
                : (db
                    .prepare(
                      'SELECT max(created_at) FROM api_tokens WHERE grant_id = ?',
                    )
                    .pluck()
                    .get(rotated) as number | null);
            // A rotated-away token came back after the retry window: it leaked, so the whole connection goes.
            if (
              rotated !== undefined &&
              (rotatedAt === null || now - rotatedAt >= REFRESH_REUSE_MS)
            )
              db.prepare('DELETE FROM oauth_grants WHERE id = ?').run(rotated);
            return oauthError(c, 'invalid_grant');
          }
          if (
            grant.refresh_expires_at <= now ||
            (p('client_id') !== undefined && p('client_id') !== grant.client_id)
          )
            return oauthError(c, 'invalid_grant');
          return c.json(issueTokens(db, grant.id, now));
        }
        return oauthError(c, 'unsupported_grant_type');
      })
      .post('/oauth/revoke', async (c) => {
        const p = await formParams(c);
        const hash = tokenHash(p('token') ?? '');
        // RFC 7009: unknown tokens answer 200 too. Only OAuth tokens: manual ones are not the client's.
        db.prepare(
          'DELETE FROM oauth_grants WHERE refresh_hash = ? OR prev_refresh_hash = ?',
        ).run(hash, hash);
        db.prepare(
          'DELETE FROM api_tokens WHERE token_hash = ? AND grant_id IS NOT NULL',
        ).run(hash);
        return c.body(null, 200);
      })
  );
}

/** Consent and the connected clients, by session under /api (ADR-0063 §1, §2). */
export function oauthApiRoutes({ db, config }: AppDeps) {
  /** The consent page's request as /oauth/authorize let it through, or an error for the page. */
  const consentable = (q: Partial<Record<AuthorizeParam, string>>) => {
    if (!oauthEnabled(config)) throw new ApiError(404, 'not_found');
    if (!integrationsPolicy(db, config).tokens)
      throw new ApiError(403, 'integrations_disabled');
    const r = checkAuthorize(db, config.publicUrl!, q);
    if ('fatal' in r || r.error) throw new ApiError(400, 'validation_failed');
    return r.client;
  };
  return (
    new Hono<AuthEnv>()
      // The name for the consent page; redirect_uris stay on the server.
      .get(
        '/oauth/client',
        requireUser,
        validate('query', oauthAuthorizeQuerySchema),
        (c) =>
          c.json({
            clientName: consentable(c.req.valid('query')).name,
          } satisfies OauthClientInfo),
      )
      .post(
        '/oauth/consent',
        requireUser,
        validate('json', oauthConsentRequestSchema),
        (c) => {
          const q = c.req.valid('json');
          const client = consentable(q);
          if (!q.approve)
            return c.json({
              redirect: withParams(q.redirect_uri, {
                error: 'access_denied',
                state: q.state,
              }),
            } satisfies OauthConsentResponse);
          const userId = c.var.user.id;
          const now = Date.now();
          // Fixed now: turning writes on later does not widen this grant (ADR-0063 question 1).
          const scope: ApiTokenScope =
            db
              .prepare('SELECT mcp_write FROM users WHERE id = ?')
              .pluck()
              .get(userId) === 1
              ? 'write'
              : 'read';
          const code = secret();
          db.transaction(() => {
            // Consenting again updates the one grant and ends its old tokens and codes.
            const grantId = db
              .prepare(
                `INSERT INTO oauth_grants (user_id, client_id, scope, created_at)
               VALUES (?, ?, ?, ?)
               ON CONFLICT (user_id, client_id) DO UPDATE SET scope = excluded.scope,
                 refresh_hash = NULL, prev_refresh_hash = NULL, refresh_expires_at = NULL
               RETURNING id`,
              )
              .pluck()
              .get(userId, client.id, scope, now) as number;
            db.prepare('DELETE FROM api_tokens WHERE grant_id = ?').run(
              grantId,
            );
            db.prepare('DELETE FROM oauth_codes WHERE grant_id = ?').run(
              grantId,
            );
            db.prepare(
              `INSERT INTO oauth_codes (code_hash, grant_id, challenge, redirect_uri, expires_at)
             VALUES (?, ?, ?, ?, ?)`,
            ).run(
              tokenHash(code),
              grantId,
              q.code_challenge,
              q.redirect_uri,
              now + CODE_TTL_MS,
            );
          })();
          return c.json({
            redirect: withParams(q.redirect_uri, {
              code,
              state: q.state,
              iss: config.publicUrl!,
            }),
          } satisfies OauthConsentResponse);
        },
      )
      .get('/oauth/grants', requireUser, (c) => {
        const rows = db
          .prepare(
            `SELECT g.id, c.name, g.scope, g.created_at, g.last_used_at
           FROM oauth_grants g JOIN oauth_clients c ON c.id = g.client_id
           WHERE g.user_id = ? ORDER BY g.created_at DESC, g.id DESC`,
          )
          .all(c.var.user.id) as {
          id: number;
          name: string;
          scope: ApiTokenScope;
          created_at: number;
          last_used_at: number | null;
        }[];
        return c.json(
          rows.map((r): OauthGrant => ({
            id: r.id,
            clientName: r.name,
            scope: r.scope,
            createdAt: new Date(r.created_at).toISOString(),
            lastUsedAt:
              r.last_used_at === null
                ? null
                : new Date(r.last_used_at).toISOString(),
          })),
        );
      })
      .delete('/oauth/grants/:id', requireUser, (c) => {
        // Its tokens and codes go by cascade; someone else's id deletes nothing.
        db.prepare('DELETE FROM oauth_grants WHERE id = ? AND user_id = ?').run(
          Number(c.req.param('id')),
          c.var.user.id,
        );
        return c.body(null, 204);
      })
  );
}
