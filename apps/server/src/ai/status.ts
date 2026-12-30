import { APICallError, UnsupportedFunctionalityError } from 'ai';
import type { AiProviderState, AiStatus, RecognitionStatus } from '@oct/shared';
import type { AiModel } from './model.js';
import { isPlanNotAllowed } from './responses.js';

// The model the app serves now (ADR-0018 §3); results of any other model are ignored.
let active: AiModel | null = null;
// Learned from the first failed call (ADR-0007); kept until the active model changes.
let vision = true;

export function markNoVision(model: AiModel) {
  if (model === active) vision = false;
}

export function recognitionStatus(model: AiModel | null): RecognitionStatus {
  if (!model) return 'not_configured';
  // The flag is the server model's; a user's own key is built per request and never flagged.
  return vision || model !== active ? 'ready' : 'no_vision';
}

/** Gemini answers a wrong key with a 400, not a 401. */
const isKeyInvalid = (err: unknown) =>
  APICallError.isInstance(err) &&
  err.statusCode === 400 &&
  !!err.responseBody?.includes('API_KEY_INVALID');

// shortcut: detected by the provider's 400 error text; add env AI_VISION=true|false if this misfires.
export function isNoVision(err: unknown) {
  if (UnsupportedFunctionalityError.isInstance(err)) return true;
  return (
    APICallError.isInstance(err) &&
    err.statusCode === 400 &&
    !isKeyInvalid(err) &&
    /image|vision|multimodal/i.test(`${err.message} ${err.responseBody ?? ''}`)
  );
}

export interface AiResult {
  state: AiProviderState;
  checkedAt: number | null;
  /** Raw provider text: pass through redactSecrets before it leaves the server. */
  details?: {
    status?: number;
    message?: string;
    timeoutSec?: number;
    reason?: 'plan_not_allowed';
  };
}

// The last real provider call of the active model (ADR-0013); a restart forgets it (E-6.1).
let last: AiResult | undefined;

// The fallback model and its last call (ADR-0052 §4): the same states, kept apart.
let fallback: AiModel | null = null;
let fallbackLast: AiResult | undefined;

/** Starts a fresh status for the new fallback model. */
export function setFallbackModel(model: AiModel | null) {
  fallback = model;
  fallbackLast = undefined;
  pausedUntil = 0;
}

/** Why a request went to the fallback model (ADR-0052 §3). */
export type FallbackReason = 'quota' | 'unavailable' | 'timeout' | 'network';

/** After a transient failure the server's primary is skipped for this long (ADR-0052 §3). */
export const FALLBACK_PAUSE_MS = 5 * 60_000;
let pausedUntil = 0;
let pauseReason: FallbackReason = 'unavailable';
// Requests served by the fallback in the last 24 h; capped so a flood cannot grow it without end.
let switches: number[] = [];
let lastSwitch: { at: number; reason: FallbackReason } | null = null;
// Own-key requests served by the server's AI in the last 24 h (ADR-0052 §2), capped the same way.
let ownViaServer: number[] = [];

/** The server's primary failed transiently: requests skip it for FALLBACK_PAUSE_MS. */
export function pausePrimary(model: AiModel, reason: FallbackReason) {
  if (model !== active) return;
  pausedUntil = Date.now() + FALLBACK_PAUSE_MS;
  pauseReason = reason;
}

/** The reason the primary is paused with, or null when `model` is not the paused primary. */
export const primaryPause = (model: AiModel) =>
  model === active && Date.now() < pausedUntil ? pauseReason : null;

export function recordSwitch(reason: FallbackReason) {
  const now = Date.now();
  switches = switches.filter((at) => at > now - 86_400_000).slice(-9_999);
  switches.push(now);
  lastSwitch = { at: now, reason };
}

export function recordOwnViaServer() {
  const now = Date.now();
  ownViaServer = ownViaServer
    .filter((at) => at > now - 86_400_000)
    .slice(-9_999);
  ownViaServer.push(now);
}

