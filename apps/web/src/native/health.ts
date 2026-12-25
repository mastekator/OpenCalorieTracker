import { useCallback, useSyncExternalStore } from 'react';
import {
  type AccountSettings,
  birthDateError,
  dayMicros,
  HEIGHT_CM,
  type MicroKey,
  type Profile,
  type ProfileResponse,
} from '@oct/shared';
import type { HealthPlugin } from '@oct/health';
import { putEnergy } from '../api/energy';
import { saveProfile } from '../api/profile';
import { onChange } from '../data/changes';
import { EMPTY_PROFILE } from '../data/DataContext';
import type { Db } from '../data/db';
import {
  createDrinkEntry,
  deleteDrinkEntry,
  deleteWeighing,
  putWeighing,
} from '../data/outbox';
import { planWeighings } from './weighings';
import { planWater } from './water';
import { dishesOf } from '../features/micros/day';
import type { Key } from '../i18n/translate';
import type { en } from '../i18n/locales/en';

/**
 * «Health» (ADR-0048 §6): the diary's meals of the last 30 days are written to the phone's Health,
 * one entry per meal keyed by its clientId. No local id map: Health lists our own entries back.
 */
export const HEALTH_DAYS = 30;

/** Added to `editRev` as the written version: entries of an older format are written again once (ADR-0068 §3). */
export const HEALTH_MEAL_FORMAT = 1_000_000;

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

// «Write meals», «Profile», «Burned calories», «Weigh-ins» and «Steps» are kept on this phone per user, like
// «AI on this device»: never sent to the server. `WeighingsHint`: the hint to turn on «Weigh-ins» was seen.
type Flag =
  | 'Meals'
  | 'MealsAsked'
  | 'Profile'
  | 'Energy'
  | 'Weighings'
  | 'WeighingsHint'
  | 'Steps'
  | 'Water';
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

// What «Profile» last read from Health, by field, and the profile rev last written as `oct:height`.
const profileReadKey = (userId: number) => `oct.healthProfileRead.${userId}`;

/** Turning «Profile» off forgets what was read: on again, Health's values count as new. */
export function setHealthProfile(userId: number, on: boolean) {
  if (!on) localStorage.removeItem(profileReadKey(userId));
  setFlag('Profile', userId, on);
}

export function useHealthProfile(userId?: number) {
  const [on] = useFlag('Profile', userId);
  const set = useCallback(
    (value: boolean) => {
      if (userId !== undefined) setHealthProfile(userId, value);
    },
    [userId],
  );
  return [on, set] as const;
}
export const readHealthEnergy = (userId?: number) => readFlag('Energy', userId);

// The local date of the last send of burned calories that went through.
const energySentKey = (userId: number) => `oct.healthEnergySent.${userId}`;

/** Turning «Burned calories» off forgets the last send: on again, 30 days go. */
export function setHealthEnergy(userId: number, on: boolean) {
  if (!on) localStorage.removeItem(energySentKey(userId));
  setFlag('Energy', userId, on);
}

export function useHealthEnergy(userId?: number) {
  const [on] = useFlag('Energy', userId);
  const set = useCallback(
    (value: boolean) => {
      if (userId !== undefined) setHealthEnergy(userId, value);
    },
    [userId],
  );
  return [on, set] as const;
}

export const readHealthWeighings = (userId?: number) =>
  readFlag('Weighings', userId);

// Today's steps as last read, `{date, steps}`: only on this phone, never sent (ADR-0066 §6).
const stepsKey = (userId: number) => `oct.healthStepsDay.${userId}`;
export const readHealthSteps = (userId?: number) => readFlag('Steps', userId);

/** Turning «Steps» off forgets the last count: the line on Today goes at once. */
export function setHealthSteps(userId: number, on: boolean) {
  if (!on) localStorage.removeItem(stepsKey(userId));
  setFlag('Steps', userId, on);
}

export function useHealthStepsOn(userId?: number) {
  const [on] = useFlag('Steps', userId);
  const set = useCallback(
    (value: boolean) => {
      if (userId !== undefined) setHealthSteps(userId, value);
    },
    [userId],
  );
  return [on, set] as const;
}

/** Steps for `date` (local `YYYY-MM-DD`) when «Steps» is on and the phone read them; else undefined. */
export function useHealthSteps(userId: number | undefined, date: string) {
  const raw = useSyncExternalStore(
    (l) => {
      const off = subscribe(l);
      const offSync = subscribeSync(l);
      return () => (off(), offSync());
    },
    () =>
      readHealthSteps(userId) ? localStorage.getItem(stepsKey(userId!)) : null,
  );
  const day = raw ? (JSON.parse(raw) as { date: string; steps: number }) : null;
  return day?.date === date && day.steps > 0 ? day.steps : undefined;
}

