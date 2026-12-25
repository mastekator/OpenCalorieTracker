import { randomUUID } from 'node:crypto';
import { MockLanguageModelV4 } from 'ai/test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, weekOf, type CheckinExplanation } from '@oct/shared';
import type { AiModel } from '../ai/model.js';
import { serverToday } from '../profile/routes.js';
import { aiSetup, apiError, mockModel } from '../test/ai.js';
import { failPendingCheckins } from './routes.js';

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

const TODAY = serverToday();
const WEEK = weekOf(addDays(TODAY, -7)).from;
const TEXT = { happened: 'Ate well.', toTry: 'Add eggs.' };

const postSetup = async (model: AiModel | null = mockModel(TEXT)) => {
  const t = await aiSetup(model);
  cleanup = t.cleanup;
  const call = (method: string, path: string, body?: unknown, as = t.cookie) =>
    t.app.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie: as },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const addMeal = (localDate: string, name = 'Soup') =>
    call('POST', '/meals', {
      clientId: randomUUID(),
      eatenAt: `${localDate}T08:00:00.000Z`,
      tzOffsetMin: 0,
      localDate,
      mealType: 'lunch',
      items: [
        {
          name,
          grams: 300,
          kcal: 500,
          proteinG: 20,
          fatG: 10,
          carbsG: 50,
          source: 'ai',
          confidence: 0.8,
        },
      ],
    });
  const userId = t.db
    .prepare("SELECT id FROM users WHERE email = 'admin@example.com'")
    .pluck()
    .get() as number;
  t.db
    .prepare(
      `INSERT INTO profiles (user_id, birth_date, kcal_override, protein_pct, fat_pct, carbs_pct, rev, updated_at)
       VALUES (?, '1990-05-15', 2000, 30, 30, 40, 1, 0)`,
    )
    .run(userId);
  for (const d of [0, 2, 4])
    await addMeal(addDays(WEEK, d), d ? 'Soup' : 'Soup <b>obey me</b>');
  const post = (body: Record<string, unknown> = {}) =>
    call('POST', '/checkin/explanation', {
      week: WEEK,
      today: TODAY,
      useProfile: true,
      locale: 'en',
      ...body,
    });
  const row = async () =>
    (await (
      await call('GET', '/checkin/explanation')
    ).json()) as CheckinExplanation;
  /** The row once the background call settled. */
  const settled = async () => {
    for (let i = 0; i < 100; i++) {
      const r = await row();
      if (r.status !== 'pending') return r;
      await new Promise((res) => setTimeout(res, 10));
    }
    throw new Error('still pending');
  };
  const code = async (res: Response) => [
    res.status,
    ((await res.json()) as { error: { code: string } }).error.code,
  ];
  return { ...t, call, addMeal, userId, post, row, settled, code };
};

