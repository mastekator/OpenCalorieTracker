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

// The last pass that went through, ms; kept on this phone per user. The pass running now and the
// user whose last pass failed: the sync line (ADR-0066 §5). Their own listeners: a toggle's run a pass.
const syncedKey = (userId: number) => `oct.healthSyncedAt.${userId}`;
let pass: { userId: number; done: Promise<boolean> } | undefined;
let failedUser: number | undefined;
const syncListeners = new Set<() => void>();
const syncChanged = () => syncListeners.forEach((l) => l());
const subscribeSync = (listener: () => void) => {
  syncListeners.add(listener);
  return () => void syncListeners.delete(listener);
};

const anyHealthOn = (userId?: number) =>
  readHealthMeals(userId) ||
  readHealthWeighings(userId) ||
  readHealthEnergy(userId);

/**
 * One pass over every type that is on, one at a time: a call during a pass gets that pass. Each
 * type goes on its own when another fails. True only when all went through: then the time is kept.
 * Burned calories go only with `energy` (start, return, every 15 minutes, «Refresh»), not on each edit.
 */
export function syncHealthNow(db: Db, userId: number, energy = true) {
  if (pass) return pass.done;
  // Nothing to pass (only burned calories on, and this pass skips them): no time kept either.
  if (!(
    readHealthMeals(userId) ||
    readHealthWeighings(userId) ||
    (energy && readHealthEnergy(userId))
  ))
    return Promise.resolve(true);
  const done = (async () => {
    const plugin = (await healthPlugin().catch(() => undefined))?.plugin;
    if (!plugin) return false;
    let ok = true;
    const attempt = (op: Promise<unknown>) =>
      op.then(
        (r) => {
          if ((r as { failed?: number } | undefined)?.failed) ok = false;
        },
        () => void (ok = false),
      );
    if (readHealthMeals(userId)) await attempt(syncHealthMeals(db, plugin));
    if (readHealthWeighings(userId))
      await attempt(syncHealthWeighings(db, plugin, userId));
    if (energy && readHealthEnergy(userId))
      await attempt(sendEnergy(db, plugin, 2));
    return ok;
  })().then((ok) => {
    pass = undefined;
    failedUser = ok ? undefined : userId;
    if (ok) localStorage.setItem(syncedKey(userId), String(Date.now()));
    syncChanged();
    return ok;
  });
  pass = { userId, done };
  syncChanged();
  return done;
}

/** The sync line's state: when the last pass went through (ms or null), and the pass now. */
export function useHealthSync(userId?: number) {
  const raw = useSyncExternalStore(subscribeSync, () =>
    userId === undefined ? null : localStorage.getItem(syncedKey(userId)),
  );
  const state = useSyncExternalStore(subscribeSync, () =>
    pass?.userId === userId ? 'busy' : failedUser === userId ? 'fail' : 'idle',
  );
  return { at: raw === null ? null : Number(raw), state } as const;
}

/** Whether any type syncs: the pull gesture syncs Health too then. */
export const useHealthOn = (userId?: number) =>
  useSyncExternalStore(subscribe, () => anyHealthOn(userId));

export const HEALTH_SYNC_MS = 15 * 60_000;

/**
 * Passes at start, on return to the app, every 15 minutes while open and after each change of the
 * local copy (a pull, an edit, a delete) or of a switch. A change during a pass runs one more after
 * it; the timer skips while one runs.
 */
export function startHealthSync(db: Db, userId: number) {
  let stopped = false;
  let again = false;
  const run = (energy = false) => {
    if (stopped) return;
    if (!pass) return void syncHealthNow(db, userId, energy);
    if (energy || again) return;
    again = true;
    void pass.done.then(() => {
      again = false;
      run();
    });
  };
  const offChange = onChange(() => run());
  const offToggle = subscribe(() => run());
  const timer = setInterval(() => {
    if (!pass) run(true);
  }, HEALTH_SYNC_MS);
  const removers: (() => Promise<void>)[] = [];
  const keep = async (listener: { remove: () => Promise<void> }) => {
    if (stopped) await listener.remove();
    else removers.push(() => listener.remove());
  };
  // iOS wakes the app on a new weighing (ADR-0066 §5); the observer stays on after sign-out.
  let observe = () => {};
  const offObserve = subscribe(() => observe());
  void (async () => {
    if (import.meta.env.MODE !== 'native') return;
    const { App } = await import('@capacitor/app');
    await keep(
      await App.addListener('appStateChange', (state) => {
        if (state.isActive) run(true);
      }),
    );
    const plugin = (await healthPlugin())?.plugin;
    if (!plugin || stopped) return;
    observe = () =>
      void Promise.resolve()
        .then(() =>
          plugin.observeWeighings({ on: readHealthWeighings(userId) }),
        )
        .catch(() => {}); // Android: not implemented
    observe();
    await keep(await plugin.addListener('weighingsChanged', () => run()));
  })().catch(() => {});
  run(true);
  return () => {
    stopped = true;
    clearInterval(timer);
    offChange();
    offToggle();
    offObserve();
    removers.forEach((remove) => void remove());
  };
}
