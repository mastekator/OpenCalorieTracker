import type { Context } from 'hono';
import { Hono } from 'hono';
import {
  aiConsentRequestSchema,
  type AiConsentRequired,
  type AiConsentsResponse,
  type AnsweredBy,
  providerKey,
} from '@oct/shared';
import type { Database } from 'better-sqlite3';
import type { RouteDeps } from '../app.js';
import { requireUser, type AuthEnv, type User } from '../auth/session.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import type { AiCall } from './common.js';
import {
  isLocalAi,
  type ActiveAi,
  type AiRuntime,
  type ResolvedAi,
} from './runtime.js';
import { primaryPause } from './status.js';
import { baseUrlHost } from './settings.js';

const hasConsent = (db: Database, userId: number, key: string) =>
  db
    .prepare('SELECT 1 FROM ai_consents WHERE user_id = ? AND provider_key = ?')
    .get(userId, key) !== undefined;

/** This data may go to this provider (ADR-0071 §2, ADR-0079 §5): only an explicit yes counts. */
const allows = (
  db: Database,
  userId: number,
  key: string,
  data: 'body' | 'activity',
) =>
  db
    .prepare(
      `SELECT 1 FROM ai_consents WHERE user_id = ? AND provider_key = ? AND ${data} = 1`,
    )
    .get(userId, key) !== undefined;

/**
 * The model for this request's user, checked before any of their data goes out (ADR-0031 §3):
 * 409 without a model, 403 ai_consent_required without consent to a non-local provider.
 * Puts aiSource on the request, so every AI error of it carries details.aiSource.
 */
export async function userAi(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- any route path and input
  c: Context<AuthEnv & { Variables: { user: User } }, any, any>,
  db: Database,
  ai: AiRuntime,
  /** The model for period reports (ADR-0059 §5) instead of the photo model. */
  { report = false } = {},
) {
  const user = c.var.user;
  const resolved = ai.forUser(user);
  if (!resolved) throw new ApiError(409, 'ai_not_configured');
  c.set('aiSource', resolved.source);
  if (!resolved.local && !hasConsent(db, user.id, resolved.providerKey)) {
    const host = baseUrlHost(resolved.settings);
    throw new ApiError(403, 'ai_consent_required', {
      providerKey: resolved.providerKey,
      provider: resolved.settings.provider,
      ...(host && { host }),
      aiSource: resolved.source,
    } satisfies AiConsentRequired);
  }
  const model = await (report ? resolved.buildReport() : resolved.build());
  const spare = fallbackFor(db, user, resolved, ai);
  const fallback = spare?.model;
  const call: AiCall = {
    model,
    fallback,
    ...(fallback &&
      resolved.source === 'own_key' && {
        ownToServer: () => c.set('aiSource', 'server_for_own'),
      }),
  };
  /** The model that answered `call`, after callModel succeeded (ADR-0052 §5). */
  const answeredBy = (): AnsweredBy => {
    const primary = call.answered !== fallback || !spare;
    const {
      provider,
      model: name,
      reportModel,
    } = (primary ? resolved : spare).settings;
    return {
      provider,
      model: (primary && report && reportModel) || name,
      source: primary
        ? resolved.source
        : resolved.source === 'server'
          ? 'server_fallback'
          : 'server_for_own',
    };
  };
  // The request may reach either model, so both must be allowed (ADR-0071 §2).
  const allowed = (data: 'body' | 'activity') =>
    [resolved, ...(spare ? [spare] : [])].every(
      (m) => m.local || allows(db, user.id, m.providerKey, data),
    );
  return {
    ...resolved,
    model,
    call,
    answeredBy,
    bodyAllowed: allowed('body'),
    activityAllowed: allowed('activity'),
  };
}

/** The server's AI behind this user's own key (ADR-0052 §2): null with the switch off. */
function serverForOwn(
  db: Database,
  user: Pick<User, 'id' | 'role'>,
  ai: AiRuntime,
) {
  const on = db
    .prepare(
      'SELECT 1 FROM user_ai_settings WHERE user_id = ? AND server_fallback = 1',
    )
    .get(user.id);
  return on ? ai.serverFor(user) : null;
}

/**
 * The fallback for this user (ADR-0052 §2, §4), only when it is local, the same provider, or
 * consented to; without consent there is just no fallback. Behind the server's model: the server's
 * fallback. Behind an own key: the server's model, or its fallback while it is paused.
 */
