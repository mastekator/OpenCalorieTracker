import type { RecognizedDish } from '@oct/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockModel } from '../../test/ai.js';
import { readExpected } from './compare.js';
import { pendingPhotos, testPhotos } from './runner.js';

vi.mock('./compare.js', async (orig) => ({
  ...(await orig<typeof import('./compare.js')>()),
  readExpected: vi.fn(),
}));

const carrot = {
  name: 'Carrot',
  readValue: 500,
  readUnit: 'g',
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
};
const banana = {
  name: 'Banana',
  grams: 120,
  kcal: 105,
  proteinG: 1.3,
  fatG: 0.4,
  carbsG: 27,
  confidence: 0.9,
};

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.mocked(readExpected).mockResolvedValue({
    set: 4,
    photos: [
      {
        file: 'banana.jpg',
        mode: 'ingredients',
        level: 'exact',
        items: [{ words: ['carrot'], grams: 450 }],
      },
      {
        file: 'eggs.jpg',
        level: 'exact',
        ref: 105,
        dishes: [{ words: ['banana'], count: 1 }],
      },
    ],
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('scores a raw-products photo by grams and an old case as before', async () => {
  const { photos } = await pendingPhotos();
  expect(photos[0]!.expected).toBe('carrot 360-540 g; exact');
  await testPhotos(
    mockModel({ items: [carrot] }, { dishes: [banana] }),
    photos,
  );
  expect(photos[0]).toMatchObject({
    got: 'Carrot 500 g',
    gotNames: ['Carrot 500 g'],
    kcal: 205,
    misses: [],
    result: 'ok',
  });
  expect(photos[1]).toMatchObject({ got: 'Banana', questions: 0, devPct: 0 });
  expect(photos[1]!.base).toBeUndefined();
});

it('OCT-1225: hands over the dishes of every photo, fiber missing when the model gave none', async () => {
  const { photos } = await pendingPhotos();
  const onDishes = vi.fn();
  await testPhotos(
    mockModel(
      { items: [carrot] },
      {
        dishes: [
          { ...banana, fiberG: 3 },
          { ...banana, fiberG: null },
        ],
      },
    ),
    photos,
    { onDishes },
  );
  expect(onDishes).toHaveBeenCalledOnce();
  const [file, dishes] = onDishes.mock.calls[0]!;
  expect(file).toBe('eggs.jpg');
  expect(
    dishes.map((d: RecognizedDish) => [d.grams, d.fiberG ?? undefined]),
  ).toEqual([
    [banana.grams, 3],
    [banana.grams, undefined],
  ]);
});

it('applies the base hint of a named food to the deviation only', async () => {
  const { photos } = await pendingPhotos();
  await testPhotos(
    mockModel(
      { items: [carrot] },
      { dishes: [{ ...banana, food: 'banana, raw' }] },
    ),
    photos,
  );
  // 120 g at the base's 89 kcal/100 g is 107 kcal against ref 105.
  expect(photos[1]).toMatchObject({
    kcal: 105,
    devPct: 0,
    devBasePct: 1.9,
    base: { foodId: 'usda:173944', auto: true },
  });
  expect(photos[1]!.baseResult).toBeUndefined();
});

it('names the grams and barcode misses of a raw product', async () => {
  vi.mocked(readExpected).mockResolvedValue({
    set: 4,
    photos: [
      {
        file: 'banana.jpg',
        mode: 'ingredients',
        level: 'exact',
        items: [{ words: ['carrot'], grams: 1000, barcode: '4006381333931' }],
      },
    ],
  });
  const { photos } = await pendingPhotos();
  await testPhotos(mockModel({ items: [carrot] }), photos);
  expect(photos[0]!.misses).toEqual([
    { code: 'grams', dish: 'carrot', got: 500 },
    { code: 'barcode', dish: 'carrot' },
  ]);
});

describe('a provider outage (ADR-0089 §3)', () => {
  const down = () => apiError(500);
  /** One photo; the 6 s pauses run on the fake clock. */
  const run = async (
    model: ReturnType<typeof mockModel>,
    opts: Parameters<typeof testPhotos>[2] = {},
  ) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const timers = vi.spyOn(globalThis, 'setTimeout');
    const photos = (await pendingPhotos()).photos.slice(1);
    const calls = () => model.doGenerateCalls.length;
    const done = testPhotos(model, photos, opts);
    /** The nth pause has begun; vi.waitFor would move the fake clock. */
    const paused = async (n: number) => {
      while (timers.mock.calls.filter(([, ms]) => ms === 6000).length < n)
        await new Promise((resolve) => setImmediate(resolve));
    };
    return { photos, calls, done, paused };
  };

  it('tries the photo again after 6 s and reports it once', async () => {
    const onPhoto = vi.fn();
    const model = mockModel(down(), { dishes: [banana] });
    const t = await run(model, { onPhoto });
    await t.paused(1);
    expect(t.photos[0]!.result).toBe('pending');
    await vi.advanceTimersByTimeAsync(5999);
    expect(t.calls()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await t.done).toBeUndefined();
    expect(t.calls()).toBe(2);
    expect(t.photos[0]).toMatchObject({ gotNames: ['Banana'] });
    // Without the pause.
    expect(t.photos[0]!.ms).toBeLessThan(5000);
    expect(onPhoto).toHaveBeenCalledOnce();
  });

  it('gives up after two more tries', async () => {
    const model = mockModel(down(), down(), down(), { dishes: [banana] });
    const t = await run(model);
    for (const n of [1, 2]) {
      await t.paused(n);
      expect(t.calls()).toBe(n);
      await vi.advanceTimersByTimeAsync(6000);
    }
    expect(await t.done).toBeUndefined();
    expect(t.calls()).toBe(3);
    expect(t.photos[0]!.result).toBe('error ai_unavailable');
  });

  it.each([
    ['a refused key', apiError(401), 'auth_error', 'error ai_unavailable'],
    ['the limit', apiError(429), 'quota_exceeded', 'error ai_quota_exceeded'],
    ['a bad answer', { nope: 1 }, undefined, 'error ai_invalid_response'],
  ])('does not repeat %s', async (_, answer, reason, result) => {
    const t = await run(mockModel(answer, answer, answer));
    expect(await t.done).toBe(reason);
    expect(t.photos[0]!.result).toBe(result);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a stop ends the pause at once and leaves the photo not run', async () => {
    const abort = new AbortController();
    const t = await run(mockModel(down()), { signal: abort.signal });
    await t.paused(1);
    abort.abort();
    expect(await t.done).toBe('user');
    expect(t.calls()).toBe(1);
    expect(t.photos[0]!.result).toBe('pending');
    expect(vi.getTimerCount()).toBe(0);
  });
});

it('keeps a name with a comma whole in gotNames', async () => {
  const photos = (await pendingPhotos()).photos.slice(1);
  const egg = { ...banana, name: 'Egg, raw' };
  await testPhotos(mockModel({ dishes: [egg, egg] }), photos);
  expect(photos[0]).toMatchObject({
    got: 'Egg, raw, Egg, raw',
    gotNames: ['Egg, raw', 'Egg, raw'],
  });
});
