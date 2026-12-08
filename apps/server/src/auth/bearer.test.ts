import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { setCookie, testApp } from '../test/app.js';
import { ensureAdmin } from './admin.js';
import { RENEW_AFTER, SESSION_TTL, tokenHash } from './session.js';

const APP = 'capacitor://localhost';
const FORM = 'application/x-www-form-urlencoded';

/** An app with the admin and one session of theirs, as the native sign-in will issue it. */
async function setup() {
  const t = testApp();
  await ensureAdmin(t.config, t.db);
  const { id: userId } = t.db.prepare('SELECT id FROM users').get() as {
    id: number;
  };
  const session = (age = 0, expiresIn = SESSION_TTL) => {
    const token = randomBytes(32).toString('base64url');
    const now = Date.now();
    t.db
      .prepare(
        `INSERT INTO sessions (user_id, token_hash, created_at, last_seen_at, expires_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(userId, tokenHash(token), now - age, now - age, now + expiresIn);
    return token;
  };
  const me = (headers: Record<string, string>) =>
    t.app.request('/api/auth/me', { headers });
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
  return { ...t, userId, session, me, bearer };
}

describe('bearer session (ADR-0048 §3)', () => {
  it('signs in by a live session and sets no session cookie', async () => {
    const { session, me, bearer } = await setup();
    const res = await me(bearer(session()));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ email: 'admin@example.com' });
    expect(setCookie(res, 'oct_session')).toBeUndefined();
  });

  it('slides the expiry without a cookie', async () => {
    const { db, session, me, bearer } = await setup();
    const res = await me(bearer(session(RENEW_AFTER, 1000)));
    expect(res.status).toBe(200);
    expect(setCookie(res, 'oct_session')).toBeUndefined();
    const { expires_at } = db
      .prepare('SELECT expires_at FROM sessions')
      .get() as { expires_at: number };
    expect(expires_at).toBeGreaterThan(Date.now() + SESSION_TTL - 60_000);
  });

  it('answers 401 for an expired, unknown or malformed session', async () => {
    const { session, me, bearer } = await setup();
    expect((await me(bearer(session(0, -1)))).status).toBe(401);
    expect((await me(bearer('nope'))).status).toBe(401);
    expect((await me({ authorization: 'Bearer ' })).status).toBe(401);
  });

  it('ends the session on sign-out, also for a form request from the app', async () => {
    const { app, db, session, me, bearer } = await setup();
    const token = session();
    const res = await app.request('/api/auth/logout', {
      method: 'POST',
      body: 'a=1',
      headers: { ...bearer(token), 'content-type': FORM, origin: APP },
    });
    expect(res.status).toBe(204);
    expect(setCookie(res, 'oct_session')).toBeUndefined();
    expect(db.prepare('SELECT count(*) AS n FROM sessions').get()).toEqual({
      n: 0,
    });
    expect((await me(bearer(token))).status).toBe(401);
  });

  it('does not take an API token on /api/*', async () => {
    const { db, userId, me, bearer } = await setup();
    const token = `oct_${randomBytes(24).toString('base64url')}`;
    db.prepare(
      `INSERT INTO api_tokens (user_id, name, scope, token_hash, created_at, expires_at)
       VALUES (?, 'script', 'write', ?, ?, NULL)`,
    ).run(userId, tokenHash(token), Date.now());
    expect((await me(bearer(token))).status).toBe(401);
  });

  it('never falls back to the cookie when the bearer is wrong', async () => {
    const { session, me } = await setup();
    const cookie = `oct_session=${session()}`;
    expect((await me({ cookie })).status).toBe(200);
    const wrong = `Bearer ${randomBytes(32).toString('base64url')}`;
    expect((await me({ cookie, authorization: wrong })).status).toBe(401);
    // Another scheme is not a session: a proxy's Basic auth leaves the cookie in charge.
    expect((await me({ cookie, authorization: 'Basic eDp5' })).status).toBe(
      200,
    );
  });

  it('keeps the CSRF check for cookie requests', async () => {
    const { app, db, session } = await setup();
    const post = (headers: Record<string, string>) =>
      app.request('/api/auth/logout', {
        method: 'POST',
        body: 'a=1',
        headers: { 'content-type': FORM, ...headers },
      });
    const cookie = `oct_session=${session()}`;
    for (const origin of ['https://evil.example.com', APP])
      expect((await post({ cookie, origin })).status).toBe(403);
    // A bearer that is not our session (a proxy's identity token) changes nothing: the cookie
    // signs in and the CSRF check stays.
    const authorization = 'Bearer eyJhbGciOiJSUzI1NiJ9.e30.c2ln';
    expect(
      (
        await post({
          cookie,
          authorization,
          origin: 'https://evil.example.com',
        })
      ).status,
    ).toBe(403);
    const me = await app.request('/api/auth/me', {
      headers: { cookie, authorization },
    });
    expect(me.status).toBe(200);
    expect(db.prepare('SELECT count(*) AS n FROM sessions').get()).toEqual({
      n: 1,
    });
    // By cookie the sign-out still works and clears the cookie.
    const res = await post({ cookie, origin: 'http://localhost:3000' });
    expect(res.status).toBe(204);
    expect(setCookie(res, 'oct_session')).toMatch(/^oct_session=;/);
    expect(db.prepare('SELECT count(*) AS n FROM sessions').get()).toEqual({
      n: 0,
    });
  });
});

describe('CORS for the app (ADR-0048 §3)', () => {
  const preflight = async (origin: string) =>
    (await setup()).app.request('/api/auth/me', {
      method: 'OPTIONS',
      headers: {
        origin,
        'access-control-request-method': 'GET',
        'access-control-request-headers': 'authorization,x-device-id',
      },
    });

  it.each([APP, 'https://localhost'])(
    'allows %s, no credentials',
    async (o) => {
      const res = await preflight(o);
      expect(res.status).toBe(204);
      expect(res.headers.get('access-control-allow-origin')).toBe(o);
      expect(res.headers.get('access-control-allow-headers')).toContain(
        'X-Device-Id',
      );
      expect(res.headers.has('access-control-allow-credentials')).toBe(false);
    },
  );

  it.each(['https://evil.example.com', 'http://localhost', 'null'])(
    'does not allow %s',
    async (o) => {
      const res = await preflight(o);
      expect(res.headers.has('access-control-allow-origin')).toBe(false);
      expect(res.headers.has('access-control-allow-credentials')).toBe(false);
    },
  );

  it('lets the app read error answers', async () => {
    const { app, me } = await setup();
    const unauthenticated = await me({ origin: APP });
    expect(unauthenticated.status).toBe(401);
    const outdated = await app.request('/api/auth/logout', {
      method: 'POST',
      headers: {
        origin: APP,
        authorization: `Bearer ${randomBytes(32).toString('base64url')}`,
        'x-api-version': '0',
      },
    });
    expect(outdated.status).toBe(409);
    const unknown = await app.request('/api/nothing-here', {
      headers: { origin: APP },
    });
    expect(unknown.status).toBe(404);
    for (const res of [unauthenticated, outdated, unknown]) {
      expect(res.headers.get('access-control-allow-origin')).toBe(APP);
      expect(res.headers.get('access-control-expose-headers')).toBe(
        'Retry-After',
      );
    }
  });
});

describe('X-Device-Id (ADR-0048 §3)', () => {
  const login = async (deviceId: string, password: string) => {
    const t = await setup();
    const res = await t.app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-device-id': deviceId },
      body: JSON.stringify({ email: 'admin@example.com', password }),
    });
    const guards = t.db
      .prepare("SELECT device_id FROM login_guards WHERE kind = 'device'")
      .all();
    return { res, guards };
  };
  const ID = 'app-device-0123456789_';

  it('is the guard device, without a device cookie', async () => {
    const { res, guards } = await login(ID, 'Wrong-pass-1');
    expect(res.status).toBe(401);
    expect(guards).toEqual([{ device_id: ID }]);
    expect(setCookie(res, 'oct_device')).toBeUndefined();
  });

  it('is not renewed as a cookie on sign-in', async () => {
    const { res } = await login(ID, 'Correct-horse-battery-9');
    expect(res.status).toBe(200);
    expect(setCookie(res, 'oct_device')).toBeUndefined();
  });

  it('is ignored when malformed', async () => {
    const { res, guards } = await login('short', 'Wrong-pass-1');
    expect(guards).toEqual([]);
    expect(setCookie(res, 'oct_device')).toBeDefined();
  });
});
