import { afterEach, describe, expect, it } from 'vitest';
import { aiSetup } from '../test/ai.js';

let cleanup: (() => Promise<void>) | undefined;
afterEach(async () => {
  await cleanup?.();
  cleanup = undefined;
});

const setup = async () => {
  const t = await aiSetup(null);
  cleanup = t.cleanup;
  const id = (email: string) =>
    t.db
      .prepare('SELECT id FROM users WHERE email = ?')
      .pluck()
      .get(email) as number;
  const get = async (cookie: string) => {
    const res = await t.app.request('/api/checkin/explanation', {
      headers: { cookie },
    });
    expect(res.status).toBe(200);
    return res.json();
  };
  const write = (userId: number) =>
    t.db
      .prepare(
        `INSERT INTO checkin_explanations (user_id, week, status, text, fingerprint, locale, use_profile, provider, model, calls, created_at, updated_at, rev)
         VALUES (?, '2026-12-07', 'ready', '{"happened":"Ate less.","toTry":"Eat more."}', 'fp', 'ru', 0, 'google', 'm', 2, 1000, 2000, 1)`,
      )
      .run(userId);
  return { ...t, id, get, write };
};

describe('GET /api/checkin/explanation', () => {
  it('is null before the first request and needs a session', async () => {
    const t = await setup();
    expect(await t.get(t.cookie)).toBeNull();
    expect((await t.app.request('/api/checkin/explanation')).status).toBe(401);
  });

  it("returns one's own row, never another user's", async () => {
    const t = await setup();
    t.write(t.id('b@example.com'));
    expect(await t.get(t.cookie)).toBeNull();
    expect(await t.get(await t.signIn('b@example.com'))).toEqual({
      week: '2026-12-07',
      status: 'ready',
      error: null,
      text: { happened: 'Ate less.', toTry: 'Eat more.' },
      fingerprint: 'fp',
      locale: 'ru',
      useProfile: false,
      provider: 'google',
      model: 'm',
      calls: 2,
      createdAt: 1000,
      updatedAt: 2000,
    });
  });

  it('goes away with the deleted account', async () => {
    const t = await setup();
    const b = t.id('b@example.com');
    t.write(b);
    const res = await t.app.request(`/api/admin/users/${b}`, {
      method: 'DELETE',
      headers: { cookie: t.cookie, origin: 'http://localhost:3000' },
    });
    expect(res.status).toBe(204);
    expect(
      t.db.prepare('SELECT COUNT(*) FROM checkin_explanations').pluck().get(),
    ).toBe(0);
  });
});
