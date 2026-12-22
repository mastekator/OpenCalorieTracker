import { describe, expect, it } from 'vitest';
import {
  MICRO_KEYS,
  MICRO_MAX_100,
  dayMicros,
  fromPrinted,
  isEstimate,
  microOverGrams,
  microReference,
  microSign,
  microsSchema,
  scaleMicros,
  topContributors,
  type Micros,
} from './micros.js';

const all = (v: number): Micros =>
  Object.fromEntries(MICRO_KEYS.map((k) => [k, v]));

describe('microOverGrams', () => {
  it('caps each key by the amount, with room for rounding (OCT-856)', () => {
    expect(microOverGrams({ fiberG: 10, sodiumMg: 4000 }, 10)).toBeUndefined();
    expect(microOverGrams({ fiberG: 10.05 }, 10)).toBeUndefined();
    expect(microOverGrams({ sodiumMg: 1, fiberG: 10.1 }, 10)).toBe('fiberG');
    expect(microOverGrams({ fiberG: 0 }, 0)).toBeUndefined();
    expect(microOverGrams({ fiberG: 0.1 }, 0)).toBe('fiberG');
    expect(microOverGrams(null, 0)).toBeUndefined();
  });
});

describe('microsSchema', () => {
  it('accepts partial objects and 0', () => {
    expect(microsSchema.safeParse({}).success).toBe(true);
    expect(microsSchema.safeParse({ fiberG: 0, ironMg: 2.5 }).success).toBe(
      true,
    );
  });

  it('rejects negatives, unknown keys and values over the dish cap', () => {
    expect(microsSchema.safeParse({ fiberG: -1 }).success).toBe(false);
    expect(microsSchema.safeParse({ zincMg: 1 }).success).toBe(false);
    expect(
      microsSchema.safeParse({ vitDMcg: MICRO_MAX_100.vitDMcg * 50 }).success,
    ).toBe(true);
    expect(
      microsSchema.safeParse({ vitDMcg: MICRO_MAX_100.vitDMcg * 50 + 1 })
        .success,
    ).toBe(false);
  });
});

describe('known (ADR-0063 §1)', () => {
  it('the schema takes shares 0..1 of known keys and ignores an orphan one', () => {
    const ok = (m: unknown) => microsSchema.safeParse(m).success;
    expect(ok({ fiberG: 2, known: { fiberG: 0.5 } })).toBe(true);
    expect(ok({ fiberG: 2, known: { fiberG: 0 } })).toBe(true);
    expect(ok({ fiberG: 2, known: { ironMg: 0.5 } })).toBe(true);
    expect(ok({ fiberG: 2, known: { fiberG: 1.1 } })).toBe(false);
    expect(ok({ fiberG: 2, known: { zincMg: 0.5 } })).toBe(false);
  });

  it('scaleMicros keeps shares as they are, only for kept keys', () => {
    const m: Micros = {
      fiberG: 2,
      ironMg: 1,
      known: { fiberG: 0.5, ironMg: 1, vitDMcg: 0.3 },
    };
    expect(scaleMicros(m, (v) => v * 3)).toEqual({
      fiberG: 6,
      ironMg: 3,
      known: { fiberG: 0.5 },
    });
    expect(scaleMicros(m, (v, k) => (k === 'fiberG' ? undefined : v))).toEqual({
      ironMg: 1,
    });
    expect(scaleMicros({ known: { fiberG: 0.5 } }, (v) => v)).toBeUndefined();
  });
});

