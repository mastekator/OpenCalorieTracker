import type { RecognizedDish } from '@oct/shared';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mockModel } from '../../test/ai.js';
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
afterEach(() => vi.restoreAllMocks());

it('scores a raw-products photo by grams and an old case as before', async () => {
  const { photos } = await pendingPhotos();
  expect(photos[0]!.expected).toBe('carrot 360-540 g; exact');
  await testPhotos(
    mockModel({ items: [carrot] }, { dishes: [banana] }),
    photos,
  );
  expect(photos[0]).toMatchObject({
    got: 'Carrot 500 g',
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
