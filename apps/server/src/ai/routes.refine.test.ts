import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { MockLanguageModelV4 } from 'ai/test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { refineResponseSchema, type RefineRequest } from '@oct/shared';
import { photoPath } from '../photos/store.js';
import { REFINE_TIMEOUT_MS } from './refine.js';
import { aiSetup, apiError, mockModel, reply } from '../test/ai.js';

const egg = {
  name: 'Egg',
  grams: 50,
  kcal: 78,
  proteinG: 6.3,
  fatG: 5.3,
  carbsG: 0.6,
  confidence: 0.96,
};
const dishIn = { id: 'd1', ...egg, confidence: undefined, fixed: [] };

let cleanup: (() => Promise<void>) | undefined;
async function setup(model: Parameters<typeof aiSetup>[0]) {
  const t = await aiSetup(model);
  cleanup = t.cleanup;
  const refine = (
    over: Partial<RefineRequest> = {},
    as = t.cookie,
    signal?: AbortSignal,
  ) =>
    t.app.request('/api/ai/refine', {
      method: 'POST',
      headers: {
        cookie: as,
        origin: 'http://localhost:3000',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        mode: 'refine',
        requestId: randomUUID(),
        sessionId: randomUUID(),
        text: 'it was 100 g',
        dishes: [dishIn],
        ...over,
      }),
      signal,
    });
  const expire = async (id: string) => {
    const { id: userId } = t.db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get('admin@example.com') as { id: number };
    await rm(photoPath(t.dataDir, userId, id, 'full')!);
  };
  return { ...t, refine, expire };
}

const sentPhoto = (model: MockLanguageModelV4, call: number) =>
  JSON.stringify(model.doGenerateCalls[call]!.prompt).includes('"type":"file"');

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  await cleanup?.();
  cleanup = undefined;
});

it('refines by text and with the photo, answering left: null', async () => {
  const model = mockModel(
    { dishes: [{ ...egg, grams: 100, ref: 'd1' }] },
    { dishes: [{ ...egg, ref: 'd1' }] },
  );
  const t = await setup(model);
  const res = await t.refine();
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({
    dishes: [{ name: 'Egg', grams: 100, ref: 'd1' }],
    questions: [],
    left: null,
  });
  expect(sentPhoto(model, 0)).toBe(false);

  expect((await t.refine({ photoId: await t.upload() })).status).toBe(200);
  expect(sentPhoto(model, 1)).toBe(true);
});

it('recognizes again with the photo; it needs a photoId', async () => {
  const model = mockModel({ dishes: [egg] });
  const t = await setup(model);
  const bad = await t.refine({ mode: 'again', text: '' });
  expect(bad.status).toBe(400);
  expect(await bad.json()).toMatchObject({
    error: { code: 'validation_failed' },
  });

  const res = await t.refine({
    mode: 'again',
    text: '',
    photoId: await t.upload(),
  });
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({
    dishes: [{ name: 'Egg' }],
    left: null,
  });
  expect(sentPhoto(model, 0)).toBe(true);
});

it('with an expired photo: again is 410, refine goes by text', async () => {
  const model = mockModel({ dishes: [egg] });
  const t = await setup(model);
  const id = await t.upload();
  await t.expire(id);
  const again = await t.refine({ mode: 'again', photoId: id });
  expect(again.status).toBe(410);
  expect(await again.json()).toEqual({ error: { code: 'photo_expired' } });

  expect((await t.refine({ photoId: id })).status).toBe(200);
  expect(model.doGenerateCalls).toHaveLength(1);
  expect(sentPhoto(model, 0)).toBe(false);
});

it('learns no_vision from a refine with the photo, then refines by text and refuses again', async () => {
  const model = mockModel(
    apiError(400, 'this model does not support image input'),
    { dishes: [egg] },
  );
  const t = await setup(model);
  const id = await t.upload();
  const first = await t.refine({ photoId: id });
  expect(first.status).toBe(409);
  expect(await first.json()).toEqual({
    error: { code: 'ai_no_vision', details: { aiSource: 'server' } },
  });

  expect((await t.refine({ photoId: id })).status).toBe(200);
  expect(sentPhoto(model, 1)).toBe(false);

  const again = await t.refine({ mode: 'again', photoId: id });
  expect(again.status).toBe(409);
  expect(model.doGenerateCalls).toHaveLength(2);
});

