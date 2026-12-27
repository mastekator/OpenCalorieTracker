import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AiConsentsResponse } from '@oct/shared';
import { aiSetup, apiError, mockModel } from '../test/ai.js';
import { userAi } from './consents.js';

const CLOUD = {
  AI_PROVIDER: 'openai-compatible',
  AI_MODEL: 'vision-1',
  AI_BASE_URL: 'https://llm.example.com/v1',
};
const KEY = 'openai-compatible:llm.example.com';

let cleanup: (() => Promise<void>) | undefined;
async function setup(env: Record<string, string> = CLOUD) {
  // Each call answers garbage: enough to see the provider was called.
  const model = mockModel(...Array.from({ length: 10 }, () => ({ nope: 1 })));
  const t = await aiSetup(model, env);
  cleanup = t.cleanup;
  t.db.exec('DELETE FROM ai_consents');
  const call = (method: string, path: string, body?: unknown, as = t.cookie) =>
    t.app.request(`/api${path}`, {
      method,
      headers: {
        cookie: as,
        origin: 'http://localhost:3000',
        'content-type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const consents = async (as = t.cookie) =>
    (await (
      await call('GET', '/ai/consents', undefined, as)
    ).json()) as AiConsentsResponse;
  return { ...t, model, call, consents };
}
type T = Awaited<ReturnType<typeof setup>>;

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  await cleanup?.();
  cleanup = undefined;
});

const recipe = {
  name: 'Pasta',
  cookedG: null,
  servings: 2,
  note: null,
  photoId: null,
  ingredients: [
    {
      name: 'Pasta',
      grams: 200,
      kcal: 700,
      proteinG: 24,
      fatG: 3,
      carbsG: 140,
      source: 'manual',
    },
  ],
  steps: [],
  per100: null,
  servingG: null,
};
const dish = {
  id: 'd1',
  name: 'Egg',
  grams: 50,
  kcal: 78,
  proteinG: 6.3,
  fatG: 5.3,
  carbsG: 0.6,
  fixed: [],
};

// Every route that sends a user's data to the model (ADR-0031 §3, AC-C.9).
const routes: [string, (t: T) => Promise<() => Promise<Response>>][] = [
  [
    'recognize a meal',
    async (t) => {
      const id = await t.upload();
      return () => t.call('POST', `/photos/${id}/recognize`);
    },
  ],
  [
    'read a label',
    async (t) => {
      const id = await t.upload();
      return () =>
        t.call(
          'POST',
          `/photos/${id}/recognize?mode=label&barcode=4006381333931`,
        );
    },
  ],
  [
    'recognize ingredients',
    async (t) => {
      const id = await t.upload();
      return () => t.call('POST', `/photos/${id}/recognize?mode=ingredients`);
    },
  ],
  [
    'refine',
    async (t) => () =>
      t.call('POST', '/ai/refine', {
        mode: 'refine',
        requestId: randomUUID(),
        sessionId: randomUUID(),
        text: 'it was 100 g',
        dishes: [dish],
      }),
  ],
  [
    'make a recipe lighter',
    async (t) => {
      const res = await t.call('POST', '/recipes', recipe);
      const { id } = (await res.json()) as { id: number };
      return () => t.call('POST', `/ai/recipes/${id}/lighter`);
    },
  ],
  [
    'check a recipe',
    async (t) => {
      const res = await t.call('POST', '/recipes', recipe);
      const { id } = (await res.json()) as { id: number };
      await t.call('PUT', '/profile', {
        profile: {
          sex: null,
          birthDate: null,
          heightCm: null,
          weightKg: null,
          activity: null,
          goal: null,
          targetWeightKg: null,
          deadline: null,
        },
        manual: null,
        diet: { type: 'vegan', avoid: [], custom: null },
      });
      return () => t.call('POST', `/ai/recipes/${id}/check`);
    },
  ],
  [
    'parse a recipe',
    async (t) => () =>
      t.call('POST', '/ai/recipes/parse', { text: 'Pasta 200 g' }),
  ],
  [
    'talk to the norm agent',
    async (t) => {
      await t.call('GET', '/norm-agent');
      return () => t.call('POST', '/norm-agent/messages', { text: 'Hi' });
    },
  ],
];

describe.each(routes)('%s', (_, prepare) => {
  it('is 403 ai_consent_required without consent and never calls the provider', async () => {
    const t = await setup();
    const send = await prepare(t);
    const res = await send();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: {
        code: 'ai_consent_required',
        details: {
          providerKey: KEY,
          provider: 'openai-compatible',
          host: 'llm.example.com',
          aiSource: 'server',
        },
      },
    });
    expect(t.model.doGenerateCalls).toHaveLength(0);
  });

  it('calls the provider after consent', async () => {
    const t = await setup();
    const send = await prepare(t);
    const granted = await t.call('POST', '/ai/consents', { providerKey: KEY });
    expect(granted.status).toBe(204);
    expect((await send()).status).not.toBe(403);
    expect(t.model.doGenerateCalls.length).toBeGreaterThan(0);
  });
});