describe('dayMicros', () => {
  it('a partly known dish covers its known share of kcal', () => {
    const d = dayMicros([
      { kcal: 600, micros: { fiberG: 4, known: { fiberG: 0.5 } } },
      { kcal: 400, micros: { fiberG: 2 } },
    ]);
    expect(d.totals.fiberG).toBe(6);
    expect(d.coverage.fiberG).toBeCloseTo(0.7);
    // Below 50 %: the sum stays, the % goes.
    expect(
      dayMicros([{ kcal: 500, micros: { fiberG: 4, known: { fiberG: 0.4 } } }])
        .coverage.fiberG,
    ).toBeCloseTo(0.4);
  });

  it('no dish has data: no totals, coverage 0', () => {
    const d = dayMicros([{ kcal: 500 }, { kcal: 300, micros: null }]);
    expect(d.totals).toEqual({});
    expect(d.coverage.fiberG).toBe(0);
    expect(d.minCoverage).toBe(0);
    expect(d.fiberCoverage).toBe(0);
  });

  it('an explicit 0 is data, a missing key is not', () => {
    const d = dayMicros([
      { kcal: 400, micros: { sodiumMg: 0 } },
      { kcal: 600, micros: { fiberG: 5 } },
    ]);
    expect(d.totals).toEqual({ sodiumMg: 0, fiberG: 5 });
    expect(d.coverage.sodiumMg).toBe(0.4);
    expect(d.coverage.fiberG).toBe(0.6);
    expect(d.coverage.ironMg).toBe(0);
  });

  it('coverage 62 %, 0-kcal dishes add to totals only', () => {
    const d = dayMicros([
      { kcal: 620, micros: all(1) },
      { kcal: 380 },
      { kcal: 0, micros: { fiberG: 2 } },
      { kcal: 0 },
    ]);
    expect(d.minCoverage).toBeCloseTo(0.62);
    expect(d.fiberCoverage).toBeCloseTo(0.62);
    expect(d.totals.fiberG).toBe(3);
    expect(d.totals.ironMg).toBe(1);
  });

  it('every dish at 0 kcal: totals, no coverage', () => {
    const d = dayMicros([{ kcal: 0, micros: { fiberG: 1 } }, { kcal: 0 }]);
    expect(d.totals).toEqual({ fiberG: 1 });
    expect(d.coverage).toEqual({});
    expect(d).not.toHaveProperty('minCoverage');
    expect(d).not.toHaveProperty('fiberCoverage');
  });

  it('empty day', () => {
    expect(dayMicros([])).toEqual({
      totals: {},
      coverage: {},
      estimated: [],
    });
  });
});

describe('estimates from a photo (ADR-0074 §4, §6)', () => {
  it('every key outside `label` is one; an old AI dish has only its fiber', () => {
    const m: Micros = { fiberG: 1, sodiumMg: 5, label: ['sodiumMg'] };
    const photo = { ...m, photo: {} };
    expect(isEstimate(photo, 'fiberG', 'history')).toBe(true);
    expect(isEstimate(photo, 'sodiumMg')).toBe(false);
    expect(isEstimate(photo, 'ironMg')).toBe(false);
    expect(isEstimate(m, 'fiberG', 'food')).toBe(false);
    expect(isEstimate(m, 'fiberG', 'ai')).toBe(true);
    expect(isEstimate({ ironMg: 1 }, 'ironMg', 'ai')).toBe(false);
  });

  it('one sign: estimated sodium «≥», another estimate «≈», incomplete exact «≥»', () => {
    expect(microSign('sodiumMg', true, false)).toBe('≥');
    expect(microSign('sodiumMg', false, false)).toBeNull();
    expect(microSign('ironMg', true, true)).toBe('≈');
    expect(microSign('ironMg', false, true)).toBe('≥');
    expect(microSign('ironMg', false, false)).toBeNull();
  });

  it('a day names the keys that include an estimate', () => {
    const day = dayMicros([
      { kcal: 100, micros: { fiberG: 1, ironMg: 1, photo: {} } },
      { kcal: 100, micros: { fiberG: 1, calciumMg: 1 }, source: 'food' },
    ]);
    expect(day.estimated).toEqual(['fiberG', 'ironMg']);
  });
});

describe('topContributors', () => {
  it('top 3 with shares and dishes without data', () => {
    const items = [
      { id: 'a', kcal: 100, micros: { fiberG: 2 } },
      { id: 'b', kcal: 100, micros: { fiberG: 5 } },
      { id: 'c', kcal: 100 },
      { id: 'd', kcal: 100, micros: { fiberG: 1 } },
      { id: 'e', kcal: 100, micros: { fiberG: 2 } },
      { id: 'f', kcal: 100, micros: { fiberG: 0 } },
      { id: 'g', kcal: 100, micros: { ironMg: 1 } },
    ];
    const r = topContributors(items, 'fiberG', 3);
    expect(r.top.map((t) => t.item.id)).toEqual(['b', 'a', 'e']);
    expect(r.top[0]!.share).toBe(0.5);
    expect(r.top[1]!.value).toBe(2);
    expect(r.missing).toBe(2);
  });

  it('a partly known dish is a source, not missing', () => {
    const r = topContributors(
      [{ kcal: 100, micros: { fiberG: 2, known: { fiberG: 0.5 } } }],
      'fiberG',
      3,
    );
    expect(r.top[0]!.value).toBe(2);
    expect(r.missing).toBe(0);
  });

  it('nothing known', () => {
    expect(topContributors([{ kcal: 1 }], 'ironMg', 3)).toEqual({
      top: [],
      missing: 1,
    });
  });
});

