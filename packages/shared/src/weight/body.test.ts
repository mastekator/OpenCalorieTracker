import { describe, expect, it } from 'vitest';
import { addDays } from '../dates.js';
import { bodyChange } from './body.js';
import type { Weighing } from './schemas.js';

const day = (i: number) => addDays('2026-01-01', i);
/** `n` daily weighings from day `start`, fat on every `fatEvery`-th one. */
const run = (start: number, n: number, kg: number, pct: number, fatEvery = 1) =>
  Array.from({ length: n }, (_, i): Weighing => ({
    date: day(start + i),
    weightKg: kg,
    bodyFatPct: i % fatEvery === 0 ? pct : null,
  }));

describe('bodyChange', () => {
  it('splits 80→79 kg at 25→23.6 % into fat and lean mass', () => {
    const points = [...run(0, 100, 80, 25), ...run(100, 200, 79, 23.6)];
    const c = bodyChange(points, day(99))!;
    expect(c.fatPp).toBeCloseTo(-1.4, 3);
    expect(c.fatMassKg).toBeCloseTo(79 * 0.236 - 80 * 0.25, 3);
    expect(c.fatMassKg + c.leanMassKg).toBeCloseTo(-1, 3);
    expect([c.from, c.to]).toEqual([day(99), day(299)]);
  });

  it('counts masses with fat once a week and daily weight (E-2.1)', () => {
    const c = bodyChange(run(0, 30, 80, 25, 7), day(0));
    expect(c).toMatchObject({ from: day(0), to: day(28) });
    expect(c!.fatPp).toBeCloseTo(0, 9);
  });

  it('starts at the first day with both trends when the period starts earlier', () => {
    const points = [
      ...run(0, 5, 80, 0).map((p) => ({ ...p, bodyFatPct: null })),
      ...run(5, 5, 80, 25),
    ];
    expect(bodyChange(points, '2025-01-01')).toMatchObject({
      from: day(5),
      to: day(9),
    });
  });

  it('ends on the last fat reading, not on later plain weighings', () => {
    const points = [
      ...run(0, 10, 80, 25),
      ...run(10, 5, 79, 0).map((p) => ({ ...p, bodyFatPct: null })),
    ];
    expect(bodyChange(points, day(0))).toMatchObject({
      from: day(0),
      to: day(9),
    });
  });

  it('is null when fat was measured only in March and the period is December', () => {
    const march = run(59, 31, 80, 25);
    const later = run(90, 300, 78, 0).map((p) => ({ ...p, bodyFatPct: null }));
    expect(bodyChange([...march, ...later], '2026-12-01')).toBeNull();
    // One fat reading before the period and none in it.
    const one = [{ date: day(0), weightKg: 80, bodyFatPct: 25 }, ...later];
    expect(bodyChange(one, '2026-12-01')).toBeNull();
  });

  it('drops a fat reading over 7 days before the period, even with daily weight (OCT-1406)', () => {
    const noFat = (p: Weighing) => ({ ...p, bodyFatPct: null });
    const points = (gap: number) => [
      ...run(0, 5, 80, 30),
      ...run(5, gap + 5, 80, 0).map(noFat),
      ...run(gap + 10, 20, 79, 25),
    ];
    // The last old reading is on day 4; the first new one on day gap + 10.
    const from = (gap: number, start: number) =>
      bodyChange(points(gap), day(start))!.from;
    expect(from(10, 11)).toBe(day(11));
    expect(from(10, 12)).toBe(day(20));
    expect(from(100, 90)).toBe(day(110));
  });

  it('is null with one fat reading after a gap', () => {
    const points = [...run(0, 5, 80, 30), ...run(100, 1, 79, 25)];
    expect(bodyChange(points, day(90))).toBeNull();
  });

  it('is null without enough fat values or with one day', () => {
    expect(bodyChange(run(0, 10, 80, 25, 5), day(0))).toBeNull();
    expect(bodyChange(run(0, 3, 80, 25), day(5))).toBeNull();
  });
});
