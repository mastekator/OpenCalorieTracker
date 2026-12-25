import { afterEach, expect, it, vi } from 'vitest';
import type { HealthPlugin } from '@oct/health';
import type { Db } from '../data/db';
import { sendEnergy, setHealthEnergy, startHealthSync } from './health';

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
const plugin = { readActiveEnergy } as unknown as HealthPlugin;
const SENT = 'oct.healthEnergySent.736';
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
  await sendEnergy(db, plugin, 736, now);
  expect(readActiveEnergy).toHaveBeenCalledWith({
    from: new Date(2026, 10, 15).toISOString(),
    to: now.toISOString(),
  });
  expect(putEnergy).toHaveBeenCalledWith(db, {
    days: [
      { date: '2026-11-17', activeKcal: 251, final: true },
      { date: '2026-12-14', activeKcal: 10000, final: false },
    ],
  });
});

/** Local midnight the read starts from when the last send was on `sent`, now being 14 December. */
async function readFrom(sent?: string, now = new Date(2026, 11, 14, 12)) {
  if (sent) localStorage.setItem(SENT, sent);
  await sendEnergy(db, plugin, 736, now);
  return new Date(readActiveEnergy.mock.lastCall![0].from).toLocaleString('sv');
}

it.each([
  ['no send yet: 30 days', undefined, '2026-11-15 00:00:00'],
  ['5 days missed: from the last send', '2026-12-09', '2026-12-09 00:00:00'],
  ['60 days missed: 30', '2026-10-15', '2026-11-15 00:00:00'],
  ['sent yesterday', '2026-12-13', '2026-12-13 00:00:00'],
  ['sent today: yesterday too', '2026-12-14', '2026-12-13 00:00:00'],
  ['a date ahead (travel west)', '2026-12-15', '2026-12-13 00:00:00'],
])('%s', async (_, sent, from) => {
  expect(await readFrom(sent)).toBe(from);
});

it.each(['America/Los_Angeles', 'Europe/Berlin'])(
  'the last send is a local date, days are calendar days: %s',
  async (zone) => {
    vi.stubEnv('TZ', zone);
    expect(await readFrom('2026-12-09')).toBe('2026-12-09 00:00:00');
    // The clocks change inside the 30 days.
    localStorage.clear();
    expect(await readFrom(undefined, new Date(2026, 10, 10, 12))).toBe(
      '2026-10-12 00:00:00',
    );
  },
);

it('keeps the day the read began, also when it ends past midnight', async () => {
  localStorage.setItem('oct.healthEnergy.736', '1');
  readActiveEnergy.mockResolvedValueOnce({
    days: [
      { date: '2026-12-13', kcal: 300 },
      { date: '2026-12-14', kcal: 400 },
    ],
  });
  await sendEnergy(db, plugin, 736, new Date(2026, 11, 14, 23, 59, 59));
  expect(putEnergy).toHaveBeenCalledWith(db, {
    days: [
      { date: '2026-12-13', activeKcal: 300, final: true },
      { date: '2026-12-14', activeKcal: 400, final: false },
    ],
  });
  expect(localStorage.getItem(SENT)).toBe('2026-12-14');
});

it('a failed read, a failed send and an empty read keep the date', async () => {
  localStorage.setItem('oct.healthEnergy.736', '1');
  localStorage.setItem(SENT, '2026-12-09');
  const send = () => sendEnergy(db, plugin, 736, new Date(2026, 11, 14, 12));
  readActiveEnergy.mockRejectedValueOnce(new Error('locked'));
  await expect(send()).rejects.toThrow('locked');
  readActiveEnergy.mockResolvedValueOnce({ days: [] });
  await send();
  readActiveEnergy.mockResolvedValueOnce({
    days: [{ date: '2026-12-14', kcal: 0 }],
  });
  await send();
  expect(putEnergy).not.toHaveBeenCalled();
  putEnergy.mockRejectedValueOnce(new Error('offline'));
  await expect(send()).rejects.toThrow('offline');
  expect(localStorage.getItem(SENT)).toBe('2026-12-09');
  await send();
  expect(localStorage.getItem(SENT)).toBe('2026-12-14');
});

it('off and on again: 30 days with their marks; off during a send forgets the date too', async () => {
  const now = new Date(2026, 11, 14, 12);
  setHealthEnergy(736, true);
  await sendEnergy(db, plugin, 736, now);
  expect(localStorage.getItem(SENT)).toBe('2026-12-14');
  putEnergy.mockImplementationOnce(async () => {
    setHealthEnergy(736, false);
    return undefined;
  });
  await sendEnergy(db, plugin, 736, now);
  expect(localStorage.getItem(SENT)).toBeNull();

  setHealthEnergy(736, true);
  const days = Array.from({ length: 30 }, (_, i) => ({
    date: new Date(2026, 10, 15 + i, 12).toLocaleDateString('sv'),
    kcal: 300,
  }));
  readActiveEnergy.mockResolvedValueOnce({ days });
  await sendEnergy(db, plugin, 736, now);
  expect(putEnergy).toHaveBeenLastCalledWith(db, {
    days: days.map(({ date }, i) => ({
      date,
      activeKcal: 300,
      final: i < 29,
    })),
  });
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

it('switch on, sent today: today and yesterday at start and again on return, the same dates each time', async () => {
  vi.stubEnv('MODE', 'native');
  localStorage.setItem('oct.healthEnergy.736', '1');
  localStorage.setItem(SENT, new Date().toLocaleDateString('sv'));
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
