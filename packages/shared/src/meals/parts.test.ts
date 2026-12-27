import { describe, expect, it } from 'vitest';
import { dishNames, groupDishes, normalizeParts, scaleDish } from './parts.js';

const x = { id: 'x', name: 'Siomay' };
const y = { id: 'y', name: 'Siomay' };
const row = (name: string, partOf?: typeof x | null, source = 'manual') => ({
  name,
  source,
  partOf,
});

describe('normalizeParts', () => {
  it('leaves ordinary rows and whole dishes as they are', () => {
    const items = [row('Tea'), row('A', x), row('B', x), row('Rice', null)];
    expect(normalizeParts(items)).toEqual(items);
  });

  it('a quick row is never a part, nor counts as one', () => {
    const items = [row('A', x), row('Snack', x, 'quick')];
    expect(normalizeParts(items).map((i) => i.partOf)).toEqual([null, null]);
  });

  it('a dish of one part is an ordinary row; the first part names the dish', () => {
    const items = [row('A', y), row('B', x), row('C', { ...x, name: 'Other' })];
    expect(normalizeParts(items).map((i) => i.partOf)).toEqual([null, x, x]);
  });
});

describe('groupDishes and dishNames', () => {
  it('puts a dish at its first part, two alike apart by id (AC-A.6)', () => {
    const items = [
      row('Tea'),
      row('A', x),
      row('B', y),
      row('C', x),
      row('D', y),
    ];
    expect(groupDishes(items).map((g) => [g.partOf?.id, g.at])).toEqual([
      [undefined, [0]],
      ['x', [1, 3]],
      ['y', [2, 4]],
    ]);
    expect(dishNames(items)).toEqual(['Tea', 'Siomay', 'Siomay']);
  });
});

describe('scaleDish', () => {
  const part = (grams: number) => ({
    grams,
    kcal: grams * 1.7,
    proteinG: grams / 7,
    fatG: grams / 11,
    carbsG: grams / 13,
    micros: { fiberG: grams / 17 },
  });
  const ten = [120, 40.3, 100, 50, 80.7, 80, 33.3, 12.1, 7, 0.4].map(part);
  const tenths = (parts: { grams: number }[]) =>
    parts.map((p) => Math.round(p.grams * 10));
  const sum = (parts: { grams: number }[]) =>
    tenths(parts).reduce((s, v) => s + v, 0);

  it.each([470, 523.8, 261.9, 99.9, 1047.7, 3000, 1.3, 1])(
    'ten parts add up to %d g exactly, none under 0.1 g (E-4)',
    (grams) => {
      const out = scaleDish(ten, grams)!;
      expect(sum(out)).toBe(Math.round(grams * 10));
      expect(Math.min(...tenths(out))).toBeGreaterThanOrEqual(1);
      out.forEach((p, i) => {
        expect(p.kcal).toBeCloseTo(p.grams * 1.7, 6);
        expect(p.micros.fiberG).toBeCloseTo(p.grams / 17, 6);
        expect(p.proteinG).toBeCloseTo(
          (ten[i]!.proteinG * p.grams) / ten[i]!.grams,
          6,
        );
      });
    },
  );

  it('looks for too small parts again after giving the smallest 0.1 g', () => {
    const parts = [300, 1, 0.2, 0.2, 0.2].map(part);
    for (const grams of [30.2, 30, 5, 0.9, 0.5]) {
      const out = scaleDish(parts, grams)!;
      expect(sum(out)).toBe(Math.round(grams * 10));
      expect(Math.min(...tenths(out))).toBeGreaterThanOrEqual(1);
    }
    // One look would leave 104.4 g with nothing.
    const uneven = [351, 104.4, 2.1, 1.4, 0.3, 0.3, 0.3].map(part);
    expect(tenths(scaleDish(uneven, 0.7)!)).toEqual([1, 1, 1, 1, 1, 1, 1]);
  });

  it('the weight before the edit gives back the same values (AC-C.1)', () => {
    expect(scaleDish(ten, sum(ten) / 10)).toEqual(ten);
  });

  it('gives what is left to the largest fractions, the first on a tie', () => {
    expect(tenths(scaleDish([10, 10, 10].map(part), 10)!)).toEqual([
      34, 33, 33,
    ]);
  });

  it('refuses under 0.1 g a part and over 5000 g for one', () => {
    expect(scaleDish(ten, 0.9)).toBeNull();
    expect(scaleDish([part(100), part(100)], 10_000)).not.toBeNull();
    expect(scaleDish([part(100), part(100)], 10_000.2)).toBeNull();
  });
});