/** Reads today's steps into this phone's storage; none for today clears the last count. */
export async function readStepsToday(
  plugin: HealthPlugin,
  userId: number,
  now = new Date(),
) {
  const from = new Date(now);
  from.setHours(0, 0, 0, 0);
  const { days } = await plugin.readSteps({
    from: from.toISOString(),
    to: now.toISOString(),
  });
  const today = days.at(-1);
  // Switched off while reading: nothing is kept.
  if (!readHealthSteps(userId)) return;
  if (today && today.steps > 0)
    localStorage.setItem(
      stepsKey(userId),
      JSON.stringify({ date: today.date, steps: Math.round(today.steps) }),
    );
  else localStorage.removeItem(stepsKey(userId));
}
export const useHealthWeighingsHint = (userId?: number) =>
  useFlag('WeighingsHint', userId);

// The first transfer's result `{n, m}` (absent until it ends; an empty one is replaced once by the
// first pass that brings weighings) and the ids of the day samples seen.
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

export const readHealthWater = (userId?: number) => readFlag('Water', userId);

// Ids of the water samples seen and of our own `oct:d:` samples written (ADR-0066 §4).
const waterSeenKey = (userId: number) => `oct.healthWaterSeen.${userId}`;
const waterWrittenKey = (userId: number) => `oct.healthWaterWritten.${userId}`;

/** Turning «Water» off forgets what was seen; the entries stay (no delete dialog, OCT-1129). */
export function setHealthWater(userId: number, on: boolean) {
  if (!on) localStorage.removeItem(waterSeenKey(userId));
  setFlag('Water', userId, on);
}

export function useHealthWater(userId?: number) {
  const [on] = useFlag('Water', userId);
  const set = useCallback(
    (value: boolean) => {
      if (userId !== undefined) setHealthWater(userId, value);
    },
    [userId],
  );
  return [on, set] as const;
}

export type HealthProfile = Awaited<ReturnType<HealthPlugin['readProfile']>>;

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

type ProfileField = 'heightCm' | 'birthDate' | 'sex';
type ProfileValues = Pick<Profile, ProfileField>;
export type ProfileRead = ReturnType<typeof profileChanges> & { rev?: number };
const NO_VALUES: ProfileValues = { heightCm: null, birthDate: null, sex: null };

/**
 * «Profile» (ADR-0066 §4): Health's values go into the profile only when they changed since the
 * last read, so a hand edit stays until Health changes; `last` null (just turned on) — whatever
 * differs. Empty in Health changes nothing. `read` is what to keep as the last read.
 */
export function planProfile(
  health: HealthProfile,
  last: ProfileRead | null,
  profile: ProfileValues,
  today: string,
) {
  const changes = profileChanges(health, profile, today);
  if (last)
    for (const f of Object.keys(changes) as ProfileField[])
      if (changes[f] === last[f]) delete changes[f];
  const read: ProfileRead = {
    ...last,
    ...profileChanges(health, NO_VALUES, today),
  };
  return { changes, read };
}

/**
 * Health into the profile as a hand edit would (the server recounts the norm), then the profile's
 * height back as `oct:height`, versioned by the profile's rev. Height is the latest sample not ours:
 * readProfile would see `oct:height` too.
 */
export async function syncHealthProfile(
  db: Db,
  plugin: HealthPlugin,
  userId: number,
  now = new Date(),
) {
  const [kept, synced] = await Promise.all([
    db.get('kv', 'profile'),
    db.get('kv', 'fullSyncAt'),
  ]);
  // Before the first pull the server's profile isn't known: a save would replace it.
  if (!synced) return;
  const stored = (kept as ProfileResponse | undefined) ?? EMPTY_PROFILE;
  const range = {
    from: daysBack(now, 365).toISOString(),
    to: now.toISOString(),
  };
  const [health, { samples }] = await Promise.all([
    plugin.readProfile(),
    plugin.readSamples({ type: 'height', ...range }),
  ]);
  const raw = localStorage.getItem(profileReadKey(userId));
  const plan = planProfile(
    { ...health, heightCm: samples.at(-1)?.value },
    raw === null ? null : (JSON.parse(raw) as ProfileRead),
    stored.profile,
    now.toLocaleDateString('sv'),
  );
  // Turned off meanwhile: nothing more comes in.
  if (!readHealthProfile(userId)) return;
  let saved = stored;
  if (Object.keys(plan.changes).length) {
    // The profile's weight is the latest weighing: a stale one would become today's weighing (AC-9.10).
    const latest = (await db.getAll('weighings')).at(-1);
    saved = await saveProfile(db, {
      profile: {
        ...stored.profile,
        weightKg: latest?.weightKg ?? stored.profile.weightKg,
        ...plan.changes,
      },
      manual: stored.manual,
      diet: stored.diet,
    });
  }
  const cm = saved.profile.heightCm;
  // A new rev writes the height as `oct:height`, or, when Health already has it, deletes our
  // sample so a stale one does not stay the latest. Either may be refused: tried again next pass.
  if (cm !== null && saved.rev !== plan.read.rev)
    await (
      Math.round(cm) === plan.read.heightCm
        ? plugin.deleteSamples({ type: 'height', ids: ['oct:height'] })
        : plugin.writeSamples({
            type: 'height',
            items: [
              {
                id: 'oct:height',
                time: now.toISOString(),
                value: cm,
                version: saved.rev,
              },
            ],
          })
    ).then(
      () => (plan.read.rev = saved.rev),
      () => undefined,
    );
  localStorage.setItem(profileReadKey(userId), JSON.stringify(plan.read));
}

