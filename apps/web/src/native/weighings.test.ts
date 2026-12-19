import { expect, it } from 'vitest';
import type { HealthWeighing } from '@oct/shared';
import { planWeighings } from './weighings';

// Local times: the phone's day decides the weighing's date.
const at = (day: number, hour: number) =>
  new Date(2026, 11, day, hour).toISOString();
const sample = (id: string, day: number, hour: number, value: number) => ({
  id,
  time: at(day, hour),
  value,
});
const WINDOW = {
  readFrom: '2026-12-10',
  writeFrom: '2026-12-13',
  today: '2026-12-14',
};
const plan = (
  weight: ReturnType<typeof sample>[],
  bodyFat: ReturnType<typeof sample>[],
  local: HealthWeighing[] = [],
  seen?: Set<string>,
  known?: { weight: boolean; bodyFat: boolean },
) => planWeighings({ weight, bodyFat }, local, WINDOW, seen, known);

it('the day’s last weight and last body fat, rounded to 0.1', () => {
  const p = plan(
    [sample('hk:1', 12, 7, 72.04), sample('hk:2', 12, 21, 71.66)],
    [sample('hk:f1', 12, 7, 23.44), sample('hk:f2', 12, 20, 22.96)],
  );
  expect(p.put).toEqual([
    { date: '2026-12-12', weightKg: 71.7, bodyFatPct: 23, healthId: 'hk:2' },
  ]);
  expect(p.seen).toEqual(['hk:2']);
});

it('body fat without a weight that day is not taken', () => {
  const p = plan([sample('hk:1', 12, 7, 72)], [sample('hk:f', 11, 7, 23)]);
  expect(p.put).toEqual([
    { date: '2026-12-12', weightKg: 72, bodyFatPct: null, healthId: 'hk:1' },
  ]);
});

it('values outside the manual entry’s range pass by quietly', () => {
  const p = plan(
    [
      sample('hk:1', 11, 7, 72),
      sample('hk:2', 11, 9, 1000),
      sample('hk:3', 12, 7, 5),
    ],
    [sample('hk:f', 11, 7, 80)],
  );
  expect(p.put).toEqual([
    { date: '2026-12-11', weightKg: 72, bodyFatPct: null, healthId: 'hk:1' },
  ]);
});

it('a typed or edited weighing wins; one from Health follows a new sample or value', () => {
  const p = plan(
    [
      sample('hk:a', 10, 7, 70),
      sample('hk:b', 11, 7, 71),
      sample('hk:c2', 12, 7, 72),
      sample('hk:d', 13, 7, 73.5),
      sample('hk:e', 14, 7, 74),
    ],
    [],
    [
      { date: '2026-12-10', weightKg: 69, healthId: null },
      {
        date: '2026-12-11',
        weightKg: 70.5,
        healthId: 'hk:b',
        healthEdited: true,
      },
      {
        date: '2026-12-12',
        weightKg: 72,
        healthId: 'hk:c1',
        healthEdited: false,
      },
      {
        date: '2026-12-13',
        weightKg: 73,
        healthId: 'hk:d',
        healthEdited: false,
      },
      { date: '2026-12-14', weightKg: 74, healthId: 'hk:e', bodyFatPct: null },
    ],
    new Set(['hk:a', 'hk:b', 'hk:c1', 'hk:d', 'hk:e']),
  );
  expect(p.put.map((w) => [w.date, w.healthId, w.weightKg])).toEqual([
    ['2026-12-12', 'hk:c2', 72],
    ['2026-12-13', 'hk:d', 73.5],
  ]);
  expect(p.del).toEqual([]);
});

it('a deleted weighing does not come back: its sample was seen', () => {
  const s = [sample('hk:a', 12, 7, 72), sample('hk:b', 13, 7, 73)];
  expect(plan(s, [], [], new Set(['hk:a'])).put.map((w) => w.healthId)).toEqual(
    ['hk:b'],
  );
});

it('deleted in Health: the unedited weighing from it goes, a typed or edited one stays', () => {
  const p = plan(
    [sample('hk:z', 14, 7, 74)],
    [],
    [
      { date: '2026-12-11', weightKg: 71, healthId: 'hk:b' },
      {
        date: '2026-12-12',
        weightKg: 72,
        healthId: 'hk:c',
        healthEdited: true,
      },
      { date: '2026-12-13', weightKg: 73, healthId: null },
      // Before the read window: not ours to judge.
      { date: '2026-12-01', weightKg: 70, healthId: 'hk:old' },
    ],
    new Set(['hk:b', 'hk:c', 'hk:old', 'hk:z']),
  );
  expect(p.del).toEqual([{ date: '2026-12-11', healthId: 'hk:b' }]);
});

it('another device’s weighing is neither deleted nor replaced (OCT-1158)', () => {
  const p = plan(
    [sample('hc:9', 12, 7, 72), sample('hc:8', 14, 7, 74)],
    [],
    [
      // Another platform's id on a day this device has its own sample.
      { date: '2026-12-12', weightKg: 80, healthId: 'hk:1' },
      // Same prefix, never seen here, on a day without a sample.
      { date: '2026-12-13', weightKg: 73, healthId: 'hc:2' },
    ],
    new Set(['hc:9', 'hc:8']),
  );
  expect(p.put).toEqual([]);
  expect(p.del).toEqual([]);
});

