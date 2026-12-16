import { describe, expect, it } from 'vitest';
import { mergePack, packAt, packPer100 } from './pack';

describe('mergePack', () => {
  it('a filled key replaces the value, counts fully and goes in label; an empty one stays', () => {
    expect(
      mergePack(
        {
          fiberG: 2,
          ironMg: 1,
          calciumMg: 50,
          known: { ironMg: 0.5, fiberG: 0.8 },
          label: ['calciumMg'],
        },
        { ironMg: 3, vitCMg: 0 },
      ),
    ).toEqual({
      fiberG: 2,
      ironMg: 3,
      calciumMg: 50,
      vitCMg: 0,
      known: { fiberG: 0.8 },
      label: ['calciumMg', 'ironMg', 'vitCMg'],
    });
  });

  it('nothing filled keeps the micros as they are', () => {
    const m = { fiberG: 2 };
    expect(mergePack(m, {})).toBe(m);
    expect(mergePack(undefined, {})).toBeUndefined();
  });

  it('drops an emptied known', () => {
    expect(
      mergePack({ ironMg: 1, known: { ironMg: 0.5 } }, { ironMg: 2 }),
    ).toEqual({ ironMg: 2, label: ['ironMg'] });
  });
});

describe('packPer100', () => {
  it('per serving → per 100, then to the dish weight', () => {
    const v = packPer100('vitCMg', 30, 'mg', 250)!;
    expect(v).toBe(12);
    expect(packAt({ vitCMg: v }, 140)).toEqual({ vitCMg: 16.8 });
  });

  it('salt in grams is sodium in mg; vitamin D in IU is µg', () => {
    expect(packPer100('sodiumMg', 1, 'salt', 100)).toBe(400);
    expect(packPer100('vitDMcg', 200, 'iu', 100)).toBe(5);
  });

  it('above the per-100 cap is refused, scaled for a serving', () => {
    expect(packPer100('vitDMcg', 300, 'mcg', 100)).toBeUndefined();
    expect(packPer100('vitDMcg', 300, 'mcg', 200)).toBe(150);
  });
});
