import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createModel } from '../ai/model.js';
import { FALLBACK, getAiSettings } from '../ai/settings.js';
import { loadConfig } from '../config.js';
import { aiSetup, apiError, mockModel } from '../test/ai.js';

vi.mock('../ai/model.js', () => ({ createModel: vi.fn() }));

// No known key prefix: only the key itself can cut it out (openai-compatible keys are anything).
const KEY = 'fbk-9f3e7c1a2b4d6e8f0a';
const draft = { provider: 'openai', model: 'gpt-fb', apiKey: KEY };

let cleanup: (() => Promise<void>) | undefined;
let log: ReturnType<typeof vi.spyOn>;
let error: ReturnType<typeof vi.spyOn>;

const setup = async (
  primary: Parameters<typeof aiSetup>[0] = mockModel(),
  env: Record<string, string> = {},
) => {
  const t = await aiSetup(primary, env);
  cleanup = t.cleanup;
  const req =
    (method: string, path: string) =>
    (body?: unknown, cookie = t.cookie) =>
      t.app.request(`/api/admin/ai${path}`, {
        method,
        headers: {
          cookie,
          origin: 'http://localhost:3000',
          'content-type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
  return {
    ...t,
    put: req('PUT', '/fallback'),
    del: req('DELETE', '/fallback'),
    check: req('POST', '/fallback/check'),
    get: async () => (await req('GET', '')()).json(),
    row: () => t.db.prepare('SELECT * FROM ai_fallback').get(),
  };
};
const logged = () =>
  [...log.mock.calls, ...error.mock.calls].map((c) => c.join(' ')).join('\n');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  log = vi.spyOn(console, 'log').mockImplementation(() => {});
  error = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.mocked(createModel).mockReset();
  await cleanup?.();
  cleanup = undefined;
});

describe('PUT /api/admin/ai/fallback', () => {
  it('checks with an image, saves sealed, applies and never shows the key', async () => {
    const t = await setup();
    const model = mockModel('OK', 'OK');
    vi.mocked(createModel).mockResolvedValueOnce(model);
    const res = await t.put(draft);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(JSON.parse(body).fallback).toEqual({
      provider: 'openai',
      providerName: 'OpenAI',
      model: 'gpt-fb',
      baseUrlHost: null,
      source: 'admin',
      keyLast4: '6e8f0a'.slice(-4),
      keyUnreadable: false,
      savedInactive: false,
      state: 'ok',
      checkedAt: expect.any(Number),
    });
    expect(JSON.stringify(model.doGenerateCalls[0]!.prompt)).toContain(
      'image/png',
    );
    const row = t.row() as { api_key_enc: string };
    expect(row.api_key_enc).not.toContain(KEY);
    expect(t.ai.fallback()?.model).toBe(model);

    vi.setSystemTime(Date.now() + 10_000);
    const checked = await t.check();
    expect(checked.status).toBe(200);
    expect(model.doGenerateCalls).toHaveLength(2);
    for (const text of [body, await checked.text(), logged()])
      expect(text).not.toContain(KEY);
  });

  it('saves nothing when the check fails or the model sees no photos', async () => {
    const t = await setup();
    vi.mocked(createModel)
      .mockResolvedValueOnce(mockModel(apiError(401, `invalid key ${KEY}`)))
      .mockResolvedValueOnce(
        mockModel(apiError(400, 'image input is not supported')),
      );
    for (const state of ['auth_error', 'no_vision']) {
      const res = await t.put(draft);
      expect(res.status).toBe(422);
      const text = await res.text();
      expect(JSON.parse(text)).toMatchObject({
        error: { code: 'ai_check_failed', details: { state } },
      });
      expect(text).not.toContain(KEY);
      vi.setSystemTime(Date.now() + 10_000);
    }
    expect(logged()).not.toContain(KEY);
    expect(t.row()).toBeUndefined();
    expect((await t.get()).fallback).toBeNull();
  });

  it('is 409 without a primary model or when it is the primary; 400 for chatgpt', async () => {
    const none = await setup(null);
    const res = await none.put(draft);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: { code: 'ai_not_configured' } });
    await cleanup?.();

    const t = await setup(mockModel(), {
      AI_PROVIDER: 'openai',
      AI_MODEL: 'gpt-fb',
      AI_API_KEY: KEY,
    });
    const same = await t.put(draft);
    expect(same.status).toBe(409);
    expect(await same.json()).toEqual({ error: { code: 'ai_fallback_same' } });
    // Another model of the same provider and key is a fallback.
    vi.mocked(createModel).mockResolvedValueOnce(mockModel('OK'));
    expect((await t.put({ ...draft, model: 'gpt-other' })).status).toBe(200);

    const chatgpt = await t.put({ provider: 'chatgpt', model: 'gpt-5' });
    expect(chatgpt.status).toBe(400);
    expect(createModel).toHaveBeenCalledTimes(1);
  });

  it('compares with the saved key when the draft has none', async () => {
    const t = await setup(mockModel(), {
      AI_PROVIDER: 'openai',
      AI_MODEL: 'gpt-x',
      AI_API_KEY: KEY,
    });
    vi.mocked(createModel).mockResolvedValueOnce(mockModel('OK'));
    expect(
      (await t.put({ ...draft, model: 'gpt-x', apiKey: 'other-key' })).status,
    ).toBe(200);
    t.db
      .prepare('UPDATE ai_fallback SET api_key_enc = ?')
      .run(t.secrets.seal(KEY, FALLBACK.purpose));
    const res = await t.put({ provider: 'openai', model: 'gpt-x' });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: { code: 'ai_fallback_same' } });
  });
});

