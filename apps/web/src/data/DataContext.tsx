import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLocation } from 'wouter';
import {
  recipeCheckState,
  hasDiet,
  accountSettingsSchema,
  activeOn,
  dayProgress,
  type CheckinExplanation,
  type Supplement,
  type SupplementCreate,
  type SupplementPatch,
  COOKED_G_MAX,
  aiStatusSchema,
  effectiveNorm,
  integrationsSchema,
  markEstimate,
  nameKey,
  readyDishSchema,
  cookSchema,
  fridgeItemSchema,
  type FridgeItem,
  type CookInput,
  type FridgeItemInput,
  type FridgeItemUpdate,
  readyLeftG,
  readyVisible,
  searchKey,
  type AccountSettings,
  type AiStatus,
  type Drink,
  type DrinkInput,
  type Integrations,
  wholeDishes,
  type Meal,
  type MealItem,
  type MealType,
  type MeResponse,
  type ProfileResponse,
  type DishUnit,
  type Nutrients,
  type ReadyDish,
  type ReadyDishInput,
  type ReadyDishPatch,
  type Offer,
  type Person,
  type Recipe,
  type RecipeCheck,
  type RecipeInput,
  type ReportListItem,
  type Split,
  type DayMicrosResponse,
  uuid,
} from '@oct/shared';
import { z } from 'zod';
import { api, ApiError } from '../api/client';
import { listReports } from '../api/reports';
import { applyTheme, savedTheme } from '../app/theme';
import { updateApplied } from '../app/updater';
import { useT } from '../i18n';
import { useOnline } from '../ui/OfflineBar/OfflineBar';
import { useToast } from '../ui/Toast/Toast';
import { unitOf } from '../ui/weightUnits';
import { useUserId } from '../app/SessionContext';
import { emitChange, onChange } from './changes';
import { fridgeConflict, mergeFridgeEdit } from './fridgeEdit';
import {
  openUserDb,
  userIdOf,
  type Choices,
  type Conflict,
  type Db,
  type Op,
  type StoredSharedRecipe,
  type StoredDrinkEntry,
} from './db';
import {
  flush,
  mealError,
  mealStatus,
  pendingCount,
  DRINK_GONE,
  type MealStatus,
  queuedPhoto,
} from './outbox';
import { refreshMyProducts } from './products';
import { cacheReports, cachedReports } from './reports';
import {
  dropSharedItem,
  loadEnded,
  loadFailed,
  readFridge,
  readRecipe,
  storeSharedItem,
  storeSharedReady,
  type FridgeChoice,
  type FridgeReads,
  type SharedCursors,
} from './shared';
import { streaks } from './streaks';
import { pull, pullFresh } from './sync';
import { BROKEN_SRC, photoIds, prefetchThumbs, usePhotoSrc } from './thumbs';
import { useDeviceAi } from './deviceAi';

/** While the app is open, what other people change comes by itself (OCT-1523). */
const REFRESH_MS = 45_000;
/** Between two such requests, the timer and the moves between screens together. */
const REFRESH_GAP_MS = 10_000;
/** Screens with what others share: Today, Kitchen, another person's recipe, People and a person. */
const REFRESH_PATHS =
  /^\/(kitchen(\/people\/.+)?|settings\/people(\/[^/]+)?|people\/join)?$/;

/** Exported for stories: a stub database shows queue states without IndexedDB. */
export const DataContext = createContext<Db | null>(null);

/**
 * Opens the signed-in user's database, stores `me` for an offline start and pulls changes.
 * Mount with `key={user.id}`; children render once the database is open.
 */
