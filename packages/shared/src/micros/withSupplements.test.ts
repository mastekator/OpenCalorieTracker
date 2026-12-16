import { describe, expect, it } from 'vitest';
import type { CompositionRow } from '../supplements/composition.js';
import type { Dose } from '../supplements/supplements.js';
import { dayMicros } from './micros.js';
import {
  aboveUpperLevel,
  dayContributors,
  dayMicrosTotal,
  daySupplementTotals,
  moreFromSupplements,
  percentShown,
  type DoseWithComposition,
} from './withSupplements.js';

const dose = (
  supplementId: number,
  composition: CompositionRow[] | null,
  deleted = false,
): DoseWithComposition => ({ supplementId, deleted, composition });

describe('daySupplementTotals', () => {
  it('takes a Dose as it is', () => {
    const doses: Dose[] = [];
    expect(daySupplementTotals(doses).sources).toEqual([]);
  });

  it('sums marks in the catalog unit, skips deleted ones and marks without a composition', () => {
    const t = daySupplementTotals([
      dose(1, [{ key: 'vitDMcg', amount: 1000, unit: 'iu' }]),
      dose(1, [{ key: 'vitDMcg', amount: 25, unit: 'mcg' }]),
      dose(2, [{ key: 'magnesiumMg', amount: 0.2, unit: 'g' }]),
      dose(2, [{ key: 'magnesiumMg', amount: 500, unit: 'mg' }], true),
      dose(3, null),
      { supplementId: 4, deleted: false },
    ]);
    expect(t.byKey).toEqual({ vitDMcg: 50, magnesiumMg: 200 });
    expect(t.sources).toEqual([
      { supplementId: 1, key: 'vitDMcg', amount: 50 },
      { supplementId: 2, key: 'magnesiumMg', amount: 200 },
    ]);
  });

  it('sums own substances by name ignoring case, in mg; keeps IU it cannot convert apart', () => {
    const t = daySupplementTotals([
      dose(1, [
        { name: 'Lutein', amount: 10, unit: 'mg' },
        { key: 'vitEMg', amount: 400, unit: 'iu' },
      ]),
      dose(2, [
        { name: ' lutein ', amount: 500, unit: 'mcg' },
        { name: 'Q10', amount: 0.1, unit: 'g' },
        { key: 'vitEMg', amount: 100, unit: 'iu' },
      ]),
    ]);
    expect(t.custom).toEqual([
      { name: 'Lutein', mg: 10.5 },
      { name: 'Q10', mg: 100 },
    ]);
    expect(t.iuOnly).toEqual([{ key: 'vitEMg', iu: 500 }]);
    expect(t.byKey).toEqual({});
  });
});

describe('dayMicrosTotal', () => {
  const food = dayMicros([
    { kcal: 500, micros: { vitCMg: 30, ironMg: 4 } },
    { kcal: 1500, micros: { ironMg: 6 } },
  ]);

  it('adds supplements to food and keeps the food coverage', () => {
    const supps = daySupplementTotals([
      dose(1, [
        { key: 'vitCMg', amount: 100, unit: 'mg' },
        { key: 'vitDMcg', amount: 10, unit: 'mcg' },
        { key: 'zincMg', amount: 10, unit: 'mg' },
      ]),
    ]);
    expect(dayMicrosTotal(food, supps)).toEqual({
      ironMg: { total: 10, food: 10 },
      vitCMg: { total: 130, food: 30, supps: 100 },
      // no data from food: the total is the supplements, food stays absent, not 0
      vitDMcg: { total: 10, supps: 10 },
    });
    expect(food.coverage.vitCMg).toBe(0.25);
  });
});

describe('percentShown', () => {
  it('hides the % under 50 % coverage unless supplements alone reach the reference', () => {
    expect(percentShown(0.5, undefined, 100)).toBe(true);
    expect(percentShown(0.25, 99, 100)).toBe(false);
    expect(percentShown(0.25, 100, 100)).toBe(true);
    expect(percentShown(undefined, 120, 100)).toBe(true);
    expect(percentShown(1, 120, null)).toBe(false);
  });
});

