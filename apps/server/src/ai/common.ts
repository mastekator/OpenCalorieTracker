import {
  APICallError,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  TypeValidationError,
  wrapLanguageModel,
  type FinishReason,
  type LanguageModelMiddleware,
} from 'ai';
import { AI_KEY_REJECTED } from '@oct/shared';
import { ApiError } from '../http/errors.js';
import type { AiModel } from './model.js';
import {
  aiResultOf,
  isNoVision,
  isOwnModel,
  markNoVision,
  pausePrimary,
  primaryPause,
  recordAiResult,
  recordOwnViaServer,
  recordSwitch,
  type FallbackReason,
} from './status.js';

/** English name of the user's language for prompts. */
export function languageName(locale: string) {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(locale)!;
  } catch {
    return 'English';
  }
}

/** The model answered, but not with what we asked for; an empty refused or cut answer is NoOutputGeneratedError. */
export function isSchemaError(err: unknown) {
  return (
    NoObjectGeneratedError.isInstance(err) ||
    NoOutputGeneratedError.isInstance(err) ||
    TypeValidationError.isInstance(err)
  );
}

/**
 * Provider failure → ADR-0007 code. A rejected own key is named in the details; the state of the
 * server's key is only for the admin.
 */
export function toApiError(
  err: unknown,
  timedOut: boolean,
  model: AiModel,
): ApiError {
  if (timedOut) return new ApiError(503, 'ai_unavailable');
  if (isSchemaError(err)) return new ApiError(502, 'ai_invalid_response');
  if (APICallError.isInstance(err) && err.statusCode === 429)
    return new ApiError(429, 'ai_quota_exceeded');
  if (isOwnModel(model) && aiResultOf(err).state === 'auth_error')
    return new ApiError(503, 'ai_unavailable', { reason: AI_KEY_REJECTED });
  return new ApiError(503, 'ai_unavailable');
}

/** mapError for calls that send an image: the model refused it (ADR-0007). */
export function noVisionError(err: unknown, timedOut: boolean, model: AiModel) {
  if (timedOut || !isNoVision(err)) return undefined;
  markNoVision(model);
  return new ApiError(409, 'ai_no_vision');
}

/**
 * Least thinking for Gemini: 3.x models think at length by default and miss our timeouts.
 * Other providers keep their default.
 */
export function quickReasoning(model: AiModel) {
  return model.provider.startsWith('google') ? ('minimal' as const) : undefined;
}

type ModelAnswer = Awaited<
  ReturnType<NonNullable<LanguageModelMiddleware['wrapGenerate']>>
>;

/**
 * Error class, provider status and, for a 4xx, the provider's error text (OCT-437): it names the
 * rejected request part. The text is cut and stripped of anything key-like; never user content (AC-6.2).
 * An answer that did not parse gives its finish reason, length and tokens, never its text (ADR-0092 §2).
 * NoOutputGeneratedError carries none of these: they come from `answer`, the reply it was thrown for,
 * and so does the provider's own word for a reason the SDK does not know.
 */
export function failureNote(err: unknown, answer?: ModelAnswer) {
  let note = ` error=${(err as Error)?.name ?? 'unknown'}`;
  if (NoObjectGeneratedError.isInstance(err))
    return `${note} finish=${finishText(err.finishReason, answer?.finishReason.raw)} chars=${err.text?.length ?? 0} in=${err.usage?.inputTokens ?? '?'} out=${err.usage?.outputTokens ?? '?'}`;
  if (NoOutputGeneratedError.isInstance(err) && answer)
    return `${note} finish=${finishText(answer.finishReason.unified, answer.finishReason.raw)} chars=0 in=${answer.usage.inputTokens.total ?? '?'} out=${answer.usage.outputTokens.total ?? '?'}`;
  if (!APICallError.isInstance(err) || !err.statusCode) return note;
  note += ` status=${err.statusCode}`;
  // 5xx and 429 bodies say nothing useful; a 4xx body describes our request.
  if (err.statusCode >= 400 && err.statusCode < 500 && err.statusCode !== 429)
    note += ` body=${JSON.stringify(providerText(err.responseBody || err.message))}`;
  return note;
}

/** One line, at most 300 chars, keys and bearer tokens masked. */
export const providerText = (text: string) =>
  text
    .replace(
      /AIza[\w-]{10,}|sk-[\w-]{10,}|(key|token)=[^&\s"]+|Bearer\s+\S+/gi,
      '***',
    )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);

/** Why an answer stopped; the SDK turns a reason it does not know into `other`, so the provider's own goes next to it. */
export const finishText = (
  reason: FinishReason | undefined,
  raw: string | undefined,
) =>
  reason === 'other' && raw
    ? `other(${providerText(raw)})`
    : (reason ?? 'unknown');

interface CallOptions<T> {
  /** Log name: ai.<op>. */
  op: string;
  promptVersion: number;
  timeoutMs: number;
  signal?: AbortSignal;
  /** Operation-specific error, checked before toApiError. */
  mapError?: (
    err: unknown,
    timedOut: boolean,
    model: AiModel,
  ) => ApiError | undefined;
  /** A key to cut out of the log line: provider texts may echo it. */
  secret?: string;
  /** Log fields before result=…; gets undefined on failure. */
  logExtra: (output: T | undefined) => string;
}

/** The model for one request and the server's fallback after it (ADR-0052 §2). */
export interface AiCall {
  model: AiModel;
  fallback?: AiModel;
  /**
   * Set when `model` is the user's own key and `fallback` the server's AI (ADR-0052 §2): called on
   * the switch, which pauses nothing and counts in ownViaServer24h instead of switches24h.
   */
  ownToServer?: () => void;
  /** Set by callModel: the model that answered. */
  answered?: AiModel;
}

