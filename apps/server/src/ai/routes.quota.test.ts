import { randomUUID } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aiSetup, apiError, mockModel } from '../test/ai.js';
import { createModel } from './model.js';

// The provider's limit is used up (429), seen through every route that calls the model.
// callModel itself is covered in fallback.test.ts; the report and the check-in are not here.

vi.mock('./model.js', () => ({ createModel: vi.fn() }));
vi.mock('node:dns/promises', () => ({ lookup: vi.fn() }));

const BASE_URL = 'https://llm.example.com/v1';
const DATE = '2026-01-10';

const egg = {
  name: 'Egg',
  grams: 50,
  kcal: 78,
  proteinG: 6.3,
  fatG: 5.3,
  carbsG: 0.6,
  confidence: 0.96,
  unit: 'g',
};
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
    {
      name: 'Oil',
      grams: 20,
      kcal: 180,
      proteinG: 0,
      fatG: 20,
      carbsG: 0,
      source: 'manual',
    },
  ],
  steps: [],
  per100: null,
  servingG: null,
};

let cleanup: (() => Promise<void>) | undefined;

/** User b on a cloud server model; `fallback` is the server's second model. */
async function setup(
  model: ReturnType<typeof mockModel>,
  fallback?: ReturnType<typeof mockModel>,
) {
  const t = await aiSetup(model, {
    AI_PROVIDER: 'openai-compatible',
    AI_MODEL: 'vision-1',
    AI_BASE_URL: BASE_URL,
  });
  cleanup = async () => {
    // The fallback and the pause live in the module, not in the app.
    await t.ai.applyFallback(null);
    await t.cleanup();
  };
  if (fallback)
    await t.ai.applyFallback(
      {
        provider: 'openai-compatible',
        model: 'v2',
        apiKey: 'k',
        baseUrl: BASE_URL,
        source: 'admin',
      },
      fallback,
    );
  const user = await t.signIn('b@example.com');
  const send = (
    method: string,
    path: string,
    body?: BodyInit,
    type = 'application/json',
  ) =>
    t.app.request(`/api${path}`, {
      method,
      headers: {
        cookie: user,
        origin: 'http://localhost:3000',
        'content-type': type,
      },
      body,
    });
  const call = (method: string, path: string, body?: unknown) =>
    send(method, path, body === undefined ? undefined : JSON.stringify(body));
  const post = (path: string, body?: unknown) => call('POST', path, body);
  /** Creates something the request needs and returns its body. */
  const made = async (path: string, body: unknown) => {
    const res = await post(path, body);
    expect(res.status).toBe(201);
    return (await res.json()) as { id: number };
  };
  /** What a failed request must not touch: the user's synced data with revisions, and photo files. */
  const data = async () => {
    const res = await call('GET', '/sync?since=0');
    expect(res.status).toBe(200);
    const photos = await readdir(join(t.dataDir, 'photos'), {
      recursive: true,
      withFileTypes: true,
    }).catch(() => []);
    return {
      sync: await res.json(),
      photos: photos
        .filter((f) => f.isFile())
        .map((f) => f.name)
        .sort(),
    };
  };
  return {
    ...t,
    send,
    call,
    post,
    made,
    data,
    upload: () => t.upload(user),
  };
}
type Setup = Awaited<ReturnType<typeof setup>>;
type Send = () => Response | Promise<Response>;

/** Both modes of /ai/refine; `sessionId` is shared, `requestId` is new each time, so nothing is replayed. */
const refine = (mode: 'refine' | 'again') => async (t: Setup) => {
  const photoId = await t.upload();
  const sessionId = randomUUID();
  return () =>
    t.post('/ai/refine', {
      mode,
      requestId: randomUUID(),
      sessionId,
      photoId,
      text: mode === 'refine' ? 'it was 100 g' : '',
      dishes: [{ id: 'd1', ...egg, confidence: undefined, fixed: [] }],
    });
};

interface Route {
  name: string;
  /** The model's answer. */
  answer: unknown;
  /** Part of the response that only `answer` can give. */
  shows: string;
  /** Prepares the data; the returned function sends a new request each time. */
  prepare: (t: Setup) => Promise<Send>;
}

