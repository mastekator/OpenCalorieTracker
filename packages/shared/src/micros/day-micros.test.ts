import { expect, it } from 'vitest';
import { lacksMicros } from './day-micros.js';

const dish = { source: 'ai', kcal: 89, grams: 100 } as const;

it.each([
  ['a photo dish', {}, true],
  ['a repeat from the history', { source: 'history', barcode: null }, true],
  ['only fiber', { micros: { fiberG: 2 } }, true],
  ['another micronutrient', { micros: { ironMg: 0 } }, false],
  ['a label', { micros: { fiberG: 2, label: ['fiberG'] } }, false],
  ['a photo dish with only fiber', { micros: { fiberG: 2, photo: {} } }, true],
  ['a photo estimate', { micros: { fiberG: 2, ironMg: 0, photo: {} } }, false],
  ['a barcode', { source: 'history', barcode: '4006381333931' }, false],
  ['0 kcal', { kcal: 0 }, false],
  ['0 g', { grams: 0 }, false],
  ['no grams', { grams: null }, false],
  ['a manual dish', { source: 'manual' }, false],
  ['a recipe', { source: 'recipe' }, false],
  ['an import', { source: 'import' }, false],
] as [string, Partial<Parameters<typeof lacksMicros>[0]>, boolean][])(
  'lacksMicros: %s',
  (_, over, expected) => {
    expect(lacksMicros({ ...dish, ...over })).toBe(expected);
  },
);