function fallbackFor(
  db: Database,
  user: Pick<User, 'id' | 'role'>,
  resolved: ResolvedAi,
  ai: AiRuntime,
): (ActiveAi & { providerKey: string; local: boolean }) | null {
  const usable = (settings: ActiveAi['settings'], sameAs?: string) => {
    const key = providerKey(settings);
    const local = isLocalAi(settings);
    return local || key === sameAs || hasConsent(db, user.id, key)
      ? { providerKey: key, local }
      : null;
  };
  if (resolved.source === 'server') {
    const fallback = ai.fallback();
    const ok = fallback && usable(fallback.settings, resolved.providerKey);
    return ok ? { ...fallback, ...ok } : null;
  }
  const server = resolved.source === 'own_key' && serverForOwn(db, user, ai);
  if (!server) return null;
  const primary = ai.current()!;
  const ok = usable(primary.settings);
  if (!primaryPause(primary.model)) return ok && { ...primary, ...ok };
  // "Same provider as the server's model" counts only when that model is itself usable here.
  if (ok) return fallbackFor(db, user, server, ai) ?? { ...primary, ...ok };
  const fallback = ai.fallback();
  const spareOk = fallback && usable(fallback.settings);
  return spareOk ? { ...fallback, ...spareOk } : null;
}

/** The user's consents to send their data to an AI provider through the server (ADR-0031 §3). */
export function consentRoutes({ db, ai }: RouteDeps) {
  return new Hono<AuthEnv>()
    .get('/ai/consents', requireUser, (c) => {
      const user = c.var.user;
      const rows = db
        .prepare(
          'SELECT provider_key AS providerKey, granted_at AS grantedAt, body, activity FROM ai_consents WHERE user_id = ? ORDER BY granted_at',
        )
        .all(user.id) as {
        providerKey: string;
        grantedAt: number;
        body: number | null;
        activity: number | null;
      }[];
      const answer = (n: number | null) => (n === null ? null : n === 1);
      const consents = rows.map((r) => ({
        ...r,
        body: answer(r.body),
        activity: answer(r.activity),
      }));
      const resolved = ai.forUser(user);
      // Behind an own key the server's AI is the fallback, asked about only with the switch on.
      const fallback =
        resolved?.source === 'server'
          ? ai.fallback()
          : resolved && serverForOwn(db, user, ai);
      return c.json({
        consents,
        server: resolved && {
          providerKey: resolved.providerKey,
          provider: resolved.settings.provider,
          host: baseUrlHost(resolved.settings),
          local: resolved.local,
          source: resolved.source,
        },
        fallback: fallback && {
          providerKey: providerKey(fallback.settings),
          provider: fallback.settings.provider,
          host: baseUrlHost(fallback.settings),
          local: isLocalAi(fallback.settings),
        },
      } satisfies AiConsentsResponse);
    })
    .post(
      '/ai/consents',
      requireUser,
      validate('json', aiConsentRequestSchema),
      (c) => {
        const { providerKey: key, body, activity } = c.req.valid('json');
        // NULL: not in the request, the stored answer stays.
        const stored = [body, activity].map((v) =>
          v === undefined ? null : Number(v),
        );
        if (body === false || activity === false)
          // Update only: a refusal sent after a revoke elsewhere must not bring the consent back.
          db.prepare(
            `UPDATE ai_consents SET body = coalesce(?, body), activity = coalesce(?, activity)
             WHERE user_id = ? AND provider_key = ?`,
          ).run(...stored, c.var.user.id, key);
        // Any key is kept: a consent may be for the user's own key (OCT-484), not the server's.
        else
          db.prepare(
            `INSERT INTO ai_consents (user_id, provider_key, granted_at, body, activity) VALUES (?, ?, ?, ?, ?)
             ON CONFLICT (user_id, provider_key) DO UPDATE SET
               body = coalesce(excluded.body, body), activity = coalesce(excluded.activity, activity)`,
          ).run(c.var.user.id, key, Date.now(), ...stored);
        return c.body(null, 204);
      },
    )
    .delete('/ai/consents/:providerKey', requireUser, (c) => {
      // A call already past the check still finishes (E-7).
      db.prepare(
        'DELETE FROM ai_consents WHERE user_id = ? AND provider_key = ?',
      ).run(c.var.user.id, c.req.param('providerKey'));
      return c.body(null, 204);
    });
}
