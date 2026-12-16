import { useCallback, useEffect, useState } from 'react';
import { mealTypeSchema, type MealType } from '@oct/shared';
import { onChange } from '../data/changes';
import type { Db } from '../data/db';

/**
 * Meal reminders (ADR-0048 §8, OCT-164 §4): local notifications the phone schedules itself, one per
 * meal and day for 7 days ahead; settings live on this phone only (@capacitor/preferences).
 */
export type MealReminder = {
  on: boolean;
  /** "HH:MM", local time. */
  time: string;
  /** Weekdays, 0 = Monday … 6 = Sunday. */
  days: number[];
};
export type Reminders = { on: boolean; meals: Record<MealType, MealReminder> };

const weekdays = [0, 1, 2, 3, 4];
const everyDay = [0, 1, 2, 3, 4, 5, 6];
export const DEFAULT_REMINDERS: Reminders = {
  on: false,
  meals: {
    breakfast: { on: true, time: '08:30', days: weekdays },
    lunch: { on: true, time: '13:00', days: everyDay },
    dinner: { on: true, time: '19:30', days: everyDay },
    snack: { on: false, time: '16:00', days: weekdays },
  },
};

export const REMINDER_DAYS = 7;
export const MAX_REMINDERS = 28;
/** Our notification ids: BASE + meal × 10 + day ahead; anything else pending is not ours. */
const BASE = 73_800;
const isOurs = (id: number) => id >= BASE && id < BASE + 40;

export type PlannedReminder = { id: number; at: Date; meal: MealType };

/**
 * The next 7 days of reminders from `now`: on weekdays chosen per meal, times already past skipped,
 * and none today for a meal already logged today (AC-6.3). At most 28.
 */
export function planReminders(
  settings: Reminders,
  now: Date,
  loggedToday: ReadonlySet<MealType>,
): PlannedReminder[] {
  if (!settings.on) return [];
  const plan: PlannedReminder[] = [];
  for (let day = 0; day < REMINDER_DAYS; day++) {
    mealTypeSchema.options.forEach((meal, m) => {
      const r = settings.meals[meal];
      if (!r.on || (day === 0 && loggedToday.has(meal))) return;
      const [h = 0, min = 0] = r.time.split(':').map(Number);
      const at = new Date(now);
      at.setDate(at.getDate() + day);
      at.setHours(h, min, 0, 0);
      if (at <= now || !r.days.includes((at.getDay() + 6) % 7)) return;
      plan.push({ id: BASE + m * 10 + day, at, meal });
    });
  }
  return plan.sort((a, b) => +a.at - +b.at).slice(0, MAX_REMINDERS);
}

// Not NATIVE from ./flag: Rollup drops a dead dynamic import only when the test is in place.
async function notifications() {
  if (import.meta.env.MODE !== 'native') return undefined;
  return {
    plugin: (await import('@capacitor/local-notifications')).LocalNotifications,
  };
}

const key = (userId: number) => `oct.reminders.${userId}`;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export async function readReminders(userId: number): Promise<Reminders> {
  const { Preferences } = await import('@capacitor/preferences');
  const { value } = await Preferences.get({ key: key(userId) });
  if (!value) return DEFAULT_REMINDERS;
  try {
    const saved = JSON.parse(value) as Partial<Reminders>;
    return {
      on: saved.on === true,
      meals: { ...DEFAULT_REMINDERS.meals, ...saved.meals },
    };
  } catch {
    return DEFAULT_REMINDERS;
  }
}

export async function saveReminders(userId: number, value: Reminders) {
  const { Preferences } = await import('@capacitor/preferences');
  await Preferences.set({ key: key(userId), value: JSON.stringify(value) });
  listeners.forEach((l) => l());
}

