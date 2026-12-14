import { afterEach, expect, it, vi } from 'vitest';
import type { HealthPlugin } from '@oct/health';
import type { Db } from '../data/db';
import { sendEnergy, startHealthSync } from './health';

const putEnergy = vi.hoisted(() => vi.fn(async () => undefined));
const readActiveEnergy = vi.hoisted(() =>
  vi.fn<HealthPlugin['readActiveEnergy']>(async () => ({
    days: [{ date: '2026-12-14', kcal: 412.6 }],
  })),
);
const app = vi.hoisted(() => ({
  listener: undefined as undefined | ((s: { isActive: boolean }) => void),
}));
vi.mock('../api/energy', () => ({ putEnergy }));
vi.mock('@oct/health', () => ({ Health: { readActiveEnergy } }));
vi.mock('@capacitor/app', () => ({
  App: {
    addListener: async (_: string, l: (s: { isActive: boolean }) => void) => {
      app.listener = l;
      return { remove: async () => {} };
    },
  },
}));

const db = {} as Db;
let stop: (() => void) | undefined;
afterEach(() => {
  stop?.();
  stop = undefined;
  localStorage.clear();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it('sends whole kcal per day, leaves out empty days, reads from the first day’s midnight', async () => {
  readActiveEnergy.mockResolvedValueOnce({
    days: [
      { date: '2026-11-15', kcal: 0 },
      { date: '2026-11-16', kcal: 0.4 },
      { date: '2026-11-17', kcal: 250.5 },
      { date: '2026-12-14', kcal: 12000 },
    ],
  });
  const now = new Date(2026, 11, 14, 12);
  await sendEnergy(
    db,
    { readActiveEnergy } as unknown as HealthPlugin,
    30,
    now,
  );
  expect(readActiveEnergy).toHaveBeenCalledWith({
    from: new Date(2026, 10, 15).toISOString(),
    to: now.toISOString(),
  });
  expect(putEnergy).toHaveBeenCalledWith(db, {
    days: [
      { date: '2026-11-17', activeKcal: 251 },
      { date: '2026-12-14', activeKcal: 10000 },
    ],
  });
});

it('nothing read: nothing sent', async () => {
  readActiveEnergy.mockResolvedValueOnce({ days: [] });
  await sendEnergy(db, { readActiveEnergy } as unknown as HealthPlugin, 2);
  expect(putEnergy).not.toHaveBeenCalled();
});

it('switch off: nothing read or sent, at start or on return to the app', async () => {
  vi.stubEnv('MODE', 'native');
  stop = startHealthSync(db, 736);
  await vi.waitFor(() => expect(app.listener).toBeDefined());
  app.listener!({ isActive: true });
  await new Promise((r) => setTimeout(r));
  expect(readActiveEnergy).not.toHaveBeenCalled();
  expect(putEnergy).not.toHaveBeenCalled();
});

it('switch on: today and yesterday at start and again on return, the same dates each time', async () => {
  vi.stubEnv('MODE', 'native');
  localStorage.setItem('oct.healthEnergy.736', '1');
  stop = startHealthSync(db, 736);
  await vi.waitFor(() => expect(putEnergy).toHaveBeenCalledTimes(1));
  await vi.waitFor(() => expect(app.listener).toBeDefined());
  app.listener!({ isActive: true });
  await vi.waitFor(() => expect(putEnergy).toHaveBeenCalledTimes(2));
  const { from, to } = readActiveEnergy.mock.calls[0]![0];
  expect(new Date(to).getTime() - new Date(from).getTime()).toBeLessThan(
    2 * 86_400_000,
  );
  expect(putEnergy.mock.calls[1]).toEqual(putEnergy.mock.calls[0]);
});

it('a failed send is dropped quietly: the next start tries again', async () => {
  vi.stubEnv('MODE', 'native');
  localStorage.setItem('oct.healthEnergy.736', '1');
  putEnergy.mockRejectedValueOnce(new Error('offline'));
  stop = startHealthSync(db, 736);
  await vi.waitFor(() => expect(putEnergy).toHaveBeenCalledTimes(1));
});

it('web build: the switch on reads and sends nothing', async () => {
  localStorage.setItem('oct.healthEnergy.736', '1');
  stop = startHealthSync(db, 736);
  await new Promise((r) => setTimeout(r));
  expect(readActiveEnergy).not.toHaveBeenCalled();
  expect(putEnergy).not.toHaveBeenCalled();
});
