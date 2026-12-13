import type { SupplementLabel } from '@oct/shared';
import { describe, expect, it } from 'vitest';
import {
  checkLabel,
  parseLabelCases,
  readLabelCases,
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
