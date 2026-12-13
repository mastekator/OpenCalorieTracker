import { describe, expect, it } from 'vitest';
import {
  activeOn,
  dayProgress,
  doseInputSchema,
  parseServing,
  supplementInputSchema,
  type Dose,
  type Supplement,
} from './supplements.js';

const sup = (id: number, over: Partial<Supplement> = {}): Supplement => ({
  id,
  name: `S${id}`,
  doseAmount: null,
  doseUnit: null,
  timesPerDay: 1,
  note: null,
  barcode: null,
  position: id,
  activeFrom: '2026-12-01',
  stoppedOn: null,
  rev: 1,
  ...over,
});

let n = 0;
const dose = (supplementId: number, date: string, deleted = false): Dose => ({
  clientId: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  supplementId,
  date,
  takenAt: `${date}T08:00:00+03:00`,
  doseAmount: null,
  doseUnit: null,
  deleted,
});

describe('activeOn', () => {
  it('a supplement added today is not shown yesterday', () => {
    const s = sup(1, { activeFrom: '2026-12-03' });
    expect(activeOn(s, '2026-12-02', [])).toBe(false);
    expect(activeOn(s, '2026-12-03', [])).toBe(true);
  });

  it('a stopped supplement is hidden from the stop day on', () => {
    const s = sup(1, { stoppedOn: '2026-12-03' });
    expect(activeOn(s, '2026-12-02', [])).toBe(true);
    expect(activeOn(s, '2026-12-03', [])).toBe(false);
    expect(activeOn(s, '2026-12-10', [])).toBe(false);
  });

  it('a resumed supplement shows from the new start, not in the gap', () => {
    // Resume moves activeFrom and clears stoppedOn (ADR-0025 §1).
    const s = sup(1, { activeFrom: '2026-12-05', stoppedOn: null });
    expect(activeOn(s, '2026-12-04', [])).toBe(false);
    expect(activeOn(s, '2026-12-05', [])).toBe(true);
  });

  it('a mark on a stopped day keeps it shown that day', () => {
    const s = sup(1, { stoppedOn: '2026-12-03' });
    expect(activeOn(s, '2026-12-04', [dose(1, '2026-12-04')])).toBe(true);
  });

  it('ignores deleted marks and marks of other supplements', () => {
    const s = sup(1, { stoppedOn: '2026-12-03' });
    const doses = [dose(1, '2026-12-04', true), dose(2, '2026-12-04')];
    expect(activeOn(s, '2026-12-04', doses)).toBe(false);
  });
});

describe('dayProgress', () => {
  const day = '2026-12-03';

  it('leaves "as needed" out of the total and counts above plan as is', () => {
    const p = dayProgress(
      [sup(1, { timesPerDay: 2 }), sup(2, { timesPerDay: null }), sup(3)],
      [dose(1, day), dose(1, day), dose(1, day), dose(2, day)],
      day,
    );
    expect(p.done).toBe(3);
    expect(p.planned).toBe(3);
    expect(p.items.get(1)).toEqual({ done: 3, planned: 2 });
    expect(p.items.get(2)).toEqual({ done: 1, planned: null });
    expect(p.items.get(3)).toEqual({ done: 0, planned: 1 });
  });

  it('skips deleted marks, other days, and inactive supplements', () => {
    const p = dayProgress(
      [sup(1), sup(2, { activeFrom: '2026-12-04' })],
      [dose(1, day, true), dose(1, '2026-12-02'), dose(2, day, true)],
      day,
    );
    expect(p).toEqual({
      items: new Map([[1, { done: 0, planned: 1 }]]),
      done: 0,
      planned: 1,
    });
  });

  it('counts only own marks when another supplement is taken the same day', () => {
    const p = dayProgress([sup(1), sup(2)], [dose(2, day)], day);
    expect(p.items.get(1)).toEqual({ done: 0, planned: 1 });
    expect(p.items.get(2)).toEqual({ done: 1, planned: 1 });
  });
});

