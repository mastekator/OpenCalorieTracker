import { createHash, randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setCookie, testApp } from '../test/app.js';
import { ensureAdmin } from './admin.js';
import { DEVICE_FAILS } from './guard.js';
import { NATIVE_CODE_TTL } from './native.js';

const APP = 'capacitor://localhost';
const ADMIN = 'admin@example.com';
const PASSWORD = 'Correct-horse-battery-9';
// The browser's device cookie: the guard counts failures per device.
const DEVICE = `oct_device=${'d'.repeat(22)}`;

const pkce = () => {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
};

async function setup(env: Record<string, string> = {}) {
  const t = testApp(env);
  await ensureAdmin(t.config, t.db);
  const post = async (
    path: string,
    body: unknown,
    headers: Record<string, string> = {},
  ) => {
    const res = await t.app.request(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    return {
      res,
      status: res.status,
      body: await res.json().catch(() => null),
    };
  };
  const login = (
    nativeChallenge?: string,
    password = PASSWORD,
    cookie = DEVICE,
  ) =>
    post(
      '/api/auth/login',
      { email: ADMIN, password, nativeChallenge },
      { cookie },
    );
  const exchange = (code: string, verifier: string) =>
    post('/api/auth/native/token', { code, verifier }, { origin: APP });
  const count = (table: string) =>
    (t.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number })
      .n;
  return { ...t, post, login, exchange, count };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('native sign-in (ADR-0048 §3)', () => {
  it('goes from the challenge through sign-in and code to a bearer session', async () => {
    const t = await setup();
    const { verifier, challenge } = pkce();
    const signIn = await t.login(challenge);
    expect(signIn.status).toBe(200);
    expect(signIn.body).toEqual({ code: expect.stringMatching(/^[\w-]{43}$/) });
    // The browser gets no session, and the code is kept only as a hash.
    expect(setCookie(signIn.res, 'oct_session')).toBeUndefined();
    expect(t.count('sessions')).toBe(0);
    const row = t.db.prepare('SELECT code_hash FROM native_codes').get() as {
      code_hash: Buffer;
    };
    expect(
      row.code_hash.equals(
        createHash('sha256').update(signIn.body.code!).digest(),
      ),
    ).toBe(true);

    const token = await t.exchange(signIn.body.code!, verifier);
    expect(token.status).toBe(200);
    expect(token.body).toEqual({ token: expect.stringMatching(/^[\w-]{43}$/) });
    // The app's web view origin reads the answer, and gets no cookie either.
    expect(token.res.headers.get('access-control-allow-origin')).toBe(APP);
    expect(setCookie(token.res, 'oct_session')).toBeUndefined();

    const me = await t.app.request('/api/auth/me', {
      headers: { authorization: `Bearer ${token.body.token}`, origin: APP },
    });
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({ email: ADMIN });
  });

  it('leaves the browser’s own session alive', async () => {
    const t = await setup();
    const web = setCookie((await t.login()).res, 'oct_session')!.split(';')[0]!;
    const signIn = await t.login(
      pkce().challenge,
      PASSWORD,
      `${DEVICE}; ${web}`,
    );
    expect(signIn.body.code).toBeTruthy();
    expect(setCookie(signIn.res, 'oct_session')).toBeUndefined();
    const me = await t.app.request('/api/auth/me', {
      headers: { cookie: web },
    });
    expect(me.status).toBe(200);
  });

  it('refuses a wrong verifier and burns the code', async () => {
    const t = await setup();
    const { verifier, challenge } = pkce();
    const { code } = (await t.login(challenge)).body;
    const wrong = await t.exchange(code!, pkce().verifier);
    expect(wrong.status).toBe(400);
    expect(wrong.body).toMatchObject({
      error: { code: 'native_code_invalid' },
    });
    expect((await t.exchange(code!, verifier)).status).toBe(400);
    expect(t.count('sessions')).toBe(0);
  });

  it('refuses a code used twice', async () => {
    const t = await setup();
    const { verifier, challenge } = pkce();
    const { code } = (await t.login(challenge)).body;
    expect((await t.exchange(code!, verifier)).status).toBe(200);
    expect((await t.exchange(code!, verifier)).status).toBe(400);
    expect(t.count('sessions')).toBe(1);
  });

  it('refuses an expired code and drops it when the next one is issued', async () => {
    const t = await setup();
    const { verifier, challenge } = pkce();
    const { code } = (await t.login(challenge)).body;
    vi.useFakeTimers({ now: Date.now() + NATIVE_CODE_TTL, toFake: ['Date'] });
    await t.login(pkce().challenge);
    expect(t.count('native_codes')).toBe(1);
    expect((await t.exchange(code!, verifier)).status).toBe(400);
  });

  it('refuses an unknown code and malformed input', async () => {
    const t = await setup();
    const { verifier, challenge } = pkce();
    const unknown = randomBytes(32).toString('base64url');
    expect((await t.exchange(unknown, verifier)).status).toBe(400);
    const { code } = (await t.login(challenge)).body;
    // RFC 7636: a verifier is 43–128 unreserved characters.
    for (const bad of ['short', 'a'.repeat(129), `${'a'.repeat(43)}!`]) {
      const res = await t.exchange(code!, bad);
      expect(res.body).toMatchObject({ error: { code: 'validation_failed' } });
    }
    for (const bad of ['short', `${challenge}=`, 'a'.repeat(44)]) {
      const res = await t.login(bad);
      expect(res.body).toMatchObject({ error: { code: 'validation_failed' } });
    }
    expect(t.count('native_codes')).toBe(1);
  });

  it('answers sign-in errors and guard limits as the usual sign-in does', async () => {
    const usual = await setup();
    const native = await setup();
    const { challenge } = pkce();
    for (let i = 0; i <= DEVICE_FAILS; i++) {
      const a = await usual.login(undefined, 'wrong-password');
      const b = await native.login(challenge, 'wrong-password');
      expect([b.status, b.body]).toEqual([a.status, a.body]);
    }
    expect((await native.login(challenge)).status).toBe(429);
    expect(native.count('native_codes')).toBe(0);
  });

  it('resets the guard on success, as the usual sign-in does', async () => {
    const t = await setup();
    const { challenge } = pkce();
    for (let i = 0; i < DEVICE_FAILS - 1; i++) {
      await t.login(challenge, 'wrong-password');
    }
    expect((await t.login(challenge)).status).toBe(200);
    for (let i = 0; i < DEVICE_FAILS - 1; i++) {
      const res = await t.login(challenge, 'wrong-password');
      expect(res.status).toBe(401);
    }
  });

  it('takes the challenge only on sign-in', async () => {
    const t = await setup({ REGISTRATION: 'open' });
    const res = await t.post('/api/auth/register', {
      email: 'new@example.com',
      password: PASSWORD,
      nativeChallenge: pkce().challenge,
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ email: 'new@example.com' });
    expect(setCookie(res.res, 'oct_session')).toBeTruthy();
    expect(t.count('native_codes')).toBe(0);
  });

  it('drops the codes with their user', async () => {
    const t = await setup();
    const { verifier, challenge } = pkce();
    const { code } = (await t.login(challenge)).body;
    t.db.prepare('DELETE FROM users').run();
    expect(t.count('native_codes')).toBe(0);
    expect((await t.exchange(code!, verifier)).status).toBe(400);
  });
});
