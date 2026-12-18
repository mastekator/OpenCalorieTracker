import { afterEach, expect, it, vi } from 'vitest';
import type { HealthPlugin } from '@oct/health';
import type { DrinkEntry } from '@oct/shared';
import type { Db } from '../data/db';
import { setHealthWater, syncHealthNow, syncHealthWater } from './health';

const outbox = vi.hoisted(() => ({
  createDrinkEntry: vi.fn(async () => 'x'),
  deleteDrinkEntry: vi.fn(async () => {}),
  putWeighing: vi.fn(async () => {}),
  deleteWeighing: vi.fn(async () => {}),
}));
const plugin = vi.hoisted(() => ({
  readSamples: vi.fn<HealthPlugin['readSamples']>(async () => ({
    samples: [],
  })),
  writeSamples: vi.fn<HealthPlugin['writeSamples']>(async () => {}),
  deleteSamples: vi.fn<HealthPlugin['deleteSamples']>(async () => {}),
}));
vi.mock('../data/outbox', () => outbox);
vi.mock('@oct/health', () => ({ Health: plugin }));

const own: DrinkEntry = {
  clientId: 'own',
  date: '2026-12-14',
  takenAt: new Date(2026, 11, 14, 9).toISOString(),
  drinkKey: 'water',
  illustration: 'drinks-water',
  ml: 250,
  kcal: 0,
  proteinG: 0,
  fatG: 0,
  carbsG: 0,
  countsWater: true,
  rev: 3,
  deleted: false,
};
let waterEnabled = true;
const db = {
  get: async (store: string, key: string) =>
    store !== 'kv'
      ? undefined
      : key === 'fullSyncAt'
        ? '2026-12-14'
        : key === 'settings'
          ? { waterEnabled }
          : undefined,
  getAll: async () => [own],
} as unknown as Db;
const p = plugin as unknown as HealthPlugin;
const now = new Date(2026, 11, 14, 12);
const foreign = {
  id: 'hk:1',
  time: new Date(2026, 11, 14, 8).toISOString(),
  value: 300,
};

afterEach(() => {
  localStorage.clear();
  waterEnabled = true;
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it('logs water from Health and writes own water, even when writing is refused', async () => {
  setHealthWater(736, true);
  plugin.readSamples.mockResolvedValueOnce({ samples: [foreign] });
  plugin.writeSamples.mockRejectedValueOnce(new Error('denied'));
  await syncHealthWater(db, p, 736, now);
  expect(plugin.readSamples.mock.calls[0]![0].type).toBe('water');
  expect(outbox.createDrinkEntry).toHaveBeenCalledWith(
    db,
    {
      drinkKey: 'water',
      ml: 300,
      date: '2026-12-14',
      takenAt: foreign.time,
    },
    'hk:1',
  );
  expect(plugin.writeSamples).toHaveBeenCalledWith({
    type: 'water',
    items: [{ id: 'oct:d:own', version: 3, time: own.takenAt, value: 250 }],
  });
  expect(JSON.parse(localStorage.getItem('oct.healthWaterSeen.736')!)).toEqual([
    'hk:1',
  ]);
});

it('keeps an erase that failed for the next pass', async () => {
  setHealthWater(736, true);
  localStorage.setItem('oct.healthWaterWritten.736', '["oct:d:gone"]');
  plugin.deleteSamples.mockRejectedValueOnce(new Error('offline'));
  await syncHealthWater(db, p, 736, now);
  expect(plugin.deleteSamples).toHaveBeenCalledWith({
    type: 'water',
    ids: ['oct:d:gone'],
  });
  expect(
    JSON.parse(localStorage.getItem('oct.healthWaterWritten.736')!),
  ).toEqual(['oct:d:own', 'oct:d:gone']);
});

it('does nothing while the Water module is off', async () => {
  setHealthWater(736, true);
  waterEnabled = false;
  await syncHealthWater(db, p, 736, now);
  expect(plugin.readSamples).not.toHaveBeenCalled();
});

it('a pass reads no water while the switch is off; off forgets what was seen', async () => {
  vi.stubEnv('MODE', 'native');
  localStorage.setItem('oct.healthWaterSeen.736', '["hk:1"]');
  setHealthWater(736, true);
  setHealthWater(736, false);
  expect(localStorage.getItem('oct.healthWaterSeen.736')).toBeNull();
  await syncHealthNow(db, 736);
  expect(plugin.readSamples).not.toHaveBeenCalled();
});
