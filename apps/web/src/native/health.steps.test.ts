import { afterEach, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { HealthPlugin } from '@oct/health';
import type { Db } from '../data/db';
import {
  readStepsToday,
  setHealthSteps,
  startHealthSync,
  syncHealthNow,
  useHealthSteps,
} from './health';

const readSteps = vi.hoisted(() =>
  vi.fn<HealthPlugin['readSteps']>(async () => ({
    days: [{ date: '2026-12-19', steps: 8420.4 }],
  })),
);
const readActiveEnergy = vi.hoisted(() => vi.fn(async () => ({ days: [] })));
vi.mock('@oct/health', () => ({ Health: { readSteps, readActiveEnergy } }));
vi.mock('@capacitor/app', () => ({
  App: { addListener: async () => ({ remove: async () => {} }) },
}));

const db = {} as Db;
const fetchSpy = vi.spyOn(globalThis, 'fetch');
let stop: (() => void) | undefined;
afterEach(() => {
  stop?.();
  stop = undefined;
  localStorage.clear();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it('reads from today’s midnight and keeps whole steps for that date on this phone', async () => {
  setHealthSteps(7, true);
  const now = new Date(2026, 11, 19, 15);
  await readStepsToday({ readSteps } as unknown as HealthPlugin, 7, now);
  expect(readSteps).toHaveBeenCalledWith({
    from: new Date(2026, 11, 19).toISOString(),
    to: now.toISOString(),
  });
  const { result } = renderHook(() => useHealthSteps(7, '2026-12-19'));
  expect(result.current).toBe(8420);
  // Yesterday's count is not today's.
  expect(renderHook(() => useHealthSteps(7, '2026-12-20')).result.current).toBe(
    undefined,
  );
});

it('no steps today: the last count goes', async () => {
  setHealthSteps(7, true);
  await readStepsToday({ readSteps } as unknown as HealthPlugin, 7);
  readSteps.mockResolvedValueOnce({ days: [] });
  await readStepsToday({ readSteps } as unknown as HealthPlugin, 7);
  expect(renderHook(() => useHealthSteps(7, '2026-12-19')).result.current).toBe(
    undefined,
  );
});

it('switch off: the line goes at once and the count is forgotten', async () => {
  setHealthSteps(7, true);
  await readStepsToday({ readSteps } as unknown as HealthPlugin, 7);
  const { result } = renderHook(() => useHealthSteps(7, '2026-12-19'));
  expect(result.current).toBe(8420);
  act(() => setHealthSteps(7, false));
  expect(result.current).toBe(undefined);
  act(() => setHealthSteps(7, true));
  expect(result.current).toBe(undefined);
});

it('a sync pass reads steps without one request to the server', async () => {
  vi.stubEnv('MODE', 'native');
  setHealthSteps(7, true);
  expect(await syncHealthNow(db, 7, false)).toBe(true);
  expect(readSteps).toHaveBeenCalledTimes(1);
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(renderHook(() => useHealthSteps(7, '2026-12-19')).result.current).toBe(
    8420,
  );
});

it('switch off: steps are never read', async () => {
  vi.stubEnv('MODE', 'native');
  stop = startHealthSync(db, 7);
  await syncHealthNow(db, 7);
  await new Promise((r) => setTimeout(r));
  expect(readSteps).not.toHaveBeenCalled();
});

it('in the web build nothing is read and nothing shows', async () => {
  setHealthSteps(7, true);
  expect(await syncHealthNow(db, 7)).toBe(false);
  expect(readSteps).not.toHaveBeenCalled();
  expect(renderHook(() => useHealthSteps(7, '2026-12-19')).result.current).toBe(
    undefined,
  );
});
