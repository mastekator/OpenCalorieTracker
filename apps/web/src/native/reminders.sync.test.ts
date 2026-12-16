import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Meal } from '@oct/shared';
import { emitChange } from '../data/changes';
import { openUserDb, type Db } from '../data/db';
import { clearLocal } from '../data/user';
import {
  cancelReminders,
  DEFAULT_REMINDERS,
  saveReminders,
  startReminderSync,
} from './reminders';

const plugin = vi.hoisted(() => ({
  getPending: vi.fn(),
  cancel: vi.fn(async () => {}),
  schedule: vi.fn(async () => {}),
  checkPermissions: vi.fn(async () => ({ display: 'granted' })),
}));
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: plugin,
}));
vi.mock('@capacitor/app', () => ({
  App: { addListener: async () => ({ remove: async () => {} }) },
}));

// Today 10:00: lunch (13:00) and dinner (19:30) are still ahead.
const now = new Date(2026, 11, 9, 10, 0);
const scheduled = () =>
  (
    plugin.schedule.mock.calls.at(-1) as unknown as [
      {
        notifications: {
          id: number;
          title: string;
          schedule: { at: Date };
          isExactNotification: boolean;
        }[];
      },
    ]
  )[0].notifications;
const todayLunch = () =>
  scheduled().filter(
    (n) => n.title === 'lunch' && n.schedule.at.getDate() === now.getDate(),
  );

let db: Db;
beforeEach(async () => {
  vi.stubEnv('MODE', 'native');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
  plugin.getPending.mockResolvedValue({
    notifications: [{ id: 73_810 }, { id: 5 }],
  });
  db = await openUserDb(738);
  await saveReminders(738, { ...DEFAULT_REMINDERS, on: true });
});
afterEach(async () => {
  await db.clear('meals');
  db.close();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it('cancels only our pending ids, drops today’s lunch once it is logged', async () => {
  const stop = startReminderSync(db, 738, (meal) => meal);
  await vi.waitFor(() => expect(plugin.schedule).toHaveBeenCalled());
  expect(plugin.cancel).toHaveBeenCalledWith({
    notifications: [{ id: 73_810 }],
  });
  expect(todayLunch()).toHaveLength(1);
  // An exact alarm would open Android's «Alarms & reminders» screen.
  expect(scheduled().every((n) => n.isExactNotification === false)).toBe(true);

  await db.put('meals', {
    clientId: 'a',
    localDate: now.toLocaleDateString('sv'),
    mealType: 'lunch',
  } as unknown as Meal);
  plugin.schedule.mockClear();
  emitChange();
  await vi.waitFor(() => expect(plugin.schedule).toHaveBeenCalled());
  expect(todayLunch()).toHaveLength(0);
  stop();
});

it('permission revoked: nothing scheduled, the switch stays on', async () => {
  plugin.checkPermissions.mockResolvedValueOnce({ display: 'denied' });
  const stop = startReminderSync(db, 738, (meal) => meal);
  await vi.waitFor(() => expect(plugin.cancel).toHaveBeenCalled());
  await new Promise((r) => setTimeout(r, 10));
  expect(plugin.schedule).not.toHaveBeenCalled();
  stop();
});

it('sign-out cancels only our pending ids', async () => {
  await clearLocal(739);
  expect(plugin.cancel).toHaveBeenCalledWith({
    notifications: [{ id: 73_810 }],
  });
  expect(plugin.schedule).not.toHaveBeenCalled();
});

it('a pass stopped mid-way schedules nothing; the next sign-in schedules again', async () => {
  let release!: () => void;
  plugin.checkPermissions.mockImplementationOnce(
    () => new Promise((r) => (release = () => r({ display: 'granted' }))),
  );
  const stop = startReminderSync(db, 738, (meal) => meal);
  await vi.waitFor(() => expect(release).toBeDefined());
  stop();
  await cancelReminders();
  release();
  await new Promise((r) => setTimeout(r, 10));
  expect(plugin.schedule).not.toHaveBeenCalled();

  const again = startReminderSync(db, 738, (meal) => meal);
  await vi.waitFor(() => expect(plugin.schedule).toHaveBeenCalled());
  expect(todayLunch()).toHaveLength(1);
  again();
});