it("is 404 for another user's or a missing photo in both modes", async () => {
  const model = mockModel();
  const t = await setup(model);
  const id = await t.upload();
  const other = await t.signIn('b@example.com');
  for (const mode of ['again', 'refine'] as const) {
    expect((await t.refine({ mode, photoId: id }, other)).status).toBe(404);
    expect((await t.refine({ mode, photoId: 'A'.repeat(22) })).status).toBe(
      404,
    );
  }
  expect(model.doGenerateCalls).toHaveLength(0);
});

it('is 409 ai_not_configured without a model and 401 without a session', async () => {
  const t = await setup(null);
  const res = await t.refine();
  expect(res.status).toBe(409);
  expect(await res.json()).toEqual({ error: { code: 'ai_not_configured' } });
  expect((await t.refine({}, '')).status).toBe(401);
});

it('is 422 ai_empty_result for an empty list and calls the model again on retry', async () => {
  const model = mockModel({ dishes: [] }, { dishes: [egg] });
  const t = await setup(model);
  const requestId = randomUUID();
  const res = await t.refine({ requestId });
  expect(res.status).toBe(422);
  expect(await res.json()).toEqual({
    error: { code: 'ai_empty_result', details: { aiSource: 'server' } },
  });
  // The lock is released and the failure is not cached.
  expect((await t.refine({ requestId })).status).toBe(200);
  expect(model.doGenerateCalls).toHaveLength(2);
});

it('shares the one-call lock with recognize, survives a dropped client and serves the retry from memory', async () => {
  // Each call waits for its own release.
  const releases: (() => void)[] = [];
  const gates = [0, 1].map(() => new Promise<void>((r) => releases.push(r)));
  const signals: AbortSignal[] = [];
  const model = new MockLanguageModelV4({
    doGenerate: async ({ abortSignal }) => {
      signals.push(abortSignal!);
      await gates[signals.length - 1];
      return reply({ dishes: [egg] });
    },
  });
  const t = await setup(model);
  const id = await t.upload();
  const recognizing = t.recognize(id);
  await vi.waitFor(() => expect(signals).toHaveLength(1));
  const busy = await t.refine();
  expect(busy.status).toBe(429);
  expect(await busy.json()).toEqual({
    error: { code: 'too_many_attempts', details: { retryAfterSec: 5 } },
  });
  releases[0]!();
  expect((await recognizing).status).toBe(200);

  const requestId = randomUUID();
  const client = new AbortController();
  void t.refine({ requestId }, t.cookie, client.signal).catch(() => {});
  await vi.waitFor(() => expect(signals).toHaveLength(2));
  client.abort();
  expect(signals[1]!.aborted).toBe(false);
  // A recognize while refine runs is refused too.
  expect((await t.recognize(await t.upload())).status).toBe(429);

  const retry = t.refine({ requestId });
  releases[1]!();
  expect((await retry).status).toBe(200);
  expect(await (await retry).json()).toMatchObject({
    dishes: [{ name: 'Egg' }],
    left: null,
  });
  expect(model.doGenerateCalls).toHaveLength(2);
});

