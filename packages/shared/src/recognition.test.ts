import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  confidenceLevel,
  packageModelDietSchema,
  packageModelSchema,
  refineModelDietSchema,
  refineModelSchema,
} from './recognition.js';
import {
  questionMatters,
  refineDishInSchema,
  refineResponseSchema,
} from './refine.js';

describe('confidenceLevel', () => {
  it.each([
    [1, 'exact'],
    [0.95, 'exact'],
    [0.9499, 'high'],
    [0.8, 'high'],
    [0.7999, 'medium'],
    [0.5, 'medium'],
    [0.4999, 'low'],
    [0, 'low'],
  ] as const)('%d → %s', (c, level) => {
    expect(confidenceLevel(c)).toBe(level);
  });
});

describe('questionMatters', () => {
  it.each([
    [300, 350, true], // +50 kcal
    [300, 340, false], // +40 kcal, 13 %
    [100, 115, true], // 15 %
    [100, 114, false],
    [0, 10, true], // any change from zero
    [0, 0, false], // same kcal never counts
    [300, 300, false],
  ])('%d → %d: %s', (dish, option, matters) => {
    expect(questionMatters({ kcal: dish }, { kcal: option })).toBe(matters);
  });
});

describe('micros of a photo answer (ADR-0074 §3)', () => {
  it('the «Refine» answer keeps them', () => {
    const micros = { potassiumMg: 400, photo: {} };
    const dish = {
      name: 'Banana',
      grams: 120,
      kcal: 107,
      proteinG: 1,
      fatG: 0,
      carbsG: 27,
      confidence: 0.9,
      micros,
    };
    expect(
      refineResponseSchema.parse({ dishes: [dish], left: null }).dishes[0]!
        .micros,
    ).toEqual(micros);
  });

  it('the model is never asked for vitamin numbers', () => {
    for (const schema of [
      packageModelSchema,
      packageModelDietSchema,
      refineModelSchema,
      refineModelDietSchema,
    ])
      expect(
        JSON.stringify(z.toJSONSchema(schema, { io: 'input' })),
      ).not.toMatch(/micros|potassium|vitC/);
  });

  it('ADR-0084 §6: a server from before `partOf` drops it from the refine request', () => {
    const row = {
      id: 'd1',
      name: 'Rice',
      grams: 150,
      kcal: 195,
      proteinG: 4,
      fatG: 0.5,
      carbsG: 42,
      fixed: [],
    };
    const partOf = { id: 'a', name: 'Bowl', fixed: true };
    const older = refineDishInSchema.omit({ partOf: true });
    expect(refineDishInSchema.parse({ ...row, partOf }).partOf).toEqual(partOf);
    expect(older.parse({ ...row, partOf })).toEqual(row);
  });
});