const routes: Route[] = [
  {
    name: 'meal photo',
    answer: { dishes: [egg] },
    shows: '"name":"Egg"',
    prepare: async (t) => {
      const id = await t.upload();
      return () => t.post(`/photos/${id}/recognize`);
    },
  },
  {
    name: 'photo of products',
    answer: {
      items: [
        {
          name: 'Carrot',
          readValue: 0.5,
          readUnit: 'kg',
          weightFrom: 'scale',
          estimateG: 400,
          pieces: null,
          unit: null,
          kcal100: 41,
          protein100: 0.9,
          fat100: 0.2,
          carbs100: 9.6,
          confidence: 0.9,
          barcode: null,
          printedBarcode: null,
          edibleRef: null,
          ediblePct: null,
        },
      ],
    },
    shows: '"name":"Carrot"',
    // This photo is deleted on failure too (AC-B9), so each request takes a new one.
    prepare: async (t) => async () =>
      t.post(`/photos/${await t.upload()}/recognize?mode=ingredients`),
  },
  {
    name: 'photo of a label',
    answer: { dishes: [egg] },
    shows: '"name":"Egg"',
    prepare: async (t) => {
      const id = await t.upload();
      return () => t.post(`/photos/${id}/recognize?mode=label`);
    },
  },
  {
    name: 'refine',
    answer: { dishes: [{ ...egg, grams: 100, ref: 'd1' }] },
    shows: '"grams":100',
    prepare: refine('refine'),
  },
  {
    name: 'recognize again',
    answer: { dishes: [{ ...egg, name: 'Omelette' }] },
    shows: '"name":"Omelette"',
    prepare: refine('again'),
  },
  {
    name: 'meal ideas',
    answer: {
      ideas: [
        {
          name: 'Toast',
          steps: ['Toast'],
          ingredients: [
            {
              name: 'Bread',
              grams: 100,
              per100: { kcal: 400, proteinG: 10, fatG: 5, carbsG: 75 },
            },
          ],
        },
      ],
    },
    shows: '"name":"Toast"',
    prepare: async (t) => () =>
      t.post('/ai/meal-ideas', {
        remaining: { kcal: 500, proteinG: 40, fatG: 20, carbsG: 60 },
        mealType: 'dinner',
        chips: ['quick'],
        history: ['Borscht'],
        exclude: [],
      }),
  },
  {
    name: 'recipe text',
    answer: {
      name: 'Grandma pasta',
      servings: 2,
      cookedG: null,
      ingredients: [
        {
          name: 'Pasta',
          grams: 200,
          per100: { kcal: 350, proteinG: 12, fatG: 1.5, carbsG: 70 },
        },
      ],
      steps: ['Boil it.'],
    },
    shows: '"name":"Grandma pasta"',
    prepare: async (t) => () =>
      t.post('/ai/recipes/parse', { text: '200 g pasta. Boil it.' }),
  },
  {
    name: 'lighter recipe',
    answer: {
      variants: [
        {
          ingredients: [
            {
              change: 'same',
              from: 0,
              name: 'Pasta',
              grams: 200,
              per100: { kcal: 1, proteinG: 0, fatG: 0, carbsG: 0 },
              why: '',
            },
            {
              change: 'reduced',
              from: 1,
              name: 'Oil',
              grams: 5,
              per100: null,
              why: 'Less oil',
            },
          ],
        },
      ],
    },
    shows: 'Less oil',
    prepare: async (t) => {
      const { id } = await t.made('/recipes', recipe);
      return () => t.post(`/ai/recipes/${id}/lighter`);
    },
  },
  {
    name: 'recipe micronutrients',
    answer: { ingredients: [{ index: 0, fiber100: 2.5, food: null }] },
    // 2.5 g per 100 g of the 200 g of pasta.
    shows: '"fiberG":5',
    prepare: async (t) => {
      const { id } = await t.made('/recipes', recipe);
      return () => t.post(`/ai/recipes/${id}/micros`);
    },
  },
  {
    name: 'goal chat',
    answer: { extracted: {}, reply: 'How tall are you?' },
    shows: 'How tall are you?',
    prepare: async (t) => {
      expect((await t.call('GET', '/norm-agent')).status).toBe(200);
      return () => t.post('/norm-agent/messages', { text: 'hi' });
    },
  },
  {
    name: 'supplement label',
    answer: {
      result: 'label',
      name: 'Zinc',
      doseAmount: 25,
      doseUnit: 'mg',
      composition: [],
    },
    shows: '"name":"Zinc"',
    // No barcode in the picture: a product found by its code is a 200 even on a 429.
    prepare: async (t) => {
      const image = await sharp({
        create: { width: 64, height: 64, channels: 3, background: '#c84' },
      })
        .jpeg()
        .toBuffer();
      return () =>
        t.send(
          'POST',
          `/supplements/photo?requestId=${randomUUID()}`,
          new Uint8Array(image),
          'image/jpeg',
        );
    },
  },
  {
    name: 'micronutrients of the day',
    answer: { dishes: [{ index: 0, food: 'banana, raw', ingredients: [] }] },
    shows: '"estimated":1',
    prepare: async (t) => {
      await t.made('/meals', {
        clientId: randomUUID(),
        eatenAt: `${DATE}T12:00:00.000Z`,
        tzOffsetMin: 0,
        localDate: DATE,
        mealType: 'lunch',
        items: [
          {
            name: 'My banana',
            grams: 200,
            kcal: 178,
            proteinG: 1,
            fatG: 2,
            carbsG: 3,
            source: 'ai',
            confidence: 0.9,
          },
        ],
      });
      return () => t.post('/ai/day-micros', { date: DATE });
    },
  },
];
const route = (name: string) => routes.find((r) => r.name === name)!;

