import { describe, expect, it } from 'vitest';
import type { DrinkEntry } from '@oct/shared';
import { planWater } from './water';

const FROM = '2026-12-01';

const entry = (over: Partial<DrinkEntry>): DrinkEntry => ({
  clientId: 'a',
  date: '2026-12-10',
  takenAt: '2026-12-10T08:00:00.000Z',
  drinkKey: 'water',
  illustration: 'drinks-water',
  ml: 250,
  kcal: 0,
  proteinG: 0,
  fatG: 0,
  carbsG: 0,
  countsWater: true,
  rev: 7,
  deleted: false,
  ...over,
});
const sample = (
  id: string,
  value = 300,
  time = '2026-12-10T09:00:00.000Z',
) => ({
  id,
  value,
  time,
});

describe('planWater', () => {
  it('writes own water with its rev, and no other drinks', () => {
    const plan = planWater(
      [],
      [
        entry({ clientId: 'a' }),
        entry({ clientId: 'b', drinkKey: 'coffee' }),
        entry({ clientId: 'c', drinkKey: 'custom:1' }),
        entry({ clientId: 'd', drinkKey: null }),
      ],
      FROM,
      false,
    );
    expect(plan.write).toEqual([
      {
        id: 'oct:d:a',
        version: 7,
        time: '2026-12-10T08:00:00.000Z',
        value: 250,
      },
    ]);
    expect(plan.written).toEqual(['oct:d:a']);
    expect(plan.create).toEqual([]);
  });

  it('logs other apps’ water once, keyed by the sample', () => {
    const plan = planWater(
      [sample('hk:1', 299.6), sample('hk:2', 5000), sample('hk:3')],
      [entry({ clientId: 'hk:3', healthId: 'hk:3', rev: 9 })],
      FROM,
      false,
    );
    expect(plan.create).toEqual([
      {
        healthId: 'hk:1',
        ml: 300,
        takenAt: '2026-12-10T09:00:00.000Z',
        date: new Date('2026-12-10T09:00:00.000Z').toLocaleDateString('sv'),
      },
    ]);
    // Water from Health never goes back.
    expect(plan.write).toEqual([]);
    expect(plan.seen).toEqual(['hk:1', 'hk:3']);
  });

  it('does not bring back what the user deleted', () => {
    const plan = planWater(
      [sample('hk:1')],
      [],
      FROM,
      false,
      new Set(['hk:1']),
    );
    expect(plan.create).toEqual([]);
    expect(plan.seen).toEqual(['hk:1']);
  });

  it('deletes unedited water gone from Health, keeps an edited one', () => {
    const plan = planWater(
      [sample('hk:9')],
      [
        entry({ clientId: 'hk:1', healthId: 'hk:1', healthEdited: false }),
        entry({ clientId: 'hk:2', healthId: 'hk:2', healthEdited: true }),
        entry({ clientId: 'hk:9', healthId: 'hk:9' }),
      ],
      FROM,
      false,
      new Set(['hk:1', 'hk:2', 'hk:9']),
    );
    expect(plan.del).toEqual([{ clientId: 'hk:1', healthId: 'hk:1' }]);
  });

  it('never deletes water from another device’s Health (OCT-1158)', () => {
    const plan = planWater(
      [sample('hc:9')],
      [
        // Another platform's id, and the same prefix but never seen by this device.
        entry({ clientId: 'hk:1', healthId: 'hk:1', healthEdited: false }),
        entry({ clientId: 'hc:2', healthId: 'hc:2', healthEdited: false }),
        entry({ clientId: 'hc:9', healthId: 'hc:9' }),
      ],
      FROM,
      true,
      new Set(['hc:9']),
    );
    expect(plan.del).toEqual([]);
    expect(plan.write).toEqual([]);
    expect(plan.erase).toEqual([]);
  });

  it('deletes nothing on an empty read (maybe refused)', () => {
    const plan = planWater(
      [],
      [entry({ clientId: 'hk:1', healthId: 'hk:1' })],
      FROM,
      false,
      new Set(['hk:1', 'hk:9']),
    );
    expect(plan.del).toEqual([]);
    expect(plan.seen).toEqual(['hk:1', 'hk:9']);
  });

  it('an empty read known to be allowed deletes the last unedited entry', () => {
    const plan = planWater(
      [],
      [
        entry({ clientId: 'hk:1', healthId: 'hk:1' }),
        entry({ clientId: 'hk:2', healthId: 'hk:2', healthEdited: true }),
      ],
      FROM,
      true,
      new Set(['hk:1']),
    );
    expect(plan.del).toEqual([{ clientId: 'hk:1', healthId: 'hk:1' }]);
    expect(plan.seen).toEqual([]);
  });

  it('erases own copies of deleted or changed entries, not old or unsent ones', () => {
    const plan = planWater(
      [],
      [
        entry({ clientId: 'kept' }),
        entry({ clientId: 'coffee', drinkKey: 'coffee' }),
        entry({ clientId: 'old', date: '2026-11-01' }),
        entry({ clientId: 'unsent', rev: undefined }),
      ],
      FROM,
      false,
      new Set(),
      ['oct:d:kept', 'oct:d:gone', 'oct:d:coffee', 'oct:d:old', 'oct:d:unsent'],
    );
    expect(plan.erase).toEqual(['oct:d:gone', 'oct:d:coffee']);
    expect(plan.write.map((w) => w.id)).toEqual(['oct:d:kept']);
    expect(plan.written).toEqual(['oct:d:kept', 'oct:d:unsent']);
  });

  it('leaves an entry dated the first day but taken before the read began', () => {
    // Taken an hour before local midnight of FROM, dated FROM in the zone it was logged in.
    const early = new Date(
      new Date(`${FROM}T00:00`).getTime() - 3_600_000,
    ).toISOString();
    const plan = planWater(
      [sample('hk:9')],
      [
        entry({
          clientId: 'hk:1',
          healthId: 'hk:1',
          date: FROM,
          takenAt: early,
        }),
        entry({ clientId: 'hk:2', healthId: 'hk:2' }),
        entry({ clientId: 'own', date: FROM, takenAt: early }),
      ],
      FROM,
      true,
      new Set(['hk:1', 'hk:2']),
      ['oct:d:own'],
    );
    expect(plan.del).toEqual([{ clientId: 'hk:2', healthId: 'hk:2' }]);
    // Own water out of the read is not written again, nor erased.
    expect(plan.write).toEqual([]);
    expect(plan.erase).toEqual([]);
    expect(plan.written).toEqual([]);
  });
});