export function fallbackStats() {
  const since = Date.now() - 86_400_000;
  return {
    switches24h: switches.filter((at) => at > since).length,
    last: lastSwitch,
    ownViaServer24h: ownViaServer.filter((at) => at > since).length,
    primaryPausedUntil: pausedUntil > Date.now() ? pausedUntil : null,
  };
}

/** Starts a fresh status and no-vision flag for the new active model (ADR-0018 §3). */
export function setActiveModel(model: AiModel | null) {
  active = model;
  last = undefined;
  vision = true;
  pausedUntil = 0;
}

/** The state a provider call ended in: no error on success; timeoutMs when it ran out of time. */
export function aiResultOf(err?: unknown, timeoutMs?: number): AiResult {
  if (err === undefined) return { state: 'ok', checkedAt: Date.now() };
  if (timeoutMs)
    return {
      state: 'timeout',
      checkedAt: Date.now(),
      details: { timeoutSec: Math.round(timeoutMs / 1000) },
    };
  const status = APICallError.isInstance(err) ? err.statusCode : undefined;
  return {
    state:
      status === 401 || status === 403 || isKeyInvalid(err)
        ? 'auth_error'
        : // Unknown or retired model id; also a wrong AI_BASE_URL path on openai-compatible.
          status === 404
          ? 'model_not_found'
          : status === 429
            ? 'quota_exceeded'
            : isNoVision(err)
              ? 'no_vision'
              : 'unavailable',
    checkedAt: Date.now(),
    details: {
      status,
      message: (err as Error)?.message,
      ...(isPlanNotAllowed(err) && { reason: 'plan_not_allowed' as const }),
    },
  };
}

// The last call or check of each user's own key since start (ADR-0031 §2, E-5).
const ownResults = new Map<number, AiResult>();
// Own-key models built for a request, to their user: their results go to that user's status.
const owners = new WeakMap<AiModel, number>();
export const ownResult = (userId: number) => ownResults.get(userId);
export const recordOwnResult = (userId: number, result: AiResult) =>
  ownResults.set(userId, result);
export const forgetOwnResult = (userId: number) => ownResults.delete(userId);
export const isOwnModel = (model: AiModel) => owners.has(model);
export const markOwnModel = (model: AiModel, userId: number) =>
  owners.set(model, userId);

/**
 * Called after every provider call with the arguments of aiResultOf. An own key's result goes
 * to its user's status; a late result of a replaced server model is dropped.
 */
export function recordAiResult(
  model: AiModel,
  err?: unknown,
  timeoutMs?: number,
) {
  const userId = owners.get(model);
  if (userId !== undefined) ownResults.set(userId, aiResultOf(err, timeoutMs));
  else if (model === active) {
    last = aiResultOf(err, timeoutMs);
    // A successful check of the primary ends its pause.
    if (err === undefined) pausedUntil = 0;
  } else if (model === fallback) fallbackLast = aiResultOf(err, timeoutMs);
}

export function providerState(model: AiModel | null): AiResult {
  if (!model) return { state: 'not_configured', checkedAt: null };
  return (
    (model === fallback ? fallbackLast : last) ?? {
      state: 'unknown',
      checkedAt: null,
    }
  );
}

export function interviewStatus(model: AiModel | null): AiStatus['interview'] {
  return interviewOf(providerState(model).state);
}

/**
 * Interview availability by the provider state, of the server's model or an own key. Transient
 * failures stay ready: the state is only the last call's, and the chat shows its own error (ADR-0077).
 */
export function interviewOf(state: AiProviderState): AiStatus['interview'] {
  if (state === 'not_configured') return 'not_configured';
  return state === 'auth_error' || state === 'model_not_found'
    ? 'unavailable'
    : 'ready';
}

/** Cuts the key and typical credentials out of a provider message, then caps it at `max` chars. */
export function redactSecrets(
  message: string,
  apiKey: string | undefined,
  max = 500,
) {
  let s = apiKey ? message.replaceAll(apiKey, '[redacted]') : message;
  s = s
    .replace(/Bearer\s+[^\s"',;]+/gi, 'Bearer [redacted]')
    .replace(/key=[^\s&"',;]+/gi, 'key=[redacted]');
  return s.slice(0, max);
}
