import { afterEach, expect, it, vi } from 'vitest';
import type { HealthPlugin } from '@oct/health';
import type { Db } from '../data/db';
import {
  readHealthWeighings,
  startHealthSync,
  syncHealthNow,
  syncHealthWeighings,
} from './health';

const outbox = vi.hoisted(() => ({
  putWeighing: vi.fn(async () => {}),
  deleteWeighing: vi.fn(async () => {}),
}));
const plugin = vi.hoisted(() => ({
  requestAuthorization: vi.fn(async () => ({})),
  readSamples: vi.fn<HealthPlugin['readSamples']>(async () => ({
    samples: [],
  })),
  writeSamples: vi.fn(async () => {}),
  deleteSamples: vi.fn(async () => {}),
  listMeals: vi.fn(async () => ({ meals: [] })),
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
vi.mock('@capacitor/app', () => ({
  App: { addListener: async () => ({ remove: async () => {} }) },
}));

const db = {
  get: async (store: string, key: string) =>
    store === 'kv' && key === 'fullSyncAt' ? '2026-12-14' : undefined,
  getAll: async () => [],
  getAllFromIndex: async () => [],
} as unknown as Db;
const p = plugin as unknown as HealthPlugin;
const now = new Date(2026, 11, 14, 12);
const days = (call: number) => {
  const { from, to } = plugin.readSamples.mock.calls[call]![0];
  return Math.round(
    (new Date(to).getTime() - new Date(from).getTime()) / 86_400_000,
  );
};
let stop: (() => void) | undefined;
afterEach(() => {
  stop?.();
  stop = undefined;
  localStorage.clear();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it('the first pass reads the past year and counts the import, the next ones 30 days', async () => {
  localStorage.setItem('oct.healthWeighings.736', '1');
  plugin.readSamples.mockImplementation(async ({ type }) => ({
    samples:
      type === 'weight'
        ? [
            {
              id: 'hk:1',
              time: new Date(2026, 5, 1, 8).toISOString(),
              value: 72,
            },
            {
              id: 'hk:2',
              time: new Date(2026, 11, 13, 8).toISOString(),
              value: 71,
            },
          ]
        : [
            {
              id: 'hk:f',
              time: new Date(2026, 11, 13, 8).toISOString(),
              value: 22,
            },
          ],
  }));
  await syncHealthWeighings(db, p, 736, now);
  expect(days(0)).toBe(365);
  expect(outbox.putWeighing).toHaveBeenCalledWith(
    db,
    '2026-12-13',
    71,
    22,
    'hk:2',
  );
  expect(outbox.putWeighing).toHaveBeenCalledWith(
    db,
    '2026-06-01',
    72,
    null,
    'hk:1',
  );
  expect(
    JSON.parse(localStorage.getItem('oct.healthWeighingsImport.736')!),
  ).toEqual({ n: 2, m: 1 });
  // Ours of the last 30 days: none typed, so all erased.
  expect(plugin.deleteSamples).toHaveBeenCalledWith({
    type: 'weight',
    ids: expect.arrayContaining(['oct:w:2026-11-15', 'oct:w:2026-12-14']),
  });

  vi.clearAllMocks();
  await syncHealthWeighings(db, p, 736, now);
  expect(days(0)).toBe(30);
  // Both samples seen: nothing goes again into days without a weighing.
  expect(outbox.putWeighing).not.toHaveBeenCalled();
  plugin.readSamples.mockReset();
  plugin.readSamples.mockResolvedValue({ samples: [] });
});

it('a failed read leaves the import undone: the year is read again next time', async () => {
  localStorage.setItem('oct.healthWeighings.736', '1');
  plugin.readSamples.mockRejectedValueOnce(new Error('denied'));
  await expect(syncHealthWeighings(db, p, 736, now)).rejects.toThrow();
  expect(localStorage.getItem('oct.healthWeighingsImport.736')).toBeNull();
  await syncHealthWeighings(db, p, 736, now);
  expect(days(2)).toBe(365);
  expect(localStorage.getItem('oct.healthWeighingsImport.736')).not.toBeNull();
});

it('writing refused: the import still counts', async () => {
  localStorage.setItem('oct.healthWeighings.736', '1');
  plugin.deleteSamples.mockRejectedValue(new Error('refused'));
  await syncHealthWeighings(db, p, 736, now);
  expect(localStorage.getItem('oct.healthWeighingsImport.736')).toBe(
    '{"n":0,"m":0}',
  );
  plugin.deleteSamples.mockReset();
});

it('an empty first transfer: the first pass that brings a weighing replaces it, an empty one does not', async () => {
  localStorage.setItem('oct.healthWeighings.736', '1');
  localStorage.setItem('oct.healthWeighingsImport.736', '{"n":0,"m":0}');
  await syncHealthWeighings(db, p, 736, now);
  expect(localStorage.getItem('oct.healthWeighingsImport.736')).toBe(
    '{"n":0,"m":0}',
  );
  plugin.readSamples.mockImplementation(async ({ type }) => ({
    samples:
      type === 'weight'
        ? [
            {
              id: 'hk:1',
              time: new Date(2026, 11, 13, 8).toISOString(),
              value: 71,
            },
          ]
        : [],
  }));
  await syncHealthWeighings(db, p, 736, now);
  expect(localStorage.getItem('oct.healthWeighingsImport.736')).toBe(
    '{"n":1,"m":0}',
  );
  // Set once: later passes leave a non-empty result alone.
  plugin.readSamples.mockImplementation(async ({ type }) => ({
    samples:
      type === 'weight'
        ? [
            {
              id: 'hk:2',
              time: new Date(2026, 11, 14, 8).toISOString(),
              value: 70,
            },
          ]
        : [],
  }));
  await syncHealthWeighings(db, p, 736, now);
  expect(localStorage.getItem('oct.healthWeighingsImport.736')).toBe(
    '{"n":1,"m":0}',
  );
  plugin.readSamples.mockReset();
  plugin.readSamples.mockResolvedValue({ samples: [] });
});

it('a failing «Weigh-ins» does not stop meals, and failing meals do not stop weigh-ins', async () => {
  vi.stubEnv('MODE', 'native');
  localStorage.setItem('oct.healthMeals.736', '1');
  localStorage.setItem('oct.healthWeighings.736', '1');
  plugin.readSamples.mockRejectedValueOnce(new Error('denied'));
  stop = startHealthSync(db, 736);
  await vi.waitFor(() => expect(plugin.listMeals).toHaveBeenCalledTimes(1));
  stop();

  vi.clearAllMocks();
  plugin.listMeals.mockRejectedValueOnce(new Error('denied'));
  stop = startHealthSync(db, 736);
  await vi.waitFor(() => expect(plugin.readSamples).toHaveBeenCalled());
  await vi.waitFor(() =>
    expect(
      localStorage.getItem('oct.healthWeighingsImport.736'),
    ).not.toBeNull(),
  );
});

it('«Weigh-ins» off: nothing read', async () => {
  vi.stubEnv('MODE', 'native');
  localStorage.setItem('oct.healthMeals.736', '1');
  stop = startHealthSync(db, 736);
  await vi.waitFor(() => expect(plugin.listMeals).toHaveBeenCalled());
  expect(plugin.readSamples).not.toHaveBeenCalled();
});

it('access revoked, or the check failed: weigh-ins skipped, meals still go, the pass does not fail', async () => {
  vi.stubEnv('MODE', 'native');
  localStorage.setItem('oct.healthMeals.736', '1');
  localStorage.setItem('oct.healthWeighings.736', '1');
  for (const check of [
    () =>
      plugin.checkAuthorization.mockResolvedValueOnce({
        meals: true,
        weighings: false,
        weighingsRead: false,
        waterRead: true,
        bodyFatRead: true,
        water: false,
        height: false,
      }),
    () => plugin.checkAuthorization.mockRejectedValueOnce(new Error('gone')),
  ]) {
    vi.clearAllMocks();
    check();
    expect(await syncHealthNow(db, 736)).toBe(true);
    expect(plugin.listMeals).toHaveBeenCalledTimes(1);
    expect(plugin.readSamples).not.toHaveBeenCalled();
    expect(plugin.writeSamples).not.toHaveBeenCalled();
    expect(readHealthWeighings(736)).toBe(true);
  }
});

const fromHealth = {
  date: '2026-12-12',
  weightKg: 72,
  bodyFatPct: 22,
  healthId: 'hc:1',
};
const withRow = {
  ...db,
  getAll: async () => [fromHealth],
} as unknown as Db;
const android = () =>
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValueOnce('Android 14');
const access = (read: boolean) => ({
  meals: true,
  weighings: true,
  weighingsRead: read,
  waterRead: read,
  bodyFatRead: read,
  water: true,
  height: true,
});
const weighed = () =>
  plugin.readSamples.mockImplementation(async ({ type }) => ({
    samples:
      type === 'weight'
        ? [
            {
              id: 'hc:1',
              time: new Date(2026, 11, 12, 8).toISOString(),
              value: 72,
            },
          ]
        : [],
  }));

it('Android: an empty read while reading is allowed deletes the last weighing from Health', async () => {
  localStorage.setItem('oct.healthWeighings.736', '1');
  localStorage.setItem('oct.healthWeighingsImport.736', '{}');
  localStorage.setItem('oct.healthWeighingsSeen.736', '["hc:1"]');
  android();
  await syncHealthWeighings(withRow, p, 736, now);
  expect(outbox.deleteWeighing).toHaveBeenCalledWith(
    withRow,
    '2026-12-12',
    'hc:1',
  );
});

it('Android: reading body fat allowed, an empty body fat read clears it', async () => {
  localStorage.setItem('oct.healthWeighings.736', '1');
  localStorage.setItem('oct.healthWeighingsImport.736', '{}');
  localStorage.setItem('oct.healthWeighingsSeen.736', '["hc:1"]');
  android();
  weighed();
  await syncHealthWeighings(withRow, p, 736, now);
  expect(outbox.putWeighing).toHaveBeenCalledWith(
    withRow,
    '2026-12-12',
    72,
    null,
    'hc:1',
  );
  plugin.readSamples.mockReset();
  plugin.readSamples.mockResolvedValue({ samples: [] });
});

it('Android: reading revoked during the read, the empty read deletes and clears nothing', async () => {
  localStorage.setItem('oct.healthWeighings.736', '1');
  localStorage.setItem('oct.healthWeighingsImport.736', '{}');
  localStorage.setItem('oct.healthWeighingsSeen.736', '["hc:1"]');
  android();
  plugin.checkAuthorization
    .mockResolvedValueOnce(access(true))
    .mockResolvedValueOnce(access(false));
  await syncHealthWeighings(withRow, p, 736, now);
  expect(outbox.deleteWeighing).not.toHaveBeenCalled();
  plugin.checkAuthorization
    .mockResolvedValueOnce(access(true))
    .mockResolvedValueOnce(access(false));
  android();
  weighed();
  await syncHealthWeighings(withRow, p, 736, now);
  expect(outbox.putWeighing).not.toHaveBeenCalled();
  expect(outbox.deleteWeighing).not.toHaveBeenCalled();
  plugin.readSamples.mockReset();
  plugin.readSamples.mockResolvedValue({ samples: [] });
});

it('a failed read fails the pass, deletes nothing and keeps seen', async () => {
  localStorage.setItem('oct.healthWeighings.736', '1');
  localStorage.setItem('oct.healthWeighingsImport.736', '{}');
  localStorage.setItem('oct.healthWeighingsSeen.736', '["hc:1"]');
  plugin.readSamples.mockRejectedValueOnce(new Error('background read'));
  await expect(syncHealthWeighings(withRow, p, 736, now)).rejects.toThrow();
  expect(outbox.deleteWeighing).not.toHaveBeenCalled();
  expect(outbox.putWeighing).not.toHaveBeenCalled();
  expect(localStorage.getItem('oct.healthWeighingsSeen.736')).toBe('["hc:1"]');
});

it('iOS: an empty read deletes nothing and keeps the body fat', async () => {
  localStorage.setItem('oct.healthWeighings.736', '1');
  localStorage.setItem('oct.healthWeighingsImport.736', '{}');
  localStorage.setItem('oct.healthWeighingsSeen.736', '["hc:1"]');
  await syncHealthWeighings(withRow, p, 736, now);
  weighed();
  await syncHealthWeighings(withRow, p, 736, now);
  expect(outbox.deleteWeighing).not.toHaveBeenCalled();
  expect(outbox.putWeighing).not.toHaveBeenCalled();
  plugin.readSamples.mockReset();
  plugin.readSamples.mockResolvedValue({ samples: [] });
});
