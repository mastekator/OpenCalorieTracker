import type { Offer } from '@oct/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { offerDays, offerWhen } from './offerWhen';

const offer = (eatenAt: string, over: Partial<Offer> = {}): Offer => ({
  id: 1,
  fromName: 'Anna',
  eatenAt,
  mealType: 'dinner',
  prevDay: false,
  photo: null,
  expiresAt: '2027-01-01T00:00:00.000Z',
  items: [],
  ...over,
});

/** The device's zone, minutes east; a function when the clocks change. */
const zone = (east: number | ((at: Date) => number)) =>
  vi.spyOn(Date.prototype, 'getTimezoneOffset').mockImplementation(function (
    this: Date,
  ) {
    return -(typeof east === 'number' ? east : east(this));
  });
afterEach(() => vi.restoreAllMocks());

describe('offerWhen (ADR-0073 §4)', () => {
  it('the moment of eating, on the day of this device', () => {
    zone(180);
    expect(offerWhen(offer('2026-12-21T16:20:00.000Z'))).toEqual({
      eatenAt: '2026-12-21T16:20:00.000Z',
      tzOffsetMin: 180,
      localDate: '2026-12-21',
      mealType: 'dinner',
    });
    zone(600);
    expect(offerWhen(offer('2026-12-21T16:20:00.000Z')).localDate).toBe(
      '2026-12-22',
    );
  });

  it('a night meal of two days ago: its day and the one before, picked in advance by prevDay', () => {
    zone(180);
    const night = offer('2026-12-19T22:20:00.000Z', { prevDay: true }); // 01:20 on the 20th
    expect(offerDays(night)).toEqual({
      eaten: '2026-12-20',
      before: '2026-12-19',
      night: true,
      chosen: '2026-12-19',
    });
    expect(offerWhen(night)).toMatchObject({
      eatenAt: night.eatenAt,
      localDate: '2026-12-19',
    });
    expect(offerWhen(night, { day: '2026-12-20' })).toMatchObject({
      eatenAt: night.eatenAt,
      localDate: '2026-12-20',
    });
    expect(offerDays({ ...night, prevDay: false }).chosen).toBe('2026-12-20');
  });

  it('prevDay means nothing where it was not night', () => {
    zone(480); // 06:20
    expect(
      offerDays(offer('2026-12-19T22:20:00.000Z', { prevDay: true })),
    ).toMatchObject({ night: false, chosen: '2026-12-20' });
  });

  it('another day keeps the time, never later than now', () => {
    zone(180);
    const o = offer('2026-12-20T16:20:00.000Z'); // 19:20
    const now = Date.parse('2026-12-22T10:00:00.000Z');
    expect(offerWhen(o, { day: '2026-12-21', mealType: 'lunch' }, now)).toEqual(
      {
        eatenAt: '2026-12-21T16:20:00.000Z',
        tzOffsetMin: 180,
        localDate: '2026-12-21',
        mealType: 'lunch',
      },
    );
    expect(offerWhen(o, { day: '2026-12-22' }, now)).toMatchObject({
      eatenAt: '2026-12-22T10:00:00.000Z',
      localDate: '2026-12-22',
    });
  });

  it('takes the zone of the moment of eating when the clocks have changed since', () => {
    const change = Date.parse('2026-10-25T01:00:00.000Z');
    zone((at) => (at.getTime() < change ? 120 : 60));
    expect(offerWhen(offer('2026-10-24T17:20:00.000Z')).tzOffsetMin).toBe(120);
  });
});
