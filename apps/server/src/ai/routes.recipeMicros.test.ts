import { MockLanguageModelV4 } from 'ai/test';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Recipe } from '@oct/shared';
import { aiSetup, mockModel, reply } from '../test/ai.js';

const row = (name: string, grams: number, kcal: number, extra = {}) => ({
  name,
  grams,
  kcal,
  proteinG: 1,
  fatG: 1,
  carbsG: 1,
  source: 'manual',
  ...extra,
});

// Saved before ADR-0063: no micros except a typed-in yogurt.
const recipe = {
  name: 'Slaw',
  cookedG: null,
  servings: 2,
  note: null,
  photoId: null,
  ingredients: [
    row('Cabbage', 340, 85),
    row('Yogurt', 110, 107, { micros: { fiberG: 0, calciumMg: 120 } }),
    row('Chips', 30, 160, { source: 'barcode' }),
    row('Salt', 0, 0),
    row('Sauce', 20, 30),
  ],
  steps: [],
  per100: null,
  servingG: null,
};

const answer = {
  ingredients: [
    { index: 0, fiber100: 2.5, food: 'cabbage, raw' },
    // Has fiber already: the model's value must not replace it.
    { index: 1, fiber100: 9, food: null },
    // Not asked: barcode and 0 g.
    { index: 2, fiber100: 5, food: null },
    { index: 3, fiber100: 0, food: 'salt, raw' },
    { index: 4, fiber100: null, food: null },
  ],
};

let cleanup: (() => Promise<void>) | undefined;
async function setup(model: Parameters<typeof aiSetup>[0]) {
  const t = await aiSetup(model);
  cleanup = t.cleanup;
  const req = (path: string, method: string, as = t.cookie, body?: object) =>
    t.app.request(path, {
      method,
      headers: {
        cookie: as,
        origin: 'http://localhost:3000',
        'content-type': 'application/json',
      },
      body: body && JSON.stringify(body),
    });
  const create = async (as = t.cookie, body: object = recipe) =>
    (await (await req('/api/recipes', 'POST', as, body)).json()) as Recipe;
  const ask = (id: number | string, as = t.cookie) =>
    req(`/api/ai/recipes/${id}/micros`, 'POST', as);
  const pull = async (since = 0) =>
    (await (await req(`/api/sync?since=${since}`, 'GET')).json()) as {
      rev: number;
      recipes?: Recipe[];
    };
  const stored = async (id: number) =>
    (await pull()).recipes!.find((r) => r.id === id)!;
  return { ...t, req, create, ask, pull, stored };
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  await cleanup?.();
  cleanup = undefined;
});

it('fills only the missing keys; nutrients, other rows and known values stay (ADR-0063 §3)', async () => {
  const model = mockModel(answer);
  const t = await setup(model);
  const before = await t.create();
  const { rev } = await t.pull();
  const res = await t.ask(before.id);
  expect(res.status).toBe(200);
  const after = (await res.json()) as Recipe;
  expect(Date.parse(after.updatedAt)).toBeGreaterThan(
    Date.parse(before.updatedAt),
  );
  const strip = (r: Recipe) =>
    r.ingredients.map((i) => ({ ...i, micros: undefined }));
  expect(strip(after)).toEqual(strip(before));
  const [cabbage, yogurt, chips, salt, sauce] = after.ingredients;
  expect(cabbage!.micros!.fiberG).toBeCloseTo(8.5);
  expect(cabbage!.micros!.vitCMg).toBeGreaterThan(100);
  expect(yogurt!.micros).toEqual({ fiberG: 0, calciumMg: 120 });
  expect(chips!.micros).toBeUndefined();
  expect(salt!.micros).toBeUndefined();
  expect(sauce!.micros).toBeUndefined();

  const prompt = JSON.stringify(model.doGenerateCalls[0]!.prompt);
  expect(prompt).toContain('Cabbage');
  expect(prompt).not.toContain('Chips');
  expect(prompt).not.toContain('Salt');
  const logs = vi.mocked(console.log).mock.calls.flat().join('\n');
  expect(logs).toMatch(/ai\.recipe_micros .* filled=1 result=ok/);
  expect(logs).not.toContain('Cabbage');

  // People who see the recipe get it too (ADR-0075 §2).
  expect(
    t.db
      .prepare(
        'SELECT r.share_rev, u.recipes_rev FROM recipes r JOIN users u ON u.id = r.user_id WHERE r.id = ?',
      )
      .get(before.id),
  ).toEqual({ share_rev: 2, recipes_rev: 2 });

  // Other devices get it by the new rev.
  expect((await t.pull(rev)).recipes).toEqual([after]);
});