describe('moreFromSupplements', () => {
  it('lists catalog keys outside the day keys, own substances and IU rows', () => {
    const more = moreFromSupplements(
      daySupplementTotals([
        dose(1, [
          { key: 'zincMg', amount: 10, unit: 'mg' },
          { key: 'vitCMg', amount: 100, unit: 'mg' },
          { key: 'vitAMcg', amount: 1000, unit: 'iu' },
          { key: 'vitEMg', amount: 10, unit: 'iu' },
          { name: 'Lutein', amount: 10, unit: 'mg' },
        ]),
      ]),
    );
    expect(more).toEqual({
      substances: [
        { key: 'vitAMcg', amount: 300 },
        { key: 'zincMg', amount: 10 },
      ],
      custom: [{ name: 'Lutein', mg: 10 }],
      iuOnly: [{ key: 'vitEMg', iu: 10 }],
    });
  });
});

describe('aboveUpperLevel', () => {
  const date = '2026-12-13';
  it('compares only supplements for folate and magnesium, the sum for the rest', () => {
    expect(aboveUpperLevel('magnesiumMg', 400, 200, null, date)).toBeNull();
    expect(aboveUpperLevel('magnesiumMg', 0, 251, null, date)).toBe(250);
    expect(aboveUpperLevel('folateMcg', 900, 200, null, date)).toBeNull();
    expect(aboveUpperLevel('zincMg', 15, 15, null, date)).toBe(25);
    expect(aboveUpperLevel('zincMg', undefined, 26, null, date)).toBe(25);
  });

  it('marks only strictly above, by age, and never without a UL', () => {
    expect(aboveUpperLevel('zincMg', 10, 15, null, date)).toBeNull();
    expect(aboveUpperLevel('zincMg', 0, 23, '2010-01-01', date)).toBe(22);
    expect(aboveUpperLevel('zincMg', 0, 99, '2013-01-01', date)).toBeNull();
    expect(aboveUpperLevel('ironMg', 0, 999, null, date)).toBeNull();
  });
});

describe('dayContributors', () => {
  it('puts supplements next to dishes, one per supplement, shares of the whole day', () => {
    const dishes = [
      { id: 'a', kcal: 100, micros: { vitCMg: 30 } },
      { id: 'b', kcal: 100, micros: { vitCMg: 0 } },
      { id: 'c', kcal: 100 },
    ];
    const supps = daySupplementTotals([
      dose(7, [{ key: 'vitCMg', amount: 40, unit: 'mg' }]),
      dose(7, [{ key: 'vitCMg', amount: 40, unit: 'mg' }]),
      dose(8, [{ key: 'vitCMg', amount: 10, unit: 'mg' }]),
      dose(9, [{ key: 'zincMg', amount: 10, unit: 'mg' }]),
    ]);
    const r = dayContributors(
      dishes,
      supps,
      new Map([[7, 'Vit C']]),
      'vitCMg',
      5,
    );
    expect(r.missing).toBe(1);
    expect(
      r.top.map((c) =>
        c.kind === 'supplement' ? [c.name, c.share] : [c.item.id, c.share],
      ),
    ).toEqual([
      ['Vit C', 80 / 120],
      ['a', 30 / 120],
      ['', 10 / 120],
    ]);
    expect(r.top.reduce((s, c) => s + c.share, 0)).toBeLessThanOrEqual(1);
    expect(
      dayContributors(dishes, supps, new Map(), 'vitCMg', 1).top,
    ).toHaveLength(1);
  });

  it('puts drink marks with micros next to dishes; drinks without micros are not missing', () => {
    const dishes = [
      { id: 'a', kcal: 300, micros: { calciumMg: 100 } },
      { id: 'b', kcal: 100 },
    ];
    const drinks = [
      { id: 'milk', kcal: 120, micros: { calciumMg: 240 } },
      { id: 'water', kcal: 0, micros: { calciumMg: 20 } },
      { id: 'tea', kcal: 0 },
    ];
    const supps = daySupplementTotals([
      dose(7, [{ key: 'calciumMg', amount: 40, unit: 'mg' }]),
    ]);
    const r = dayContributors(
      dishes,
      supps,
      new Map([[7, 'Ca']]),
      'calciumMg',
      3,
      drinks,
    );
    expect(r.missing).toBe(1);
    expect(
      r.top.map((c) => (c.kind === 'supplement' ? c.name : c.item.id)),
    ).toEqual(['milk', 'a', 'Ca']);
    expect(r.top.map((c) => c.kind)).toEqual(['drink', 'dish', 'supplement']);
    expect(r.top[0]!.share).toBe(240 / 400);
  });
});