/**
 * A failure worth the fallback (ADR-0052 §3), with its reason: a timeout, 429, 5xx or a network
 * error with no answer. A bad request, key, schema or no-vision is the same on any model.
 */
export function isTransient(
  err: unknown,
  timedOut: boolean,
): FallbackReason | null {
  if (timedOut) return 'timeout';
  if (APICallError.isInstance(err)) {
    const status = err.statusCode;
    if (status === 429) return 'quota';
    if (status !== undefined && status >= 500) return 'unavailable';
    return status === undefined ? 'network' : null;
  }
  // Only what fetch throws on a dead connection; a TypeError of our own code is a bug, not a switch.
  return err instanceof TypeError &&
    /fetch failed|network|socket|ECONN|ENOTFOUND|ETIMEDOUT/i.test(
      `${err.message} ${(err.cause as Error | undefined)?.message ?? ''} ${(err.cause as { code?: string } | undefined)?.code ?? ''}`,
    )
    ? 'network'
    : null;
}

/**
 * One model call (ADR-0007): a timeout for the whole operation, one silent retry on a
 * schema mismatch, provider failures become ApiError, aborting `signal` rethrows the
 * abort error as is. Logs one line per attempt and records the provider state (ADR-0013).
 * A transient failure of the primary goes once to `ai.fallback` with a full timeout of its own
 * and pauses the server's primary; while paused, the fallback goes first (ADR-0052 §2–3).
 */
export async function callModel<T>(
  ai: AiCall,
  opts: CallOptions<T>,
  call: (abortSignal: AbortSignal, model: AiModel) => Promise<T>,
): Promise<T> {
  // 'no_vision' is not a provider failure: logged, never counted as a switch (ADR-0052 §3).
  const toFallback = (reason: FallbackReason | 'no_vision') => {
    console.log(
      `ai.fallback op=${opts.op} from=${ai.model.provider}/${ai.model.modelId} to=${ai.fallback!.provider}/${ai.fallback!.modelId} reason=${reason}`,
    );
    if (ai.ownToServer) {
      ai.ownToServer();
      recordOwnViaServer();
    } else if (reason !== 'no_vision') recordSwitch(reason);
    return attempt(ai, ai.fallback!, opts, call);
  };
  const noVision = (err: unknown) =>
    err instanceof ApiError &&
    err.code === 'ai_no_vision' &&
    !opts.signal?.aborted;
  const paused = ai.fallback && primaryPause(ai.model);
  if (paused) {
    try {
      return await toFallback(paused);
    } catch (err) {
      // An env fallback is not checked for vision: a photo it refuses tries the paused primary once.
      if (!noVision(err)) throw err;
      console.log(
        `ai.fallback op=${opts.op} from=${ai.fallback!.provider}/${ai.fallback!.modelId} to=${ai.model.provider}/${ai.model.modelId} reason=no_vision`,
      );
      return attempt(ai, ai.model, opts, call);
    }
  }
  try {
    return await attempt(ai, ai.model, opts, call);
  } catch (err) {
    if (ai.fallback && noVision(err)) return toFallback('no_vision');
    const reason =
      err instanceof ApiError && !opts.signal?.aborted
        ? isTransient(err.cause, !!err.timedOut)
        : null;
    if (!reason || !ai.fallback) throw err;
    pausePrimary(ai.model, reason);
    return toFallback(reason);
  }
}

async function attempt<T>(
  ai: AiCall,
  model: AiModel,
  {
    op,
    promptVersion,
    timeoutMs,
    signal,
    mapError,
    secret,
    logExtra,
  }: CallOptions<T>,
  call: (abortSignal: AbortSignal, model: AiModel) => Promise<T>,
): Promise<T> {
  // A timer, not AbortSignal.timeout(): fake timers in tests must be able to fire it.
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), timeoutMs);
  const abortSignal = signal
    ? AbortSignal.any([signal, timeout.signal])
    : timeout.signal;
  const started = Date.now();
  let result = 'ok';
  let output: T | undefined;
  let failure = '';
  let answer: ModelAnswer | undefined;
  const watched = wrapLanguageModel({
    model,
    middleware: {
      specificationVersion: 'v4',
      wrapGenerate: async ({ doGenerate }) => (answer = await doGenerate()),
    },
  });
  try {
    for (let attempt = 1; ; attempt++) {
      answer = undefined;
      try {
        output = await call(abortSignal, watched);
        recordAiResult(model);
        ai.answered = model;
        return output;
      } catch (err) {
        if (attempt === 1 && isSchemaError(err) && !abortSignal.aborted)
          continue;
        throw err;
      }
    }
  } catch (err) {
    failure = failureNote(err, answer);
    if (signal?.aborted) {
      result = 'aborted';
      throw err;
    }
    const timedOut = timeout.signal.aborted;
    // A schema mismatch means the provider answered: not a provider failure.
    if (!isSchemaError(err))
      recordAiResult(model, err, timedOut ? timeoutMs : undefined);
    const apiError =
      mapError?.(err, timedOut, model) ?? toApiError(err, timedOut, model);
    // The model test tells a bad key from a flaky provider by it; onError never sends it.
    apiError.cause ??= err;
    if (timedOut) apiError.timedOut = true;
    result = apiError.code;
    throw apiError;
  } finally {
    clearTimeout(timer);
    const line = `ai.${op} provider=${model.provider} model=${model.modelId} prompt=${promptVersion} ms=${Date.now() - started} ${logExtra(output)} result=${result}${failure}`;
    console.log(secret ? line.replaceAll(secret, '[redacted]') : line);
  }
}