const quota = (aiSource: string) => ({
  error: { code: 'ai_quota_exceeded', details: { aiSource } },
});

async function expectAnswer(res: Response, shows: string) {
  const text = await res.text();
  expect(res.status, text).toBe(200);
  expect(text).toContain(shows);
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.mocked(lookup).mockResolvedValue([
    { address: '93.184.216.34', family: 4 },
  ] as never);
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.mocked(createModel).mockReset();
  await cleanup?.();
  cleanup = undefined;
});

describe.each(routes)('$name on a 429', ({ answer, shows, prepare }) => {
  it('without a fallback: 429 after one call, the data is whole, the next request works', async () => {
    const model = mockModel(apiError(429), answer);
    const t = await setup(model);
    const send = await prepare(t);
    const before = await t.data();

    const res = await send();
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual(quota('server'));
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(await t.data()).toEqual(before);

    await expectAnswer(await send(), shows);
    expect(model.doGenerateCalls).toHaveLength(2);
  });

  it('with a fallback: its answer after one call to each model', async () => {
    const model = mockModel(apiError(429));
    const fallback = mockModel(answer);
    const send = await prepare(await setup(model, fallback));

    await expectAnswer(await send(), shows);
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(fallback.doGenerateCalls).toHaveLength(1);
  });

  it('with both limits used up: 429 after one call to each model', async () => {
    const model = mockModel(apiError(429));
    const fallback = mockModel(apiError(429));
    const t = await setup(model, fallback);
    const send = await prepare(t);
    const before = await t.data();

    const res = await send();
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({
      error: { code: 'ai_quota_exceeded' },
    });
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(fallback.doGenerateCalls).toHaveLength(1);
    expect(await t.data()).toEqual(before);
  });

  /** User b's own key is out of its limit; the server's model would answer. */
  const withOwnKey = async (serverFallback: boolean) => {
    const server = mockModel(answer);
    const t = await setup(server);
    vi.mocked(createModel).mockResolvedValueOnce(mockModel('OK'));
    for (const res of [
      await t.call('PUT', '/ai/own', {
        provider: 'openai',
        model: 'gpt-x',
        apiKey: 'my-own-key',
      }),
      await t.call('PATCH', '/ai/own', { serverFallback }),
      await t.post('/ai/consents', { providerKey: 'openai' }),
    ])
      expect(res.ok).toBe(true);
    const own = mockModel(apiError(429));
    vi.mocked(createModel).mockResolvedValue(own);
    return { t, server, own, send: await prepare(t) };
  };

  it('own key alone: 429 that names the own key, the server is not asked', async () => {
    const { t, server, own, send } = await withOwnKey(false);
    const before = await t.data();

    const res = await send();
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual(quota('own_key'));
    expect(own.doGenerateCalls).toHaveLength(1);
    expect(server.doGenerateCalls).toHaveLength(0);
    expect(await t.data()).toEqual(before);
  });

  it('own key with the server behind it: the server answers', async () => {
    const { server, own, send } = await withOwnKey(true);

    await expectAnswer(await send(), shows);
    expect(own.doGenerateCalls).toHaveLength(1);
    expect(server.doGenerateCalls).toHaveLength(1);
  });
});

it.each(['refine', 'recognize again'])(
  '%s: a 429 does not use up the limit of the session',
  async (name) => {
    const { answer, shows, prepare } = route(name);
    const model = mockModel(apiError(429), answer, answer);
    const t = await setup(model);
    t.db
      .prepare(
        'INSERT OR REPLACE INTO ai_limits (id, refine_per_session) VALUES (1, 1)',
      )
      .run();
    const send = await prepare(t);

    expect(await (await send()).json()).toEqual(quota('server'));
    await expectAnswer(await send(), shows);
    const over = await send();
    expect(over.status).toBe(429);
    expect(await over.json()).toMatchObject({
      error: { code: 'refine_limit_reached' },
    });
    expect(model.doGenerateCalls).toHaveLength(2);
  },
);

it('goal chat: a 429 keeps the message once, and retry answers it', async () => {
  const { answer, shows, prepare } = route('goal chat');
  const t = await setup(mockModel(apiError(429), answer));
  const send = await prepare(t);
  const said = async () => {
    const res = await t.call('GET', '/norm-agent');
    const { messages } = (await res.json()) as {
      messages: { role: string; text?: string }[];
    };
    return messages.filter((m) => m.role === 'user').map((m) => m.text);
  };

  expect((await send()).status).toBe(429);
  expect(await said()).toEqual(['hi']);
  await expectAnswer(
    await t.post('/norm-agent/messages', { retry: true }),
    shows,
  );
  expect(await said()).toEqual(['hi']);
});
