import {
  AI_KEY_REJECTED,
  API_VERSION,
  aiSourceSchema,
  type ErrorCode,
} from '@oct/shared';
import type { z } from 'zod';
import { NATIVE } from '../native/flag';
import { nativeFetch } from '../native/server';

/**
 * Server codes plus client-only ones: `network` — the request never reached the server;
 * `demo_unavailable` — the demo has no such route (ADR-0043 §3).
 */
export type ClientErrorCode = ErrorCode | 'network' | 'demo_unavailable';

/** The demo has no answer: its sheet already says so, the screen shows no error of its own. */
export const isDemoOff = (err: unknown) =>
  err instanceof ApiError && err.code === 'demo_unavailable';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ClientErrorCode,
    readonly details?: unknown,
  ) {
    super(code);
  }
}

/** No answer from the server itself: the write may have been done. */
export const isUnanswered = (err: unknown) =>
  !(err instanceof ApiError && err.status > 0 && err.status < 502);

/** Whose AI failed (ADR-0031 §2): `details.aiSource` of an AI error, to word the message. */
export function aiSourceOf(err: unknown) {
  const details = err instanceof ApiError ? err.details : undefined;
  return aiSourceSchema.safeParse(
    (details as { aiSource?: unknown } | undefined)?.aiSource,
  ).data;
}

/** The provider rejected the user's own key; any other `ai_unavailable` is a temporary failure. */
export const isKeyRejected = (err: unknown) =>
  err instanceof ApiError &&
  err.code === 'ai_unavailable' &&
  aiSourceOf(err) === 'own_key' &&
  (err.details as { reason?: unknown }).reason === AI_KEY_REJECTED;

/** The provider's limit is used up: the message key for whose it is (ADR-0077 §3). */
export const aiLimitKey = (err: unknown) =>
  err instanceof ApiError && err.code === 'ai_quota_exceeded'
    ? aiSourceOf(err) === 'own_key'
      ? 'recog.err.key_quota.title'
      : 'errors.ai_quota_exceeded'
    : undefined;
export type AiLimitKey = NonNullable<ReturnType<typeof aiLimitKey>>;

// Set by app/update.ts once the service worker is registered.
let onOutdated = () => location.reload();
export function setOutdatedHandler(handler: () => void) {
  onOutdated = handler;
}

// Set by app/SessionContext.tsx: a 401 means the session expired mid-use.
let onUnauthenticated = () => {};
export function setUnauthenticatedHandler(handler: () => void) {
  onUnauthenticated = handler;
}

// Set by app/SessionContext.tsx: the cookie is another user's now, e.g. after a sign-in in the next tab.
let onAccountChanged = () => {};
export function setAccountChangedHandler(handler: () => void) {
  onAccountChanged = handler;
}

// The user of the session on screen, set by app/SessionContext.tsx before that user's screens render.
let copyOwner: number | undefined;
export const getCopyOwner = () => copyOwner;
export function setCopyOwner(userId: number | undefined) {
  copyOwner = userId;
}

// Set by app/update.ts: a write went through, so the «save again» bar can go (OCT-25 6.2).
let onWriteOk = () => {};
export function setWriteOkHandler(handler: () => void) {
  onWriteOk = handler;
}

// The network is up but the server doesn't answer (E-2.4). Only real requests change it, no pings.
let serverDown = false;
const serverListeners = new Set<() => void>();
function setServerDown(down: boolean) {
  if (down === serverDown) return;
  serverDown = down;
  serverListeners.forEach((l) => l());
}
export const isServerDown = () => serverDown;
export function subscribeServerDown(listener: () => void) {
  serverListeners.add(listener);
  return () => void serverListeners.delete(listener);
}

/** The session probe: its 401 means "not signed in", not "session expired". */
export const ME_PATH = '/api/auth/me';

export const LOGOUT_PATH = '/api/auth/logout';

/**
 * `fetch` of an API path: this origin with the cookie; in the app build — the saved server (ADR-0048 §1).
 * The web names whose copy it holds, so the server refuses another user's session (ADR-0076). The app
 * does not: servers before that decision do not allow the header in CORS.
 */