describe('refine limit per session', () => {
  const setLimit = (t: Awaited<ReturnType<typeof setup>>, n: number | null) =>
    t.db
      .prepare(
        'INSERT OR REPLACE INTO ai_limits (id, refine_per_session) VALUES (1, ?)',
      )
      .run(n);

  it('with limit 2 refuses the third request with 429, then counts a new session afresh', async () => {
    const model = mockModel(
      ...Array.from({ length: 4 }, () => ({ dishes: [egg] })),
    );
    const t = await setup(model);
    setLimit(t, 2);
    const sessionId = randomUUID();
    const lefts = [];
    for (let i = 0; i < 2; i++)
      lefts.push(
        ((await (await t.refine({ sessionId })).json()) as { left: number })
          .left,
      );
    expect(lefts).toEqual([1, 0]);
    const third = await t.refine({ sessionId });
    expect(third.status).toBe(429);
    expect(await third.json()).toEqual({
      error: { code: 'refine_limit_reached' },
    });
    expect(model.doGenerateCalls).toHaveLength(2);

    const fresh = await t.refine({ sessionId: randomUUID() });
    expect(await fresh.json()).toMatchObject({ left: 1 });
  });

  it('does not count provider errors or empty results; a retried requestId is served without a second charge', async () => {
    const model = mockModel(
      apiError(500, 'boom'),
      { dishes: [] },
      { dishes: [egg] },
    );
    const t = await setup(model);
    setLimit(t, 1);
    const sessionId = randomUUID();
    expect((await t.refine({ sessionId })).status).toBe(503);
    expect((await t.refine({ sessionId })).status).toBe(422);
    const requestId = randomUUID();
    expect(
      await (await t.refine({ sessionId, requestId })).json(),
    ).toMatchObject({ left: 0 });
    // The same request again: from memory, not refused, still left 0.
    const retry = await t.refine({ sessionId, requestId });
    expect(retry.status).toBe(200);
    expect(await retry.json()).toMatchObject({ left: 0 });
    expect((await t.refine({ sessionId })).status).toBe(429);
    expect(model.doGenerateCalls).toHaveLength(3);
  });

  it('counts a timeout once, even when the same requestId is retried after it', async () => {
    let calls = 0;
    const model = new MockLanguageModelV4({
      doGenerate: ({ abortSignal }) => {
        calls++;
        if (calls > 1) return Promise.resolve(reply({ dishes: [egg] }));
        return new Promise((_, reject) =>
          abortSignal!.addEventListener('abort', () =>
            reject(abortSignal!.reason),
          ),
        );
      },
    });
    const t = await setup(model);
    setLimit(t, 2);
    const sessionId = randomUUID();
    const requestId = randomUUID();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const pending = t.refine({ sessionId, requestId });
      await vi.waitFor(() => expect(calls).toBe(1));
      await vi.advanceTimersByTimeAsync(REFINE_TIMEOUT_MS);
      expect((await pending).status).toBe(503);
    } finally {
      vi.useRealTimers();
    }
    // The retry of the timed-out request calls again but is not charged a second time.
    expect(
      await (await t.refine({ sessionId, requestId })).json(),
    ).toMatchObject({ left: 1 });
  });

  it('is off by default, leaves recognize alone and is shown in /ai/status', async () => {
    const model = mockModel({ dishes: [egg] }, { dishes: [egg] });
    const t = await setup(model);
    expect(await t.status()).toMatchObject({ refineLimit: null });
    setLimit(t, 1);
    expect(await t.status()).toMatchObject({ refineLimit: 1 });
    expect((await t.recognize(await t.upload())).status).toBe(200);
    expect(await (await t.refine()).json()).toMatchObject({ left: 0 });
  });
});

it('reads the diet at the moment of each call (ADR-0029 §3)', async () => {
  const model = mockModel(
    { dishes: [{ ...egg, ref: 'd1' }] },
    { dishes: [egg] },
    { dishes: [{ ...egg, ref: 'd1' }] },
  );
  const t = await setup(model);
  const sent = (i: number) => JSON.stringify(model.doGenerateCalls[i]!.prompt);
  expect((await t.refine()).status).toBe(200);
  expect(sent(0)).not.toContain('user_diet');
  t.db
    .prepare(
      `INSERT INTO profiles (user_id, diet_type, diet_avoid, diet_custom, updated_at)
       SELECT id, 'vegetarian', '["halal"]', 'no mushrooms', 0 FROM users`,
    )
    .run();
  expect((await t.recognize(await t.upload())).status).toBe(200);
  expect((await t.refine()).status).toBe(200);
  for (const i of [1, 2]) {
    expect(sent(i)).toContain('<user_diet>');
    expect(sent(i)).toContain('no mushrooms');
  }
});

it("sends the user's recipe names last logged first, never another user's (ADR-0035 §4)", async () => {
  const model = mockModel({ dishes: [{ ...egg, ref: 'd1' }] });
  const t = await setup(model);
  await t.signIn('b@example.com');
  const userId = (email: string) =>
    (
      t.db.prepare('SELECT id FROM users WHERE email = ?').get(email) as {
        id: number;
      }
    ).id;
  const add = (
    email: string,
    name: string,
    logged: number | null,
    updated: number,
  ) =>
    t.db
      .prepare(
        `INSERT INTO recipes (user_id, name, name_key, last_logged_at, rev, created_at, updated_at)
         VALUES (?, ?, ?, ?, 1, 0, ?)`,
      )
      .run(userId(email), name, name, logged, updated);
  add('admin@example.com', 'Never logged, new', null, 30);
  add('admin@example.com', 'Logged before', 10, 1);
  add('admin@example.com', 'Logged last', 20, 1);
  add('admin@example.com', 'Never logged, old', null, 5);
  add('b@example.com', 'Someone else', 99, 99);

  expect((await t.refine()).status).toBe(200);
  expect(JSON.stringify(model.doGenerateCalls[0]!.prompt)).toContain(
    JSON.stringify(
      `<recipes>${JSON.stringify(['Logged last', 'Logged before', 'Never logged, new', 'Never logged, old'])}</recipes>`,
    ).slice(1, -1),
  );
});