it('its own weighing follows a new sample id on the same day', () => {
  const p = plan(
    [sample('hc:new', 12, 7, 72)],
    [],
    [{ date: '2026-12-12', weightKg: 72, healthId: 'hc:old' }],
    new Set(['hc:old']),
  );
  expect(p.put.map((w) => [w.date, w.healthId])).toEqual([
    ['2026-12-12', 'hc:new'],
  ]);
});

it('an empty read keeps what was seen', () => {
  expect(plan([], [], [], new Set(['hk:b'])).seen).toEqual(['hk:b']);
});

it('nothing read at all (iOS hides a refusal): nothing deleted', () => {
  const p = plan(
    [],
    [],
    [{ date: '2026-12-11', weightKg: 71, healthId: 'hk:b' }],
  );
  expect(p.del).toEqual([]);
});

it('Android, reading weight allowed: an empty read deletes the last weighing from Health', () => {
  const p = plan(
    [],
    [],
    [{ date: '2026-12-11', weightKg: 71, healthId: 'hc:b' }],
    new Set(['hc:b']),
    { weight: true, bodyFat: false },
  );
  expect(p.del).toEqual([{ date: '2026-12-11', healthId: 'hc:b' }]);
  expect(p.seen).toEqual([]);
});

it('an empty body fat read keeps the stored body fat unless reading it is known to be allowed', () => {
  const local = [
    { date: '2026-12-12', weightKg: 72, bodyFatPct: 22, healthId: 'hk:1' },
    // A new sample that day: the weight follows it, the body fat stays.
    { date: '2026-12-13', weightKg: 73, bodyFatPct: 23, healthId: 'hk:old' },
    // Typed in OCT: its body fat still goes to Health.
    {
      date: '2026-12-14',
      weightKg: 74,
      bodyFatPct: 24,
      healthId: null,
      rev: 2,
    },
  ];
  const weight = [sample('hk:1', 12, 7, 72), sample('hk:2', 13, 7, 73.5)];
  const seen = new Set(['hk:1', 'hk:old']);
  const kept = plan(weight, [], local, seen);
  expect(kept.put).toEqual([
    { date: '2026-12-13', weightKg: 73.5, bodyFatPct: 23, healthId: 'hk:2' },
  ]);
  expect(kept.write.bodyFat.map((s) => [s.id, s.value])).toEqual([
    ['oct:w:2026-12-14:fat', 24],
  ]);
  expect(kept.erase.bodyFat).not.toContain('oct:w:2026-12-14:fat');
  const cleared = plan(weight, [], local, seen, {
    weight: true,
    bodyFat: true,
  });
  expect(cleared.put).toEqual([
    { date: '2026-12-12', weightKg: 72, bodyFatPct: null, healthId: 'hk:1' },
    { date: '2026-12-13', weightKg: 73.5, bodyFatPct: null, healthId: 'hk:2' },
  ]);
});

it('writes the weighings typed in OCT, erases the rest of the window', () => {
  const updatedAt = at(14, 8);
  const p = plan(
    [],
    [],
    [
      { date: '2026-12-10', weightKg: 70, healthId: null, rev: 3 },
      {
        date: '2026-12-13',
        weightKg: 73,
        bodyFatPct: 21.5,
        healthId: null,
        rev: 7,
        updatedAt,
      },
      { date: '2026-12-14', weightKg: 74, healthId: null, rev: 9, updatedAt },
    ],
  );
  expect(p.write.weight).toEqual([
    { id: 'oct:w:2026-12-13', version: 7, time: at(13, 12), value: 73 },
    { id: 'oct:w:2026-12-14', version: 9, time: updatedAt, value: 74 },
  ]);
  expect(p.write.bodyFat).toEqual([
    { id: 'oct:w:2026-12-13:fat', version: 7, time: at(13, 12), value: 21.5 },
  ]);
  expect(p.erase).toEqual({ weight: [], bodyFat: ['oct:w:2026-12-14:fat'] });
});

it('erases ours when the day was deleted, came from Health or was edited from Health (AC-1.14)', () => {
  const p = plan(
    [sample('hk:e', 14, 7, 74)],
    [],
    [
      {
        date: '2026-12-13',
        weightKg: 73,
        healthId: 'hk:d',
        healthEdited: true,
        rev: 4,
      },
      { date: '2026-12-14', weightKg: 74, healthId: 'hk:e', rev: 5 },
    ],
  );
  expect(p.write).toEqual({ weight: [], bodyFat: [] });
  expect(p.erase).toEqual({
    weight: ['oct:w:2026-12-13', 'oct:w:2026-12-14'],
    bodyFat: ['oct:w:2026-12-13:fat', 'oct:w:2026-12-14:fat'],
  });
});

it('a typed weighing not yet on the server waits: neither written nor erased', () => {
  const p = plan(
    [],
    [],
    [{ date: '2026-12-14', weightKg: 74, healthId: null }],
  );
  expect(p.write.weight).toEqual([]);
  expect(p.erase.weight).toEqual(['oct:w:2026-12-13']);
});

it('typed over a deleted Health weighing goes to Health; deleted too, the old sample stays out (OCT-1161)', () => {
  const s = [sample('hk:a', 13, 7, 80)];
  const seen = new Set(['hk:a']);
  const typed = plan(
    s,
    [],
    [{ date: '2026-12-13', weightKg: 72, healthId: null, rev: 5 }],
    seen,
  );
  expect(typed.put).toEqual([]);
  expect(typed.write.weight.map((w) => w.id)).toContain('oct:w:2026-12-13');
  expect(typed.erase.weight).not.toContain('oct:w:2026-12-13');
  expect(plan(s, [], [], seen).put).toEqual([]);
});
