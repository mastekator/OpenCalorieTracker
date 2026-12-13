import { describe, expect, it } from 'vitest';
import { burnedAverage, burnedBar } from './burned.js';

describe('burnedBar', () => {
  it('fills the lower share of the bar on the same scale', () => {
    expect(burnedBar(2000, 500, 4000)).toEqual({ inside: 0.25, above: 0 });
  });
  it('fills the whole bar and dashes the rest when burned is more', () => {
    expect(burnedBar(600, 1000, 4000)).toEqual({ inside: 1, above: 0.1 });
  });
  it('dashes it all over an empty day', () => {
    expect(burnedBar(0, 400, 4000)).toEqual({ inside: 0, above: 0.1 });
  });
  it('is null without data', () => {
    expect(burnedBar(2000, null, 4000)).toBeNull();
    expect(burnedBar(2000, undefined, 4000)).toBeNull();
  });
  it('zero burned is data, not null', () => {
    expect(burnedBar(2000, 0, 4000)).toEqual({ inside: 0, above: 0 });
  });
  it('stays inside the axis top', () => {
    expect(burnedBar(5000, 6000, 4000)).toEqual({ inside: 1, above: 0 });
    expect(burnedBar(1000, 6000, 4000)).toEqual({ inside: 1, above: 0.75 });
  });
});

describe('burnedAverage', () => {
  const day = (date: string, activeKcal: number) => ({ date, activeKcal });
  it('averages past days with data, to 10 kcal, without today', () => {
    expect(
      burnedAverage(
        [
          day('2026-11-09', 380),
          day('2026-11-10', 523),
          day('2026-11-12', 0),
          day('2026-11-13', 900),
        ],
        '2026-11-13',
      ),
    ).toEqual({ kcal: 300, days: 3 });
  });
  it('is null when only today has data or none', () => {
    expect(burnedAverage([day('2026-11-13', 900)], '2026-11-13')).toBeNull();
    expect(burnedAverage([], '2026-11-13')).toBeNull();
  });
});