export function DataProvider({
  user,
  children,
}: {
  user: MeResponse;
  children: ReactNode;
}) {
  const [db, setDb] = useState<Db | null>(null);
  const toast = useToast();
  const { t, locale, setLocale } = useT();
  const synced = useRef<(count: number) => void>(() => {});
  synced.current = (count) => toast({ text: t('sync.sent', { count }) });
  const [path] = useLocation();
  const askedAt = useRef(-Infinity);
  const gone = useRef(() => {});
  gone.current = () => toast({ text: t('water.drink_gone') });

  useEffect(() => {
    let open: Db | undefined;
    let closed = false;
    let unlisten = () => {};
    void (async () => {
      const d = await openUserDb(user.id);
      if (closed) return d.close();
      open = d;
      await d.put('kv', user, 'me');
      if (closed) return; // unmounted meanwhile: the cleanup closed it
      askedAt.current = performance.now(); // flush() below
      setDb(d);
      // Send the queue when the app comes back (ADR-0011 §4); the network coming back is below.
      // Not while a new version takes over: its reload sends the queue (updateApplied).
      const onVisible = () => {
        if (document.visibilityState !== 'visible' || updateApplied()) return;
        askedAt.current = performance.now();
        void flush(d).catch(() => {});
      };
      document.addEventListener('visibilitychange', onVisible);
      let stopMirror = () => {};
      unlisten = () => {
        document.removeEventListener('visibilitychange', onVisible);
        stopMirror();
      };
      try {
        const flushed = flush(d); // pulls at the end
        // The app's background runner gets a copy of the queue (ADR-0048 §5). Inline, as in outbox.ts.
        if (import.meta.env.MODE === 'native') {
          const { startMirror } = await import('../native/outboxMirror');
          if (closed) return;
          stopMirror = startMirror(d);
        }
        await flushed;
        await sendTimeZone(d).catch(() => {});
        await refreshMyProducts(d).catch(() => {});
        if (!closed)
          await prefetchThumbs(
            photoIds(
              await d.getAll('meals'),
              await d.getAll('recipes'),
              await d.getAll('drinks'),
              await d.getAll('drinkEntries'),
            ),
          );
      } catch {
        // Offline or server down: the local copy stays, flush() retries.
      }
    })();
    return () => {
      closed = true;
      unlisten();
      open?.close();
    };
  }, [user]);

  // Only reads: flush() here would step over the growing pause between its retries.
  useEffect(() => {
    if (!db || !REFRESH_PATHS.test(path)) return;
    refresh(db, askedAt);
  }, [db, path]);
  useEffect(() => {
    if (!db) return;
    const timer = setInterval(() => {
      void db.get('kv', 'people').then(
        (people) =>
          (people as Person[] | undefined)?.length && refresh(db, askedAt),
        () => {}, // closed by a user switch
      );
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [db]);

  // OCT-595 E-3: the drink of a queued entry was deleted, so the entry is dropped.
  useEffect(() => {
    const onGone = () => gone.current();
    addEventListener(DRINK_GONE, onGone);
    return () => removeEventListener(DRINK_GONE, onGone);
  }, []);

  // The network is back: send the queue, and say so once it is all sent (OCT-19 2.9).
  useEffect(() => {
    if (!db) return;
    let live = true;
    const onOnline = async () => {
      try {
        const before = await pendingCount(db);
        await flush(db);
        if (live && before > 0 && (await pendingCount(db)) === 0)
          synced.current(before);
      } catch {
        // Still offline or closed by a user switch: flush() retries.
      }
    };
    window.addEventListener('online', onOnline);
    return () => {
      live = false;
      window.removeEventListener('online', onOnline);
    };
  }, [db]);

  // Language and theme changed on another device arrive with a pull. Only applied here:
  // writing to the queue would send them back and loop.
  const current = useRef({ locale, setLocale });
  current.current = { locale, setLocale };
  useEffect(() => {
    if (!db) return;
    const apply = () =>
      db.get('kv', 'settings').then(
        (value) => {
          const s = value as AccountSettings | undefined;
          if (!s) return;
          if (s.locale !== current.current.locale)
            current.current.setLocale(s.locale);
          if (s.theme !== savedTheme()) applyTheme(s.theme);
        },
        () => {},
      ); // closed by a user switch
    void apply();
    return onChange(apply);
  }, [db]);

  if (!db) return null;
  return <DataContext value={db}>{children}</DataContext>;
}

/** Pulls when the app is on screen and online, unless it has just asked. */
function refresh(db: Db, askedAt: { current: number }) {
  if (
    document.visibilityState !== 'visible' ||
    !navigator.onLine ||
    updateApplied() ||
    performance.now() - askedAt.current < REFRESH_GAP_MS
  )
    return;
  askedAt.current = performance.now();
  void pull(db).catch(() => {}); // the next one tries again
}

/**
 * Tells the server this device's zone when it differs from the saved one, so "today" for tokens
 * follows the user (ADR-0027 §4). Not queued: the next start sends it again.
 */
async function sendTimeZone(db: Db) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const s = (await db.get('kv', 'settings')) as AccountSettings | undefined;
  if (!s || !timeZone || s.timeZone === timeZone) return;
  // Does not move settingsRev, so no pull brings it back: keep the answer locally.
  const saved = await api('/api/account/settings', accountSettingsSchema, {
    method: 'PATCH',
    body: { timeZone },
    userId: userIdOf(db),
  });
  await db.put('kv', { ...s, timeZone: saved.timeZone }, 'settings');
}

/** The user's database, for the actions in outbox.ts. */
export function useDb() {
  const db = useContext(DataContext);
  if (!db) throw new Error('data hook outside DataProvider');
  return db;
}

/** The last value each hook read, per database: a remount starts from it, not from empty. */
const lastRead = new WeakMap<Db, Map<string, unknown>>();

/**
 * Reads from the local database and re-reads after every change; undefined while loading.
 * `key`: the hook name and its params, unique across hooks; a remount shows its last read
 * value at once. `optional`: outside DataProvider (stories, view tests) it stays undefined
 * instead of throwing.
 */
function useLocal<T>(
  key: string,
  read: (db: Db) => Promise<T>,
  optional = false,
) {
  const db = useContext(DataContext);
  if (!db && !optional) throw new Error('data hook outside DataProvider');
  const [value, setValue] = useState(() =>
    db ? (lastRead.get(db)?.get(key) as T | undefined) : undefined,
  );
  useEffect(() => {
    if (!db) return;
    let live = true;
    // Reads overlap on bursts of changes: only the latest may land, or a stale one undoes it.
    let latest = 0;
    const load = () => {
      const n = ++latest;
      return read(db).then(
        (v) => {
          if (!live || n !== latest) return;
          let memo = lastRead.get(db);
          if (!memo) lastRead.set(db, (memo = new Map()));
          memo.set(key, v);
          setValue(() => v);
        },
        () => {}, // closed by a user switch
      );
    };
    void load();
    const off = onChange(load);
    return () => {
      live = false;
      off();
    };
  }, [db, key]);
  return value;
}

const byEatenAt = (a: Meal, b: Meal) => a.eatenAt.localeCompare(b.eatenAt);

/** Meals of one day (`YYYY-MM-DD`), by time eaten. */
export const useMeals = (date: string) =>
  useLocal(`meals:${date}`, async (db) =>
    (await db.getAllFromIndex('meals', 'localDate', date)).sort(byEatenAt),
  );

/** Meals from `from` to `to` inclusive, by time eaten. */
export const usePeriod = (from: string, to: string) =>
  useLocal(`period:${from}:${to}`, async (db) =>
    (
      await db.getAllFromIndex(
        'meals',
        'localDate',
        IDBKeyRange.bound(from, to),
      )
    ).sort(byEatenAt),
  );

/** Drink entries from `from` to `to` inclusive: their kcal count in the totals even with the module off (ADR-0028 §5). */
export const useDrinkEntries = (from: string, to: string) =>
  useLocal(`drinkEntries:${from}:${to}`, (db) =>
    db.getAllFromIndex('drinkEntries', 'date', IDBKeyRange.bound(from, to)),
  );

/** Any drink entry in the local copy: the Water card hint shows until the first one (OCT-147 1.6). */
export const useHasDrinkEntries = () =>
  useLocal(
    'hasDrinkEntries',
    async (db) => (await db.count('drinkEntries')) > 0,
  );

/** The user's own drinks in the local copy, any order; sync removes deleted ones (data/sync). */
export const useCustomDrinks = () =>
  useLocal('customDrinks', (db) => db.getAll('drinks'));

/** The photo of an own drink by its `custom:<id>` key; none outside DataProvider (stories, view tests). */
export const useDrinkPhoto = (key: string | null) =>
  useLocal('customDrinks', async (db) => db.getAll('drinks'), true)?.find(
    (d) => `custom:${d.id}` === key,
  )?.photoId ?? null;

/**
 * The shot of a drink entry (ADR-0091 §5): the server's preview, or the photo still waiting on this
 * device; undefined while it loads. The waiting one stays until the caller is gone or its entry
 * changes, so a sheet that keeps its entry keeps the picture when the upload ends.
 */
export function useEntryPhotoSrc(entry: StoredDrinkEntry | undefined) {
  const db = useContext(DataContext);
  const sent = usePhotoSrc(entry?.photo?.id);
  const key = entry?.photo ? undefined : entry?.photoKey;
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    if (!db || !key) return;
    let live = true;
    let url: string | undefined;
    void queuedPhoto(db, key)
      .catch(() => undefined)
      .then((blob) => {
        if (!live) return;
        url = blob && URL.createObjectURL(blob);
        setSrc(url ?? BROKEN_SRC);
      });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
      setSrc(undefined);
    };
  }, [db, key]);
  return key ? src : sent;
}

/**
 * Supplements of one day (ADR-0025 §1): those active on it, stopped ones with a mark that day
 * included, by list order; the day's doses and the progress over them.
 */
export const useSupplements = (date: string) =>
  useLocal(`supplements:${date}`, async (db) => {
    const doses = await db.getAllFromIndex('supplementDoses', 'date', date);
    const all = await db.getAll('supplements');
    return {
      supplements: all
        .filter((s) => activeOn(s, date, doses))
        .sort((a, b) => a.position - b.position),
      doses,
      progress: dayProgress(all, doses, date),
    };
  });

/** Every supplement in the local copy, stopped ones too, by list order (the list screen). */
export const useSupplementList = () =>
  useLocal('supplementList', async (db) =>
    (await db.getAll('supplements')).sort((a, b) => a.position - b.position),
  );

const supplementSchema = z.custom<Supplement>(
  (v) => typeof (v as Supplement | null)?.id === 'number',
);

/**
 * POST (new) or PATCH (`id`) /api/supplements, then the server's supplement into the local copy.
 * Online only (ADR-0025 §3): a failure throws and leaves the copy as it is.
 */
export async function saveSupplement(
  db: Db,
  ...[input, id]: [SupplementCreate] | [SupplementPatch, number]
) {
  const s = await api(
    id === undefined ? '/api/supplements' : `/api/supplements/${id}`,
    supplementSchema,
    { method: id === undefined ? 'POST' : 'PATCH', body: input },
  );
  await db.put('supplements', s);
  emitChange();
  return s;
}

/** PUT /api/supplements/order with every active supplement's id, then the new positions locally. */
export async function orderSupplements(db: Db, ids: number[]) {
  await api('/api/supplements/order', z.unknown(), {
    method: 'PUT',
    body: { ids },
  });
  const tx = db.transaction('supplements', 'readwrite');
  for (const [position, id] of ids.entries()) {
    const s = await tx.store.get(id);
    if (s) await tx.store.put({ ...s, position });
  }
  await tx.done;
  emitChange();
}

/** DELETE /api/supplements/:id, then it and its doses out of the local copy; a 404 means it is already gone. */
export async function deleteSupplement(db: Db, id: number) {
  try {
    await api(`/api/supplements/${id}`, z.unknown(), { method: 'DELETE' });
  } catch (err) {
    if (!(err instanceof ApiError && err.status === 404)) throw err;
  }
  const tx = db.transaction(['supplements', 'supplementDoses'], 'readwrite');
  await tx.objectStore('supplements').delete(id);
  const doses = tx.objectStore('supplementDoses');
  for (const d of await doses.getAll())
    if (d.supplementId === id) await doses.delete(d.clientId);
  await tx.done;
  emitChange();
}