describe('microReference (EFSA, ADR-0053 §5)', () => {
  const on = '2026-06-01';
  const born = (age: number) => `${2026 - age}-01-01`;
  // [key, sex, age, value]
  const rows: [
    Parameters<typeof microReference>[0],
    'male' | 'female',
    number,
    number,
  ][] = [
    ['fiberG', 'male', 16, 21],
    ['fiberG', 'female', 30, 25],
    ['sodiumMg', 'female', 16, 2000],
    ['potassiumMg', 'male', 60, 3500],
    ['calciumMg', 'female', 17, 1150],
    ['calciumMg', 'male', 18, 1000],
    ['calciumMg', 'male', 24, 1000],
    ['calciumMg', 'female', 25, 950],
    ['ironMg', 'male', 16, 11],
    ['ironMg', 'male', 40, 11],
    ['ironMg', 'female', 16, 13],
    ['ironMg', 'female', 18, 16],
    ['ironMg', 'female', 49, 16],
    ['ironMg', 'female', 50, 11],
    ['magnesiumMg', 'male', 16, 300],
    ['magnesiumMg', 'female', 16, 250],
    ['magnesiumMg', 'male', 30, 350],
    ['magnesiumMg', 'female', 30, 300],
    ['vitCMg', 'male', 16, 100],
    ['vitCMg', 'female', 16, 90],
    ['vitCMg', 'male', 30, 110],
    ['vitCMg', 'female', 30, 95],
    ['vitDMcg', 'female', 70, 15],
  ];

  it.each(rows)('%s %s %i → %i', (key, sex, age, value) => {
    expect(microReference(key, sex, born(age), on)).toBe(value);
  });

  it('iron turns 11 on the 50th birthday', () => {
    expect(microReference('ironMg', 'female', '1976-06-02', on)).toBe(16);
    expect(microReference('ironMg', 'female', '1976-06-01', on)).toBe(11);
  });

  it('no sex: the larger value; no birth date: 25+; under 15: 15–17', () => {
    expect(microReference('ironMg', null, born(30), on)).toBe(16);
    expect(microReference('magnesiumMg', undefined, born(16), on)).toBe(300);
    expect(microReference('calciumMg', 'male', null, on)).toBe(950);
    expect(microReference('ironMg', 'female', undefined, on)).toBe(16);
    expect(microReference('fiberG', 'female', born(14), on)).toBe(21);
    expect(microReference('ironMg', 'female', born(10), on)).toBe(13);
  });
});

describe('label (ADR-0064 §1)', () => {
  it('is accepted by the schema and carried by scaleMicros for kept keys only', () => {
    const m: Micros = { vitCMg: 10, ironMg: 2, label: ['vitCMg', 'ironMg'] };
    expect(microsSchema.parse(m)).toEqual(m);
    expect(() => microsSchema.parse({ label: ['zincMg'] })).toThrow();
    expect(
      scaleMicros(m, (v, k) => (k === 'ironMg' ? undefined : v * 2)),
    ).toEqual({ vitCMg: 20, label: ['vitCMg'] });
    expect(scaleMicros({ vitCMg: 1, label: [] }, (v) => v)).toEqual({
      vitCMg: 1,
    });
  });

  it('does not change day totals or coverage', () => {
    const plain = dayMicros([{ kcal: 100, micros: { vitCMg: 5 } }]);
    expect(
      dayMicros([{ kcal: 100, micros: { vitCMg: 5, label: ['vitCMg'] } }]),
    ).toEqual(plain);
  });
});

