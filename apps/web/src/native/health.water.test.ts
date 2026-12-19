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
  checkAuthorization: vi.fn<HealthPlugin['checkAuthorization']>(async () => ({
    meals: true,
    weighings: true,
    weighingsRead: true,
    waterRead: true,
    bodyFatRead: true,
    water: true,
    height: true,
  })),
}));
vi.mock('../data/outbox', () => outbox);
vi.mock('@oct/health', () => ({ Health: plugin }));

const android = () =>
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValueOnce('Android 14');
const revoke = () =>
  plugin.checkAuthorization.mockResolvedValueOnce({
    meals: true,
    weighings: true,
    weighingsRead: true,
    waterRead: false,
    bodyFatRead: false,
    water: true,
    height: true,
  });
const fromHealth: DrinkEntry = {
  clientId: 'hc:1',
  healthId: 'hc:1',
  date: '2026-12-14',
  takenAt: new Date(2026, 11, 14, 8).toISOString(),
  drinkKey: 'water',
  illustration: 'drinks-water',
  ml: 300,
  kcal: 0,
  proteinG: 0,
  fatG: 0,
  carbsG: 0,
  countsWater: true,
  rev: 4,
  deleted: false,
};
let entries: () => DrinkEntry[] = () => [own];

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
  getAll: async () => entries(),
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
  entries = () => [own];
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

it('Android: an empty read while reading is allowed deletes the last water from Health', async () => {
  setHealthWater(736, true);
  android();
  localStorage.setItem('oct.healthWaterSeen.736', '["hc:1"]');
  entries = () => [own, fromHealth];
  await syncHealthWater(db, p, 736, now);
  expect(outbox.deleteDrinkEntry).toHaveBeenCalledWith(db, 'hc:1', 'hc:1');
});

it('Android: reading revoked, nothing that came in is deleted or read', async () => {
  setHealthWater(736, true);
  android();
  revoke();
  entries = () => [own, fromHealth];
  await syncHealthWater(db, p, 736, now);
  expect(plugin.readSamples).not.toHaveBeenCalled();
  expect(outbox.deleteDrinkEntry).not.toHaveBeenCalled();
  expect(outbox.createDrinkEntry).not.toHaveBeenCalled();
});

it('Android: reading revoked during the read, the empty read deletes nothing', async () => {
  setHealthWater(736, true);
  android();
  plugin.readSamples.mockImplementationOnce(async () => {
    revoke();
    return { samples: [] };
  });
  entries = () => [own, fromHealth];
  await syncHealthWater(db, p, 736, now);
  expect(outbox.deleteDrinkEntry).not.toHaveBeenCalled();
});

it('Android: a failed read fails the pass, deletes nothing and keeps seen', async () => {
  setHealthWater(736, true);
  localStorage.setItem('oct.healthWaterSeen.736', '["hc:1"]');
  android();
  plugin.readSamples.mockRejectedValueOnce(new Error('background read'));
  entries = () => [own, fromHealth];
  await expect(syncHealthWater(db, p, 736, now)).rejects.toThrow();
  expect(outbox.deleteDrinkEntry).not.toHaveBeenCalled();
  expect(localStorage.getItem('oct.healthWaterSeen.736')).toBe('["hc:1"]');
});

it('iOS: an empty read deletes nothing', async () => {
  setHealthWater(736, true);
  entries = () => [own, fromHealth];
  await syncHealthWater(db, p, 736, now);
  expect(plugin.readSamples).toHaveBeenCalled();
  expect(outbox.deleteDrinkEntry).not.toHaveBeenCalled();
});