it('is 422 ai_no_data when the answer adds nothing; the recipe stays', async () => {
  const model = mockModel({
    ingredients: [{ index: 0, fiber100: null, food: null }],
  });
  const t = await setup(model);
  const before = await t.create();
  const res = await t.ask(before.id);
  expect(res.status).toBe(422);
  expect(await res.json()).toMatchObject({ error: { code: 'ai_no_data' } });
  expect(await t.stored(before.id)).toEqual(before);
});

it('is 422 ai_no_data without calling the model when nothing is missing', async () => {
  const model = mockModel(answer);
  const t = await setup(model);
  const { id } = await t.create(t.cookie, {
    ...recipe,
    ingredients: [recipe.ingredients[2], recipe.ingredients[3]],
  });
  expect((await t.ask(id)).status).toBe(422);
  expect(model.doGenerateCalls).toHaveLength(0);
});

it('is 409 recipe_changed when the recipe is edited while the model answers', async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const model = new MockLanguageModelV4({
    doGenerate: async () => {
      await gate;
      return reply(answer);
    },
  });
  const t = await setup(model);
  const before = await t.create();
  const pending = t.ask(before.id);
  await vi.waitFor(() => expect(model.doGenerateCalls).toHaveLength(1));
  const edited = await t.req(`/api/recipes/${before.id}`, 'PUT', t.cookie, {
    ...recipe,
    name: 'Slaw 2',
    updatedAt: before.updatedAt,
  });
  expect(edited.status).toBe(200);
  release();
  const res = await pending;
  expect(res.status).toBe(409);
  expect(await res.json()).toMatchObject({
    error: { code: 'recipe_changed' },
  });
  expect((await t.stored(before.id)).ingredients[0]!.micros).toBeUndefined();
});

it("is 404 for another user's or a missing recipe, 400 per 100 g, no model call", async () => {
  const model = mockModel(answer);
  const t = await setup(model);
  const other = await t.create(await t.signIn('b@example.com'));
  expect((await t.ask(other.id)).status).toBe(404);
  expect((await t.ask(999)).status).toBe(404);
  expect((await t.ask('abc')).status).toBe(404);
  const typed = await t.create(t.cookie, {
    ...recipe,
    servings: null,
    ingredients: [],
    per100: { kcal: 321, proteinG: 6, fatG: 22, carbsG: 25 },
  });
  const res = await t.ask(typed.id);
  expect(res.status).toBe(400);
  expect(model.doGenerateCalls).toHaveLength(0);
});

it('is 409 ai_not_configured without AI', async () => {
  const off = await setup(null);
  const res = await off.ask((await off.create()).id);
  expect(res.status).toBe(409);
  expect(await res.json()).toEqual({ error: { code: 'ai_not_configured' } });
});

it('allows one AI call per user at a time: 429', async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const model = new MockLanguageModelV4({
    doGenerate: async () => {
      await gate;
      return reply(answer);
    },
  });
  const t = await setup(model);
  const [a, b] = [await t.create(), await t.create()];
  const first = t.ask(a.id);
  await vi.waitFor(() => expect(model.doGenerateCalls).toHaveLength(1));
  expect((await t.ask(b.id)).status).toBe(429);
  release();
  expect((await first).status).toBe(200);
});