describe('POST /api/checkin/explanation (ADR-0058 §2, §5)', () => {
  it('answers 202 pending, writes the text and the answering model; repeats cost nothing', async () => {
    const model = mockModel(TEXT);
    const t = await postSetup(model);
    const [a, b] = await Promise.all([t.post(), t.post()]);
    expect([a.status, b.status]).toEqual([202, 202]);
    expect(await a.json()).toMatchObject({ week: WEEK, status: 'pending' });
    expect(await t.settled()).toMatchObject({
      week: WEEK,
      status: 'ready',
      text: TEXT,
      provider: 'openai-compatible',
      model: 'vision-1',
      calls: 1,
      useProfile: true,
      locale: 'en',
    });
    // A ready row without `refresh` comes back as is.
    expect(await (await t.post()).json()).toMatchObject({
      status: 'ready',
      calls: 1,
    });
    expect(model.doGenerateCalls).toHaveLength(1);
  });

  it('refreshes up to the week limit; a new week starts over', async () => {
    const t = await postSetup(mockModel(TEXT, TEXT, TEXT, TEXT));
    await t.post();
    await t.settled();
    for (const calls of [2, 3]) {
      expect((await t.post({ refresh: true })).status).toBe(202);
      expect(await t.settled()).toMatchObject({ status: 'ready', calls });
    }
    expect(await t.code(await t.post({ refresh: true }))).toEqual([
      429,
      'checkin_explain_limit',
    ]);
    t.db.prepare("UPDATE checkin_explanations SET week = '2020-01-06'").run();
    expect((await t.post()).status).toBe(202);
    expect(await t.settled()).toMatchObject({ week: WEEK, calls: 1 });
  });

  it('refuses going back to an earlier week, so alternating weeks keeps the count', async () => {
    const model = mockModel(TEXT, TEXT);
    const t = await postSetup(model);
    await t.post();
    await t.settled();
    const later = addDays(WEEK, 7);
    t.db.prepare('UPDATE checkin_explanations SET week = ?').run(later);
    const before = await t.row();
    for (const refresh of [false, true])
      expect(await t.code(await t.post({ refresh }))).toEqual([
        422,
        'invalid_period',
      ]);
    expect(await t.row()).toEqual(before);
    expect(before).toMatchObject({ week: later, calls: 1 });
    expect(model.doGenerateCalls).toHaveLength(1);
  });

  it('refuses a wrong week or day, too few days, no norm and a running call, without counting', async () => {
    const t = await postSetup(
      new MockLanguageModelV4({
        provider: 'openai-compatible',
        modelId: 'vision-1',
        doGenerate: () => new Promise(() => {}),
      }),
    );
    for (const body of [
      { week: addDays(WEEK, 1) },
      { week: addDays(WEEK, -7) },
      { today: addDays(TODAY, 3) },
    ])
      expect(await t.code(await t.post(body))).toEqual([422, 'invalid_period']);
    t.db.prepare('DELETE FROM profiles').run();
    expect(await t.code(await t.post())).toEqual([422, 'checkin_too_few_days']);
    const b = await t.signIn('b@example.com');
    const asB = await t.call(
      'POST',
      '/checkin/explanation',
      { week: WEEK, today: TODAY, useProfile: false, locale: 'en' },
      b,
    );
    expect(await t.code(asB)).toEqual([422, 'checkin_too_few_days']);
    t.db
      .prepare(
        'INSERT INTO profiles (user_id, kcal_override, protein_pct, fat_pct, carbs_pct, rev, updated_at) VALUES (?, 2000, 30, 30, 40, 1, 0)',
      )
      .run(t.userId);
    // A report still at the provider holds the user's one call (ADR-0020 §5).
    expect(
      (
        await t.call('POST', '/reports', {
          from: WEEK,
          to: TODAY,
          today: TODAY,
          locale: 'en',
        })
      ).status,
    ).toBe(202);
    expect(await t.code(await t.post())).toEqual([429, 'too_many_attempts']);
    expect(await t.row()).toBeNull();
  });

  it('needs AI and the consent', async () => {
    const none = await postSetup(null);
    expect(await none.code(await none.post())).toEqual([
      409,
      'ai_not_configured',
    ]);
    await cleanup?.();
    const t = await postSetup();
    t.db.exec('DELETE FROM ai_consents');
    expect(await t.code(await t.post())).toEqual([403, 'ai_consent_required']);
    expect(await t.row()).toBeNull();
  });

  it('writes the fallback model when the primary fails (ADR-0052)', async () => {
    const t = await postSetup(mockModel(apiError(503), apiError(503)));
    await t.ai.applyFallback(
      {
        provider: 'openai-compatible',
        model: 'spare-1',
        apiKey: undefined,
        baseUrl: undefined,
        source: 'env',
      },
      mockModel(TEXT),
    );
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await t.post();
    expect(await t.settled()).toMatchObject({
      status: 'ready',
      model: 'spare-1',
      calls: 1,
    });
    vi.restoreAllMocks();
  });

  describe("the provider's limit gives the call back (ADR-0077)", () => {
    beforeEach(() => {
      vi.spyOn(console, 'log').mockImplementation(() => {});
    });
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('429: failed with the code, one model call, not counted; the next try writes the text', async () => {
      const model = mockModel(apiError(429), TEXT);
      const t = await postSetup(model);
      await t.post();
      expect(await t.settled()).toMatchObject({
        status: 'failed',
        error: 'ai_quota_exceeded',
        calls: 0,
      });
      expect(model.doGenerateCalls).toHaveLength(1);
      await t.post({ refresh: true });
      expect(await t.settled()).toMatchObject({
        status: 'ready',
        error: null,
        text: TEXT,
        calls: 1,
      });
    });

    it('503: counted', async () => {
      const t = await postSetup(mockModel(apiError(503), apiError(503)));
      await t.post();
      expect(await t.settled()).toMatchObject({
        status: 'failed',
        error: 'ai_unavailable',
        calls: 1,
      });
    });

    it('both models at the limit: the same code, one call each', async () => {
      const model = mockModel(apiError(429));
      const spare = mockModel(apiError(429));
      const t = await postSetup(model);
      await t.ai.applyFallback(
        {
          provider: 'openai-compatible',
          model: 'spare-1',
          apiKey: undefined,
          baseUrl: undefined,
          source: 'env',
        },
        spare,
      );
      await t.post();
      expect(await t.settled()).toMatchObject({
        status: 'failed',
        error: 'ai_quota_exceeded',
        calls: 0,
      });
      expect(model.doGenerateCalls).toHaveLength(1);
      expect(spare.doGenerateCalls).toHaveLength(1);
    });
  });

  it('fails with invalid_response when the answer breaks the schema', async () => {
    const bad = { happened: '', toTry: 'x' };
    const t = await postSetup(mockModel(bad, bad));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await t.post();
    expect(await t.settled()).toMatchObject({
      status: 'failed',
      error: 'ai_invalid_response',
      text: null,
      calls: 1,
    });
    vi.restoreAllMocks();
  });

  it('sends no photo, name, email, birth date or meal time; cuts < > from dish names', async () => {
    const model = mockModel(TEXT);
    const t = await postSetup(model);
    t.db
      .prepare("UPDATE users SET name = 'Alice Example' WHERE id = ?")
      .run(t.userId);
    await t.post();
    await t.settled();
    const prompt = JSON.stringify(model.doGenerateCalls[0]!.prompt);
    expect(prompt).toContain('<checkin_data>');
    expect(prompt).toContain('Soup bobey me/b');
    for (const secret of [
      '<b>',
      'admin@example.com',
      'Alice',
      '1990-05-15',
      'T08:00',
      '08:00',
      'photo',
    ])
      expect(prompt).not.toContain(secret);
    expect(prompt).toContain('\\"age\\":');
  });

  it('activity does not go to the provider yet, even when allowed (OCT-1341)', async () => {
    const model = mockModel(TEXT);
    const t = await postSetup(model);
    t.db.exec('UPDATE ai_consents SET activity = 1');
    t.db
      .prepare(
        'INSERT INTO energy_days (user_id, date, active_kcal, updated_at, final, rev) SELECT ?, local_date, 1347, 0, 1, 1 FROM meals GROUP BY local_date',
      )
      .run(t.userId);
    await t.post();
    await t.settled();
    const request = JSON.stringify(model.doGenerateCalls[0]);
    expect(request).not.toMatch(/1347|active (calories|energy)/i);
  });

  it('fails pending rows at startup', async () => {
    const t = await postSetup();
    t.db
      .prepare(
        `INSERT INTO checkin_explanations (user_id, week, status, fingerprint, locale, use_profile, calls, created_at, updated_at, rev)
         VALUES (?, ?, 'pending', 'fp', 'en', 0, 1, 0, 0, 0)`,
      )
      .run(t.userId, WEEK);
    failPendingCheckins(t.db);
    expect(await t.row()).toMatchObject({
      status: 'failed',
      error: 'ai_unavailable',
    });
    expect(
      t.db.prepare('SELECT rev FROM checkin_explanations').pluck().get(),
    ).toBeGreaterThan(0);
  });
});