describe('parseServing', () => {
  it.each([
    ['1 softgel', { amount: 1, unit: 'capsule' }],
    ['2000 IU', { amount: 2000, unit: 'iu' }],
    ['2 Tablets', { amount: 2, unit: 'tablet' }],
    ['1 capsule (500 mg)', { amount: 1, unit: 'capsule' }],
    ['0,5 g', { amount: 0.5, unit: 'g' }],
    ['250mg', { amount: 250, unit: 'mg' }],
    ['50 µg', { amount: 50, unit: 'mcg' }],
    ['10 drops', { amount: 10, unit: 'drop' }],
    ['1 scoop', { amount: 1, unit: 'scoop' }],
    ['5 ml', { amount: 5, unit: 'ml' }],
    ['1000 МЕ', { amount: 1000, unit: 'iu' }],
    ['1,000 IU', { amount: 1000, unit: 'iu' }],
    ['1,5 g', { amount: 1.5, unit: 'g' }],
    ['1.5 g', { amount: 1.5, unit: 'g' }],
    ['500 мг', { amount: 500, unit: 'mg' }],
    ['1 капсула', { amount: 1, unit: 'capsule' }],
    ['2 таб.', { amount: 2, unit: 'tablet' }],
    ['2 таблетки', { amount: 2, unit: 'tablet' }],
  ])('%s', (text, expected) => {
    expect(parseServing(text)).toEqual(expected);
  });

  it.each(['', 'one tablet', '2 spoons', '0 mg', '1000000 mg', 'tablet 1'])(
    '%s → null',
    (text) => {
      expect(parseServing(text)).toBeNull();
    },
  );

  it('always fits supplementInputSchema', () => {
    const d = parseServing('999999 mg')!;
    const input = {
      name: 'D',
      doseAmount: d.amount,
      doseUnit: d.unit,
      timesPerDay: null,
      note: null,
    };
    expect(supplementInputSchema.safeParse(input).success).toBe(true);
  });
});

describe('schemas', () => {
  const base = {
    name: 'Vitamin D',
    doseAmount: 2000,
    doseUnit: 'iu',
    timesPerDay: 1,
    note: null,
  };
  const ok = (v: object) =>
    supplementInputSchema.safeParse({ ...base, ...v }).success;

  it('checks the supplement fields', () => {
    expect(ok({})).toBe(true);
    expect(ok({ name: `  ${'a'.repeat(80)}  ` })).toBe(true);
    expect(ok({ name: 'a'.repeat(81) })).toBe(false);
    expect(ok({ name: '   ' })).toBe(false);
    expect(ok({ doseAmount: null, doseUnit: null })).toBe(true);
    expect(ok({ doseUnit: null })).toBe(false);
    expect(ok({ doseAmount: null })).toBe(false);
    expect(ok({ doseAmount: 0 })).toBe(false);
    expect(ok({ doseAmount: 1_000_000 })).toBe(false);
    expect(ok({ timesPerDay: null })).toBe(true);
    expect(ok({ timesPerDay: 5 })).toBe(false);
    expect(ok({ note: 'a'.repeat(201) })).toBe(false);
    expect(ok({ extra: 1 })).toBe(false);
  });

  it('takes a dose with a mark: both or neither, paired', () => {
    const d = dose(1, '2026-12-03');
    const ok = (fields: object) =>
      doseInputSchema.safeParse({
        clientId: d.clientId,
        supplementId: 1,
        date: d.date,
        takenAt: d.takenAt,
        ...fields,
      }).success;
    expect(ok({})).toBe(true);
    expect(ok({ doseAmount: 2, doseUnit: 'mg' })).toBe(true);
    expect(ok({ doseAmount: null, doseUnit: null })).toBe(true);
    expect(ok({ doseAmount: 2 })).toBe(false);
    expect(ok({ doseUnit: null })).toBe(false);
    expect(ok({ doseAmount: 2, doseUnit: null })).toBe(false);
  });

  it('checks a dose mark', () => {
    const d = dose(1, '2026-12-03');
    expect(
      doseInputSchema.safeParse({
        clientId: d.clientId,
        supplementId: 1,
        date: d.date,
        takenAt: d.takenAt,
      }).success,
    ).toBe(true);
    expect(
      doseInputSchema.safeParse({
        clientId: 'x',
        supplementId: 1,
        date: d.date,
        takenAt: d.takenAt,
      }).success,
    ).toBe(false);
    expect(
      doseInputSchema.safeParse({
        clientId: d.clientId,
        supplementId: 0,
        date: d.date,
        takenAt: d.takenAt,
      }).success,
    ).toBe(false);
  });
});
