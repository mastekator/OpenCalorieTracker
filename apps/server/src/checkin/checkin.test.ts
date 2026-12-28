import { randomUUID } from 'node:crypto';
import { MockLanguageModelV4 } from 'ai/test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addDays,
  checkinFingerprint,
  weekOf,
  type CheckinExplanation,
} from '@oct/shared';
import type { AiModel } from '../ai/model.js';
import { serverToday } from '../profile/routes.js';
import { aiSetup, apiError, mockModel } from '../test/ai.js';
import { failPendingCheckins, serverCheckin } from './routes.js';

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
      useActivity: false,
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

describe('serverCheckin', () => {
  it('reads the food and drinks of the longest window (ADR-0087 §1)', async () => {
    const t = await postSetup(null);
    const weigh = t.db.prepare(
      'INSERT INTO weighings (user_id, date, weight_kg, rev, updated_at) VALUES (?, ?, 80, 1, 0)',
    );
    t.db.exec('DELETE FROM meals');
    for (let ago = 1; ago <= 42; ago++) {
      weigh.run(t.userId, addDays(TODAY, -ago));
      await t.addMeal(addDays(TODAY, -ago));
    }
    // 4,200 kcal over 42 days are 100 a day on top of the 500 of the meals.
    t.db
      .prepare(
        `INSERT INTO drink_entries (user_id, client_id, date, taken_at, drink_key, illustration, ml, counts_water, kcal, protein_g, fat_g, carbs_g, rev)
         VALUES (?, 'd1', ?, 0, 'juice', 'drinks', 200, 1, 4200, 0, 0, 0, 1)`,
      )
      .run(t.userId, addDays(TODAY, -40));
    const { checkin } = serverCheckin(t.db, t.userId, TODAY);
    expect(checkin!.expenditure).toEqual({
      status: 'implausible',
      kcal: 600,
      days: 42,
    });
  });
});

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

  it('tells the AI a dish with parts as one dish (ADR-0084 §9)', async () => {
    const model = mockModel(TEXT);
    const t = await postSetup(model);
    const part = (name: string, kcal: number) => ({
      name,
      grams: 100,
      kcal,
      proteinG: 5,
      fatG: 5,
      carbsG: 5,
      source: 'manual',
      partOf: { id: 'x', name: 'Siomay' },
    });
    const day = addDays(WEEK, 1);
    const res = await t.call('POST', '/meals', {
      clientId: randomUUID(),
      eatenAt: `${day}T08:00:00.000Z`,
      tzOffsetMin: 0,
      localDate: day,
      mealType: 'lunch',
      items: [part('Tofu', 150), part('Egg', 200)],
    });
    expect(res.status).toBe(201);
    await t.post();
    await t.settled();
    const prompt = JSON.stringify(model.doGenerateCalls[0]!.prompt);
    expect(prompt).toContain('[\\"Siomay\\",1,350]');
    expect(prompt).not.toMatch(/Tofu|Egg\\/);
  });

  it('tells the AI the kcal of drinks, never what or when (OCT-1447)', async () => {
    const model = mockModel(TEXT);
    const t = await postSetup(model);
    t.db
      .prepare(
        `INSERT INTO drink_entries (user_id, client_id, date, taken_at, drink_key, illustration, ml, counts_water, kcal, protein_g, fat_g, carbs_g, rev)
         VALUES (?, 'd1', ?, ?, 'juice', 'drinks', 777, 1, 300, 0, 0, 0, 1)`,
      )
      .run(t.userId, WEEK, Date.parse(`${WEEK}T09:41:00.000Z`));
    await t.post();
    await t.settled();
    const { content } = model.doGenerateCalls[0]!.prompt.at(-1)!;
    const data = JSON.stringify(content);
    // 300 kcal over the three days with meals.
    expect(data).toContain('\\"drinksKcal\\":100');
    expect(data).not.toMatch(/juice|777|09:41|taken/);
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

  describe('activity (ADR-0079 §5–7)', () => {
    const MOVE = { ...TEXT, move: 'Walk on Wednesday.' };
    /** `week` kcal a day on the first `n` days of the week, `usual` on the 28 before it. */
    const start = async (
      model: ReturnType<typeof mockModel>,
      { week = 347, n = 7, usual = 477, kcal = 2000 } = {},
    ) => {
      const t = await postSetup(model);
      t.db.prepare('UPDATE meal_items SET kcal = ?').run(kcal);
      const add = t.db.prepare(
        'INSERT INTO energy_days (user_id, date, active_kcal, updated_at, final, rev) VALUES (?, ?, ?, 0, 1, 1)',
      );
      for (let i = -28; i < n; i++)
        add.run(t.userId, addDays(WEEK, i), i < 0 ? usual : week);
      const allow = (activity: 0 | 1 | null) =>
        t.db.prepare('UPDATE ai_consents SET activity = ?').run(activity);
      const ask = async (body: Record<string, unknown> = {}) => {
        expect((await t.post(body)).status).toBe(202);
        return t.settled();
      };
      return { ...t, allow, ask };
    };
    const sent = (model: ReturnType<typeof mockModel>) => {
      const { prompt, responseFormat } = model.doGenerateCalls.at(-1)!;
      return JSON.stringify({ prompt, responseFormat });
    };
    /** The same week of a user without any activity data. */
    const plain = async (kcal?: number) => {
      const model = mockModel(TEXT);
      const t = await start(model, { kcal });
      t.db.exec('DELETE FROM energy_days');
      await t.ask();
      await t.cleanup();
      return sent(model);
    };

    it('goes only when allowed; `useActivity` and the fingerprint follow', async () => {
      const model = mockModel(MOVE, MOVE);
      const t = await start(model);
      t.allow(1);
      const on = await t.ask();
      expect(sent(model)).toMatch(/347/);
      expect(sent(model)).toMatch(/477/);
      expect(sent(model)).toContain('\\"level\\":\\"dropped\\"');
      expect(on).toMatchObject({ useActivity: true, text: MOVE });
      const { checkin } = serverCheckin(t.db, t.userId, TODAY);
      expect(on.fingerprint).toBe(checkinFingerprint(checkin!, true));

      t.allow(0);
      const off = await t.ask({ refresh: true });
      expect(sent(model)).not.toMatch(/347|477|activ|move/i);
      expect(off).toMatchObject({ useActivity: false });
      expect(off.text).toEqual(TEXT);
      expect(off.fingerprint).toBe(checkinFingerprint(checkin!));
      expect(off.fingerprint).not.toBe(on.fingerprint);
    });

    it('a refresh keeps what describes the old text until the new one comes (OCT-1469)', async () => {
      vi.spyOn(console, 'log').mockImplementation(() => {});
      const t = await start(
        mockModel(MOVE, apiError(503), apiError(503), TEXT),
      );
      t.allow(1);
      const about = ({
        text,
        fingerprint,
        locale,
        useProfile,
        useActivity,
      }: CheckinExplanation) => ({
        text,
        fingerprint,
        locale,
        useProfile,
        useActivity,
      });
      const old = about(await t.ask());
      expect(old).toMatchObject({
        text: MOVE,
        locale: 'en',
        useProfile: true,
        useActivity: true,
      });

      t.allow(0);
      t.db.prepare('UPDATE meal_items SET kcal = 1500').run();
      const changed = { refresh: true, locale: 'ru', useProfile: false };
      for (const calls of [2, 3]) {
        const pending = (await (
          await t.post(changed)
        ).json()) as CheckinExplanation;
        expect(pending.status).toBe('pending');
        expect(about(pending)).toEqual(old);
        const failed = await t.settled();
        expect(failed).toMatchObject({ status: 'failed', calls });
        expect(about(failed)).toEqual(old);
      }

      t.db.prepare('UPDATE checkin_explanations SET calls = 0').run();
      const fresh = await t.ask(changed);
      const { checkin } = serverCheckin(t.db, t.userId, TODAY);
      expect(fresh.status).toBe('ready');
      expect(about(fresh)).toEqual({
        text: TEXT,
        fingerprint: checkinFingerprint(checkin!),
        locale: 'ru',
        useProfile: false,
        useActivity: false,
      });
      vi.restoreAllMocks();
    });

    it.each([
      ['no answer', null, {}],
      ['a refusal', 0, {}],
      ['few days', 1, { n: 3 }],
      ['a gap', 1, { week: 47 }],
      ['a low intake', 1, { kcal: 500 }],
    ] as const)(
      '%s: the request is the one without activity',
      async (_, allowed, options) => {
        const model = mockModel(MOVE);
        const t = await start(model, options as Parameters<typeof start>[1]);
        t.allow(allowed);
        const row = await t.ask();
        expect(row.useActivity).toBe(false);
        expect(row.text).toEqual(TEXT);
        // The check-in itself has it.
        expect(
          serverCheckin(t.db, t.userId, TODAY).checkin!.activity,
        ).not.toBeNull();
        await t.cleanup();
        cleanup = undefined;
        expect(sent(model)).not.toMatch(/activ/i);
        expect(sent(model)).toBe(
          await plain('kcal' in options ? options.kcal : undefined),
        );
        cleanup = undefined;
      },
    );

    it('the switch of the report and a fallback without permission keep it back', async () => {
      const model = mockModel(MOVE, MOVE);
      const t = await start(model);
      t.allow(1);
      t.db.exec('UPDATE users SET report_activity = 0');
      expect((await t.ask()).useActivity).toBe(false);
      expect(sent(model)).not.toMatch(/347|activ/i);

      t.db.exec('UPDATE users SET report_activity = 1');
      await t.ai.applyFallback(
        {
          provider: 'openai',
          model: 'spare-1',
          apiKey: 'k',
          baseUrl: undefined,
          source: 'env',
        },
        mockModel(),
      );
      t.db.exec(
        "INSERT INTO ai_consents (user_id, provider_key, granted_at) SELECT id, 'openai', 0 FROM users",
      );
      expect((await t.ask({ refresh: true })).useActivity).toBe(false);
      expect(sent(model)).not.toMatch(/347|activ/i);
    });

    it('a forged `move` without the right to a step is dropped, a blank one is none (AC-4.13)', async () => {
      const model = mockModel(MOVE, { ...TEXT, move: '  ' });
      // Above usual: a level to tell, no step.
      const t = await start(model, { week: 700 });
      t.allow(1);
      expect((await t.ask()).text).toEqual({ ...TEXT, move: null });
      expect(sent(model)).toContain('never suggest moving more or less');
      t.db.exec(
        'UPDATE energy_days SET active_kcal = 347 WHERE active_kcal = 700',
      );
      expect((await t.ask({ refresh: true })).text).toEqual({
        ...TEXT,
        move: null,
      });
      expect(sent(model)).toContain('add a 20–30 minute walk');
    });

    it('reads the 28 days before the week and only finished days, as the device does', async () => {
      const t = await start(mockModel());
      t.db
        .prepare('UPDATE energy_days SET final = 0 WHERE date = ?')
        .run(addDays(WEEK, 6));
      const { checkin, energy } = serverCheckin(t.db, t.userId, TODAY);
      expect(energy).toHaveLength(35);
      expect(checkin!.activity).toMatchObject({
        level: 'dropped',
        days: 6,
        averageKcal: 347,
        usualKcal: 477,
        usualDays: 28,
      });
    });
  });

  it.each([
    ['the same week without a text', WEEK, null],
    ['a new week', '2020-01-06', JSON.stringify(TEXT)],
  ])('%s: the pending row describes the request', async (_, week, text) => {
    const t = await postSetup();
    t.db
      .prepare(
        `INSERT INTO checkin_explanations (user_id, week, status, text, fingerprint, locale, use_profile, use_activity, calls, created_at, updated_at, rev)
         VALUES (?, ?, 'failed', ?, 'fp', 'ru', 0, 1, 1, 0, 0, 0)`,
      )
      .run(t.userId, week, text);
    const { checkin } = serverCheckin(t.db, t.userId, TODAY);
    expect(await (await t.post({ refresh: true })).json()).toMatchObject({
      week: WEEK,
      status: 'pending',
      text: null,
      fingerprint: checkinFingerprint(checkin!),
      locale: 'en',
      useProfile: true,
      useActivity: false,
    });
    await t.settled();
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
