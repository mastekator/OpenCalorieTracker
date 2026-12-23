import { randomUUID } from 'node:crypto';
import { MockLanguageModelV4 } from 'ai/test';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DayMicrosResponse, Meal } from '@oct/shared';
import { aiSetup, apiError, mockModel, reply } from '../test/ai.js';

const DATE = '2026-01-10';

const dish = (name: string, grams: number, kcal: number, extra = {}) => ({
  name,
  grams,
  kcal,
  proteinG: 1,
  fatG: 2,
  carbsG: 3,
  source: 'ai',
  confidence: 0.9,
  ...extra,
});
// Built-in database per 100 g: banana 89 kcal, raw cabbage 25 kcal.
const banana = dish('My banana', 200, 178);
const salad = dish('Fruit salad', 200, 178);
const plain = (index: number) => ({
  index,
  food: 'banana, raw',
  ingredients: [],
});
/** A quarter of the kcal has no match, so the sums are partial. */
const mixed = (index: number) => ({
  index,
  food: null,
  ingredients: [
    { name: 'Banana', food: 'banana, raw', grams: 150, kcal: 133.5 },
    { name: 'Sauce', food: null, grams: 50, kcal: 44.5 },
  ],
});

/** A model that answers only after `release`. */
function gated(value: unknown) {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const model = new MockLanguageModelV4({
    doGenerate: async () => {
      await gate;
      return reply(value);
    },
  });
  return { model, release };
}

let cleanup: (() => Promise<void>) | undefined;
async function setup(model: Parameters<typeof aiSetup>[0]) {
  const t = await aiSetup(model);
  cleanup = t.cleanup;
  const req = (
    path: string,
    method: string,
    body?: object,
    as = t.cookie,
    signal?: AbortSignal,
  ) =>
    t.app.request(path, {
      method,
      headers: {
        cookie: as,
        origin: 'http://localhost:3000',
        'content-type': 'application/json',
      },
      body: body && JSON.stringify(body),
      signal,
    });
  const add = async (items: object[], over: object = {}, as = t.cookie) => {
    const res = await req(
      '/api/meals',
      'POST',
      {
        clientId: randomUUID(),
        eatenAt: `${DATE}T12:00:00.000Z`,
        tzOffsetMin: 0,
        localDate: DATE,
        mealType: 'lunch',
        items,
        ...over,
      },
      as,
    );
    expect(res.status).toBe(201);
    return (await res.json()) as Meal;
  };
  const ask = (as = t.cookie, signal?: AbortSignal) =>
    req('/api/ai/day-micros', 'POST', { date: DATE }, as, signal);
  const asked = async () => (await (await ask()).json()) as DayMicrosResponse;
  const pull = async (since = 0, as = t.cookie) =>
    (await (
      await req(`/api/sync?since=${since}`, 'GET', undefined, as)
    ).json()) as { rev: number; meals: Meal[] };
  const stored = async (id: number, as = t.cookie) =>
    (await pull(0, as)).meals.find((m) => m.id === id)!;
  return { ...t, req, add, ask, asked, pull, stored };
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  await cleanup?.();
  cleanup = undefined;
});

it('asks only for ai and history dishes with kcal and nothing but fiber (E-3, E-10)', async () => {
  const model = mockModel({ dishes: [] });
  const t = await setup(model);
  await t.add([
    dish('Yes ai', 100, 89),
    dish('Yes history', 100, 89, { source: 'history', confidence: undefined }),
    dish('Yes fiber', 100, 89, { micros: { fiberG: 2 } }),
    dish('No manual', 100, 89, { source: 'manual', confidence: undefined }),
    dish('No kcal', 100, 0),
    dish('No code', 100, 89, {
      source: 'history',
      confidence: undefined,
      barcode: '4006381333931',
    }),
    dish('No label', 100, 89, { micros: { fiberG: 2, label: ['fiberG'] } }),
    dish('No iron', 100, 89, { micros: { ironMg: 1 } }),
    dish('Yes photo', 100, 89, { micros: { fiberG: 2, photo: {} } }),
    dish('No photo', 100, 89, { micros: { fiberG: 2, ironMg: 0, photo: {} } }),
  ]);
  await t.add([dish('No other day', 100, 89)], {
    eatenAt: '2026-01-09T12:00:00.000Z',
    localDate: '2026-01-09',
  });
  expect(await t.asked()).toEqual({
    estimated: 0,
    total: 4,
    missed: ['Yes ai', 'Yes history', 'Yes fiber', 'Yes photo'],
    edited: [],
  });
});

