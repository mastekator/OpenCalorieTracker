import { APICallError, TypeValidationError } from 'ai';
import { AI_ATTEMPT_TIMEOUT_MS, AI_CLIENT_TIMEOUT_MS } from '@oct/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockLanguageModelV4 } from 'ai/test';
import { apiError, mockModel } from '../test/ai.js';
import { callModel, noVisionError, type AiCall } from './common.js';
import type { AiModel } from './model.js';
import { RECOGNIZE_TIMEOUT_MS } from './recognize.js';
import { REFINE_TIMEOUT_MS } from './refine.js';
import {
  FALLBACK_PAUSE_MS,
  fallbackStats,
  markOwnModel,
  setActiveModel,
  setFallbackModel,
} from './status.js';

const opts = { op: 't', promptVersion: 1, timeoutMs: 1000, logExtra: () => '' };
const photo = { ...opts, mapError: noVisionError };
const primary = mockModel();
const spare = new MockLanguageModelV4({
  provider: 'mock',
  modelId: 'spare-1',
});
/** callModel hands the call a wrapped model, so it is told by its id. */
const which = (model: AiModel) =>
  model.modelId === spare.modelId ? spare : primary;
let log: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  log = vi.spyOn(console, 'log').mockImplementation(() => {});
  setActiveModel(primary);
  setFallbackModel(spare);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Runs a call where the primary throws `err` and the fallback answers 'spare'. */
const run = (err: unknown, signal?: AbortSignal) => {
  const ai: AiCall = { model: primary, fallback: spare };
  const seen: unknown[] = [];
  const result = callModel(ai, { ...photo, signal }, async (_, model) => {
    seen.push(which(model));
    if (which(model) === primary) throw err;
    return 'spare';
  });
  return { ai, seen, result };
};

const networkError = new APICallError({
  message: 'Cannot connect to API',
  url: 'https://provider.test',
  requestBodyValues: {},
});