describe('fromPrinted (ADR-0064 §2)', () => {
  it('converts units to the key unit and lists every key in label', () => {
    expect(
      fromPrinted(
        [
          { key: 'fiberG', value: 500, unit: 'mg' },
          { key: 'calciumMg', value: 0.12, unit: 'g' },
          { key: 'ironMg', value: 800, unit: 'mcg' },
          { key: 'vitDMcg', value: 0.002, unit: 'mg' },
        ],
        100,
      ),
    ).toEqual({
      fiberG: 0.5,
      calciumMg: 120,
      ironMg: 0.8,
      vitDMcg: 2,
      label: ['fiberG', 'calciumMg', 'ironMg', 'vitDMcg'],
    });
  });

  it('takes sodium from salt only when sodium is not printed', () => {
    expect(fromPrinted([{ key: 'salt', value: 1, unit: 'g' }], 100)).toEqual({
      sodiumMg: 400,
      label: ['sodiumMg'],
    });
    expect(
      fromPrinted(
        [
          { key: 'salt', value: 1, unit: 'g' },
          { key: 'sodiumMg', value: 300, unit: 'mg' },
        ],
        100,
      ),
    ).toEqual({ sodiumMg: 300, label: ['sodiumMg'] });
  });

  it('takes IU for vitamin D only', () => {
    expect(
      fromPrinted(
        [
          { key: 'vitDMcg', value: 200, unit: 'iu' },
          { key: 'vitCMg', value: 200, unit: 'iu' },
        ],
        100,
      ),
    ).toEqual({ vitDMcg: 5, label: ['vitDMcg'] });
  });

  it('drops a key above the cap for the amount and keeps the first of a repeated key', () => {
    expect(
      fromPrinted(
        [
          { key: 'vitDMcg', value: 300, unit: 'mcg' },
          { key: 'ironMg', value: 2, unit: 'mg' },
          { key: 'ironMg', value: 9, unit: 'mg' },
        ],
        100,
      ),
    ).toEqual({ ironMg: 2, label: ['ironMg'] });
    expect(
      fromPrinted([{ key: 'vitDMcg', value: 300, unit: 'mcg' }], 200),
    ).toEqual({ vitDMcg: 300, label: ['vitDMcg'] });
  });

  it('gives undefined for an empty or fully dropped table', () => {
    expect(fromPrinted([], 100)).toBeUndefined();
    expect(
      fromPrinted([{ key: 'vitCMg', value: 1, unit: 'iu' }], 100),
    ).toBeUndefined();
  });
});

describe('dayMicros with drink marks (ADR-0064 §4)', () => {
  it('adds a drink mark to totals; with 0 kcal coverage stays the same', () => {
    const meals = [{ kcal: 200, micros: { calciumMg: 100 } }, { kcal: 200 }];
    const day = dayMicros([
      ...meals,
      { kcal: 0, micros: { calciumMg: 50, label: ['calciumMg' as const] } },
    ]);
    expect(day.totals.calciumMg).toBe(150);
    expect(day.coverage.calciumMg).toBe(dayMicros(meals).coverage.calciumMg);
  });
});

describe('photo (ADR-0074 §4)', () => {
  const item = { name: 'Rice', grams: 100, known: true };
  const m: Micros = {
    fiberG: 0,
    sodiumMg: 100,
    vitCMg: 10,
    photo: { items: [item, { name: 'Sauce', grams: 30, known: false }] },
  };

  it('the schema takes it with and without items, within the limits', () => {
    const ok = (photo: unknown) =>
      microsSchema.safeParse({ vitCMg: 1, photo }).success;
    expect(microsSchema.parse(m)).toEqual(m);
    expect(ok({})).toBe(true);
    expect(ok({ items: Array(10).fill(item) })).toBe(true);
    expect(ok({ items: Array(11).fill(item) })).toBe(false);
    expect(ok({ items: [{ ...item, name: 'a'.repeat(81) }] })).toBe(false);
    expect(ok({ items: [{ ...item, grams: -1 }] })).toBe(false);
    expect(ok({ more: 1 })).toBe(false);
  });

  it('scaleMicros scales the grams of items with the values', () => {
    expect(scaleMicros(m, (v) => v * 2)!.photo!.items).toEqual([
      { ...item, grams: 200 },
      { name: 'Sauce', grams: 60, known: false },
    ]);
    expect(scaleMicros(m, (v) => v)).toEqual(m);
    expect(scaleMicros({ vitCMg: 1, photo: {} }, (v) => v * 2)).toEqual({
      vitCMg: 2,
      photo: {},
    });
  });

  it('takes the factor from a kept key; no key left gives undefined', () => {
    const cut = scaleMicros(m, (v, k) => (k === 'vitCMg' ? v / 2 : undefined));
    expect(cut).toMatchObject({
      vitCMg: 5,
      photo: { items: [{ grams: 50 }, { grams: 15 }] },
    });
    expect(scaleMicros(m, () => undefined)).toBeUndefined();
  });
});
