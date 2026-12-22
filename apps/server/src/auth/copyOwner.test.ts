import { randomBytes } from 'node:crypto';
import { expect, it } from 'vitest';
import { testApp } from '../test/app.js';
import { ensureAdmin } from './admin.js';
import { SESSION_TTL, tokenHash } from './session.js';

/** The admin's live cookie; `call` names the owner of the client's copy, if any. */
async function setup() {
  const t = testApp();
  await ensureAdmin(t.config, t.db);
  const { id } = t.db.prepare('SELECT id FROM users').get() as { id: number };
  const token = randomBytes(32).toString('base64url');
  const now = Date.now();
  t.db
    .prepare(
      `INSERT INTO sessions (user_id, token_hash, created_at, last_seen_at, expires_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(id, tokenHash(token), now, now, now + SESSION_TTL);
  const call = (path: string, owner?: string, body?: unknown) =>
    t.app.request(path, {
      method: body ? 'POST' : 'GET',
      headers: {
        cookie: `oct_session=${token}`,
        'content-type': 'application/json',
        ...(owner !== undefined && { 'x-user-id': owner }),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  const meals = () =>
    (t.db.prepare('SELECT count(*) AS n FROM meals').get() as { n: number }).n;
  return { ...t, id, call, meals };
}

const meal = {
  clientId: '00000000-0000-4000-8000-00000000000a',
  eatenAt: '2026-11-14T12:00:00.000Z',
  tzOffsetMin: 0,
  localDate: '2026-11-14',
  mealType: 'lunch',
  items: [
    {
      name: 'Soup',
      grams: 100,
      kcal: 100,
      proteinG: 1,
      fatG: 2,
      carbsG: 3,
      source: 'manual',
    },
  ],
};

it('refuses the copy of another user, on write, read and admin routes (ADR-0076)', async () => {
  const { id, call, meals } = await setup();
  for (const owner of [String(id + 1), ''])
    for (const res of [
      await call('/api/meals', owner, meal),
      await call('/api/sync?since=0', owner),
      await call('/api/admin/users', owner),
    ]) {
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: { code: 'account_changed' } });
    }
  expect(meals()).toBe(0);
});

it('answers 409, not 403, to an admin screen under a plain user’s session', async () => {
  const { db, id, call } = await setup();
  db.prepare("UPDATE users SET role = 'user'").run();
  expect((await call('/api/admin/users', String(id + 1))).status).toBe(409);
  expect((await call('/api/admin/users', String(id))).status).toBe(403);
});

it('works as before for the user’s own copy and without the header', async () => {
  const { id, call, meals } = await setup();
  expect((await call('/api/meals', String(id), meal)).status).toBe(201);
  expect(meals()).toBe(1);
  for (const owner of [String(id), undefined]) {
    expect((await call('/api/sync?since=0', owner)).status).toBe(200);
    expect((await call('/api/admin/users', owner)).status).toBe(200);
  }
});