describe('callModel fallback (ADR-0052 §2–3)', () => {
  it.each([
    ['quota', apiError(429)],
    ['unavailable', apiError(503)],
    ['network', networkError],
    ['network', new TypeError('fetch failed')],
  ])(
    '%s goes to the fallback, logs the switch without content',
    async (reason, err) => {
      const { ai, seen, result } = run(err);
      await expect(result).resolves.toBe('spare');
      expect(seen).toEqual([primary, spare]);
      expect(ai.answered).toBe(spare);
      expect(log).toHaveBeenCalledWith(
        `ai.fallback op=t from=mock/vision-1 to=mock/spare-1 reason=${reason}`,
      );
      expect(fallbackStats()).toMatchObject({ last: { reason } });
    },
  );

  it('a timeout goes to the fallback with a full timeout of its own', async () => {
    vi.useFakeTimers();
    const ai: AiCall = { model: primary, fallback: spare };
    const result = callModel(ai, opts, (signal, model) =>
      which(model) === primary
        ? new Promise((_, reject) =>
            signal.addEventListener('abort', () => reject(signal.reason)),
          )
        : new Promise((resolve) => setTimeout(() => resolve('spare'), 900)),
    );
    await vi.advanceTimersByTimeAsync(1000 + 900);
    await expect(result).resolves.toBe('spare');
  });

  it('primary timing out, then a slow fallback, still answers within the client timeout', async () => {
    vi.useFakeTimers();
    const ai: AiCall = { model: primary, fallback: spare };
    const timeoutMs = AI_ATTEMPT_TIMEOUT_MS;
    const result = callModel(ai, { ...opts, timeoutMs }, (signal, model) =>
      which(model) === primary
        ? new Promise((_, reject) =>
            signal.addEventListener('abort', () => reject(signal.reason)),
          )
        : new Promise((resolve) =>
            setTimeout(() => resolve('spare'), timeoutMs - 1000),
          ),
    );
    await vi.advanceTimersByTimeAsync(2 * timeoutMs - 1000);
    await expect(result).resolves.toBe('spare');
    expect(2 * timeoutMs).toBeLessThan(AI_CLIENT_TIMEOUT_MS);
    expect(RECOGNIZE_TIMEOUT_MS).toBe(AI_ATTEMPT_TIMEOUT_MS);
    expect(REFINE_TIMEOUT_MS).toBe(AI_ATTEMPT_TIMEOUT_MS);
  });

  it.each([
    ['401', apiError(401)],
    ['a schema mismatch', new TypeValidationError({ value: 1, cause: 'x' })],
    ['a bug of our own', new TypeError('x is undefined')],
  ])('%s does not call the fallback', async (_, err) => {
    const ai: AiCall = { model: primary, fallback: spare };
    const seen: unknown[] = [];
    const result = callModel(
      ai,
      { ...opts, mapError: noVisionError },
      async (__, model) => {
        seen.push(which(model));
        throw err;
      },
    );
    await expect(result).rejects.toBeDefined();
    expect(seen.every((m) => m === primary)).toBe(true);
  });

  it('a user abort does not call the fallback', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    const { seen, result } = run(apiError(503), ctrl.signal);
    await expect(result).rejects.toBeDefined();
    expect(seen).toEqual([primary]);
  });

  it('both failed: the code of the last attempt', async () => {
    const ai: AiCall = { model: primary, fallback: spare };
    const result = callModel(ai, opts, async (_, model) => {
      throw apiError(which(model) === primary ? 503 : 429);
    });
    await expect(result).rejects.toMatchObject({ code: 'ai_quota_exceeded' });
  });

  it('pauses the primary for 5 minutes', async () => {
    vi.useFakeTimers();
    const before = fallbackStats().switches24h;
    await run(apiError(503)).result;
    const paused = run(apiError(503));
    await expect(paused.result).resolves.toBe('spare');
    expect(paused.seen).toEqual([spare]);
    expect(fallbackStats()).toMatchObject({ switches24h: before + 2 });
    vi.advanceTimersByTime(FALLBACK_PAUSE_MS);
    const back = run('unused');
    back.result.catch(() => {});
    expect(back.seen[0]).toBe(primary);
  });

  it('a paused primary: a photo the fallback refuses goes to the primary once', async () => {
    const before = fallbackStats().switches24h;
    await run(apiError(503)).result;
    const ai: AiCall = { model: primary, fallback: spare };
    const seen: unknown[] = [];
    const refused = apiError(400, 'image input is not supported');
    const result = callModel(ai, photo, async (_, model) => {
      seen.push(which(model));
      if (which(model) === spare) throw refused;
      return 'primary';
    });
    await expect(result).resolves.toBe('primary');
    expect(seen).toEqual([spare, primary]);
    expect(ai.answered).toBe(primary);
    expect(log).toHaveBeenCalledWith(
      'ai.fallback op=t from=mock/spare-1 to=mock/vision-1 reason=no_vision',
    );
    // The primary answered, so the pause is lifted; both refusing ends after two attempts.
    const both = callModel(ai, photo, async (_, model) => {
      seen.push(which(model));
      throw refused;
    });
    await expect(both).rejects.toMatchObject({ code: 'ai_no_vision' });
    expect(seen).toEqual([spare, primary, primary, spare]);
    expect(fallbackStats().switches24h).toBe(before + 2);
  });

  it('a primary that refuses a photo goes to the fallback without a pause or a switch', async () => {
    const before = fallbackStats().switches24h;
    const { seen, result } = run(apiError(400, 'image input is not supported'));
    await expect(result).resolves.toBe('spare');
    expect(seen).toEqual([primary, spare]);
    expect(log).toHaveBeenCalledWith(
      'ai.fallback op=t from=mock/vision-1 to=mock/spare-1 reason=no_vision',
    );
    expect(fallbackStats()).toMatchObject({
      switches24h: before,
      primaryPausedUntil: null,
    });
  });

  it('an aborted photo call does not try the other model', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    const { seen, result } = run(
      apiError(400, 'image input is not supported'),
      ctrl.signal,
    );
    await expect(result).rejects.toBeDefined();
    expect(seen).toEqual([primary]);
  });

  it('without a fallback nothing changes', async () => {
    const result = callModel({ model: primary }, opts, async () => {
      throw apiError(503);
    });
    await expect(result).rejects.toMatchObject({ code: 'ai_unavailable' });
    expect(fallbackStats().primaryPausedUntil).toBeNull();
  });
});

describe('details.reason of a rejected own key', () => {
  const own = mockModel();
  markOwnModel(own, 1);
  const failed = (model: typeof own, err: unknown) =>
    callModel({ model }, photo, async () => {
      throw err;
    }).catch((e: unknown) => e);

  it.each([
    [apiError(401), { reason: 'auth_error' }],
    [apiError(403), { reason: 'auth_error' }],
    [apiError(400, 'image API_KEY_INVALID'), { reason: 'auth_error' }],
    [apiError(400, 'bad request'), undefined],
    [apiError(404), undefined],
    [apiError(500, 'API_KEY_INVALID'), undefined],
    [networkError, undefined],
    [new TypeError('fetch failed'), undefined],
  ])('%s', async (err, details) => {
    expect(await failed(own, err)).toMatchObject({
      status: 503,
      code: 'ai_unavailable',
      details,
    });
  });

  it('429 keeps its code, the server’s key is never named', async () => {
    expect(await failed(own, apiError(429))).toMatchObject({
      code: 'ai_quota_exceeded',
      details: undefined,
    });
    expect(await failed(primary, apiError(401))).toMatchObject({
      code: 'ai_unavailable',
      details: undefined,
    });
  });

  it('a timeout is not a rejected key, whatever error ends the call', async () => {
    vi.useFakeTimers();
    const result = callModel(
      { model: own },
      opts,
      (signal) =>
        new Promise((_, reject) =>
          signal.addEventListener('abort', () => reject(apiError(401))),
        ),
    ).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(opts.timeoutMs);
    expect(await result).toMatchObject({
      code: 'ai_unavailable',
      details: undefined,
    });
  });
});
