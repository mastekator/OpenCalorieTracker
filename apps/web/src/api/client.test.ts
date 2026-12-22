import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { API_VERSION } from '@oct/shared';
import {
  api,
  ApiError,
  isServerDown,
  LOGOUT_PATH,
  ME_PATH,
  setAccountChangedHandler,
  setCopyOwner,
  setOutdatedHandler,
  setUnauthenticatedHandler,
} from './client';

const respond = (status: number, body: string | null) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(body, { status })),
  );
const schema = z.object({ ok: z.boolean() });
const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => expect.unreachable(),
    (err: unknown) => {
      expect(err).toBeInstanceOf(ApiError);
      return err as ApiError;
    },
  );

afterEach(() => vi.unstubAllGlobals());

describe('api', () => {
  it('returns the parsed body on 2xx', async () => {
    respond(200, '{"ok":true}');
    await expect(api('/api/x', schema)).resolves.toEqual({ ok: true });
  });

  it('sends JSON bodies with same-origin credentials', async () => {
    respond(204, null);
    await api('/api/x', z.undefined(), { method: 'POST', body: { a: 1 } });
    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(init).toMatchObject({
      method: 'POST',
      credentials: 'same-origin',
      body: '{"a":1}',
    });
  });

  it('sends a Blob as raw bytes with its own type', async () => {
    respond(204, null);
    const blob = new Blob(['x'], { type: 'image/jpeg' });
    await api('/api/x', z.undefined(), { method: 'POST', body: blob });
    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(init?.body).toBe(blob);
    expect(init?.headers).toMatchObject({ 'Content-Type': 'image/jpeg' });
  });

  it('always sends the API version', async () => {
    respond(200, '{"ok":true}');
    await api('/api/x', schema);
    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(init?.headers).toMatchObject({
      'X-Api-Version': String(API_VERSION),
    });
  });

  it('hands client_outdated to the update handler and still throws', async () => {
    const handler = vi.fn();
    setOutdatedHandler(handler);
    respond(409, '{"error":{"code":"client_outdated"}}');
    expect((await failure(api('/api/x', schema))).code).toBe('client_outdated');
    expect(handler).toHaveBeenCalledOnce();
  });

  it('hands unauthenticated to the session handler, except for the session probe', async () => {
    const handler = vi.fn();
    setUnauthenticatedHandler(handler);
    respond(401, '{"error":{"code":"unauthenticated"}}');
    await failure(api(ME_PATH, schema));
    expect(handler).not.toHaveBeenCalled();
    respond(401, '{"error":{"code":"unauthenticated"}}');
    expect((await failure(api('/api/x', schema))).code).toBe('unauthenticated');
    expect(handler).toHaveBeenCalledOnce();
  });

  it('does not treat a wrong password as an expired session', async () => {
    const handler = vi.fn();
    setUnauthenticatedHandler(handler);
    respond(401, '{"error":{"code":"invalid_credentials"}}');
    await failure(api('/api/auth/login', schema, { method: 'POST' }));
    expect(handler).not.toHaveBeenCalled();
  });

  it('maps an error body to ApiError(code)', async () => {
    respond(403, '{"error":{"code":"forbidden"}}');
    const err = await failure(api('/api/x', schema));
    expect([err.status, err.code]).toEqual([403, 'forbidden']);
  });

  it('maps a non-JSON error to internal', async () => {
    respond(502, '<html>Bad gateway</html>');
    const err = await failure(api('/api/x', schema));
    expect([err.status, err.code]).toEqual([502, 'internal']);
  });

  it('maps a body that fails the schema to internal', async () => {
    respond(200, '{"ok":"yes"}');
    expect((await failure(api('/api/x', schema))).code).toBe('internal');
  });

  it('maps a network failure to network', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const err = await failure(api('/api/x', schema));
    expect([err.status, err.code]).toEqual([0, 'network']);
  });

  it('rethrows the abort error of a cancelled request, not network', async () => {
    const abort = new DOMException('aborted', 'AbortError');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abort));
    const controller = new AbortController();
    controller.abort();
    await expect(
      api('/api/x', schema, { signal: controller.signal }),
    ).rejects.toBe(abort);
  });
});

describe('server down (E-2.4)', () => {
  const setOnline = (online: boolean) =>
    vi.stubGlobal('navigator', { ...navigator, onLine: online });
  const settle = (p: Promise<unknown>) => p.catch(() => {});

  it('goes down on a network failure while online and up on any answer', async () => {
    setOnline(true);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('x')));
    await settle(api('/api/x', schema));
    expect(isServerDown()).toBe(true);
    respond(401, '{"error":{"code":"unauthenticated"}}');
    await settle(api(ME_PATH, schema));
    expect(isServerDown()).toBe(false);
  });

  it('goes down on 502/503/504 but not on other errors', async () => {
    respond(503, 'Service Unavailable');
    await settle(api('/api/x', schema));
    expect(isServerDown()).toBe(true);
    respond(500, '{"error":{"code":"internal"}}');
    await settle(api('/api/x', schema));
    expect(isServerDown()).toBe(false);
  });

  it('stays up on a 503 that carries our own error code (OCT-281)', async () => {
    // A proxy's own JSON (no error.code) still means the server is down.
    respond(504, '{"message":"Gateway Timeout"}');
    await settle(api('/api/x', schema));
    expect(isServerDown()).toBe(true);
    respond(503, '{"error":{"code":"ai_unavailable"}}');
    const err = await failure(api('/api/x', schema));
    expect([err.status, err.code]).toEqual([503, 'ai_unavailable']);
    expect(isServerDown()).toBe(false);
  });

  it('stays up when the device itself is offline', async () => {
    setOnline(false);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('x')));
    await settle(api('/api/x', schema));
    expect(isServerDown()).toBe(false);
  });
});

describe('whose copy (ADR-0076)', () => {
  afterEach(() => {
    setCopyOwner(undefined);
    setAccountChangedHandler(() => {});
  });
  const named = async (path: string, userId?: number) => {
    respond(204, null);
    await api(path, z.undefined(), { userId });
    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    return new Headers(init?.headers).get('X-User-Id');
  };

  it('names the user on screen, or the given one; nobody before a sign-in', async () => {
    expect(await named('/api/x')).toBeNull();
    setCopyOwner(1);
    expect(await named('/api/x')).toBe('1');
    expect(await named('/api/x', 2)).toBe('2');
  });

  it('/me and sign-out go without it', async () => {
    setCopyOwner(1);
    expect(await named(ME_PATH)).toBeNull();
    expect(await named(LOGOUT_PATH)).toBeNull();
  });

  it('hands account_changed to the session and still throws', async () => {
    const handler = vi.fn();
    setAccountChangedHandler(handler);
    respond(409, '{"error":{"code":"account_changed"}}');
    expect((await failure(api('/api/x', schema))).code).toBe('account_changed');
    expect(handler).toHaveBeenCalledOnce();
  });
});
