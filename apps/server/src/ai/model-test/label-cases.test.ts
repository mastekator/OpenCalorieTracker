import type { SupplementLabel } from '@oct/shared';
import { describe, expect, it } from 'vitest';
import {
  checkLabel,
  checkPackageLabel,
  parseLabelCases,
  readLabelCases,
  readPackageLabelCases,
  type LabelCase,
} from './label-cases.js';

const zinc: LabelCase = {
  name: 'zinc',
  photo: 'zinc.jpg',
  source: 'synthetic',
  composition: [
    { key: 'zincMg', amount: 15, unit: 'mg' },
    { key: 'vitDMcg', amount: 25, unit: 'mcg' },
    { name: 'quercetin', amount: 250, unit: 'mg' },
  ],
};
const got = (composition: SupplementLabel['composition']): SupplementLabel => ({
  result: 'label',
  name: 'Zinc',
  doseAmount: 1,
  doseUnit: 'capsule',
  composition,
  dropped: [],
  truncated: false,
});

describe('label cases', () => {
  it('reads the cases in the folder', async () => {
    const cases = await readLabelCases();
    expect(cases.length).toBeGreaterThanOrEqual(3);
    expect(cases.some((c) => c.composition.length >= 20)).toBe(true);
  });

  it('names the case on a bad entry or a missing photo', () => {
    expect(() => parseLabelCases([{ name: 'x' }], [])).toThrow(/case x/);
    expect(() => parseLabelCases([zinc], [])).toThrow(/zinc.jpg is missing/);
  });

  it('matches within 5 %, IU in the catalog unit, own names by part', () => {
    expect(
      checkLabel(
        zinc,
        got([
          { name: 'Quercetin dihydrate', amount: 0.26, unit: 'g' },
          { key: 'vitDMcg', amount: 1000, unit: 'iu' },
          { key: 'zincMg', amount: 15.7, unit: 'mg' },
        ]),
      ),
    ).toBeNull();
  });

  it.each([
    [[{ key: 'zincMg', amount: 16, unit: 'mg' }], 'zincMg 16 mg'],
    [[], 'no zincMg'],
  ] as const)('fails on %j', (zincRows, reason) => {
    expect(
      checkLabel(
        zinc,
        got([
          ...zincRows,
          { key: 'vitDMcg', amount: 25, unit: 'mcg' },
          { name: 'Quercetin', amount: 250, unit: 'mg' },
        ]),
      ),
    ).toBe(reason);
  });

  it('fails on a row that is not printed', () => {
    expect(
      checkLabel(
        { ...zinc, composition: [zinc.composition[0]!] },
        got([
          { key: 'zincMg', amount: 15, unit: 'mg' },
          { key: 'vitCMg', amount: 50, unit: 'mg' },
        ]),
      ),
    ).toBe('extra vitCMg');
  });
});

describe('package label cases (ADR-0064 §1)', () => {
  const juice = {
    name: 'juice',
    photo: 'juice.jpg',
    source: 'synthetic',
    per100: { vitCMg: 40 },
  };
  const dish = (grams: number, micros: object) =>
    ({
      name: 'Juice',
      grams,
      kcal: 1,
      proteinG: 0,
      fatG: 0,
      carbsG: 0,
      confidence: 1,
      micros,
    }) as never;

  it('reads the cases in the folder', async () => {
    expect((await readPackageLabelCases()).length).toBeGreaterThanOrEqual(4);
  });

  it('compares per 100 of the dish grams, with label keys and nothing extra', () => {
    const ok = { vitCMg: 132, label: ['vitCMg'] };
    expect(checkPackageLabel(juice, dish(330, ok))).toBeNull();
    expect(checkPackageLabel(juice, dish(100, ok))).toBe('vitCMg 132/100');
    expect(checkPackageLabel(juice, dish(330, { vitCMg: 132 }))).toBe(
      'vitCMg not in label',
    );
    expect(checkPackageLabel(juice, dish(330, { ...ok, ironMg: 1 }))).toBe(
      'extra ironMg',
    );
    expect(checkPackageLabel(juice, dish(330, {}))).toBe('no vitCMg');
    expect(checkPackageLabel(juice, undefined)).toBe('no dish');
  });
});