const dayMs = 86_400_000;

/** Days back from `now`, at local midnight. */
function daysBack(now: Date, days: number) {
  const from = new Date(now);
  from.setHours(0, 0, 0, 0);
  from.setDate(from.getDate() - (days - 1));
  return from;
}

/**
 * Sends active energy from the day of the last send that went through, at least yesterday and today,
 * at most 30 days (ADR-0079 §1). The server keeps one value a date, so sending a day again replaces
 * it. Days without energy are left out: on iOS a refused read looks the same as no data, so an empty
 * read does not move the date either.
 */
export async function sendEnergy(
  db: Db,
  plugin: HealthPlugin,
  userId: number,
  now = new Date(),
) {
  // Taken before the read: a day that ends during it is not final yet.
  const today = now.toLocaleDateString('sv');
  const sent = localStorage.getItem(energySentKey(userId));
  // Without a zone, `T00:00` is local midnight; a date alone would be UTC.
  const since = sent ? new Date(`${sent}T00:00`).getTime() : 0;
  const from = new Date(
    Math.max(
      daysBack(now, HEALTH_DAYS).getTime(),
      Math.min(daysBack(now, 2).getTime(), since),
    ),
  );
  const { days: read } = await plugin.readActiveEnergy({
    from: from.toISOString(),
    to: now.toISOString(),
  });
  const put = read
    .map((d) => ({
      date: d.date,
      activeKcal: Math.min(10000, Math.round(d.kcal)),
      // An explicit false reopens today when travel west repeats the date.
      final: d.date < today,
    }))
    .filter((d) => d.activeKcal > 0)
    .slice(-31);
  if (!put.length) return;
  await putEnergy(db, { days: put });
  // Turned off meanwhile: the date stays forgotten.
  if (readHealthEnergy(userId))
    localStorage.setItem(energySentKey(userId), today);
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
    const version = (meal.editRev ?? 0) + HEALTH_MEAL_FORMAT;
    if (
      new Date(meal.eatenAt) < from ||
      versions.get(meal.clientId) === version
    )
      continue;
    // Dishes only, no drinks or supplements; a key no dish knows is left out (ADR-0068 §1).
    const { totals, estimated } = dayMicros(dishesOf([meal]));
    const micros: Partial<Record<MicroKey, number>> = { ...totals };
    // Added salt isn't on a photo: Health would show the low number with no mark (ADR-0074 §8).
    if (estimated.includes('sodiumMg')) delete micros.sodiumMg;
    await attempt(
      plugin.writeMeal({
        id: meal.clientId,
        version,
        date: meal.eatenAt,
        kcal: meal.kcal,
        proteinG: meal.proteinG,
        fatG: meal.fatG,
        carbsG: meal.carbsG,
        ...(Object.keys(micros).length && { micros }),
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
  const access = () =>
    plugin.checkAuthorization().then(
      (r) => r,
      () => undefined,
    );
  const before = await access();
  // Revoked in the system settings (or the check failed): skipped, the screen turns the switch off.
  if (!before?.weighings && !before?.weighingsRead) return;
  const stored = localStorage.getItem(importKey(userId));
  const first = stored === null;
  const from = daysBack(now, first ? 365 : HEALTH_DAYS);
  const range = { from: from.toISOString(), to: now.toISOString() };
  const [{ samples: weight }, { samples: bodyFat }] = await Promise.all([
    plugin.readSamples({ type: 'weight', ...range }),
    plugin.readSamples({ type: 'bodyFat', ...range }),
  ]);
  // Android reads a refused type as empty: rechecked, so one revoked meanwhile deletes and clears
  // nothing. iOS never tells reads: there an empty read changes nothing.
  const after = healthAndroid() ? await access() : undefined;
  const known = {
    weight: !!(before.weighingsRead && after?.weighingsRead),
    bodyFat: !!(before.bodyFatRead && after?.bodyFatRead),
  };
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
    known,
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
  const wasEmpty = !first && JSON.parse(stored).n === 0;
  if ((first || (wasEmpty && plan.put.length)) && readHealthWeighings(userId)) {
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
 * Water both ways (ADR-0066 §4) over the last 30 days, only while the Water module is on. Writing
 * may be refused while reading is allowed: the diary still fills. A failed erase is tried again.
 */
export async function syncHealthWater(
  db: Db,
  plugin: HealthPlugin,
  userId: number,
  now = new Date(),
) {
  const [synced, settings] = await Promise.all([
    db.get('kv', 'fullSyncAt'),
    db.get('kv', 'settings') as Promise<AccountSettings | undefined>,
  ]);
  // As for meals: before the whole history is here, logged water would look missing.
  if (!synced || !settings?.waterEnabled) return;
  const from = daysBack(now, HEALTH_DAYS);
  // iOS never tells reads: an empty read may be a refused one, so there it deletes nothing.
  const android = healthAndroid();
  const canRead = () =>
    plugin.checkAuthorization().then(
      (r) => r.waterRead,
      () => false,
    );
  const allowed = android && (await canRead());
  // Revoked on Android: nothing is read, so nothing that came in is deleted.
  const { samples } =
    android && !allowed
      ? { samples: [] }
      : await plugin.readSamples({
          type: 'water',
          from: from.toISOString(),
          to: now.toISOString(),
        });
  // Android reads a refused type as empty: rechecked, so one revoked meanwhile deletes nothing.
  const emptyKnown = allowed && (await canRead());
  const seen = JSON.parse(localStorage.getItem(waterSeenKey(userId)) ?? '[]');
  const written = JSON.parse(
    localStorage.getItem(waterWrittenKey(userId)) ?? '[]',
  );
  const plan = planWater(
    samples,
    await db.getAll('drinkEntries'),
    from.toLocaleDateString('sv'),
    emptyKnown,
    new Set(seen as string[]),
    written as string[],
  );
  // Turned off meanwhile: nothing more comes in.
  if (!readHealthWater(userId)) return;
  for (const e of plan.create)
    await createDrinkEntry(
      db,
      { drinkKey: 'water', ml: e.ml, date: e.date, takenAt: e.takenAt },
      e.healthId,
    );
  for (const e of plan.del) await deleteDrinkEntry(db, e.clientId, e.healthId);
  localStorage.setItem(waterSeenKey(userId), JSON.stringify(plan.seen));
  if (plan.write.length)
    await plugin
      .writeSamples({ type: 'water', items: plan.write })
      .catch(() => undefined);
  const erased = plan.erase.length
    ? await plugin.deleteSamples({ type: 'water', ids: plan.erase }).then(
        () => true,
        () => false,
      )
    : true;
  localStorage.setItem(
    waterWrittenKey(userId),
    JSON.stringify(erased ? plan.written : [...plan.written, ...plan.erase]),
  );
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
  readHealthProfile(userId) ||
  readHealthWater(userId) ||
  readHealthEnergy(userId) ||
  readHealthSteps(userId);

/**
 * iOS asks for each written type: once per user, the meal types added later (ADR-0068 §4) are asked
 * for before writing. Only in the foreground; a failed request is not asked again and does not stop writing.
 */
async function askMealTypes(plugin: HealthPlugin, userId: number) {
  if (
    healthAndroid() ||
    readFlag('MealsAsked', userId) ||
    document.visibilityState !== 'visible'
  )
    return;
  await plugin.requestAuthorization({ types: ['meals'] }).catch(() => {});
  // Not setFlag: its listeners would start one more pass.
  localStorage.setItem(key('MealsAsked', userId), '1');
}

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
    readHealthProfile(userId) ||
    readHealthWater(userId) ||
    readHealthSteps(userId) ||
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
    if (readHealthMeals(userId)) {
      await askMealTypes(plugin, userId);
      await attempt(syncHealthMeals(db, plugin));
    }
    if (readHealthWeighings(userId))
      await attempt(syncHealthWeighings(db, plugin, userId));
    if (readHealthWater(userId))
      await attempt(syncHealthWater(db, plugin, userId));
    if (readHealthProfile(userId))
      await attempt(syncHealthProfile(db, plugin, userId));
    if (energy && readHealthEnergy(userId))
      await attempt(sendEnergy(db, plugin, userId));
    if (readHealthSteps(userId)) await attempt(readStepsToday(plugin, userId));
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