it('sends the provider only names, grams and kcal (AC-F.3)', async () => {
  const model = mockModel({ dishes: [plain(0)] });
  const t = await setup(model);
  await t.add([banana], { photoId: await t.upload() });
  await t.ask();
  const { prompt } = model.doGenerateCalls[0]!;
  expect(prompt.map((m) => m.role)).toEqual(['system', 'user']);
  expect(prompt[1]!.content).toEqual([
    expect.objectContaining({
      type: 'text',
      text: 'dishes: [{"index":0,"name":"My banana","grams":200,"kcal":178}]',
    }),
  ]);
  const all = JSON.stringify(prompt);
  expect(all).not.toContain(DATE);
  expect(all).not.toContain('admin@example.com');
  const logs = vi.mocked(console.log).mock.calls.flat().join('\n');
  expect(logs).toMatch(/ai\.day_micros .* asked=1 filled=1 result=ok/);
  expect(logs).not.toContain('My banana');
});

it('fills a plain and a composite dish; everything else stays, revisions grow, no webhook (AC-F.4)', async () => {
  const model = mockModel({
    // Out of order, with an unknown and a repeated index.
    dishes: [mixed(1), plain(0), plain(7), plain(1)],
  });
  const t = await setup(model);
  await t.req('/api/webhooks', 'POST', {
    name: 'HA',
    url: 'https://example.com/hook',
    events: ['meal.saved'],
  });
  const before = await t.add([banana, salad, dish('Odd', 50, 60)]);
  const outbox = () =>
    t.db.prepare('SELECT count(*) FROM webhook_outbox').pluck().get();
  expect(outbox()).toBe(1);
  const { rev } = await t.pull();
  expect(await t.asked()).toEqual({
    estimated: 2,
    total: 3,
    missed: ['Odd'],
    edited: [],
  });
  expect(outbox()).toBe(1);

  const { meals } = await t.pull(rev);
  expect(meals).toHaveLength(1);
  const after = meals[0]!;
  expect(after.editRev).toBeGreaterThan(before.editRev!);
  const strip = (m: Meal) => ({
    ...m,
    editRev: 0,
    items: m.items.map((i) => ({ ...i, micros: null })),
  });
  expect(strip(after)).toEqual(strip(before));
  const [one, two, odd] = after.items;
  expect(one!.micros!.photo).toEqual({});
  expect(one!.micros!.potassiumMg).toBeGreaterThan(500);
  expect(two!.micros!.photo!.items).toHaveLength(2);
  expect(two!.micros!.known!.potassiumMg).toBeCloseTo(0.75);
  // No saved fiber: the ingredients' sum is partial like the rest.
  expect(two!.micros!.known!.fiberG).toBeCloseTo(0.75);
  expect(odd!.micros).toBeNull();
});