it('asks no consent for a model in the local network (AC-C.6)', async () => {
  const t = await setup({ ...CLOUD, AI_BASE_URL: 'http://ollama:11434/v1' });
  const res = await t.call('POST', `/photos/${await t.upload()}/recognize`);
  expect(res.status).not.toBe(403);
  expect(t.model.doGenerateCalls.length).toBeGreaterThan(0);
  expect((await t.consents()).server).toEqual({
    providerKey: 'openai-compatible:ollama:11434',
    provider: 'openai-compatible',
    host: 'ollama:11434',
    local: true,
    source: 'server',
  });
});

describe('/api/ai/consents', () => {
  it('lists own consents only, revokes them and needs a session', async () => {
    const t = await setup();
    expect(await t.consents()).toEqual({
      consents: [],
      fallback: null,
      server: {
        providerKey: KEY,
        provider: 'openai-compatible',
        host: 'llm.example.com',
        local: false,
        source: 'server',
      },
    });
    await t.call('POST', '/ai/consents', { providerKey: KEY });
    // Idempotent: the first grant time stays.
    await t.call('POST', '/ai/consents', { providerKey: KEY });
    const { consents } = await t.consents();
    expect(consents).toEqual([
      {
        providerKey: KEY,
        grantedAt: expect.any(Number),
        body: null,
        activity: null,
      },
    ]);
    const other = await t.signIn('b@example.com');
    expect((await t.consents(other)).consents).toEqual([]);

    const revoked = await t.call(
      'DELETE',
      `/ai/consents/${encodeURIComponent(KEY)}`,
    );
    expect(revoked.status).toBe(204);
    expect((await t.consents()).consents).toEqual([]);
    const id = await t.upload();
    expect((await t.call('POST', `/photos/${id}/recognize`)).status).toBe(403);

    expect((await t.call('GET', '/ai/consents', undefined, '')).status).toBe(
      401,
    );
  });

  it('body composition: kept without `body`, a refusal never creates a consent (ADR-0071 §2)', async () => {
    const t = await setup();
    const post = async (body?: boolean) => {
      const res = await t.call('POST', '/ai/consents', {
        providerKey: KEY,
        body,
      });
      expect(res.status).toBe(204);
      return (await t.consents()).consents;
    };
    expect(await post(false)).toEqual([]);
    const [first] = await post();
    expect(first!.body).toBeNull();
    for (const body of [true, false]) {
      expect(await post(body)).toEqual([{ ...first, body }]);
      expect(await post()).toEqual([{ ...first, body }]);
    }
    await post(true);
    await t.call('DELETE', `/ai/consents/${encodeURIComponent(KEY)}`);
    expect((await post())[0]!.body).toBeNull();
    await t.call('DELETE', `/ai/consents/${encodeURIComponent(KEY)}`);
    // The first consent from the goal chat allows both at once.
    expect((await post(true))[0]!.body).toBe(true);
    expect(
      (await t.call('POST', '/ai/consents', { providerKey: KEY, body: 1 }))
        .status,
    ).toBe(400);
  });

  it('activity: by the same rules, and neither answer touches the other (ADR-0079 §5)', async () => {
    const t = await setup();
    const post = async (answer: { body?: boolean; activity?: boolean }) => {
      const res = await t.call('POST', '/ai/consents', {
        providerKey: KEY,
        ...answer,
      });
      expect(res.status).toBe(204);
      return (await t.consents()).consents.map(({ body, activity }) => ({
        body,
        activity,
      }));
    };
    expect(await post({ activity: false })).toEqual([]);
    expect(await post({ body: true, activity: false })).toEqual([]);
    expect(await post({ body: false, activity: true })).toEqual([]);
    // An older client sends neither.
    expect(await post({})).toEqual([{ body: null, activity: null }]);
    expect(await post({ activity: true })).toEqual([
      { body: null, activity: true },
    ]);
    expect(await post({ body: false })).toEqual([
      { body: false, activity: true },
    ]);
    expect(await post({ body: true, activity: false })).toEqual([
      { body: true, activity: false },
    ]);
    expect(await post({})).toEqual([{ body: true, activity: false }]);
    await t.call('DELETE', `/ai/consents/${encodeURIComponent(KEY)}`);
    // The first consent from the report allows both at once.
    expect(await post({ activity: true })).toEqual([
      { body: null, activity: true },
    ]);
  });

  it('validates the key length', async () => {
    const t = await setup();
    for (const providerKey of ['', 'x'.repeat(201)])
      expect(
        (await t.call('POST', '/ai/consents', { providerKey })).status,
      ).toBe(400);
  });
});

