import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aiSetup } from '../test/ai.js';
import { REFRESH_REUSE_MS, REGISTER_LIMIT, sweepOauth } from './routes.js';

const ORIGIN = 'https://oct.example.com';
const REDIRECT = 'https://client.example/callback';
const VERIFIER = 'v'.repeat(50);
const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url');

let cleanup: (() => Promise<void>) | undefined;
afterEach(async () => {
  vi.useRealTimers();
  await cleanup?.();
  cleanup = undefined;
});

const setup = async (env: Record<string, string> = {}) => {
  const t = await aiSetup(null, { PUBLIC_URL: ORIGIN, ...env });
  cleanup = t.cleanup;
  const user = await t.signIn('b@example.com');
  const session = (method: string, path: string, body?: unknown) =>
    t.app.request(path, {
      method,
      headers: {
        cookie: user,
        origin: ORIGIN,
        'content-type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const json = (path: string, body: unknown) =>
    t.app.request(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  const form = (path: string, body: Record<string, string>) =>
    t.app.request(path, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(body).toString(),
    });
  const register = async (redirect_uris = [REDIRECT]) => {
    const res = await json('/oauth/register', {
      client_name: '  Claude  ',
      redirect_uris,
    });
    return { res, body: (await res.json()) as { client_id: string } };
  };
  const query = (clientId: string, extra: Record<string, string> = {}) => ({
    client_id: clientId,
    redirect_uri: REDIRECT,
    response_type: 'code',
    code_challenge: CHALLENGE,
    code_challenge_method: 'S256',
    state: 'xyz',
    resource: `${ORIGIN}/mcp`,
    ...extra,
  });
  /** Consent and return the code from the redirect. */
  const consent = async (clientId: string, approve = true) => {
    const res = await session('POST', '/api/oauth/consent', {
      ...query(clientId),
      approve,
    });
    expect(res.status).toBe(200);
    return new URL(((await res.json()) as { redirect: string }).redirect);
  };
  const exchange = (clientId: string, code: string, extra = {}) =>
    form('/oauth/token', {
      grant_type: 'authorization_code',
      code,
      client_id: clientId,
      redirect_uri: REDIRECT,
      code_verifier: VERIFIER,
      ...extra,
    });
  const refresh = (clientId: string, refresh_token: string) =>
    form('/oauth/token', {
      grant_type: 'refresh_token',
      refresh_token,
      client_id: clientId,
    });
  const connect = async () => {
    const { body } = await register();
    const code = (await consent(body.client_id)).searchParams.get('code')!;
    const res = await exchange(body.client_id, code);
    expect(res.status).toBe(200);
    return {
      clientId: body.client_id,
      code,
      tokens: (await res.json()) as {
        access_token: string;
        refresh_token: string;
        expires_in: number;
      },
    };
  };
  const mcp = (token?: string) =>
    t.app.request('/mcp', {
      method: 'POST',
      headers: {
        ...(token && { authorization: `Bearer ${token}` }),
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
  const v1 = (token: string) =>
    t.app.request('/api/v1/day', {
      headers: { authorization: `Bearer ${token}` },
    });
  expect(
    (await session('PATCH', '/api/account/settings', { mcpEnabled: true }))
      .status,
  ).toBe(200);
  return {
    ...t,
    session,
    json,
    form,
    register,
    query,
    consent,
    exchange,
    refresh,
    connect,
    mcp,
    v1,
  };
};

describe('OAuth for /mcp', () => {
  it('publishes metadata and points /mcp at it', async () => {
    const t = await setup();
    const prm = await t.app.request(
      '/.well-known/oauth-protected-resource/mcp',
    );
    expect(prm.headers.get('access-control-allow-origin')).toBe('*');
    expect(await prm.json()).toMatchObject({
      resource: `${ORIGIN}/mcp`,
      authorization_servers: [ORIGIN],
    });
    const as = await (
      await t.app.request('/.well-known/oauth-authorization-server')
    ).json();
    expect(as).toMatchObject({
      issuer: ORIGIN,
      token_endpoint: `${ORIGIN}/oauth/token`,
      code_challenge_methods_supported: ['S256'],
    });
    const res = await t.mcp();
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toBe(
      `Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp"`,
    );
  });

  it('runs DCR → authorize → consent → token → /mcp → refresh → revoke', async () => {
    const t = await setup();
    const { res, body } = await t.register();
    expect(res.status).toBe(201);
    expect(body).toMatchObject({ client_name: 'Claude' });
    const authorize = await t.app.request(
      `/oauth/authorize?${new URLSearchParams(t.query(body.client_id))}`,
    );
    // Passed the checks: neither a 400 nor a redirect back to the client.
    expect([400, 302]).not.toContain(authorize.status);
    expect(authorize.headers.get('x-frame-options')).toBe('DENY');
    expect(authorize.headers.get('content-security-policy')).toBe(
      "frame-ancestors 'none'",
    );

    const back = await t.consent(body.client_id);
    expect(back.origin + back.pathname).toBe(REDIRECT);
    expect(back.searchParams.get('state')).toBe('xyz');
    const code = back.searchParams.get('code')!;
    const tokenRes = await t.exchange(body.client_id, code);
    expect(tokenRes.status).toBe(200);
    const tokens = (await tokenRes.json()) as {
      access_token: string;
      refresh_token: string;
      expires_in: number;
    };
    expect(tokens.expires_in).toBe(3600);
    expect((await t.mcp(tokens.access_token)).status).toBe(200);

    const grants = (await (
      await t.session('GET', '/api/oauth/grants')
    ).json()) as { clientName: string; scope: string; lastUsedAt: unknown }[];
    expect(grants).toMatchObject([{ clientName: 'Claude', scope: 'read' }]);
    expect(grants[0]!.lastUsedAt).not.toBeNull();

    const next = await t.refresh(body.client_id, tokens.refresh_token);
    expect(next.status).toBe(200);
    const rotated = (await next.json()) as {
      access_token: string;
      refresh_token: string;
    };
    expect(rotated.refresh_token).not.toBe(tokens.refresh_token);
    expect((await t.mcp(rotated.access_token)).status).toBe(200);

    expect(
      (await t.form('/oauth/revoke', { token: rotated.refresh_token })).status,
    ).toBe(200);
    expect((await t.mcp(rotated.access_token)).status).toBe(401);
    expect(
      (await (await t.session('GET', '/api/oauth/grants')).json()) as unknown[],
    ).toEqual([]);
  });

  it('refuses a wrong verifier, a replayed code and a foreign redirect_uri', async () => {
    const t = await setup();
    const { body } = await t.register();
    const code = (await t.consent(body.client_id)).searchParams.get('code')!;
    const bad = await t.exchange(body.client_id, code, {
      code_verifier: 'w'.repeat(50),
    });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: 'invalid_grant' });
    // The failed attempt used the code up.
    expect((await t.exchange(body.client_id, code)).status).toBe(400);

    const code2 = (await t.consent(body.client_id)).searchParams.get('code')!;
    expect(
      (
        await t.exchange(body.client_id, code2, {
          redirect_uri: 'https://client.example/other',
        })
      ).status,
    ).toBe(400);
    const code3 = (await t.consent(body.client_id)).searchParams.get('code')!;
    expect((await t.exchange(body.client_id, code3)).status).toBe(200);
    expect((await t.exchange(body.client_id, code3)).status).toBe(400);

    // A redirect_uri the client did not register gets no redirect at all.
    const foreign = t.query(body.client_id, {
      redirect_uri: 'https://evil.example/cb',
    });
    expect(
      (await t.app.request(`/oauth/authorize?${new URLSearchParams(foreign)}`))
        .status,
    ).toBe(400);
    expect(
      (
        await t.session('POST', '/api/oauth/consent', {
          ...foreign,
          approve: true,
        })
      ).status,
    ).toBe(400);
    // A trusted redirect_uri gets other errors as a redirect.
    const plain = await t.app.request(
      `/oauth/authorize?${new URLSearchParams(t.query(body.client_id, { code_challenge_method: 'plain' }))}`,
    );
    expect(plain.status).toBe(302);
    expect(plain.headers.get('location')).toContain('error=invalid_request');
    // http redirect URIs only on loopback.
    expect((await t.register(['http://client.example/cb'])).res.status).toBe(
      400,
    );
  });

  it('expires the code after 60 seconds', async () => {
    const t = await setup();
    const { body } = await t.register();
    const code = (await t.consent(body.client_id)).searchParams.get('code')!;
    vi.useFakeTimers({ now: Date.now() + 61_000, toFake: ['Date'] });
    expect((await t.exchange(body.client_id, code)).status).toBe(400);
  });

  it('revokes the connection when a rotated refresh token comes back', async () => {
    const t = await setup();
    const { clientId, tokens } = await t.connect();
    const next = (await (
      await t.refresh(clientId, tokens.refresh_token)
    ).json()) as { access_token: string; refresh_token: string };
    // A retry within the window is refused but keeps the connection (OCT-1080).
    expect((await t.refresh(clientId, tokens.refresh_token)).status).toBe(400);
    expect((await t.mcp(next.access_token)).status).toBe(200);
    vi.useFakeTimers({
      now: Date.now() + REFRESH_REUSE_MS,
      toFake: ['Date'],
    });
    const replay = await t.refresh(clientId, tokens.refresh_token);
    expect(replay.status).toBe(400);
    expect((await t.refresh(clientId, next.refresh_token)).status).toBe(400);
    expect((await t.mcp(next.access_token)).status).toBe(401);
  });

  it('keeps OAuth tokens to /mcp and out of the token list', async () => {
    const t = await setup();
    const { tokens } = await t.connect();
    expect((await t.v1(tokens.access_token)).status).toBe(401);
    const manual = (await (
      await t.session('POST', '/api/tokens', { name: 'HA', scope: 'read' })
    ).json()) as { token: string };
    expect((await t.v1(manual.token)).status).toBe(200);
    expect((await t.mcp(manual.token)).status).toBe(200);
    const list = (await (await t.session('GET', '/api/tokens')).json()) as {
      name: string;
    }[];
    expect(list.map((r) => r.name)).toEqual(['HA']);
    const info = (await (
      await t.session('GET', '/api/integrations')
    ).json()) as { tokens: { count: number }; mcpOauth: string };
    expect(info).toMatchObject({ tokens: { count: 1 }, mcpOauth: 'enabled' });
  });

  it('fixes the scope at consent and keeps one connection per client', async () => {
    const t = await setup();
    const { clientId, tokens } = await t.connect();
    expect(
      (await t.session('PATCH', '/api/account/settings', { mcpWrite: true }))
        .status,
    ).toBe(200);
    const again = (await t.consent(clientId)).searchParams.get('code')!;
    // Consenting again ends the old tokens.
    expect((await t.mcp(tokens.access_token)).status).toBe(401);
    expect((await t.refresh(clientId, tokens.refresh_token)).status).toBe(400);
    expect((await t.exchange(clientId, again)).status).toBe(200);
    const grants = (await (
      await t.session('GET', '/api/oauth/grants')
    ).json()) as { id: number; scope: string }[];
    expect(grants).toMatchObject([{ scope: 'write' }]);

    expect(
      (await t.session('DELETE', `/api/oauth/grants/${grants[0]!.id}`)).status,
    ).toBe(204);
    expect(t.db.prepare('SELECT count(*) FROM api_tokens').pluck().get()).toBe(
      0,
    );
  });

  it('redirects a denial with access_denied', async () => {
    const t = await setup();
    const { body } = await t.register();
    const back = await t.consent(body.client_id, false);
    expect(back.searchParams.get('error')).toBe('access_denied');
    expect(back.searchParams.get('code')).toBeNull();
  });

  it('names the client for the consent page and refuses what consent would', async () => {
    const t = await setup();
    const { body } = await t.register();
    const get = (q: Record<string, string>) =>
      t.session('GET', `/api/oauth/client?${new URLSearchParams(q)}`);
    const ok = await get(t.query(body.client_id));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ clientName: 'Claude' });
    expect(
      (
        await get(
          t.query(body.client_id, { redirect_uri: 'https://evil.example/cb' }),
        )
      ).status,
    ).toBe(400);
    expect(
      (await get(t.query(body.client_id, { code_challenge_method: 'plain' })))
        .status,
    ).toBe(400);
    expect(
      (
        await t.app.request(
          `/api/oauth/client?${new URLSearchParams(t.query(body.client_id))}`,
        )
      ).status,
    ).toBe(401);
  });

  it('is off without https and while the admin forbids tokens', async () => {
    const plain = await setup({ PUBLIC_URL: 'http://localhost:3000' });
    expect(
      (await plain.app.request('/.well-known/oauth-authorization-server'))
        .status,
    ).toBe(404);
    expect((await plain.register()).res.status).toBe(404);
    expect(
      (await (await plain.session('GET', '/api/integrations')).json()) as {
        mcpOauth: string;
      },
    ).toMatchObject({ mcpOauth: 'needs_https' });
    expect((await plain.mcp()).headers.get('www-authenticate')).toBeNull();
    await cleanup?.();

    const off = await setup({ ALLOW_API_TOKENS: 'false' });
    expect((await off.register()).res.status).toBe(403);
    expect(
      (
        await off.session(
          'GET',
          `/api/oauth/client?${new URLSearchParams(off.query('x'))}`,
        )
      ).status,
    ).toBe(403);
  });

  it('limits registrations per IP and sweeps unused clients', async () => {
    const t = await setup();
    for (let i = 0; i < REGISTER_LIMIT; i++)
      expect((await t.register()).res.status).toBe(201);
    expect((await t.register()).res.status).toBe(429);
    sweepOauth(t.db, Date.now() + 25 * 3_600_000);
    expect(
      t.db.prepare('SELECT count(*) FROM oauth_clients').pluck().get(),
    ).toBe(0);
  });
});