it('keeps the saved fiber of both kinds of dishes, whole or partial', async () => {
  const model = mockModel({ dishes: [plain(0), mixed(1), mixed(2), plain(3)] });
  const t = await setup(model);
  const { id } = await t.add([
    { ...banana, micros: { fiberG: 1.1 } },
    { ...salad, micros: { fiberG: 1.2 } },
    { ...salad, micros: { fiberG: 1.3, known: { fiberG: 0.6 } } },
    { ...banana, micros: { fiberG: 1.4, photo: {} } },
  ]);
  expect((await t.asked()).estimated).toBe(4);
  const [one, two, three, four] = (await t.stored(id)).items.map(
    (i) => i.micros!,
  );
  expect(one!.fiberG).toBe(1.1);
  expect(one!.known).toBeUndefined();
  expect(two!.fiberG).toBe(1.2);
  expect(two!.known).not.toHaveProperty('fiberG');
  expect(two!.known!.potassiumMg).toBeCloseTo(0.75);
  expect(three!.fiberG).toBe(1.3);
  expect(three!.known!.fiberG).toBe(0.6);
  expect(four!.fiberG).toBe(1.4);
  expect(four!.potassiumMg).toBeGreaterThan(0);
});

it('a bad composition leaves only its own dish without an estimate', async () => {
  const model = mockModel({
    dishes: [{ index: 0, food: 5, ingredients: 'none' }, plain(1)],
  });
  const t = await setup(model);
  await t.add([salad, banana]);
  expect(await t.asked()).toEqual({
    estimated: 1,
    total: 2,
    missed: ['Fruit salad'],
    edited: [],
  });
});

it('skips meals edited or deleted while the model answers (AC-F.6)', async () => {
  const { model, release } = gated({ dishes: [plain(0), plain(1), plain(2)] });
  const t = await setup(model);
  const edited = await t.add([{ ...banana, name: 'Edited' }]);
  const deleted = await t.add([{ ...banana, name: 'Deleted' }]);
  const kept = await t.add([
    { ...banana, name: 'Kept' },
    { ...banana, name: 'Unknown' },
  ]);
  const pending = t.ask();
  await vi.waitFor(() => expect(model.doGenerateCalls).toHaveLength(1));
  expect(
    (await t.req(`/api/meals/${edited.id}`, 'PATCH', { mealType: 'dinner' }))
      .status,
  ).toBe(200);
  expect((await t.req(`/api/meals/${deleted.id}`, 'DELETE')).ok).toBe(true);
  release();
  expect(await (await pending).json()).toEqual({
    estimated: 1,
    total: 4,
    missed: ['Unknown'],
    edited: ['Edited', 'Deleted'],
  });
  const now = await t.stored(edited.id);
  expect(now.mealType).toBe('dinner');
  expect(now.items[0]!.micros).toBeNull();
  expect((await t.stored(kept.id)).items[0]!.micros).not.toBeNull();
});

it('saves after the client is gone; a repeat joins the running call', async () => {
  const { model, release } = gated({ dishes: [plain(0)] });
  const t = await setup(model);
  const { id } = await t.add([banana]);
  const gone = new AbortController();
  const first = Promise.resolve(t.ask(t.cookie, gone.signal)).catch(() => {});
  await vi.waitFor(() => expect(model.doGenerateCalls).toHaveLength(1));
  gone.abort();
  const second = t.ask();
  release();
  expect(await (await second).json()).toMatchObject({ estimated: 1 });
  await first;
  expect(model.doGenerateCalls).toHaveLength(1);
  const saved = await t.stored(id);
  expect(saved.items[0]!.micros).not.toBeNull();
  // Nothing left to ask about: no second call and no new revision.
  expect(await t.asked()).toEqual({
    estimated: 0,
    total: 0,
    missed: [],
    edited: [],
  });
  expect(model.doGenerateCalls).toHaveLength(1);
  expect((await t.stored(id)).editRev).toBe(saved.editRev);
});

it("never reads or changes another user's meals", async () => {
  const model = mockModel({ dishes: [plain(0)] });
  const t = await setup(model);
  const other = await t.signIn('b@example.com');
  const theirs = await t.add([{ ...banana, name: 'Theirs' }], {}, other);
  await t.add([banana]);
  expect(await t.asked()).toMatchObject({ estimated: 1, total: 1 });
  expect(JSON.stringify(model.doGenerateCalls[0]!.prompt)).not.toContain(
    'Theirs',
  );
  expect(await t.stored(theirs.id, other)).toEqual(theirs);
});