it("offers the user's own drinks, never deleted or another user's, without `ownDrink` in the answer (ADR-0062 §3)", async () => {
  const latte = { ...egg, name: 'Latte', grams: 250, drink: true, ref: 'd1' };
  const option = { ...latte, confidence: undefined, ref: undefined };
  const model = mockModel({
    dishes: [latte],
    questions: [
      {
        dish: 0,
        text: 'What is it?',
        guess: 0,
        what: true,
        app: true,
        options: [
          { label: 'Latte', ...option, ownDrink: null, drinkId: 99 },
          { label: 'Mine', ...option, ownDrink: 'Magic' },
        ],
      },
    ],
  });
  const t = await setup(model);
  await t.signIn('b@example.com');
  const userId = (email: string) =>
    (
      t.db.prepare('SELECT id FROM users WHERE email = ?').get(email) as {
        id: number;
      }
    ).id;
  const add = (email: string, name: string, deleted: number, at: number) =>
    t.db
      .prepare(
        `INSERT INTO drinks (user_id, name, illustration, kcal, protein_g, fat_g, carbs_g,
           counts_water, default_ml, deleted, rev, created_at, updated_at)
         VALUES (?, ?, 'drinks', 60, 3, 3.2, 4.8, 1, 173, ?, 1, 0, ?)`,
      )
      .run(userId(email), name, deleted, at);
  add('admin@example.com', 'Magic', 0, 1);
  add('admin@example.com', 'Raf', 0, 2);
  add('admin@example.com', 'Deleted', 1, 3);
  add('b@example.com', 'Someone else', 0, 4);

  const res = await t.refine();
  expect(JSON.stringify(model.doGenerateCalls[0]!.prompt)).toContain(
    JSON.stringify(
      `<drinks>${JSON.stringify(['Raf', 'Magic'])}</drinks>`,
    ).slice(1, -1),
  );
  const { questions } = (await res.json()) as {
    questions: { guess: number; options: object[] }[];
  };
  expect(questions[0]!.guess).toBe(1);
  expect(questions[0]!.options[0]).toEqual({
    label: 'Mine',
    name: 'Magic',
    grams: 173,
    kcal: 103.8,
    proteinG: 5.2,
    fatG: 5.5,
    carbsG: 8.3,
    drinkId: expect.any(Number),
  });
  // `app` and the other `drinkId` came from the model.
  expect(JSON.stringify(questions)).not.toMatch(/ownDrink|"app"|99/);
  // The provider gets the names only.
  expect(JSON.stringify(model.doGenerateCalls[0]!.prompt)).not.toMatch(
    /173|defaultMl/,
  );
});

it('asks «How much is edible?» about a read weight, but not about a dish the user set (ADR-0039 §3)', async () => {
  const fruit = { ...egg, name: 'Mamey', grossG: 400, confidence: 0.3 };
  const model = mockModel(
    { dishes: [{ ...fruit, ref: 'd1' }] },
    { dishes: [{ ...fruit, ref: 'd1' }] },
  );
  const t = await setup(model);
  const asked = (await (await t.refine()).json()) as {
    dishes: { grams: number }[];
    questions: { dish: number; guess: number }[];
  };
  expect(asked.dishes[0]!.grams).toBe(200);
  expect(asked.questions).toMatchObject([{ dish: 0, guess: 2 }]);
  const set = (await (
    await t.refine({ dishes: [{ ...dishIn, fixed: ['grams'] }] })
  ).json()) as typeof asked;
  expect(set.dishes[0]!.grams).toBe(200);
  expect(set.questions).toEqual([]);
});