/** Water goal history, by `fromDate`. */
export const useWaterGoals = () =>
  useLocal('waterGoals', (db) => db.getAll('waterGoals'));

/** One meal by clientId; null when it is not in the local copy. */
export const useMeal = (clientId: string) =>
  useLocal(
    `meal:${clientId}`,
    async (db) => (await db.get('meals', clientId)) ?? null,
  );

export const useSettings = () =>
  useLocal(
    'settings',
    async (db) =>
      (await db.get('kv', 'settings')) as AccountSettings | undefined,
  );

/** Linked people (ADR-0072); undefined while loading and until the first full sync. */
export const usePeople = () =>
  useLocal(
    'people',
    async (db) =>
      ((await db.get('kv', 'people')) as Person[] | undefined) ??
      ((await db.get('kv', 'fullSyncAt')) ? [] : undefined),
  );

/** What sharing a meal needs: its offers, newest first (ADR-0073 §5), and the linked people. */
export const useMealSharing = (clientId: string) =>
  useLocal(`sharing:${clientId}`, async (db) => ({
    splits: (await db.getAllFromIndex('splits', 'mealClientId', clientId))
      .filter((s) => !s.hidden)
      .reverse(),
    people: ((await db.get('kv', 'people')) as Person[] | undefined) ?? [],
  }));

/** The meal's offers for its row's badge; none outside DataProvider. */
export const useMealSplits = (clientId: string) =>
  useLocal(
    `splits:${clientId}`,
    (db) => db.getAllFromIndex('splits', 'mealClientId', clientId),
    true,
  );

export type SplitNews = Split & { meal: Meal };

/**
 * The user's offers that end or may end without being accepted, with their meals, the oldest
 * first. A waiting one is news once its time is over: check it with `statusOf` (ADR-0073 §5).
 */
export const useSplitNews = () =>
  useLocal('splitNews', async (db) => {
    const list: SplitNews[] = [];
    for (const split of await db.getAll('splits')) {
      if (split.seen || split.restored) continue;
      if (split.status === 'accepted' || split.status === 'recalled') continue;
      const meal = await db.get('meals', split.mealClientId);
      if (meal) list.push({ ...split, meal });
    }
    return list;
  });

/** Offers waiting for the user's answer, the oldest first (ADR-0073 §4). */
export const useOffers = () =>
  useLocal(
    'offers',
    async (db) => ((await db.get('kv', 'offers')) as Offer[] | undefined) ?? [],
  );

/** The weekly check-in's explanation row from sync or the last POST/GET (ADR-0058 §2). */
export const useCheckinExplanation = () =>
  useLocal(
    'checkinExplanation',
    async (db) =>
      ((await db.get('kv', 'checkinExplanation')) ??
        null) as CheckinExplanation | null,
  );

/** Keeps a POST or GET answer unless sync already brought a newer one. */
export async function saveExplanation(db: Db, row: CheckinExplanation | null) {
  const tx = db.transaction('kv', 'readwrite');
  const kept = (await tx.store.get('checkinExplanation')) as
    CheckinExplanation | undefined;
  if (row && !(kept && kept.updatedAt > row.updatedAt))
    await tx.store.put(row, 'checkinExplanation');
  await tx.done;
  emitChange();
}

/**
 * GET /api/ai/status, one request per screen online; offline (or while it loads) the last
 * answer stored on this device. `loading`: online and not answered yet; `ask` false: no request.
 * «AI on this device» off (ADR-0031 §6): no request, and every AI way in reads «not set up».
 */
export function useAiStatus(ask = true) {
  const db = useDb();
  const [deviceAi] = useDeviceAi(useUserId());
  const online = useOnline();
  const stored = useLocal(
    'aiStatus',
    // Cached by an older version: an old shape counts as none (OCT-581).
    (d) =>
      d.get('kv', 'aiStatus').then((v) => aiStatusSchema.safeParse(v).data),
  );
  // null: the request failed.
  const [fresh, setFresh] = useState<AiStatus | null>();
  useEffect(() => {
    if (!online || !ask || !deviceAi) return;
    let live = true;
    api('/api/ai/status', aiStatusSchema).then(
      (s) => {
        if (!live) return;
        setFresh(s);
        // Hooks that only read the stored answer (useIdeas) show their way in now, not on the next mount.
        db.put('kv', s, 'aiStatus').then(emitChange, () => {}); // closed by a user switch
      },
      () => live && setFresh(null),
    );
    return () => {
      live = false;
    };
  }, [db, online, ask, deviceAi]);
  const status = fresh ?? stored;
  if (!deviceAi)
    return {
      status: status && {
        ...status,
        recognition: 'not_configured' as const,
        interview: 'not_configured' as const,
      },
      loading: false,
      off: true,
    };
  return { status, loading: online && fresh === undefined, off: false };
}

/** GET /api/integrations into kv; every useIntegrations re-reads it, so one call refreshes all cards. */
export async function refreshIntegrations(db: Db) {
  const s = await api('/api/integrations', integrationsSchema);
  await db.put('kv', s, 'integrations').catch(() => {}); // closed by a user switch
  emitChange();
  return s;
}

/**
 * GET /api/integrations, kept in kv so offline shows the last known; undefined until either answers.
 * `refresh` false: only the kept copy, no request (e.g. until a sheet opens).
 */
