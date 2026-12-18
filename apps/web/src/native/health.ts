import { useCallback, useSyncExternalStore } from 'react';
import { birthDateError, HEIGHT_CM, type Profile } from '@oct/shared';
import type { HealthPlugin } from '@oct/health';
import { putEnergy } from '../api/energy';
import { onChange } from '../data/changes';
import type { Db } from '../data/db';
import { deleteWeighing, putWeighing } from '../data/outbox';
import { planWeighings } from './weighings';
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

// «Write meals», «Profile», «Burned calories» and «Weigh-ins» are kept on this phone per user, like
// «AI on this device»: never sent to the server. `WeighingsHint`: the hint to turn on «Weigh-ins» was seen.
type Flag = 'Meals' | 'Profile' | 'Energy' | 'Weighings' | 'WeighingsHint';
const key = (flag: Flag, userId: number) => `oct.health${flag}.${userId}`;
const listeners = new Set<() => void>();

const readFlag = (flag: Flag, userId?: number) =>
  userId !== undefined && localStorage.getItem(key(flag, userId)) === '1';

function setFlag(flag: Flag, userId: number, on: boolean) {
  if (on) localStorage.setItem(key(flag, userId), '1');
  else localStorage.removeItem(key(flag, userId));
  listeners.forEach((l) => l());
}

/** Runs one more sync pass, as a switch change does: native e2e put new samples in (ADR-0066 §7). */
export const healthChanged = () => listeners.forEach((l) => l());

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

function useFlag(flag: Flag, userId?: number) {
  const on = useSyncExternalStore(subscribe, () => readFlag(flag, userId));
  const set = useCallback(
    (value: boolean) => {
      if (userId !== undefined) setFlag(flag, userId, value);
    },
    [flag, userId],
  );
  return [on, set] as const;
}

export const readHealthMeals = (userId?: number) => readFlag('Meals', userId);
export const setHealthMeals = (userId: number, on: boolean) =>
  setFlag('Meals', userId, on);
export const useHealthMeals = (userId?: number) => useFlag('Meals', userId);
export const readHealthProfile = (userId?: number) =>
  readFlag('Profile', userId);
export const useHealthProfile = (userId?: number) => useFlag('Profile', userId);
export const readHealthEnergy = (userId?: number) => readFlag('Energy', userId);
export const useHealthEnergy = (userId?: number) => useFlag('Energy', userId);
export const readHealthWeighings = (userId?: number) =>
  readFlag('Weighings', userId);
export const useHealthWeighingsHint = (userId?: number) =>
  useFlag('WeighingsHint', userId);

// The first transfer's result `{n, m}` (absent until it ends) and the ids of the day samples seen.
const importKey = (userId: number) => `oct.healthWeighingsImport.${userId}`;
const seenKey = (userId: number) => `oct.healthWeighingsSeen.${userId}`;

/** Turning «Weigh-ins» off forgets the transfer: on again, the past year is read once more. */
export function setHealthWeighings(userId: number, on: boolean) {
  if (!on) {
    localStorage.removeItem(importKey(userId));
    localStorage.removeItem(seenKey(userId));
  }
  setFlag('Weighings', userId, on);
}

export function useHealthWeighings(userId?: number) {
  const [on] = useFlag('Weighings', userId);
  const set = useCallback(
    (value: boolean) => {
      if (userId !== undefined) setHealthWeighings(userId, value);
    },
    [userId],
  );
  return [on, set] as const;
}

/** «Imported N weigh-ins, M with body fat»; undefined while the first transfer runs. */
export function useWeighingsImport(userId?: number) {
  const raw = useSyncExternalStore(subscribe, () =>
    userId === undefined ? null : localStorage.getItem(importKey(userId)),
  );
  return raw === null
    ? undefined
    : (JSON.parse(raw) as { n: number; m: number });
}

export type HealthProfile = Awaited<ReturnType<HealthPlugin['readProfile']>>;

/** The profile in Health; empty outside the app, when not allowed or on any error. */
export async function healthProfile(): Promise<HealthProfile> {
  const plugin = (await healthPlugin())?.plugin;
  return plugin ? plugin.readProfile().catch(() => ({})) : {};
}

/**
 * What Health has that the app's profile doesn't (ADR-0048 §6): only values the profile accepts,
 * height to 1 cm. Weight comes through «Weigh-ins» (ADR-0066 §4).
 */
export function profileChanges(
  health: HealthProfile,
  profile: Pick<Profile, 'heightCm' | 'birthDate' | 'sex'>,
  today: string,
) {
  const changes: {
    [F in 'heightCm' | 'birthDate' | 'sex']?: NonNullable<Profile[F]>;
  } = {};
  const cm =
    health.heightCm === undefined ? undefined : Math.round(health.heightCm);
  if (
    cm !== undefined &&
    cm >= HEIGHT_CM.min &&
    cm <= HEIGHT_CM.max &&
    cm !== (profile.heightCm === null ? null : Math.round(profile.heightCm))
  )
    changes.heightCm = cm;
  const birth = health.birthDate;
  if (birth && birth !== profile.birthDate && !birthDateError(birth, today))
    changes.birthDate = birth;
  if (health.sex && health.sex !== profile.sex) changes.sex = health.sex;
  return changes;
}

const dayMs = 86_400_000;

/**
 * Sends active energy of the last `days` local days (ADR-0048 §7). The server keeps one value a
 * date, so sending a day again replaces it. Days without energy are left out: on iOS a refused
 * read looks the same as no data.
 */