it("adds the base hint in the user's language and never sends `food` (ADR-0056 §3)", async () => {
  const banana = { ...egg, name: 'Банан', grams: 100, kcal: 200 };
  const t = await setup(
    mockModel({
      dishes: [
        { ...banana, ref: 'd1', food: 'banana, raw' },
        { ...egg, ref: null },
      ],
    }),
  );
  t.db.prepare("UPDATE users SET locale = 'ru'").run();
  const { dishes } = (await (await t.refine()).json()) as {
    dishes: Record<string, unknown>[];
  };
  expect(dishes[0]).toMatchObject({
    kcal: 200,
    base: { foodId: 'usda:173944', name: 'Банан', kcal100: 89, auto: false },
  });
  expect(dishes[0]).not.toHaveProperty('food');
  expect(dishes[1]).not.toHaveProperty('base');
});

it('adds micronutrients of a plain food for its grams, without another AI call (ADR-0074 §3)', async () => {
  const model = mockModel({
    dishes: [
      {
        ...egg,
        name: 'Banana',
        grams: 200,
        kcal: 178,
        ref: 'd1',
        food: 'banana, raw',
      },
      { ...egg, ref: null },
    ],
  });
  const t = await setup(model);
  const { dishes } = (await (await t.refine()).json()) as {
    dishes: Record<string, unknown>[];
  };
  expect(dishes[0]).toMatchObject({
    grams: 200,
    kcal: 178,
    micros: { potassiumMg: expect.any(Number), photo: {} },
  });
  expect(dishes[1]).not.toHaveProperty('micros');
  expect(model.doGenerateCalls).toHaveLength(1);
});

it('asks for ingredients only with the micros module on; a retry joins its own answer (ADR-0074 §1)', async () => {
  const bowl = {
    ...egg,
    name: 'Banana bowl',
    grams: 200,
    kcal: 178,
    ref: 'd1',
  };
  const model = mockModel(
    { dishes: [bowl] },
    {
      dishes: [
        {
          ...bowl,
          ingredients: [
            { name: 'Banana', food: 'banana, raw', grams: 100, kcal: 89 },
          ],
        },
      ],
    },
  );
  const t = await setup(model);
  const ids = { requestId: randomUUID(), sessionId: randomUUID() };
  const ask = async () =>
    ((await (await t.refine(ids)).json()) as { dishes: object[] }).dishes[0];
  const asked = (call: number) => {
    const { prompt, responseFormat } = model.doGenerateCalls[call]!;
    return [
      JSON.stringify(prompt).includes('heaviest first'),
      JSON.stringify(responseFormat).includes('ingredients'),
    ];
  };
  expect(await ask()).not.toHaveProperty('micros');
  expect(asked(0)).toEqual([false, false]);

  t.db.prepare('UPDATE users SET micros_enabled = 1').run();
  for (let i = 0; i < 2; i++) {
    const dish = await ask();
    expect(dish).toMatchObject({
      grams: 200,
      kcal: 178,
      micros: {
        photo: { items: [{ name: 'Banana', grams: 200, known: true }] },
      },
    });
    expect(dish).not.toHaveProperty('ingredients');
  }
  expect(asked(1)).toEqual([true, true]);
  expect(model.doGenerateCalls).toHaveLength(2);
});

it('470 g in total stays 470 with a part weighed in its shell; a request without `partOf` works (ADR-0084 §6)', async () => {
  const answer = {
    plates: [{ name: 'Siomay', confusedWith: '', grams: 470 }],
    dishes: [
      { ...egg, grams: 60, grossG: 60, ediblePct: 50, ref: 'd1', plate: 0 },
      { ...egg, name: 'Tofu', grams: 90, plate: 0 },
      { ...egg, name: 'Potato', grams: 71, plate: 0 },
    ],
  };
  const model = mockModel(answer, answer);
  const t = await setup(model);
  const res = await t.refine({ text: 'one dish, siomay, 470 g in total' });
  const { dishes } = refineResponseSchema.parse(await res.json());
  expect(dishes.reduce((s, d) => s + d.grams, 0)).toBeCloseTo(470, 5);
  expect(dishes.every((d) => d.partOf?.name === 'Siomay')).toBe(true);
  expect(dishes[0]!.edible).toBeUndefined();

  // The dish a row is a part of keeps its id on the way through.
  const partOf = { id: 'uuid-1', name: 'Siomay' };
  const again = await t.refine({
    dishes: [
      { ...dishIn, partOf: { ...partOf, fixed: true } },
      { ...dishIn, id: 'd2', partOf },
    ],
  });
  expect(
    refineResponseSchema.parse(await again.json()).dishes[0]!.partOf,
  ).toEqual(partOf);
});