export function useIntegrations(refresh = true) {
  const db = useDb();
  const online = useOnline();
  const stored = useLocal(
    'integrations',
    // Cached by an older version: fields added since would be missing (OCT-581).
    (d) =>
      d
        .get('kv', 'integrations')
        .then((v) => integrationsSchema.safeParse(v).data),
  );
  // Only for when kv can't be written; otherwise `stored` follows every refresh.
  const [fresh, setFresh] = useState<Integrations>();
  useEffect(() => {
    if (!online || !refresh) return;
    let live = true;
    refreshIntegrations(db).then(
      (s) => live && setFresh(s),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [db, online, refresh]);
  return stored ?? fresh;
}

/**
 * «My reports» (ADR-0030 §5): the list kept on this device, refreshed from GET /api/reports
 * online; undefined until either answers. `refresh` false: only the kept copy (the Week count).
 */
export function useReports(refresh = true) {
  const db = useDb();
  const online = useOnline();
  const stored = useLocal('reports', async (d) => ({
    list: await cachedReports(d),
    // Reports opened here: they open offline.
    cached: new Set(
      (await d.getAllKeys('reports')).filter((k) => typeof k === 'number'),
    ),
  }));
  const [fresh, setFresh] = useState<ReportListItem[] | null>();
  useEffect(() => {
    if (!online || !refresh) return;
    let live = true;
    listReports().then(
      (list) => {
        if (!live) return;
        setFresh(list);
        void cacheReports(db, list);
      },
      () => live && setFresh(null),
    );
    return () => {
      live = false;
    };
  }, [db, online, refresh]);
  return {
    reports: stored?.list ?? fresh ?? undefined,
    cached: stored?.cached ?? new Set<number>(),
    // GET failed with nothing kept: nothing to show until the connection is back.
    failed: fresh === null && !stored?.list,
  };
}

/**
 * Whether the admin forbade outbound requests (ADR-0034 §5). The user's own switch is
 * `settings.offEnabled`; this only reads `blocked`.
 */
export const useOutboundBlocked = () =>
  useIntegrations()?.barcode.blocked ?? false;

/** A profile never saved (what GET /api/profile answers for it). */
export const EMPTY_PROFILE: ProfileResponse = {
  profile: {
    sex: null,
    birthDate: null,
    heightCm: null,
    weightKg: null,
    activity: null,
    goal: null,
    targetWeightKg: null,
    deadline: null,
  },
  manual: null,
  rev: 0,
};

/**
 * Profile and manual norm from the local copy (ADR-0014 §5).
 * Undefined while loading and, online, until the first sync; offline before it — empty.
 */
export function useProfile() {
  const online = useOnline();
  const stored = useLocal('profile', async (db) => {
    const [profile, rev] = await Promise.all([
      db.get('kv', 'profile'),
      db.get('kv', 'rev'),
    ]);
    if (rev === undefined) return null; // never synced
    return (profile as ProfileResponse | undefined) ?? EMPTY_PROFILE;
  });
  if (stored === null) return online ? undefined : EMPTY_PROFILE;
  return stored;
}

/** The norm on `date` (`YYYY-MM-DD`): age moves with it (E-1.2). Null without one, undefined while loading. */
export function useNorm(date: string) {
  const p = useProfile();
  return p && effectiveNorm(p.profile, p.manual, date);
}

/** Remembered illustration per dish nameKey. */
export const useIllustrationChoices = () =>
  useLocal(
    'choices',
    async (db) =>
      ((await db.get('kv', 'choices')) as Choices | undefined) ?? {},
  );

/** Badge of one meal: `pending | error | synced`; none outside DataProvider. */
export const useMealStatus = (clientId: string) =>
  useLocal(`mealStatus:${clientId}`, (db) => mealStatus(db, clientId), true);

/** An edit waiting for a choice: the local meal, when it was edited here, and theirs or the delete. */
export type MealConflict = {
  mine: Meal;
  editedAt?: number;
  conflict: Conflict;
};

/** Edits waiting for a choice against a newer edit or a delete, in queue order. */
export const useConflicts = () =>
  useLocal('conflicts', async (db) => {
    const list: MealConflict[] = [];
    for (const op of await db.getAll('outbox')) {
      const mine = await db.get('meals', op.clientId);
      if (op.conflict && op.kind === 'patchMeal' && mine)
        list.push({ mine, editedAt: op.body.editedAt, conflict: op.conflict });
    }
    return list;
  });

/** The code the server refused the meal with, null when it did not. */
export const useMealError = (clientId: string) =>
  useLocal(`mealError:${clientId}`, (db) => mealError(db, clientId));

/** The weight diary by date ascending, each weighing with its queue state (as a meal badge). */
export const useWeighings = () =>
  useLocal('weighings', async (db) => {
    const [weighings, ops] = await Promise.all([
      db.getAll('weighings'),
      db.getAll('outbox'),
    ]);
    const state = new Map<string, MealStatus>();
    for (const o of ops)
      if (state.get(o.clientId) !== 'error')
        state.set(o.clientId, o.error ? 'error' : 'pending');
    return weighings.map((w) => ({
      ...w,
      status: state.get(`weighing:${w.date}`) ?? ('synced' as MealStatus),
    }));
  });

/** Recently logged first (AC-7.2); never logged ones after them, last edited first. */
export const byLastLogged = (a: Recipe, b: Recipe) =>
  (b.lastLoggedAt ?? '').localeCompare(a.lastLoggedAt ?? '') ||
  b.updatedAt.localeCompare(a.updatedAt);

/** Recipes from the local copy (ADR-0023 §4), recently logged first. */
export const useRecipes = () =>
  useLocal('recipes', async (db) =>
    (await db.getAll('recipes')).sort(byLastLogged),
  );

/**
 * Another person's recipe with their name. Read by its own hooks only, so that it never gets into
 * the history or the export (ADR-0075 §2). Of a portion of it picked in a photo question only what
 * the row shows goes to the AI, never the ingredients or the author (ADR-0096 §1).
 */
export type OtherRecipe = Recipe & { personId: number; author: string };

const withAuthor = (r: StoredSharedRecipe, author: string): OtherRecipe => ({
  ...r,
  author,
  // Not shared: they would tell when the author eats and edits.
  lastLoggedAt: null,
  updatedAt: '',
});

/** Recipes opened to the user by others, by author, then by name. */
export const useOtherRecipes = () =>
  useLocal('otherRecipes', async (db) => {
    const people = ((await db.get('kv', 'people')) ?? []) as Person[];
    const names = new Map(people.map((p) => [p.id, p.name]));
    return (await db.getAll('sharedRecipes'))
      .flatMap((r) => {
        const author = names.get(r.personId);
        return author === undefined ? [] : [withAuthor(r, author)];
      })
      .sort(
        (a, b) =>
          a.author.localeCompare(b.author) ||
          a.personId - b.personId ||
          a.name.localeCompare(b.name),
      );
  });

/** One of them; without `recipe` it is gone or closed, or, with `loading`, not here yet. */
export const useOtherRecipe = (personId: number, id: number) =>
  useLocal(`otherRecipe:${personId}:${id}`, async (db) => {
    const people = (await db.get('kv', 'people')) as Person[] | undefined;
    const person = people?.find((p) => p.id === personId);
    const stored = person && (await db.get('sharedRecipes', [personId, id]));
    const cursors = ((await db.get('kv', 'sharedCursors')) ??
      {}) as SharedCursors;
    return {
      recipe: stored && withAuthor(stored, person.name),
      loading: people
        ? !!person?.sharesWithMe.recipes &&
          cursors[personId] === undefined &&
          !loadEnded(db, personId)
        : !(await db.get('kv', 'fullSyncAt')),
    };
  });

/** What is at home (ADR-0055 §4), from the local copy, by name. */
export const useFridge = () =>
  useLocal('fridgeItems', async (db) =>
    (await db.getAll('fridgeItems')).sort((a, b) =>
      a.name.localeCompare(b.name),
    ),
  );

export type { FridgeChoice };

/** A fridge opened to the user; no `items`: not loaded yet, `failed`: the last try did not bring it. */
export type OtherFridge = {
  id: number;
  name: string;
  items?: FridgeItem[];
  failed: boolean;
};

/**
 * The own fridge and the ones opened to the user, by name, in one read (ADR-0075 §4). `synced`: the
 * own one is complete; `empty`: nothing in the own one, cooked dishes included, counted only when
 * there are others; `with`: who else runs the own one; `mutual`: the hint for fridges opened to
 * each other is not closed yet (E-1); `names`: everyone linked, by their id.
 */
export const useFridges = () =>
  useLocal('fridges', async (db) => {
    const byName = (a: { name: string }, b: { name: string }) =>
      a.name.localeCompare(b.name);
    const people = ((await db.get('kv', 'people')) as Person[]) ?? [];
    const reads = ((await db.get('kv', 'fridgeReads')) ?? {}) as FridgeReads;
    const seen = ((await db.get('kv', 'mutualSeen')) ?? []) as number[];
    const shared = await db.getAll('sharedFridge');
    const own = (await db.getAll('fridgeItems')).sort(byName);
    const others = people.filter((p) => p.sharesWithMe.fridge).sort(byName);
    return {
      choice: (await db.get('kv', 'fridgeChoice')) as FridgeChoice | undefined,
      synced: !!(await db.get('kv', 'fullSyncAt')),
      own,
      empty:
        !own.length &&
        !!others.length &&
        !(await readyLeft(db)).some((r) => r.person === undefined),
      others: others.map((p): OtherFridge => ({
        id: p.id,
        name: p.name,
        items: reads[p.id]
          ? shared.filter((i) => i.personId === p.id).sort(byName)
          : undefined,
        failed: loadFailed(db, p.id),
      })),
      with: people
        .filter((p) => p.shares.fridge)
        .map(({ id, name }) => ({ id, name })),
      mutual: mutualIds(people).some((id) => !seen.includes(id)),
      names: new Map(people.map((p) => [p.id, p.name])),
    };
  });

/** People whose fridge is open to the user and the other way round. */
const mutualIds = (people: Person[]) =>
  people
    .filter((p) => p.shares.fridge && p.sharesWithMe.fridge)
    .map((p) => p.id);

/** Whether this person's fridge is still open to the user, by the local copy. */
export const isFridgeOpen = async (db: Db, id: number) =>
  (((await db.get('kv', 'people')) ?? []) as Person[]).some(
    (p) => p.id === id && p.sharesWithMe.fridge,
  );

/** «Got it» of the hint, on this device: it comes back only for another person. */
export async function closeMutual(db: Db) {
  const people = ((await db.get('kv', 'people')) ?? []) as Person[];
  const seen = ((await db.get('kv', 'mutualSeen')) ?? []) as number[];
  await db.put(
    'kv',
    [...new Set([...seen, ...mutualIds(people)])],
    'mutualSeen',
  );
  emitChange();
}

/** Remembers which fridge is open, on this device. */
export async function chooseFridge(db: Db, choice: FridgeChoice) {
  await db.put('kv', choice, 'fridgeChoice');
  emitChange();
}

/** Products kept on this device (ADR-0034 §7) by code: own ones carry `savedAt`. */
export const useProducts = () =>
  useLocal(
    'products',
    async (db) =>
      new Map((await db.getAll('products')).map((p) => [p.code, p])),
  );

/** A day's active energy (ADR-0048 §7); null when the phone sent none. */
export const useEnergyDay = (date: string) =>
  useLocal(
    `energy:${date}`,
    async (db) => (await db.get('energyDays', date)) ?? null,
  );

/** Active energy from `from` to `to` inclusive, by date; only the days the phone sent. */
export const useEnergyDays = (from: string, to: string) =>
  useLocal(`energy:${from}:${to}`, (db) =>
    db.getAll('energyDays', IDBKeyRange.bound(from, to)),
  );

/** One recipe; null when it is not in the local copy (deleted, wrong id). */
export const useRecipe = (id: number) =>
  useLocal(`recipe:${id}`, async (db) => (await db.get('recipes', id)) ?? null);

/** The stored check of a recipe against the diet (ADR-0078), stale ones too; null when there is none. */
export const useRecipeCheck = (id: number) =>
  useLocal(
    `recipeCheck:${id}`,
    async (db) => (await db.get('recipeChecks', id)) ?? null,
  );

/** A kept dish with what is left of it now and the grams of its latest portion. */
export type ReadyLeft = {
  dish: ReadyDish;
  leftG: number;
  lastG?: number | null;
  /** Whose fridge it is in, when not the user's own, and that person's name. */
  person?: number;
  whose?: string;
  /** Others use this fridge too: what changes here changes for everyone (AC-C.36). */
  shared?: boolean;
  /** Who cooked it, when not the user and known to them (AC-C.6). */
  by?: string;
};

/**
 * Visible leftovers in every fridge open to the user (ADR-0047 §5), oldest cooked first;
 * `recipeId` narrows to one recipe. Counted from local meals, unsent ones included, so logging
 * offline subtracts at once; the portions of others are out of `poolG` already (ADR-0075 §5).
 * `without`: the client id of a meal being edited — its portions are not counted, and the dishes
 * it finished are in the list (OCT-1565).
 */
async function readyLeft(
  db: Db,
  recipeId?: number,
  without?: string,
): Promise<ReadyLeft[]> {
  const people = ((await db.get('kv', 'people')) ?? []) as Person[];
  const names = new Map(people.map((p) => [p.id, p.name]));
  const mine = { shared: people.some((p) => p.shares.fridge) };
  const dishes = [
    ...(await db.getAll('readyDishes')).map((dish) => ({ dish, ...mine })),
    ...(await db.getAll('sharedReady')).map(({ personId, ...dish }) => ({
      dish,
      shared: true,
      person: personId,
      whose: names.get(personId),
    })),
  ].filter(({ dish }) => recipeId === undefined || dish.recipeId === recipeId);
  if (!dishes.length) return [];
  // shortcut: one pass over all meals per change, no index; add one if history gets slow.
  const meals = (await db.getAll('meals')).sort((a, b) =>
    a.eatenAt.localeCompare(b.eatenAt),
  );
  const portions = (ms: Meal[]) =>
    ms.flatMap((m) => m.items.filter((i) => i.readyDishId != null));
  const items = portions(meals.filter((m) => m.clientId !== without));
  const own = new Set(
    portions(meals.filter((m) => m.clientId === without)).map(
      (i) => i.readyDishId,
    ),
  );
  // Eaten order, so the last one set wins: a dish without servings starts from it.
  const last = new Map(items.map((i) => [i.readyDishId!, i.grams]));
  return dishes
    .map((r) => ({
      ...r,
      leftG: readyLeftG(r.dish, items),
      lastG: last.get(r.dish.id) ?? null,
      by:
        typeof r.dish.addedBy === 'number'
          ? names.get(r.dish.addedBy)
          : undefined,
    }))
    .filter(
      ({ dish, leftG }) =>
        readyVisible(dish, leftG) ||
        (own.has(dish.id) && dish.discardedAt === null),
    )
    .sort((a, b) => a.dish.cookedAt.localeCompare(b.dish.cookedAt));
}

/** `readyLeft` of all fridges; for the chosen one only — useChosenReady. */
export const useReadyDishes = (recipeId?: number, without?: string) =>
  useLocal(`readyDishes:${recipeId ?? ''}:${without ?? ''}`, (db) =>
    readyLeft(db, recipeId, without),
  );

/**
 * Grams of servings from ready dish `id` in queued meal creates, refused ones included
 * (they are resent).
 * shortcut: queued patchMeal/deleteMeal of a sent meal are not counted, and a create the
 * outbox sends between this read and the PATCH counts twice; rare, revisit if it shows up.
 */
export const unsentReadyG = (ops: Op[], id: number) =>
  ops.reduce(
    (sum, o) =>
      o.kind === 'createMeal'
        ? o.body.items.reduce(
            (s, i) =>
              'readyDishId' in i && i.readyDishId === id
                ? s + i.grams + (i.givenG ?? 0)
                : s,
            sum,
          )
        : sum,
    0,
  );

/** A press this long after a failed one is a new action, not its retry. */
export const RETRY_MS = 10 * 60_000;
type Attempt = { key: string; clientId: string; at: number };
const attempts = new WeakMap<Db, Map<string, Attempt>>();

/**
 * Sends `body` with a `clientId`: the same one when the last request of this `slot` failed with the
 * same data, as its answer may have been lost (ADR-0075 §4). Other data is another request.
 */
async function once<T>(
  db: Db,
  slot: string,
  body: object,
  send: (body: object) => Promise<T>,
) {
  let slots = attempts.get(db);
  if (!slots) attempts.set(db, (slots = new Map<string, Attempt>()));
  const key = JSON.stringify(body);
  const last = slots.get(slot);
  const clientId =
    last?.key === key && Date.now() - last.at < RETRY_MS
      ? last.clientId
      : uuid();
  slots.set(slot, { key, clientId, at: Date.now() });
  const res = await send({ ...body, clientId });
  slots.delete(slot);
  return res;
}

/** The dish as the server has it when `err` says that its leftovers changed since the edit started. */
export const readyConflict = (err: unknown) =>
  err instanceof ApiError && err.code === 'fridge_conflict'
    ? readyDishSchema.safeParse(err.details).data
    : undefined;

/**
 * POST or PATCH /api/ready-dishes, then the server's dish into the local copy at once,
 * so «Left ≈» shows without waiting for a sync. A failure throws (online only).
 * `person`: in whose fridge, none: the own one.
 */
export async function saveReadyDish(
  db: Db,
  body: ReadyDishInput | ReadyDishPatch,
  id?: number,
  person?: number,
) {
  const store = async (dish: ReadyDish) => {
    if (person === undefined) await db.put('readyDishes', dish);
    else await storeSharedReady(db, person, dish);
    emitChange();
  };
  const path = `/api/ready-dishes${id ? `/${id}` : ''}${person === undefined ? '' : `?person=${person}`}`;
  // The server subtracts only the servings it has: add the unsent ones (ADR-0047 §3).
  // Read right before the request to keep the window short.
  if (id && 'leftG' in body)
    body = {
      ...body,
      leftG: Math.min(
        COOKED_G_MAX,
        body.leftG + unsentReadyG(await db.getAll('outbox'), id),
      ),
    };
  const recipe = 'recipeId' in body ? body : undefined;
  const dish = await byRecipe(db, recipe, person, () =>
    id
      ? api(path, readyDishSchema, { method: 'PATCH', body }).catch(
          async (err: unknown) => {
            const now = readyConflict(err);
            if (now) await store(now);
            throw err;
          },
        )
      : // The path is the slot: the same dish for two fridges is two requests.
        once(db, path, body, (body) =>
          api(path, readyDishSchema, { method: 'POST', body }),
        ),
  );
  await store(dish);
  return dish;
}

/** `person`: whose fridge, by the user's link; none: the own one (ADR-0075 §4). */
const fridgePath = (person: number | undefined, path = '') =>
  `/api/fridge/items${path}${person === undefined ? '' : `?person=${person}`}`;

/**
 * The server's item into the local copy of the fridge it is in; a repeated request may answer with
 * one removed since. `edit`: the item was there before the request.
 */
async function storeFridgeItem(
  db: Db,
  item: FridgeItem,
  person?: number,
  edit = false,
) {
  if (person !== undefined) return storeSharedItem(db, person, item, edit);
  if (item.deletedAt) await db.delete('fridgeItems', item.id);
  else await db.put('fridgeItems', item);
}

/**
 * Runs a write in a fridge. In another person's one a failure may mean that the access was closed
 * (a 404) or that the answer was lost: the list of people and what they opened are read anew.
 */
export async function inFridge<T>(
  db: Db,
  person: number | undefined,
  write: () => Promise<T>,
) {
  try {
    return await write();
  } catch (err) {
    if (person !== undefined) void pullFresh(db).catch(() => {});
    throw err;
  }
}

/** Another person's recipe was deleted, hidden or closed before it was cooked or copied. */
export class RecipeGone extends Error {}

/** `inFridge` for a write by a recipe: a 404 with another person's one may be about the recipe. */
async function byRecipe<T>(
  db: Db,
  recipe: { recipeId: number; recipePersonId?: number } | undefined,
  person: number | undefined,
  write: () => Promise<T>,
) {
  try {
    return await inFridge(db, person, write);
  } catch (err) {
    if (
      recipe?.recipePersonId !== undefined &&
      err instanceof ApiError &&
      err.status === 404 &&
      !(await readRecipe(db, recipe.recipePersonId, recipe.recipeId).catch(
        () => true,
      ))
    )
      throw new RecipeGone();
    throw err;
  }
}

// The path is the slot of `once`: the same items for two fridges are two requests.
const postFridgeItems = (db: Db, items: FridgeItemInput[], person?: number) =>
  once(db, fridgePath(person), { items }, (body) =>
    api(fridgePath(person), z.array(fridgeItemSchema).length(items.length), {
      method: 'POST',
      body,
    }),
  );

/** PUT from `base`; an item changed since that does not touch the same fields is edited once more. */
async function putFridgeItem(
  db: Db,
  input: FridgeItemUpdate,
  base: FridgeItem,
  person?: number,
) {
  const put = (body: FridgeItemUpdate, from: FridgeItem) =>
    api(fridgePath(person, `/${from.id}`), fridgeItemSchema, {
      method: 'PUT',
      body: { ...body, baseRev: from.fridgeRev ?? 0 },
    });
  try {
    return await put(input, base);
  } catch (err) {
    const now = fridgeConflict(err);
    if (!now) throw err;
    await storeFridgeItem(db, now, person, true);
    emitChange();
    const { update, conflicts } = mergeFridgeEdit(base, input, now);
    if (conflicts.length) throw err;
    return await put(update, now);
  }
}

/**
 * POST (new) or PUT /api/fridge/items, then the server's item into the local copy.
 * Online only (ADR-0055 §4): a failure throws and leaves the copy as it is; 409 `fridge_conflict`
 * says that someone changed the same fields (fridgeConflict).
 */
export async function saveFridgeItem(
  db: Db,
  // A new item needs its amount; an edit of an item, as it was opened, sends it only when changed (OCT-885).
  ...[input, base, person]:
    | [FridgeItemInput, undefined?, number?]
    | [FridgeItemUpdate, FridgeItem, number?]
) {
  return inFridge(db, person, async () => {
    const item = base
      ? await putFridgeItem(db, input, base, person)
      : (await postFridgeItems(db, [input], person))[0]!;
    await storeFridgeItem(db, item, person, !!base);
    emitChange();
    return item;
  });
}

/**
 * «Add N items» from a photo (OCT-829): new items in one POST, then an add per match (OCT-876: the
 * server sums, so an unsynced change there survives), each into the local copy as it lands.
 * A failure isn't rolled back: the copy is pulled again and the error thrown.
 */
export async function addFridgeItems(
  db: Db,
  creates: FridgeItemInput[],
  adds: { id: number; qty: number }[],
  person?: number,
) {
  return inFridge(db, person, async () => {
    try {
      if (creates.length) {
        for (const item of await postFridgeItems(db, creates, person))
          await storeFridgeItem(db, item, person);
        emitChange();
      }
      for (const a of adds) {
        const path = fridgePath(person, `/${a.id}/add`);
        const item = await once(db, path, { qty: a.qty }, (body) =>
          api(path, fridgeItemSchema, { method: 'POST', body }),
        );
        await storeFridgeItem(db, item, person, true);
        emitChange();
      }
    } catch (err) {
      if (person === undefined) await pull(db).catch(() => {});
      throw err;
    }
  });
}

/** The items of a fridge as they are on the server now; throws when they could not be read. */
export async function refreshFridge(
  db: Db,
  person?: number,
): Promise<FridgeItem[]> {
  if (person !== undefined) return readFridge(db, person);
  await pullFresh(db);
  return db.getAll('fridgeItems');
}

const cooksPath = (person: number | undefined, path = '') =>
  `/api/cooks${path}${person === undefined ? '' : `?person=${person}`}`;

/**
 * «Use up ingredients» (ADR-0055 §3): POST /api/cooks, online only, throws on failure.
 * The new amounts come with the next sync, pulled right away.
 */
export function cook(db: Db, input: CookInput, person?: number) {
  return byRecipe(db, input, person, async () => {
    // The path is the slot: the same cooking from two fridges is two requests.
    const path = cooksPath(person);
    const done = await once(db, path, input, (body) =>
      api(path, cookSchema, { method: 'POST', body }),
    );
    void pullFresh(db).catch(() => {});
    return done;
  });
}

/** «Cooking, last 7 days» (OCT-791 M): online only, newest first. */
export function listCooks(person?: number, days = 7) {
  return api(
    `/api/cooks?days=${days}${person === undefined ? '' : `&person=${person}`}`,
    z.array(cookSchema),
  );
}

/** Undo of a cook: the amounts come back through sync; the kept dish isn't touched. */
export function undoCook(db: Db, id: number, person?: number) {
  return inFridge(db, person, async () => {
    const done = await api(cooksPath(person, `/${id}/undo`), cookSchema, {
      method: 'POST',
    });
    void pullFresh(db).catch(() => {});
    return done;
  });
}

/**
 * DELETE /api/fridge/items/:id, then out of the local copy. In the own fridge a 404 is already gone;
 * in another person's it means that the access was closed, as an item removed there answers 204.
 */
export function deleteFridgeItem(db: Db, id: number, person?: number) {
  return inFridge(db, person, async () => {
    try {
      await api(fridgePath(person, `/${id}`), z.unknown(), {
        method: 'DELETE',
      });
    } catch (err) {
      const gone = err instanceof ApiError && err.status === 404;
      if (!gone || person !== undefined) throw err;
    }
    if (person !== undefined) await dropSharedItem(db, person, id);
    else await db.delete('fridgeItems', id);
    emitChange();
  });
}

/** «Undo» after a delete: the item comes back with the amount it had. */
export function restoreFridgeItem(db: Db, id: number, person?: number) {
  return inFridge(db, person, async () => {
    const path = fridgePath(person, `/${id}/restore`);
    const item = await api(path, fridgeItemSchema, { method: 'POST' });
    await storeFridgeItem(db, item, person);
    emitChange();
  });
}

/** Diary entries still on this device: what is left of the cooked dishes is not known to the server. */
export class UnsentPortions extends Error {}

/** A portion of a cooked dish the server may not count: unsent, refused or in conflict. */
async function hasUnsentPortions(db: Db) {
  for (const op of await db.getAll('outbox')) {
    if (!MEAL_OPS.includes(op.kind)) continue;
    // A deleted meal has no local copy to tell its dishes.
    if (!op.error && !op.conflict) return true;
    const items = [
      ...((await db.get('meals', op.clientId))?.items ?? []),
      ...(op.kind === 'createMeal' ? op.body.items : []),
    ];
    if (items.some((i) => 'readyDishId' in i && i.readyDishId != null))
      return true;
  }
  return false;
}

const transferPath = (person: number, path = '') =>
  `/api/fridge/transfer${path}?person=${person}`;
const transferResult = z.object({ items: z.number(), dishes: z.number() });

/**
 * «Move mine here» (ADR-0075 §6): all or nothing, online only. The queue goes first, as the server
 * moves what is left by the portions it has. `clientId` is for the undo.
 */
export function transferFridge(db: Db, person: number) {
  return inFridge(db, person, async () => {
    await flush(db).catch(() => {});
    if (await hasUnsentPortions(db)) throw new UnsentPortions();
    const path = transferPath(person);
    try {
      const done = await once(db, path, {}, async (body) => ({
        ...(await api(path, transferResult, { method: 'POST', body })),
        clientId: (body as { clientId: string }).clientId,
      }));
      await refreshBoth(db, person);
      return done;
    } catch (err) {
      // The sheet counts the free places from the local copy.
      if (err instanceof ApiError && err.code === 'limit_reached')
        await refreshBoth(db, person);
      throw err;
    }
  });
}

/** Brings back what is still there: maybe less than was moved. */
export function undoTransfer(db: Db, person: number, clientId: string) {
  return inFridge(db, person, async () => {
    const back = await api(transferPath(person, '/undo'), transferResult, {
      method: 'POST',
      body: { clientId },
    });
    await refreshBoth(db, person);
    return back;
  });
}

/** The own fridge and this person's as they are on the server; a failure leaves the copies. */
export async function refreshBoth(db: Db, person: number) {
  await pullFresh(db).catch(() => {});
  await readFridge(db, person).catch(() => {});
}

/**
 * DELETE /api/recipes/:id, then out of the local copy. A 404 means it is already gone
 * (another device): drop it too. Any other failure leaves the copy as it is and throws.
 */
export async function deleteRecipe(db: Db, id: number) {
  try {
    await api(`/api/recipes/${id}`, z.unknown(), { method: 'DELETE' });
  } catch (err) {
    if (!(err instanceof ApiError && err.status === 404)) throw err;
  }
  const tx = db.transaction(['recipes', 'recipeChecks'], 'readwrite');
  await tx.objectStore('recipes').delete(id);
  await tx.objectStore('recipeChecks').delete(id);
  await tx.done;
  emitChange();
}

/**
 * «Save to my recipes» (ADR-0075 §3): POST, online only, then the new recipe with a sync. Returns its
 * id, none when the sync did not bring it yet. `again`: one more copy next to the one there is.
 */
export async function copyRecipe(
  db: Db,
  personId: number,
  recipeId: number,
  again?: boolean,
) {
  const path = `/api/people/${personId}/recipes/${recipeId}/copy`;
  try {
    const { recipeId: id } = await byRecipe(
      db,
      { recipeId, recipePersonId: personId },
      undefined,
      () =>
        once(db, path, { again }, (body) =>
          api(path, z.object({ recipeId: z.number() }), {
            method: 'POST',
            body,
          }),
        ),
    );
    await pullFresh(db).catch(() => {});
    return (await db.get('recipes', id))?.id;
  } catch (err) {
    // A copy made on another device, or a newer version of the recipe.
    if (err instanceof ApiError && err.status === 409)
      await pullFresh(db).catch(() => {});
    throw err;
  }
}

/** «Hide from others»: PUT, online only, then the server's recipe into the local copy. */
export async function hideRecipe(db: Db, id: number, hidden: boolean) {
  const recipe = await api(
    `/api/recipes/${id}/hidden`,
    z.custom<Recipe>((v) => typeof (v as Recipe | null)?.id === 'number'),
    { method: 'PUT', body: { hidden } },
  );
  await db.put('recipes', recipe);
  emitChange();
}

/** The recipe was saved on another device since the edit started (409). */
export const isRecipeChanged = (err: unknown) =>
  err instanceof ApiError && err.code === 'recipe_changed';

/**
 * «Estimate fiber and vitamins» (ADR-0063 §3): POST /api/ai/recipes/:id/micros, then the
 * server's recipe into the local copy; on 409 the newer version is pulled first.
 */
export async function estimateRecipeMicros(db: Db, id: number) {
  let recipe: Recipe;
  try {
    recipe = await api(
      `/api/ai/recipes/${id}/micros`,
      z.custom<Recipe>((v) => typeof (v as Recipe | null)?.id === 'number'),
      { method: 'POST' },
    );
  } catch (err) {
    if (isRecipeChanged(err)) await pull(db).catch(() => {});
    throw err;
  }
  await db.put('recipes', recipe);
  emitChange();
}

/**
 * «Check against my restrictions» (ADR-0078 §3): POST /api/ai/recipes/:id/check. Kept only while the
 * recipe and the restrictions are; an answer not for what is here means the server has newer data.
 * `personId`: another person's recipe, kept only while they allow it (§6).
 */
export async function checkRecipe(db: Db, id: number, personId?: number) {
  const theirs = personId !== undefined;
  const refresh = async () => {
    await pullFresh(db).catch(() => {});
    // A sync brings the recipes of others in the background: wait, or the old one shows as changed.
    if (theirs) await readRecipe(db, personId, id).catch(() => {});
  };
  let check: RecipeCheck;
  try {
    check = await api(
      theirs
        ? `/api/ai/people/${personId}/recipes/${id}/check`
        : `/api/ai/recipes/${id}/check`,
      z.custom<RecipeCheck>((v) =>
        Array.isArray((v as RecipeCheck | null)?.items),
      ),
      { method: 'POST' },
    );
  } catch (err) {
    // No such recipe, permission, ingredients or restrictions on the server any more.
    if (err instanceof ApiError && (err.status === 400 || err.status === 404))
      await refresh();
    throw err;
  }
  const tx = db.transaction(
    ['recipes', 'sharedRecipes', 'kv', 'recipeChecks'],
    'readwrite',
  );
  const recipe = await (theirs
    ? tx.objectStore('sharedRecipes').get([personId, id])
    : tx.objectStore('recipes').get(id));
  const kv = tx.objectStore('kv');
  const diet = ((await kv.get('profile')) as ProfileResponse | undefined)?.diet;
  const people = theirs && ((await kv.get('people')) as Person[] | undefined);
  const allowed =
    !theirs ||
    (people || []).some(
      (p) => p.id === personId && p.sharesWithMe.recipeChecks,
    );
  const kept = recipe && allowed && diet && hasDiet(diet);
  if (kept) await tx.objectStore('recipeChecks').put(check);
  await tx.done;
  emitChange();
  if (!kept || recipeCheckState(check, recipe.ingredients, diet) !== 'fresh')
    await refresh();
  // Closed while it was asked: the answer must not show either.
  if (theirs && !kept) throw new ApiError(404, 'not_found');
  return check;
}

/**
 * «Estimate vitamins and minerals» of a day (ADR-0074 §7): the queue goes first, as the server raises
 * `editRev` and a late edit would become a conflict; an edit of the day still unsent — no request.
 */
export async function estimateDayMicros(db: Db, date: string) {
  await flush(db).catch(() => {});
  for (const op of await db.getAll('outbox')) {
    if (!MEAL_OPS.includes(op.kind) || op.error || op.conflict) continue;
    // A deleted meal has no local copy to tell its day.
    const meal = await db.get('meals', op.clientId);
    if (!meal || meal.localDate === date) throw new ApiError(0, 'network');
  }
  const done = await api(
    '/api/ai/day-micros',
    z.custom<DayMicrosResponse>((v) =>
      Array.isArray((v as DayMicrosResponse | null)?.edited),
    ),
    { method: 'POST', body: { date } },
  );
  // Saved on the server: a failed pull is not a failed estimate, the next one brings it.
  await pullFresh(db).catch(() => {});
  return done;
}
const MEAL_OPS: Op['kind'][] = ['createMeal', 'patchMeal', 'deleteMeal'];

/**
 * POST (new) or PUT (`base`, the version the edit started from) /api/recipes, then the
 * server's recipe into the local copy. A failure throws and leaves the copy as it is;
 * a newer version on the server is pulled first.
 */
export async function saveRecipe(
  db: Db,
  input: RecipeInput,
  base?: Pick<Recipe, 'id' | 'updatedAt'>,
) {
  let recipe: Recipe;
  try {
    recipe = await api(
      base ? `/api/recipes/${base.id}` : '/api/recipes',
      z.custom<Recipe>((v) => typeof (v as Recipe | null)?.id === 'number'),
      base
        ? { method: 'PUT', body: { ...input, updatedAt: base.updatedAt } }
        : { method: 'POST', body: input },
    );
  } catch (err) {
    if (isRecipeChanged(err)) await pull(db).catch(() => {});
    throw err;
  }
  await db.put('recipes', recipe);
  emitChange();
  return recipe;
}

/**
 * POST (new) or PATCH (`id`) /api/drinks, then the server's drink into the local copy.
 * Past entries keep their snapshot (AC-3.10). A failure throws and leaves the copy as it is.
 */
export async function saveDrink(db: Db, input: DrinkInput, id?: number) {
  const drink = await api(
    id === undefined ? '/api/drinks' : `/api/drinks/${id}`,
    z.custom<Drink>((v) => typeof (v as Drink | null)?.id === 'number'),
    { method: id === undefined ? 'POST' : 'PATCH', body: input },
  );
  await db.put('drinks', drink);
  emitChange();
  return drink;
}

/** DELETE /api/drinks/:id, then out of the local copy; a 404 means it is already gone. */
export async function deleteDrink(db: Db, id: number) {
  try {
    await api(`/api/drinks/${id}`, z.unknown(), { method: 'DELETE' });
  } catch (err) {
    if (!(err instanceof ApiError && err.status === 404)) throw err;
  }
  await db.delete('drinks', id);
  emitChange();
}

/**
 * PUT /api/water/goal from `date` on (AC-4.3, 4.5), then that day's row into the local copy;
 * null resets to the reference. Online only: a failure throws and leaves the copy as it is.
 */
export async function putWaterGoal(
  db: Db,
  date: string,
  goalMl: number | null,
) {
  await api('/api/water/goal', z.unknown(), {
    method: 'PUT',
    body: { date, goalMl },
  });
  await db.put('waterGoals', { fromDate: date, goalMl });
  emitChange();
}

export type HistoryDish = Nutrients & {
  name: string;
  grams: number;
  unit?: DishUnit;
  eatenAt: string;
  /** Logged from the food database (ADR-0042 §5). */
  foodId?: string;
  /** A dish with parts, as it was logged (ADR-0084 §9). */
  parts?: MealItem[];
};

/** `times`: how many times in the window; `byMeal`: the same per meal type. */
export type FrequentDish = HistoryDish & {
  times: number;
  byMeal: Partial<Record<MealType, number>>;
};

/**
 * Every reusable dish of the local diary, newest first: items with grams, no drink recipe
 * servings. Callers keep the first (latest) one per name. `whole`: a dish with parts is one, not its parts.
 */
async function diaryDishes(
  db: Db,
  whole = false,
): Promise<(HistoryDish & { mealType: MealType })[]> {
  // shortcut: reads every local meal per call; add an index if long diaries get slow.
  const meals = (await db.getAll('meals')).sort((a, b) =>
    b.eatenAt.localeCompare(a.eatenAt),
  );
  // A drink recipe's serving logged as a meal is a drink, not a dish to reuse (ADR-0046 §5).
  const drinks = new Set(
    (await db.getAll('recipes')).filter((r) => r.isDrink).map((r) => r.id),
  );
  return meals.flatMap((m) =>
    (whole ? wholeDishes(m.items) : m.items).flatMap((i) => {
      const { name, grams, unit, kcal, proteinG, fatG, carbsG } = i;
      const parts = 'parts' in i ? i.parts : undefined;
      const row = 'parts' in i ? undefined : i;
      if (!grams || drinks.has(row?.recipeId ?? 0)) return [];
      return [
        {
          name,
          grams,
          ...unitOf(unit),
          kcal,
          proteinG,
          fatG,
          carbsG,
          eatenAt: m.eatenAt,
          mealType: m.mealType,
          ...(row?.source === 'food' && row.foodId && { foodId: row.foodId }),
          ...(row?.micros && {
            micros: markEstimate(row.micros, row.source),
          }),
          ...(parts && { parts }),
        },
      ];
    }),
  );
}

/**
 * Dishes from the local diary whose name contains `query`, the latest one per name,
 * newest first: «From history» in the ingredient picker (AC-2.2).
 */
export async function findHistoryDishes(db: Db, query: string, limit = 10) {
  const q = searchKey(query);
  if (!q) return [];
  const found = new Map<string, HistoryDish>();
  for (const d of await diaryDishes(db)) {
    const key = nameKey(d.name);
    if (found.has(key) || !searchKey(d.name).includes(q)) continue;
    found.set(key, d);
    if (found.size === limit) break;
  }
  return [...found.values()];
}

/** How far back «From your dishes» looks, days (ADR-0054 §4). */
export const FREQUENT_DAYS = 60;

/**
 * Dishes eaten since `since` (ISO), the latest values per name, most often eaten first;
 * ties keep the newest first.
 */
export async function frequentHistoryDishes(
  db: Db,
  since: string,
): Promise<FrequentDish[]> {
  const found = new Map<string, FrequentDish>();
  for (const { mealType, ...d } of await diaryDishes(db, true)) {
    if (d.eatenAt < since) break;
    const seen = found.get(nameKey(d.name));
    if (seen) {
      seen.times++;
      seen.byMeal[mealType] = (seen.byMeal[mealType] ?? 0) + 1;
    } else
      found.set(nameKey(d.name), { ...d, times: 1, byMeal: { [mealType]: 1 } });
  }
  return [...found.values()].sort((a, b) => b.times - a.times);
}

/** Frequent dishes of the last FREQUENT_DAYS: «From your dishes» in «What to eat?». */
export const useFrequentDishes = () =>
  useLocal('frequentDishes', (db) =>
    frequentHistoryDishes(
      db,
      new Date(Date.now() - FREQUENT_DAYS * 86_400_000).toISOString(),
    ),
  );

/** Streaks, awards and month challenges on `today`; it also grants awards and writes months (ADR-0032 §4). */
export const useStreaks = (today: string) =>
  useLocal(`streaks:${today}`, (db) => streaks(db, today));

/** Unsent changes, for sign-out and account switch. */
export const usePendingCount = () => useLocal('pendingCount', pendingCount);