describe('the server fallback needs consent to its provider (ADR-0052 §4)', () => {
  const OTHER = 'openai-compatible:other.example.com';
  async function withFallback(baseUrl: string) {
    const t = await setup();
    const primary = mockModel(
      ...Array.from({ length: 4 }, () => apiError(503)),
    );
    const spare = mockModel(...Array.from({ length: 4 }, () => ({ nope: 1 })));
    await t.ai.applyFallback(
      {
        provider: 'openai-compatible',
        model: 'v2',
        apiKey: 'k',
        baseUrl,
        source: 'admin',
      },
      spare,
    );
    // The route's model is the primary: swap the garbage one for a failing one.
    (t.ai.current() as { model: unknown }).model = primary;
    t.db
      .prepare(
        'INSERT INTO ai_consents (user_id, provider_key, granted_at) SELECT id, ?, 0 FROM users',
      )
      .run(KEY);
    const parse = () =>
      t.call('POST', '/ai/recipes/parse', { text: 'Pasta 200 g' });
    return { ...t, spare, parse };
  }

  it('without consent the fallback is not called and the error stays', async () => {
    const t = await withFallback('https://other.example.com/v1');
    expect((await t.consents()).fallback).toEqual({
      providerKey: OTHER,
      provider: 'openai-compatible',
      host: 'other.example.com',
      local: false,
    });
    expect((await t.parse()).status).toBe(503);
    expect(t.spare.doGenerateCalls).toHaveLength(0);
    t.db
      .prepare(
        'INSERT INTO ai_consents (user_id, provider_key, granted_at) SELECT id, ?, 0 FROM users',
      )
      .run(OTHER);
    await t.parse();
    expect(t.spare.doGenerateCalls.length).toBeGreaterThan(0);
  });

  it('a second key of the same provider needs no extra consent', async () => {
    const t = await withFallback('https://llm.example.com/v1');
    await t.parse();
    expect(t.spare.doGenerateCalls.length).toBeGreaterThan(0);
  });
});

describe.each([
  ['body', 'bodyAllowed'],
  ['activity', 'activityAllowed'],
] as const)(
  '%s: every model the request may reach must be allowed',
  (column, flag) => {
    const LOCAL = 'http://ollama:11434/v1';
    const OTHER = 'https://other.example.com/v1';
    const OTHER_KEY = 'openai-compatible:other.example.com';
    // main, fallback: the base URL; answers: the stored answer per provider, absent: no consent.
    it.each<
      [string, string, string | null, Record<string, 0 | 1 | null>, boolean]
    >([
      ['allowed', CLOUD.AI_BASE_URL, null, { [KEY]: 1 }, true],
      ['refused', CLOUD.AI_BASE_URL, null, { [KEY]: 0 }, false],
      ['not asked', CLOUD.AI_BASE_URL, null, { [KEY]: null }, false],
      ['local', LOCAL, null, {}, true],
      [
        'both allowed',
        CLOUD.AI_BASE_URL,
        OTHER,
        { [KEY]: 1, [OTHER_KEY]: 1 },
        true,
      ],
      [
        'fallback refused',
        CLOUD.AI_BASE_URL,
        OTHER,
        { [KEY]: 1, [OTHER_KEY]: 0 },
        false,
      ],
      [
        'fallback not asked',
        CLOUD.AI_BASE_URL,
        OTHER,
        { [KEY]: 1, [OTHER_KEY]: null },
        false,
      ],
      [
        'only the fallback allowed',
        CLOUD.AI_BASE_URL,
        OTHER,
        { [KEY]: 0, [OTHER_KEY]: 1 },
        false,
      ],
      // Without a consent the fallback gets no request at all.
      [
        'fallback without consent',
        CLOUD.AI_BASE_URL,
        OTHER,
        { [KEY]: 1 },
        true,
      ],
      [
        'same provider',
        CLOUD.AI_BASE_URL,
        CLOUD.AI_BASE_URL,
        { [KEY]: 1 },
        true,
      ],
      ['local fallback', CLOUD.AI_BASE_URL, LOCAL, { [KEY]: 1 }, true],
      ['local main, fallback refused', LOCAL, OTHER, { [OTHER_KEY]: 0 }, false],
    ])('%s', async (_, main, fallback, answers, allowed) => {
      const t = await setup({ ...CLOUD, AI_BASE_URL: main });
      if (fallback)
        await t.ai.applyFallback(
          {
            provider: 'openai-compatible',
            model: 'v2',
            apiKey: 'k',
            baseUrl: fallback,
            source: 'admin',
          },
          mockModel(),
        );
      for (const [key, answer] of Object.entries(answers))
        t.db
          .prepare(
            `INSERT INTO ai_consents (user_id, provider_key, granted_at, ${column}) SELECT id, ?, 0, ? FROM users`,
          )
          .run(key, answer);
      const user = t.db.prepare('SELECT * FROM users LIMIT 1').get();
      const c = { var: { user }, set: () => {} } as unknown as Parameters<
        typeof userAi
      >[0];
      const got = await userAi(c, t.db, t.ai);
      expect(got[flag]).toBe(allowed);
      // The other data has its own answer.
      if (Object.keys(answers).length)
        expect(
          got[flag === 'bodyAllowed' ? 'activityAllowed' : 'bodyAllowed'],
        ).toBe(false);
    });
  },
);