export async function sendEnergy(
  db: Db,
  plugin: HealthPlugin,
  days: number,
  now = new Date(),
) {
  const from = new Date(now);
  from.setHours(0, 0, 0, 0);
  from.setDate(from.getDate() - (days - 1));
  const { days: read } = await plugin.readActiveEnergy({
    from: from.toISOString(),
    to: now.toISOString(),
  });
  const put = read
    .map((d) => ({
      date: d.date,
      activeKcal: Math.min(10000, Math.round(d.kcal)),
    }))
    .filter((d) => d.activeKcal > 0)
    .slice(-31);
  if (put.length) await putEnergy(db, { days: put });
}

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

/** Days back from `now`, at local midnight. */
function daysBack(now: Date, days: number) {
  const from = new Date(now);
  from.setHours(0, 0, 0, 0);
  from.setDate(from.getDate() - (days - 1));
  return from;
}

/**
 * Weigh-ins both ways (ADR-0066 §4): the past year on the first pass, then 30 days; OCT's own
 * weighings of the last 30 days go to Health. A failed read throws, so the year is read again.
 */
export async function syncHealthWeighings(
  db: Db,
  plugin: HealthPlugin,
  userId: number,
  now = new Date(),
) {
  // As for meals: before the whole history is here, typed weighings would look missing.
  if (!(await db.get('kv', 'fullSyncAt'))) return;
  const first = localStorage.getItem(importKey(userId)) === null;
  const from = daysBack(now, first ? 365 : HEALTH_DAYS);
  const range = { from: from.toISOString(), to: now.toISOString() };
  const [{ samples: weight }, { samples: bodyFat }] = await Promise.all([
    plugin.readSamples({ type: 'weight', ...range }),
    plugin.readSamples({ type: 'bodyFat', ...range }),
  ]);
  const seen = JSON.parse(localStorage.getItem(seenKey(userId)) ?? '[]');
  const plan = planWeighings(
    { weight, bodyFat },
    await db.getAll('weighings'),
    {
      readFrom: from.toLocaleDateString('sv'),
      writeFrom: daysBack(now, HEALTH_DAYS).toLocaleDateString('sv'),
      today: now.toLocaleDateString('sv'),
    },
    new Set(seen as string[]),
  );
  // Turned off meanwhile: nothing more comes in.
  if (!readHealthWeighings(userId)) return;
  for (const w of plan.put)
    await putWeighing(db, w.date, w.weightKg, w.bodyFatPct, w.healthId);
  for (const w of plan.del) await deleteWeighing(db, w.date, w.healthId);
  localStorage.setItem(seenKey(userId), JSON.stringify(plan.seen));
  // Writing may be refused while reading is allowed (AC-4.1): the weight log still fills.
  for (const type of ['weight', 'bodyFat'] as const) {
    if (plan.write[type].length)
      await plugin
        .writeSamples({ type, items: plan.write[type] })
        .catch(() => undefined);
    if (plan.erase[type].length)
      await plugin
        .deleteSamples({ type, ids: plan.erase[type] })
        .catch(() => undefined);
  }
  if (first && readHealthWeighings(userId)) {
    // shortcut: counts the planned puts; one the server keeps typed is counted too, and never put again.
    localStorage.setItem(
      importKey(userId),
      JSON.stringify({
        n: plan.put.length,
        m: plan.put.filter((w) => w.bodyFatPct !== null).length,
      }),
    );
    listeners.forEach((l) => l());
  }
}

/**
 * Passes at start, on return to the app and after each change of the local copy (a pull, an edit,
 * a delete): meals while «Write meals» is on, weigh-ins while «Weigh-ins» is on, each on its own. Passes never overlap: a change during one runs
 * one more after it. Burned calories go at start and on return only, today and yesterday (a late
 * workout lands after midnight); a failure waits for the next time.
 */
export function startHealthSync(db: Db, userId: number) {
  let stopped = false;
  let running = false;
  let again = false;
  const run = async () => {
    if (stopped || !(readHealthMeals(userId) || readHealthWeighings(userId)))
      return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      const plugin = (await healthPlugin())?.plugin;
      // Health or the database refused one: the other still goes, the next pass tries again.
      if (plugin && readHealthMeals(userId))
        await syncHealthMeals(db, plugin).catch(() => undefined);
      if (plugin && readHealthWeighings(userId))
        await syncHealthWeighings(db, plugin, userId).catch(() => undefined);
    } catch {
      // No plugin: the next pass tries again.
    } finally {
      running = false;
      if (again) {
        again = false;
        void run();
      }
    }
  };
  const energy = async () => {
    if (stopped || !readHealthEnergy(userId)) return;
    const plugin = (await healthPlugin())?.plugin;
    if (plugin) await sendEnergy(db, plugin, 2).catch(() => undefined);
  };
  const offChange = onChange(() => void run());
  const offToggle = subscribe(() => void run());
  let removeApp: (() => Promise<void>) | undefined;
  void (async () => {
    if (import.meta.env.MODE !== 'native') return;
    const { App } = await import('@capacitor/app');
    const listener = await App.addListener('appStateChange', (state) => {
      if (!state.isActive) return;
      void run();
      void energy();
    });
    if (stopped) await listener.remove();
    else removeApp = () => listener.remove();
  })();
  void run();
  void energy();
  return () => {
    stopped = true;
    offChange();
    offToggle();
    void removeApp?.();
  };
}