describe('the fallback model', () => {
  it('is deleted by DELETE and not used without a primary (E-2)', async () => {
    const t = await setup();
    vi.mocked(createModel).mockResolvedValueOnce(mockModel('OK'));
    await t.put(draft);
    await t.ai.apply(null);
    expect(t.ai.fallback()).toBeNull();
    expect((await t.get()).fallback).toMatchObject({
      model: 'gpt-fb',
      state: 'not_configured',
    });
    const check = await t.check();
    expect(check.status).toBe(409);

    const res = await t.del();
    expect(res.status).toBe(200);
    expect((await res.json()).fallback).toBeNull();
    expect(t.row()).toBeUndefined();
  });

  it('AI_FALLBACK_* win whole: PUT and DELETE are locked', async () => {
    const t = await setup(mockModel(), {
      AI_FALLBACK_PROVIDER: 'google',
      AI_FALLBACK_MODEL: 'g',
      AI_FALLBACK_API_KEY: KEY,
    });
    for (const res of [await t.put(draft), await t.del()]) {
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: { code: 'ai_env_managed' } });
    }
    expect((await t.get()).fallback).toMatchObject({
      provider: 'google',
      model: 'g',
      source: 'env',
      keyLast4: null,
    });
    expect(getAiSettings(t.config, t.db, t.secrets, FALLBACK)).toEqual({
      provider: 'google',
      model: 'g',
      apiKey: KEY,
      baseUrl: undefined,
      source: 'env',
    });
  });

  it('reads the saved row, and AI_FALLBACK_PROVIDER=chatgpt is refused', async () => {
    const t = await setup();
    vi.mocked(createModel).mockResolvedValueOnce(mockModel('OK'));
    await t.put(draft);
    expect(getAiSettings(t.config, t.db, t.secrets, FALLBACK)).toMatchObject({
      provider: 'openai',
      model: 'gpt-fb',
      apiKey: KEY,
      source: 'admin',
    });
    expect(() =>
      loadConfig({
        PUBLIC_URL: 'http://localhost:3000',
        AI_FALLBACK_PROVIDER: 'chatgpt',
      }),
    ).toThrow(/AI_FALLBACK_PROVIDER/);
  });

  it('is 403 for a non-admin', async () => {
    const t = await setup();
    const user = await t.signIn('b@example.com');
    for (const res of [
      await t.put(draft, user),
      await t.del(undefined, user),
      await t.check(undefined, user),
    ])
      expect(res.status).toBe(403);
  });
});
