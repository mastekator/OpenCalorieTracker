import { afterEach, expect, it, vi } from 'vitest';
import type { Db } from '../data/db';
import {
  HEALTH_SYNC_MS,
  setHealthWeighings,
  startHealthSync,
  syncHealthNow,
} from './health';

const plugin = vi.hoisted(() => ({
  requestAuthorization: vi.fn(async () => ({})),
  listMeals: vi.fn(async () => ({ meals: [] })),
}));
vi.mock('@oct/health', () => ({ Health: plugin }));
vi.mock('@capacitor/app', () => ({
  App: { addListener: async () => ({ remove: async () => {} }) },
}));

const db = {
  get: async () => undefined,
  getAllFromIndex: async () => [],
} as unknown as Db;
const synced = () => localStorage.getItem('oct.healthSyncedAt.736');
let stop: (() => void) | undefined;
afterEach(() => {
  stop?.();
  stop = undefined;
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it('a call during a pass gets that pass: one sync, the time kept', async () => {
  vi.stubEnv('MODE', 'native');
  localStorage.setItem('oct.healthMeals.736', '1');
  const [a, b] = [syncHealthNow(db, 736), syncHealthNow(db, 736)];
  expect(a).toBe(b);
  expect(await a).toBe(true);
  expect(plugin.listMeals).toHaveBeenCalledTimes(1);
  expect(Number(synced())).toBeGreaterThan(0);
});

it('a failure keeps the switches and the last time', async () => {
  vi.stubEnv('MODE', 'native');
  localStorage.setItem('oct.healthMeals.736', '1');
  localStorage.setItem('oct.healthSyncedAt.736', '5');
  plugin.listMeals.mockRejectedValueOnce(new Error('denied'));
  expect(await syncHealthNow(db, 736)).toBe(false);
  expect(synced()).toBe('5');
  expect(localStorage.getItem('oct.healthMeals.736')).toBe('1');
});

it('nothing on: no pass', async () => {
  vi.stubEnv('MODE', 'native');
  expect(await syncHealthNow(db, 736)).toBe(true);
  expect(plugin.listMeals).not.toHaveBeenCalled();
  expect(synced()).toBeNull();
});

it('only burned calories on: a pass without them keeps no time', async () => {
  vi.stubEnv('MODE', 'native');
  localStorage.setItem('oct.healthEnergy.736', '1');
  expect(await syncHealthNow(db, 736, false)).toBe(true);
  expect(synced()).toBeNull();
});

it('every 15 minutes while open, not after stop', async () => {
  vi.stubEnv('MODE', 'native');
  vi.useFakeTimers();
  localStorage.setItem('oct.healthMeals.736', '1');
  stop = startHealthSync(db, 736);
  await vi.waitFor(() => expect(plugin.listMeals).toHaveBeenCalledTimes(1));
  await vi.advanceTimersByTimeAsync(HEALTH_SYNC_MS);
  expect(plugin.listMeals).toHaveBeenCalledTimes(2);
  stop();
  await vi.advanceTimersByTimeAsync(HEALTH_SYNC_MS);
  expect(plugin.listMeals).toHaveBeenCalledTimes(2);
});

it('iOS observes weighings while on; a new one runs a pass, not after stop', async () => {
  vi.stubEnv('MODE', 'native');
  let changed: (() => void) | undefined;
  const remove = vi.fn(async () => {});
  const observeWeighings = vi.fn<(options: { on: boolean }) => Promise<void>>(
    async () => {},
  );
  Object.assign(plugin, {
    observeWeighings,
    addListener: async (_: string, listener: () => void) => {
      changed = listener;
      return { remove };
    },
  });
  localStorage.setItem('oct.healthMeals.736', '1');
  stop = startHealthSync(db, 736);
  await vi.waitFor(() =>
    expect(observeWeighings).toHaveBeenLastCalledWith({ on: false }),
  );
  setHealthWeighings(736, true);
  await vi.waitFor(() =>
    expect(observeWeighings).toHaveBeenLastCalledWith({ on: true }),
  );
  setHealthWeighings(736, false);
  await vi.waitFor(() =>
    expect(observeWeighings).toHaveBeenLastCalledWith({ on: false }),
  );
  await vi.waitFor(() => expect(changed).toBeDefined());
  await syncHealthNow(db, 736);
  const before = plugin.listMeals.mock.calls.length;
  changed!();
  await vi.waitFor(() =>
    expect(plugin.listMeals.mock.calls.length).toBe(before + 1),
  );
  stop();
  stop = undefined;
  expect(remove).toHaveBeenCalled();
});