/** The saved settings, null while reading them. */
export function useReminders(userId?: number) {
  const [value, setValue] = useState<Reminders | null>(null);
  useEffect(() => {
    if (userId === undefined) return;
    let live = true;
    const load = () =>
      void readReminders(userId).then((r) => live && setValue(r));
    load();
    const off = subscribe(load);
    return () => {
      live = false;
      off();
    };
  }, [userId]);
  const save = useCallback(
    (next: Reminders) => {
      setValue(next);
      if (userId !== undefined) void saveReminders(userId, next);
    },
    [userId],
  );
  return [value, save] as const;
}

/** True once notifications are allowed; asks the system only when `ask` (switching reminders on). */
export async function notificationsAllowed(ask: boolean) {
  const plugin = (await notifications())?.plugin;
  if (!plugin) return false;
  const { display } = ask
    ? await plugin.requestPermissions()
    : await plugin.checkPermissions();
  return display === 'granted';
}

/** Opens the camera (`/?capture`) on a tap of one of our notifications. */
export function listenReminderTaps(open: () => void) {
  let stopped = false;
  let remove: (() => Promise<void>) | undefined;
  void notifications().then(async (n) => {
    if (!n) return;
    const listener = await n.plugin.addListener(
      'localNotificationActionPerformed',
      (a) => {
        if (isOurs(a.notification.id)) open();
      },
    );
    if (stopped) await listener.remove();
    else remove = () => listener.remove();
  });
  return () => {
    stopped = true;
    void remove?.();
  };
}

type Plugin = NonNullable<Awaited<ReturnType<typeof notifications>>>['plugin'];
async function cancelOurs(plugin: Plugin) {
  const { notifications: pending } = await plugin.getPending();
  const ours = pending.filter((n) => isOurs(n.id));
  if (ours.length)
    await plugin.cancel({ notifications: ours.map(({ id }) => ({ id })) });
}

/** Cancels all our pending reminders (sign-out); other notifications stay. */
export async function cancelReminders() {
  const plugin = (await notifications())?.plugin;
  if (plugin) await cancelOurs(plugin);
}

/**
 * Reschedules at start, on return to the app, after each change of the local diary and of the
 * settings. Passes never overlap: a change during one runs one more after it. Only our pending ids
 * are cancelled. A permission revoked in the system leaves the switch on: nothing is scheduled.
 */
export function startReminderSync(
  db: Db,
  userId: number,
  text: (meal: MealType) => string,
) {
  let stopped = false;
  let running = false;
  let again = false;
  const run = async () => {
    if (stopped) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      const plugin = (await notifications())?.plugin;
      if (plugin) {
        const settings = await readReminders(userId);
        await cancelOurs(plugin);
        if (settings.on && (await notificationsAllowed(false))) {
          const now = new Date();
          const today = await db.getAllFromIndex(
            'meals',
            'localDate',
            now.toLocaleDateString('sv'),
          );
          const plan = planReminders(
            settings,
            now,
            new Set(today.map((m) => m.mealType)),
          );
          // Signed out while this pass awaited: clearLocal has cancelled ours, schedule nothing.
          if (plan.length && !stopped)
            await plugin.schedule({
              notifications: plan.map(({ id, at, meal }) => ({
                id,
                title: text(meal),
                body: '',
                schedule: { at, allowWhileIdle: true },
                // Inexact on purpose: an exact one opens Android's «Alarms & reminders» screen on every pass.
                isExactNotification: false,
              })),
            });
        }
      }
    } catch {
      // The plugin or the database refused: the next pass tries again.
    } finally {
      running = false;
      if (again) {
        again = false;
        void run();
      }
    }
  };
  const offChange = onChange(() => void run());
  const offSettings = subscribe(() => void run());
  let removeApp: (() => Promise<void>) | undefined;
  void (async () => {
    if (import.meta.env.MODE !== 'native') return;
    const { App } = await import('@capacitor/app');
    const listener = await App.addListener('appStateChange', (state) => {
      if (state.isActive) void run();
    });
    if (stopped) await listener.remove();
    else removeApp = () => listener.remove();
  })();
  void run();
  return () => {
    stopped = true;
    offChange();
    offSettings();
    void removeApp?.();
  };
}