it('needs consent, AI and a valid date; the provider is not called', async () => {
  const model = mockModel();
  const t = await setup(model);
  await t.add([banana]);
  expect(
    (await t.req('/api/ai/day-micros', 'POST', { date: 'today' })).status,
  ).toBe(400);
  t.db.exec('DELETE FROM ai_consents');
  const res = await t.ask();
  expect(res.status).toBe(403);
  expect(await res.json()).toMatchObject({
    error: { code: 'ai_consent_required' },
  });
  expect(model.doGenerateCalls).toHaveLength(0);
});

it('a failed call changes nothing and the next one asks again', async () => {
  const model = mockModel(apiError(500), { dishes: [plain(0)] });
  const t = await setup(model);
  const before = await t.add([banana]);
  expect((await t.ask()).status).toBe(503);
  expect(await t.stored(before.id)).toEqual(before);
  expect(await t.asked()).toMatchObject({ estimated: 1 });
});

/** A model whose calls each wait for their own `answer(call, value)`; an Error is thrown. */
function manualModel() {
  const answers: ((value: unknown) => void)[] = [];
  const model = new MockLanguageModelV4({
    doGenerate: async () => {
      const value = await new Promise((r) => answers.push(r));
      if (value instanceof Error) throw value;
      return reply(value);
    },
  });
  return {
    model,
    started: (n: number) =>
      vi.waitFor(() => expect(answers).toHaveLength(n), { timeout: 5000 }),
    answer: (call: number, value: unknown) => answers[call]!(value),
  };
}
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

it('a photo is recognized during an estimate; two photos at once are still refused', async () => {
  const { model, started, answer } = manualModel();
  const t = await setup(model);
  await t.add([banana]);
  const [a, b] = [await t.upload(), await t.upload()];
  const estimate = t.ask();
  await started(1);
  const photo = t.recognize(a);
  await started(2);
  expect((await t.recognize(b)).status).toBe(429);
  // The end of the estimate does not free the photo's lock.
  answer(0, { dishes: [plain(0)] });
  expect((await estimate).status).toBe(200);
  expect((await t.recognize(b)).status).toBe(429);
  answer(1, { dishes: [egg] });
  expect((await photo).status).toBe(200);
});

it('a day is estimated while a photo is being recognized', async () => {
  const { model, started, answer } = manualModel();
  const t = await setup(model);
  await t.add([banana]);
  const photo = t.recognize(await t.upload());
  await started(1);
  const estimate = t.ask();
  await started(2);
  answer(1, { dishes: [plain(0)] });
  expect(await (await estimate).json()).toMatchObject({ estimated: 1 });
  answer(0, { dishes: [egg] });
  expect((await photo).status).toBe(200);
});

it.each([
  ['success', { dishes: [plain(0)] }, 200],
  ['failure', apiError(500), 503],
])(
  'another day is refused during an estimate and goes through after its %s',
  async (_, first, status) => {
    const { model, started, answer } = manualModel();
    const t = await setup(model);
    const OTHER = '2026-01-09';
    await t.add([banana]);
    await t.add([banana], {
      eatenAt: `${OTHER}T12:00:00.000Z`,
      localDate: OTHER,
    });
    const other = () => t.req('/api/ai/day-micros', 'POST', { date: OTHER });
    const running = t.ask();
    await started(1);
    const refused = await other();
    expect(refused.status).toBe(429);
    expect(await refused.json()).toMatchObject({
      error: { code: 'too_many_attempts' },
    });
    const joined = t.ask();
    answer(0, first);
    expect((await running).status).toBe(status);
    expect((await joined).status).toBe(status);

    const next = other();
    await started(2);
    answer(1, { dishes: [plain(0)] });
    expect(await (await next).json()).toMatchObject({ estimated: 1 });
  },
);