export function apiFetch(path: string, init?: RequestInit, userId = copyOwner) {
  if (NATIVE) return nativeFetch(path, init);
  // These two sort the change out, so they work for whoever is signed in.
  const named =
    userId !== undefined && path !== ME_PATH && path !== LOGOUT_PATH;
  return fetch(path, {
    credentials: 'same-origin',
    ...init,
    ...(named && {
      headers: {
        ...(init?.headers as Record<string, string> | undefined),
        'X-User-Id': String(userId),
      },
    }),
  });
}

type Options = {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
  /** Whose local copy the request works with; by default the user on screen. */
  userId?: number;
  /** Gets the status of a good answer, where 200 and 201 mean different things. */
  onStatus?: (status: number) => void;
};

/**
 * Calls the API and returns the response parsed by `schema`.
 * Any failure (network, non-2xx, unreadable or unexpected body) throws ApiError.
 */
export async function api<T>(
  path: string,
  schema: z.ZodType<T>,
  { method = 'GET', body, signal, userId, onStatus }: Options = {},
): Promise<T> {
  // Inline, not DEMO from demo/flag: Rollup drops a dead dynamic import only when the test is in place.
  if (import.meta.env.MODE === 'demo') {
    const { demoApi } = await import('../demo/server');
    return demoApi(path, schema, { method, body });
  }
  let res: Response;
  try {
    res = await apiFetch(
      path,
      {
        method,
        signal,
        headers: {
          Accept: 'application/json',
          // The server rejects writes from an outdated client (ADR-0012).
          'X-Api-Version': String(API_VERSION),
          // A Blob (photo upload, ADR-0008) goes as raw bytes with its own type.
          ...(body === undefined
            ? {}
            : {
                'Content-Type':
                  body instanceof Blob ? body.type : 'application/json',
              }),
        },
        body:
          body === undefined || body instanceof Blob
            ? body
            : JSON.stringify(body),
      },
      userId,
    );
  } catch (err) {
    if (signal?.aborted) throw err;
    if (navigator.onLine) setServerDown(true);
    throw new ApiError(0, 'network');
  }

  let data: unknown;
  let readable = true;
  try {
    data = res.status === 204 ? undefined : await res.json();
  } catch {
    readable = false;
  }
  const error = (data as { error?: { code?: unknown; details?: unknown } })
    ?.error;
  // A proxy answers for the app when it is down; our own JSON error (e.g. 503 ai_unavailable) means the server is up.
  setServerDown(
    [502, 503, 504].includes(res.status) && typeof error?.code !== 'string',
  );
  if (!readable) throw new ApiError(res.status, 'internal');

  if (!res.ok) {
    if (error?.code === 'client_outdated') onOutdated();
    if (error?.code === 'account_changed') onAccountChanged();
    if (error?.code === 'unauthenticated' && path !== ME_PATH)
      onUnauthenticated();
    throw typeof error?.code === 'string'
      ? new ApiError(res.status, error.code as ErrorCode, error.details)
      : new ApiError(res.status, 'internal');
  }

  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new ApiError(res.status, 'internal');
  if (method !== 'GET') onWriteOk();
  onStatus?.(res.status);
  return parsed.data;
}

/** For a start that waits for the server: long enough for a slow one, and a hanging request still ends. */
export const SLOW_TIMEOUT_MS = 15_000;

/**
 * A request without a body that ends as a network error after `ms`. An abort of `signal` ends it too,
 * with some error: the caller checks the signal first.
 */
export async function apiWithin<T>(
  ms: number,
  path: string,
  schema: z.ZodType<T>,
  signal?: AbortSignal,
  method = 'GET',
): Promise<T> {
  // Not AbortSignal.timeout: its timer is out of reach of fake timers in tests.
  const request = new AbortController();
  const cancel = () => request.abort();
  signal?.addEventListener('abort', cancel);
  let late = false;
  const timer = setTimeout(() => {
    late = true;
    request.abort();
  }, ms);
  try {
    return await api(path, schema, { method, signal: request.signal });
  } catch (err) {
    if (late) throw new ApiError(0, 'network');
    throw err;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}
