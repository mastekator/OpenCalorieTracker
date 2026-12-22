import { dayMicros } from '@oct/shared';
import { describe, expect, it } from 'vitest';
import { coverageOf, microNum, microShare, microUnit } from './share';

describe('microShare', () => {
  it('is the part of the reference from 50 %', () => {
    expect(microShare(18.4, 25, 1)).toBe(0.736);
  });
  it('shows from exactly 50 %', () => {
    expect(microShare(10, 20, 0.5)).toBe(0.5);
  });
  it('has no % under 50 %', () => {
    expect(microShare(10, 20, 0.49)).toBeNull();
  });
  it('treats a 0 kcal day as fully covered', () => {
    expect(microShare(1, 2, undefined)).toBe(0.5);
  });
});

describe('coverageOf', () => {
  it('takes the lowest known micronutrient and fiber apart', () => {
    const day = dayMicros([
      { kcal: 300, micros: { fiberG: 4, sodiumMg: 100, ironMg: 1 } },
      { kcal: 100, micros: { fiberG: 1, sodiumMg: 50 } },
    ]);
    expect(coverageOf(day)).toEqual({ micros: 0.75, fiber: 1 });
  });
  it('is 0 with only fiber known', () => {
    expect(
      coverageOf(dayMicros([{ kcal: 100, micros: { fiberG: 2 } }])),
    ).toEqual({ micros: 0, fiber: 1 });
  });
});

it('formats numbers and units', () => {
  expect(microNum('en', 18.44)).toBe('18.4');
  expect(microNum('en', 2310.4)).toBe('2,310');
  // An estimate is whole from 10.
  expect(microNum('en', 18.44, true)).toBe('18');
  expect(microNum('en', 9.44, true)).toBe('9.4');
  expect([
    microUnit('fiberG'),
    microUnit('ironMg'),
    microUnit('vitDMcg'),
  ]).toEqual(['g', 'mg', 'mcg']);
});
