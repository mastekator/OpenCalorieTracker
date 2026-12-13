import { describe, expect, it } from 'vitest';
import {
  COMPOSITION_MAX_ROWS,
  compositionSchema,
  compositionSnapshotSchema,
  doseComposition,
  mergeComposition,
  toCatalogUnit,
  type CompositionRow,
  type SubstanceRow,
} from './composition.js';

const own = (n: number): CompositionRow[] =>
  Array.from({ length: n }, (_, i) => ({
    name: `S${i}`,
    amount: 1,
    unit: 'mg',
  }));
const d3 = (amount: number, unit: SubstanceRow['unit']): SubstanceRow => ({
  key: 'vitDMcg',
  amount,
  unit,
});

describe.each([
  ['compositionSchema', compositionSchema],
  ['compositionSnapshotSchema', compositionSnapshotSchema],
])('%s', (_, schema) => {
  const ok = (rows: unknown) => schema.safeParse(rows).success;

  it('takes up to 40 rows', () => {
    expect(ok(own(40))).toBe(true);
    expect(ok(own(41))).toBe(false);
  });

  it('keeps rows as entered and trims names', () => {
    expect(
      schema.parse([d3(2000, 'iu'), { name: ' Q10 ', amount: 1, unit: 'mg' }]),
    ).toEqual([d3(2000, 'iu'), { name: 'Q10', amount: 1, unit: 'mg' }]);
  });

  it('turns an empty list into null', () => {
    expect(schema.parse([])).toBeNull();
    expect(schema.parse(null)).toBeNull();
  });

  it('rejects a repeated catalog key', () => {
    const res = schema.safeParse([d3(1, 'mcg'), d3(40, 'iu')]);
    expect(res.error?.issues[0]?.path).toEqual([1, 'key']);
  });

  it.each([
    ['zero', [d3(0, 'mcg')]],
    ['a negative amount', [d3(-1, 'mcg')]],
    ['an unknown key', [{ key: 'vitXMg', amount: 1, unit: 'mg' }]],
    ['an unknown unit', [{ ...d3(1, 'mcg'), unit: 'tablet' }]],
    ['IU of an own substance', [{ name: 'A', amount: 1, unit: 'iu' }]],
    ['a blank name', [{ name: ' ', amount: 1, unit: 'mg' }]],
    ['a long name', [{ name: 'a'.repeat(81), amount: 1, unit: 'mg' }]],
    ['key and name', [{ ...d3(1, 'mcg'), name: 'A' }]],
  ])('rejects %s', (_name, rows) => {
    expect(ok(rows)).toBe(false);
  });
});

describe('the per-serving limit', () => {
  it.each<[string, CompositionRow, CompositionRow]>([
    ['catalog unit', d3(2500, 'mcg'), d3(2501, 'mcg')],
    ['another unit', d3(2.5, 'mg'), d3(2.6, 'mg')],
    ['IU', d3(100_000, 'iu'), d3(100_001, 'iu')],
    [
      'IU without conversion',
      { key: 'vitEMg', amount: 999_999, unit: 'iu' },
      { key: 'vitEMg', amount: 1_000_000, unit: 'iu' },
    ],
    [
      'own substance',
      { name: 'A', amount: 100, unit: 'g' },
      { name: 'A', amount: 101, unit: 'g' },
    ],
  ])('%s: only compositionSchema has it', (_, at, above) => {
    expect(compositionSchema.safeParse([at]).success).toBe(true);
    expect(compositionSchema.safeParse([above]).error?.issues[0]?.path).toEqual(
      [0, 'amount'],
    );
    expect(compositionSnapshotSchema.parse([above])).toEqual([above]);
  });
});

describe('toCatalogUnit', () => {
  it.each<[SubstanceRow, number | null]>([
    [d3(50, 'mcg'), 50],
    [d3(0.05, 'mg'), 50],
    [d3(2000, 'iu'), 50],
    [{ key: 'vitAMcg', amount: 5000, unit: 'iu' }, 1500],
    [{ key: 'vitEMg', amount: 400, unit: 'iu' }, null],
    [{ key: 'vitCMg', amount: 400, unit: 'iu' }, null],
    [{ key: 'vitCMg', amount: 1.5, unit: 'g' }, 1500],
    [{ key: 'zincMg', amount: 500, unit: 'mcg' }, 0.5],
    [{ key: 'fiberG', amount: 500, unit: 'mg' }, 0.5],
  ])('%o → %s', (row, expected) => {
    expect(toCatalogUnit(row)).toBe(expected);
  });
});

describe('doseComposition', () => {
  const rows = [d3(2000, 'iu'), ...own(1)];
  const tablets2 = { doseAmount: 2, doseUnit: 'tablet' as const };
  const none = { doseAmount: null, doseUnit: null };

  it('one tablet of a two-tablet serving is half of it', () => {
    expect(doseComposition(rows, tablets2, 1, 'tablet')).toEqual([
      d3(1000, 'iu'),
      { name: 'S0', amount: 0.5, unit: 'mg' },
    ]);
  });

  it('is one serving for other units or no dose', () => {
    expect(doseComposition(rows, tablets2, 4, 'capsule')).toEqual(rows);
    expect(doseComposition(rows, tablets2, null, null)).toEqual(rows);
    expect(doseComposition(rows, none, 4, 'tablet')).toEqual(rows);
    expect(doseComposition(rows, none, null, null)).toEqual(rows);
  });

  it('is null without a composition', () => {
    expect(doseComposition(null, tablets2, 1, 'tablet')).toBeNull();
    expect(doseComposition(undefined, tablets2, 1, 'tablet')).toBeNull();
    expect(doseComposition([], tablets2, 1, 'tablet')).toBeNull();
  });
});

describe('mergeComposition (ADR-0060 §7)', () => {
  const zinc = { key: 'zincMg', amount: 25, unit: 'mg' } as const;
  const herb = { name: 'Herb', amount: 100, unit: 'mg' } as const;
  const baseZinc = { key: 'zincMg', amount: 15, unit: 'mg' } as const;
  const vitD = { key: 'vitDMcg', amount: 50, unit: 'mcg' } as const;

  it('keeps the label on a clash and adds only missing substances from the base', () => {
    expect(mergeComposition([zinc, herb], [baseZinc, vitD])).toEqual({
      composition: [zinc, herb, vitD],
      source: 'both',
    });
  });

  it('is the label when the base adds nothing or has nothing', () => {
    expect(mergeComposition([zinc], [baseZinc]).source).toBe('label');
    expect(mergeComposition([zinc], [])).toEqual({
      composition: [zinc],
      source: 'label',
    });
  });

  it('is the base without a label, null without both', () => {
    expect(mergeComposition([], [vitD])).toEqual({
      composition: [vitD],
      source: 'base',
    });
    expect(mergeComposition([], [])).toEqual({ composition: [], source: null });
  });

  it('stays within the row limit', () => {
    const label = Array.from({ length: COMPOSITION_MAX_ROWS }, (_, i) => ({
      name: `Herb ${i}`,
      amount: 1,
      unit: 'mg' as const,
    }));
    expect(mergeComposition(label, [vitD])).toEqual({
      composition: label,
      source: 'label',
    });
  });
});
