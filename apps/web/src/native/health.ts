import { useCallback, useSyncExternalStore } from 'react';
import type { HealthPlugin } from '@oct/health';
import { onChange } from '../data/changes';
import type { Db } from '../data/db';
import type { Key } from '../i18n/translate';
import type { en } from '../i18n/locales/en';

/**
 * «Health» (ADR-0048 §6): the diary's meals of the last 30 days are written to the phone's Health,
 * one entry per meal keyed by its clientId. No local id map: Health lists our own entries back.
 */
export const HEALTH_DAYS = 30;

/** The health plugin, in the app build only; wrapped like authSession (a plugin proxy answers `then`). */
export async function healthPlugin() {
  // Inline, not NATIVE from ./flag: Rollup drops a dead dynamic import only when the test is in place.
  if (import.meta.env.MODE !== 'native') return undefined;
  return { plugin: (await import('@oct/health')).Health };
}

/** Not available where Health is missing (iPad) or Health Connect needs installing (Android 9–13). */
export async function healthAvailable(): Promise<{
  available: boolean;
  installRequired?: boolean;
}> {
  const plugin = (await healthPlugin())?.plugin;
  return plugin
    ? plugin.isAvailable().catch(() => ({ available: false }))
    : { available: false };
}

// Not Capacitor.getPlatform(): a static @capacitor/core import would ship it in the web build too.
export const healthAndroid = () => /Android/.test(navigator.userAgent);

/** The «Health» screen's words: Health Connect's on Android, Apple Health's elsewhere. */
export const healthKey = (
  key: keyof typeof en.integr.health_android,
  android = healthAndroid(),
) =>
  // install and install_button are Android's own: shown only there.
  (android ? `integr.health_android.${key}` : `integr.health.${key}`) as Key;

// «Write meals» is kept on this phone per user, like «AI on this device»: never sent to the server.
const key = (userId: number) => `oct.healthMeals.${userId}`;
const listeners = new Set<() => void>();

export const readHealthMeals = (userId?: number) =>
  userId !== undefined && localStorage.getItem(key(userId)) === '1';

export function setHealthMeals(userId: number, on: boolean) {
  if (on) localStorage.setItem(key(userId), '1');
  else localStorage.removeItem(key(userId));
  listeners.forEach((l) => l());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function useHealthMeals(userId?: number) {
  const on = useSyncExternalStore(subscribe, () => readHealthMeals(userId));
  const set = useCallback(
    (value: boolean) => {
      if (userId !== undefined) setHealthMeals(userId, value);
    },
    [userId],
  );
  return [on, set] as const;
}

const dayMs = 86_400_000;

/**
 * One pass: writes what is new or edited, deletes from Health what left the diary. A failed write
 * or delete is retried by the next pass (E-9.6), which compares again from scratch.
 */
export async function syncHealthMeals(
  db: Db,
  plugin: HealthPlugin,
  now = new Date(),
) {
  const from = new Date(now);
  from.setHours(0, 0, 0, 0);
  from.setDate(from.getDate() - (HEALTH_DAYS - 1));
  // Two days more by local date: a meal's own time zone may put it on another day than this phone's.
  const since = new Date(from.getTime() - 2 * dayMs).toLocaleDateString('sv');
  const local = await db.getAllFromIndex(
    'meals',
    'localDate',
    IDBKeyRange.lowerBound(since),
  );
  const { meals: written } = await plugin.listMeals({
    from: from.toISOString(),
    to: new Date(now.getTime() + dayMs).toISOString(),
  });
  const versions = new Map(written.map((m) => [m.id, m.version]));
  let failed = 0;
  const attempt = (op: Promise<void>) =>
    op.catch(() => {
      failed++;
    });
  for (const meal of local) {
    const version = meal.editRev ?? 0;
    if (
      new Date(meal.eatenAt) < from ||
      versions.get(meal.clientId) === version
    )
      continue;
    await attempt(
      plugin.writeMeal({
        id: meal.clientId,
        version,
        date: meal.eatenAt,
        kcal: meal.kcal,
        proteinG: meal.proteinG,
        fatG: meal.fatG,
        carbsG: meal.carbsG,
      }),
    );
  }
  // Only a copy with the whole history: a new install or a first sign-in has none of the meals yet,
  // and deleting then would wipe them all from Health.
  if (await db.get('kv', 'fullSyncAt')) {
    const ids = new Set(local.map((m) => m.clientId));
    for (const id of versions.keys())
      if (!ids.has(id)) await attempt(plugin.deleteMeal({ id }));
  }
  return { failed };
}

/**
 * Passes at start, on return to the app and after each change of the local copy (a pull, an edit,
 * a delete); while «Write meals» is off, nothing. Passes never overlap: a change during one runs
 * one more after it.
 */
export function startHealthSync(db: Db, userId: number) {
  let stopped = false;
  let running = false;
  let again = false;
  const run = async () => {
    if (stopped || !readHealthMeals(userId)) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      const plugin = (await healthPlugin())?.plugin;
      if (plugin) await syncHealthMeals(db, plugin);
    } catch {
      // Health or the database refused: the next pass tries again.
    } finally {
      running = false;
      if (again) {
        again = false;
        void run();
      }
    }
  };
  const offChange = onChange(() => void run());
  const offToggle = subscribe(() => void run());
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
    offToggle();
    void removeApp?.();
  };
}
