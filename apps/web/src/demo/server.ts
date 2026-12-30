import { deleteDB, openDB, type IDBPDatabase } from 'idb';
import { z } from 'zod';
import {
  accountSettingsPatchSchema,
  addDays,
  checkinExplainRequestSchema,
  checkinFingerprint,
  CHECKIN_EXPLAIN_WEEK_LIMIT,
  effectiveNorm,
  EXPENDITURE_RULES,
  periodDays,
  weekCheckin,
  type CheckinExplanation,
  API_VERSION,
  MIN_CLIENT_VERSION,
  awardsPutSchema,
  BUILTIN_DRINKS,
  challengeMonthParamSchema,
  challengeMonthPutSchema,
  COOK_UNDO_MS,
  cookInputSchema,
  doseComposition,
  doseInputSchema,
  dosePaired,
  drinkEntryInputSchema,
  drinkEntryPatchSchema,
  editEntry,
  fridgeAddSchema,
  fridgeCreateSchema,
  fromPrinted,
  fridgeItemSchema,
  fridgeItemUpdateSchema,
  entryDay,
  entryFrom,
  illustrationChoiceInputSchema,
  isSimilarDensity,
  markEstimate,
  matchIllustration,
  mealInputSchema,
  resolveParts,
  mealPatchSchema,
  nameKey,
  per100,
  photoRetentionSchema,
  previousDishesSchema,
  previousWholeSchema,
  profileRequestSchema,
  readyDishInputSchema,
  readyDishPatchSchema,
  recipeUpdateSchema,
  sumDay,
  supplementCreateSchema,
  supplementOrderSchema,
  supplementPatchSchema,
  SUPPLEMENTS_LIMIT,
  waterGoalPutSchema,
  weighingDateError,
  weighingRequestSchema,
  type AccountSettings,
  type AiStatus,
  type ChallengeMonth,
  type ConfigResponse,
  type Cook,
  type Dose,
  type DrinkEntry,
  type DrinkSnapshot,
  type FridgeItem,
  type FridgeItemInput,
  type CookInput,
  type CookRow,
  type IllustrationId,
  type Locale,
  type Meal,
  type MealInput,
  type MealItemInput,
  type MeResponse,
  type PackageRecognition,
  type PreviousDishesResponse,
  type PreviousWholeResponse,
  type ProfileResponse,
  type ReadyDish,
  type Recipe,
  type StoredAward,
  type Supplement,
  type SupplementPhoto,
  type SyncResponse,
  type WaterGoal,
} from '@oct/shared';
import { ApiError } from '../api/client';
import { dbName } from '../data/db';
import { keepDemoPhoto } from './photos';
import { SAMPLES, sampleAnswer, sampleOf } from './samples';
import { seed } from './seed';

/** Bump when the seed or the demo's stores change: a stored demo of another version is reset silently. */
export const DEMO_DATA_VERSION = 6;
/** The demo's only user (`GET /auth/me`); its local copy is `dbName(DEMO_USER_ID)`. */
const DEMO_USER_ID = 1;

/** The browser's "server" database (ADR-0043 §3); also the marker that `dist/` must not contain. */
export const SERVER_DB = 'oct-demo-server';

/** A meal as the demo stores it: the input as sent, plus what the server keeps. */
type Stored = Omit<MealInput, 'photoId'> & {
  id: number;
  rev: number;
  photoId?: string;
  recalcOffer?: boolean;
  editRev: number;
  editedAt: number;
  recognized: boolean;
  loggedAt: string;
  deleted?: true;
};
type Choice = { illustration: IllustrationId | null; rev: number };
/** Rows by key, each with the rev of its last change, for `GET /api/sync`. */
type Rows<T> = Record<string, T & { rev: number }>;

/** A cook with what it wrote off from each item, for the undo. */
type StoredCook = Omit<Cook, 'writeoffs' | 'by' | 'products'> & {
  writeoffs: { fridgeItemId: number; qty: number; unit?: FridgeItem['unit'] }[];
};

type Kv = {
  rev: number;
  nextId: number;
  settings: AccountSettings;
  profile: ProfileResponse;
  choices: Record<string, Choice>;
  weighings: Rows<{
    date: string;
    weightKg: number | null;
    bodyFatPct?: number | null;
    healthId?: string | null;
    healthEdited?: boolean;
  }>;
  /** Today's active energy, as a phone would send it (ADR-0048 §7). */
  energyDays: Rows<{
    date: string;
    activeKcal: number | null;
    final?: boolean;
    updatedAt: string;
  }>;
  awards: Rows<StoredAward>;
  challengeMonths: Rows<ChallengeMonth>;
  drinkEntries: Rows<DrinkEntry>;
  waterGoals: Rows<WaterGoal>;
  /** By id: the seed's recipe; only «Done!» edits it, to save the cooked weight (ADR-0055 §6). */
  recipes: Rows<Recipe>;
  fridgeItems: Rows<FridgeItem>;
  cooks: Record<string, StoredCook>;
  /** Answers to requests with a `clientId`, by it; absent until the first one. */
  ops?: Record<string, unknown>;
  readyDishes: Rows<ReadyDish>;
  /** Absent until the first «Explain in words» (ADR-0058 §1). */
  checkinExplanation?: CheckinExplanation & { rev: number };
  /** By id; a deleted one stays as a tombstone for the sync. */
  supplements: Record<string, Supplement & { deleted?: true }>;
  /** By clientId. */
  supplementDoses: Rows<Dose>;
  /** Written last by the seed: a missing one is an interrupted seed. */
  version: number;
};

type ServerDb = IDBPDatabase<{
  meals: { key: number; value: Stored };
  kv: { key: string; value: unknown };
  /** `sample`: the sample photo this upload is, recognized from the prepared answer. */
  photos: { key: string; value: { id: string; blob: Blob; sample?: string } };
}>;

/** Set when this browser had no usable IndexedDB: the demo runs in memory until the tab closes. */
export let noStore = false;

/**
 * No IndexedDB (a private window of some browsers): an in-memory one in its place, for the app's base
 * too, not only the server's (ADR-0043 §5).
 */
async function memoryIdb() {
  const fake: Record<string, unknown> = { ...(await import('fake-indexeddb')) };
  delete fake.default;
  for (const [name, value] of Object.entries(fake))
    Object.defineProperty(globalThis, name, {
      value,
      configurable: true,
      writable: true,
    });
  noStore = true;
}

const openServer = () =>
  openDB(SERVER_DB, 2, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('meals', { keyPath: 'id' });
        db.createObjectStore('kv');
      }
      if (oldVersion < 2) db.createObjectStore('photos', { keyPath: 'id' });
    },
    // Another tab resets the demo, changes the data version or upgrades the schema: let go and start afresh.
    // event.target, not `opened`: the start may still be seeding.
    blocking(_current, _blocked, event) {
      (event.target as IDBDatabase).close();
      opened = undefined;
      location.reload();
    },
  }) as Promise<ServerDb>;

let opened: Promise<ServerDb> | undefined;
/** Test hook: forget the open database (after deleting it). */
export const closeServer = async () => {
  // A failed start must not stop «Reset demo» from wiping.
  (await opened?.catch(() => undefined))?.close();
  opened = undefined;
};

/** Deletes the server's and the app's demo bases; the app's own connection lets go (`blocking`). */
async function wipe() {
  await deleteDB(SERVER_DB);
  await deleteDB(dbName(DEMO_USER_ID));
}

/** Set when this start found a demo of another version (or a broken seed) and reset it. */
export let silentlyReset = false;

const server = () =>
  (opened ??= (async () => {
    // openDB throws right away when there is no indexedDB at all.
    const open = () =>
      Promise.resolve()
        .then(openServer)
        .catch(async () => {
          await memoryIdb();
          return openServer();
        });
    let db = await open();
    const version = await get(db, 'version');
    if (version !== DEMO_DATA_VERSION && (await get(db, 'rev')) !== undefined) {
      db.close();
      await wipe();
      silentlyReset = true;
      db = await open();
    }
    if (version !== DEMO_DATA_VERSION) await seedAll(db);
    for (const p of await db.getAll('photos')) keepDemoPhoto(p.id, p.blob);
    return db;
  })());

/** Opens (and seeds) the demo server before the app renders, so photo URLs are ready (ADR-0043 §3). */
export const startDemo = async () => {
  await server();
};

/** «Reset demo»: both bases go, the next start seeds a fresh history (ADR-0043 §5). */
export async function resetDemo() {
  await closeServer();
  // In memory (no IndexedDB) there is nothing to delete: the reload alone starts afresh.
  await wipe().catch(() => {});
  location.reload();
}

const get = async <K extends keyof Kv>(db: ServerDb, key: K) =>
  (await db.get('kv', key)) as Kv[K];
const put = <K extends keyof Kv>(db: ServerDb, key: K, value: Kv[K]) =>
  db.put('kv', value, key);

/** One change, one revision (ADR-0011 §3). */
const bump = async (db: ServerDb) => {
  const rev = (await get(db, 'rev')) + 1;
  await put(db, 'rev', rev);
  return rev;
};

const tzOffset = () => -new Date().getTimezoneOffset();
const today = () => entryDay(Date.now(), tzOffset(), 'today');

const browserLocale = (): Locale =>
  navigator.language.toLowerCase().startsWith('ru') ? 'ru' : 'en';

async function seedAll(db: ServerDb) {
  const locale = browserLocale();
  const data = seed(today(), locale, tzOffset());
  await put(db, 'rev', 0);
  await put(db, 'nextId', 1);
  await put(db, 'choices', {});
  await put(db, 'settings', {
    locale,
    theme: 'system',
    units: 'metric',
    settingsRev: await bump(db),
    photoRetentionDays: 30,
    normDisclaimerHidden: false,
    offEnabled: false,
    offHintAt: null,
    mcpEnabled: false,
    mcpDiet: false,
    mcpWrite: false,
    timeZone: null,
    waterEnabled: false,
    hiddenDrinks: [],
    favoriteDrinks: [],
    streaksEnabled: true,
    normSuggestEnabled: null,
    normSnoozedUntil: null,
    checkinSeenWeek: null,
    burnedChartStyle: null,
    goalKeptAtKg: null,
  });
  await put(db, 'profile', { ...data.profile, rev: await bump(db) });
  for (const key of [
    'weighings',
    'energyDays',
    'awards',
    'challengeMonths',
    'drinkEntries',
    'waterGoals',
    'recipes',
    'fridgeItems',
    'cooks',
    'readyDishes',
    'supplements',
    'supplementDoses',
  ] as const)
    await put(db, key, {});
  for (const meal of data.meals) await createMeal(db, meal);
  await createFridgeItems(db, data.fridge);
  const recipeId = await nextId(db);
  await put(db, 'recipes', {
    [recipeId]: {
      ...data.recipe,
      id: recipeId,
      updatedAt: new Date().toISOString(),
      rev: await bump(db),
    },
  });
  const date = today();
  await put(db, 'energyDays', {
    [date]: {
      date,
      activeKcal: 420,
      final: false,
      updatedAt: new Date().toISOString(),
      rev: await bump(db),
    },
  });
  await put(db, 'version', DEMO_DATA_VERSION);
}

async function nextId(db: ServerDb) {
  const id = await get(db, 'nextId');
  await put(db, 'nextId', id + 1);
  return id;
}

async function createMeal(db: ServerDb, input: MealInput): Promise<Stored> {
  const id = await nextId(db);
  const rev = await bump(db);
  const meal: Stored = {
    ...input,
    id,
    rev,
    editRev: rev,
    editedAt: Date.now(),
    recognized: input.items.some((i) => i.source === 'ai'),
    loggedAt: input.loggedAt ?? new Date().toISOString(),
  };
  await db.put('meals', meal);
  return meal;
}

/** The meal as `GET /api/sync` gives it: resolved illustrations and totals from the shared sum. */
function view(m: Stored, choices: Kv['choices']): Meal {
  const rows = m.items.map((i: MealItemInput) => {
    // A quick dish has no amount and a fixed illustration (ADR-0044 §1).
    const d = i.source === 'quick' ? undefined : i;
    return {
      name: i.name,
      grams: d?.grams ?? null,
      unit: d ? (d.unit ?? 'g') : null,
      kcal: i.kcal,
      proteinG: i.proteinG,
      fatG: i.fatG,
      carbsG: i.carbsG,
      source: i.source,
      aiProvider: null,
      aiModel: null,
      confidence: d?.confidence ?? null,
      aiGrams: d?.aiGrams ?? null,
      mayContain: d?.mayContain ?? null,
      micros: d?.micros ?? null,
      recipeId: d?.recipeId ?? null,
      readyDishId: d?.readyDishId ?? null,
      givenG: d?.givenG ?? null,
      barcode: d?.barcode ?? null,
      foodId: d?.foodId ?? null,
      illustration: d
        ? (d.illustration ??
          choices[nameKey(i.name)]?.illustration ??
          matchIllustration(i.name))
        : ('quick' as const),
      illustrationManual: d?.illustration !== undefined,
      partOf: d?.partOf
        ? {
            ...d.partOf,
            remembered: choices[nameKey(d.partOf.name)]?.illustration,
          }
        : null,
    };
  });
  const items = resolveParts(rows);
  return {
    id: m.id,
    clientId: m.clientId,
    eatenAt: m.eatenAt,
    tzOffsetMin: m.tzOffsetMin,
    localDate: m.localDate,
    mealType: m.mealType,
    photo: m.photoId ? { id: m.photoId, full: true } : null,
    recalcOffer: !!m.recalcOffer,
    items,
    ...sumDay(items),
    editRev: m.editRev,
    editedAt: m.editedAt,
    recognized: m.recognized,
    loggedAt: m.loggedAt,
    split: !!m.split,
  };
}

function valid<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ApiError(400, 'validation_failed');
  return parsed.data;
}

const findMeal = async (db: ServerDb, id: string) => {
  const meal = await db.get('meals', Number(id));
  return meal && !meal.deleted ? meal : undefined;
};

async function me(db: ServerDb): Promise<MeResponse> {
  const s = await get(db, 'settings');
  return {
    id: 1,
    email: 'demo@example.com',
    name: null,
    role: 'user',
    locale: s.locale,
    theme: s.theme,
    units: s.units,
    normDisclaimerHidden: s.normDisclaimerHidden,
    passwordFromConfig: false,
    methods: ['password'],
    enabledMethods: ['password'],
  };
}

const config: ConfigResponse = {
  version: __APP_VERSION__,
  apiVersion: API_VERSION,
  minClientVersion: MIN_CLIENT_VERSION,
  publicUrl: null,
  authMethods: ['password'],
  registration: 'invite',
  setupError: null,
  setupRequired: false,
};

// Ready, so the AI ways in stay visible: sample photos are recognized, the rest says «not in the demo».
const aiStatus: AiStatus = {
  recognition: 'ready',
  interview: 'ready',
  providerName: null,
  baseUrlHost: null,
  refineLimit: null,
  userKeysDisabledNotice: false,
  serverAdminOnly: false,
};

const strip = <T>(row: T & { rev: number }): T => {
  const { rev, ...rest } = row;
  void rev;
  return rest as T;
};

/** Rows changed after `since`, without their rev; absent when none, as the server omits them. */
const newer = <T>(rows: Rows<T>, since: number) => {
  const out = Object.values(rows)
    .filter((r) => r.rev > since)
    .map((r) => strip<T>(r));
  return out.length ? out : undefined;
};

async function sync(db: ServerDb, since: number): Promise<SyncResponse> {
  const choices = await get(db, 'choices');
  const changed = (await db.getAll('meals')).filter((m) => m.rev > since);
  const settings = await get(db, 'settings');
  const profile = await get(db, 'profile');
  const explanation = await get(db, 'checkinExplanation');
  const newChoices = Object.entries(choices).filter(([, c]) => c.rev > since);
  // shortcut: one page; the demo holds a few hundred changes at most, far below SYNC_PAGE_SIZE.
  return {
    rev: await get(db, 'rev'),
    more: false,
    meals: changed.filter((m) => !m.deleted).map((m) => view(m, choices)),
    deletedMealClientIds: changed
      .filter((m) => m.deleted)
      .map((m) => m.clientId),
    ...(settings.settingsRev > since && { settings }),
    ...(profile.rev > since && { profile }),
    ...(explanation &&
      explanation.rev > since && { checkinExplanation: strip(explanation) }),
    ...(newChoices.length && {
      illustrationChoices: newChoices.map(([key, c]) => ({
        nameKey: key,
        illustration: c.illustration,
      })),
    }),
    weighings: newer(await get(db, 'weighings'), since),
    energyDays: newer(await get(db, 'energyDays'), since),
    awards: newer(await get(db, 'awards'), since),
    challengeMonths: newer(await get(db, 'challengeMonths'), since),
    drinkEntries: newer(await get(db, 'drinkEntries'), since),
    waterGoals: newer(await get(db, 'waterGoals'), since),
    recipes: newer(await get(db, 'recipes'), since),
    fridgeItems: newer(await get(db, 'fridgeItems'), since),
    readyDishes: newer(await get(db, 'readyDishes'), since),
    ...(await supplementsSync(db, since)),
  };
}

async function supplementsSync(db: ServerDb, since: number) {
  const changed = Object.values(await get(db, 'supplements')).filter(
    (s) => s.rev > since,
  );
  const live = changed.filter((s) => !s.deleted);
  const gone = changed.filter((s) => s.deleted).map((s) => s.id);
  return {
    ...(live.length && { supplements: live }),
    ...(gone.length && { deletedSupplementIds: gone }),
    supplementDoses: newer(await get(db, 'supplementDoses'), since),
  };
}

/** Position after the last active supplement; 409 when the active list is full, as on the server. */
function nextSupplementPosition(all: Kv['supplements']) {
  const active = activeSupplements(all);
  if (active.length >= SUPPLEMENTS_LIMIT)
    throw new ApiError(409, 'limit_reached');
  return Math.max(-1, ...active.map((s) => s.position)) + 1;
}

const activeSupplements = (all: Kv['supplements']) =>
  Object.values(all).filter((s) => !s.deleted && s.stoppedOn === null);

/**
 * Deleted keeps a NULL row for sync; no weighing is a no-op. The deletion keeps `healthId`, so
 * a late repeat of that sample stays out (OCT-1172); with `healthId` (deleted in Health) only an
 * unedited weighing of that sample goes. `forget` drops the id, so the sample may come back.
 */
async function deleteWeighing(
  db: ServerDb,
  weighings: Kv['weighings'],
  date: string,
  healthId: string | null,
  forget = false,
) {
  const w = weighings[date];
  if (
    w?.weightKg == null ||
    (healthId !== null && (w.healthId !== healthId || w.healthEdited))
  )
    return;
  weighings[date] = {
    date,
    weightKg: null,
    bodyFatPct: null,
    healthId: forget ? null : w.healthId,
    healthEdited: healthId === null && !!w.healthEdited,
    rev: await bump(db),
  };
  await put(db, 'weighings', weighings);
}

/** The profile weight follows the latest weighing by date, as `syncProfileWeight` on the server (ADR-0016 §2). */
async function weighingsChanged(db: ServerDb) {
  const latest = Object.values(await get(db, 'weighings'))
    .filter((w) => w.weightKg !== null)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const profile = await get(db, 'profile');
  if (latest && profile.profile.weightKg !== latest.weightKg)
    await put(db, 'profile', {
      ...profile,
      profile: { ...profile.profile, weightKg: latest.weightKg },
      rev: await bump(db),
    });
  return get(db, 'profile');
}

/** Today + 1 day: the device may already be in tomorrow, as on the server (ADR-0028 §3). */
const checkDate = (date: string) => {
  if (date > addDays(today(), 1)) throw new ApiError(400, 'validation_failed');
};

// shortcut: the award and month merges copy apps/server/src/streaks/routes.ts; move them to @oct/shared if they change.
function mergeAward(
  old: StoredAward | undefined,
  input: z.infer<typeof awardsPutSchema>['awards'][number],
): StoredAward {
  // An award is never taken back: the earlier day and a shown congratulation win.
  return {
    key: input.key,
    earnedOn:
      old && old.earnedOn < input.earnedOn ? old.earnedOn : input.earnedOn,
    seen: !!old?.seen || !!input.seen,
  };
}

function mergeMonth(
  old: ChallengeMonth | undefined,
  month: string,
  input: z.infer<typeof challengeMonthPutSchema>,
): ChallengeMonth {
  // The first stored set wins, so two offline devices converge on one (ADR-0032 §3).
  const keys = old?.keys ?? input.keys;
  const done: Record<string, string> = { ...old?.done };
  for (const [k, day] of Object.entries(input.done))
    if (keys.includes(k) && !(done[k] && done[k] <= day)) done[k] = day;
  return { month, keys, done, closed: !!old?.closed || input.closed };
}

function drinkSnapshot(
  input:
    | z.infer<typeof drinkEntryInputSchema>
    | { drinkKey: string; ml: number; snapshot?: Omit<DrinkSnapshot, 'ml'> },
): DrinkSnapshot {
  if ('photo' in input) return { ...input.photo, ml: input.ml };
  const builtin = BUILTIN_DRINKS.find((d) => d.key === input.drinkKey);
  if (builtin) return entryFrom(builtin, input.ml);
  // The demo has no own drinks to read: only an entry that brings its snapshot.
  if (!input.snapshot)
    throw new ApiError(404, 'not_found', { reason: 'drink_gone' });
  return { ...input.snapshot, ml: input.ml };
}

const DAY_MS = 24 * 60 * 60 * 1000;

const fridgeItem = (
  i: FridgeItemInput,
  id: number,
  createdAt: string,
  fridgeRev: number,
): FridgeItem => ({
  id,
  name: i.name,
  qty: i.qty,
  unit: i.unit,
  pieceG: i.pieceG ?? null,
  per100: i.per100 ?? null,
  source: i.source,
  foodId: i.foodId ?? null,
  barcode: i.barcode ?? null,
  createdAt,
  deletedAt: null,
  fridgeRev,
  addedBy: 'me',
});

async function createFridgeItems(db: ServerDb, inputs: FridgeItemInput[]) {
  const items = await get(db, 'fridgeItems');
  const now = new Date().toISOString();
  const out: FridgeItem[] = [];
  for (const i of inputs) {
    const item = fridgeItem(i, await nextId(db), now, 1);
    items[item.id] = { ...item, rev: await bump(db) };
    out.push(item);
  }
  await put(db, 'fridgeItems', items);
  return out;
}

/** A change of an item, seen by the sync and by an edit made from an older copy. */
const changed = async (
  db: ServerDb,
  item: FridgeItem,
  patch: Partial<FridgeItem>,
) => ({
  ...item,
  ...patch,
  fridgeRev: (item.fridgeRev ?? 0) + 1,
  rev: await bump(db),
});

/** A repeated `clientId` runs nothing and gets what the first request saved, as on the server. */
async function onceBy<T>(
  db: ServerDb,
  clientId: string | undefined,
  run: () => Promise<T>,
) {
  if (!clientId) return run();
  const done = (await get(db, 'ops'))?.[clientId];
  if (done !== undefined) return done as T;
  const result = await run();
  await put(db, 'ops', { ...(await get(db, 'ops')), [clientId]: result });
  return result;
}

const toCook = async (db: ServerDb, c: StoredCook): Promise<Cook> => {
  const items = await get(db, 'fridgeItems');
  return {
    ...c,
    writeoffs: c.writeoffs.length,
    by: 'me',
    products: c.writeoffs.flatMap((w) => {
      const item = items[w.fridgeItemId];
      return item
        ? [{ name: item.name, qty: w.qty, unit: w.unit ?? item.unit }]
        : [];
    }),
  };
};

// shortcut: cooking and its undo copy apps/server/src/fridge/cooks.ts; move them to @oct/shared if they change.
async function cook(
  db: ServerDb,
  { recipeId, times, writeoffs }: CookInput,
): Promise<Cook> {
  const recipes = await get(db, 'recipes');
  const recipe = recipes[recipeId];
  if (!recipe) throw new ApiError(404, 'not_found');
  const items = await get(db, 'fridgeItems');
  // Checked before any write: without a unit an unknown item rolls the whole cook back.
  if (
    writeoffs.some(
      (w) =>
        !w.unit && (!items[w.fridgeItemId] || items[w.fridgeItemId]!.deletedAt),
    )
  )
    throw new ApiError(404, 'not_found');
  const stored: StoredCook = {
    id: await nextId(db),
    recipeId,
    name: recipe.name,
    times,
    cookedAt: new Date().toISOString(),
    undoneAt: null,
    writeoffs: [],
  };
  let linked = false;
  const rows: CookRow[] = [];
  for (const w of writeoffs) {
    // The same item twice writes off from what the first row left.
    const item = items[w.fridgeItemId];
    const { fridgeItemId } = w;
    if (!item || item.deletedAt) {
      rows.push({ fridgeItemId, status: 'gone', qty: 0 });
      continue;
    }
    if (w.unit && w.unit !== item.unit) {
      rows.push({ fridgeItemId, status: 'unit_changed', qty: 0 });
      continue;
    }
    const off = Math.min(w.qty, item.qty);
    items[w.fridgeItemId] = await changed(db, item, { qty: item.qty - off });
    rows.push({ fridgeItemId, status: 'done', qty: off });
    stored.writeoffs.push({
      fridgeItemId: w.fridgeItemId,
      qty: off,
      unit: item.unit,
    });
    const ing =
      w.ingredientIndex === undefined
        ? undefined
        : recipe.ingredients[w.ingredientIndex];
    if (ing) {
      ing.fridgeItemId = w.fridgeItemId;
      linked = true;
    }
  }
  if (linked) {
    recipes[recipeId] = { ...recipe, rev: await bump(db) };
    await put(db, 'recipes', recipes);
  }
  await put(db, 'fridgeItems', items);
  const cooks = await get(db, 'cooks');
  cooks[stored.id] = stored;
  await put(db, 'cooks', cooks);
  return { ...(await toCook(db, stored)), items: rows };
}

async function undoCook(db: ServerDb, id: string): Promise<Cook> {
  const cooks = await get(db, 'cooks');
  const stored = cooks[id];
  if (!stored) throw new ApiError(404, 'not_found');
  if (stored.undoneAt === null) {
    if (Date.now() - Date.parse(stored.cookedAt) > COOK_UNDO_MS)
      throw new ApiError(409, 'cook_undo_expired');
    const items = await get(db, 'fridgeItems');
    for (const w of stored.writeoffs) {
      const item = items[w.fridgeItemId]!;
      // Deleted items and ones whose unit changed since are skipped: the write-off isn't returned to them.
      if (!item.deletedAt && (w.unit === undefined || w.unit === item.unit))
        items[w.fridgeItemId] = await changed(db, item, {
          qty: item.qty + w.qty,
        });
    }
    await put(db, 'fridgeItems', items);
    stored.undoneAt = new Date().toISOString();
    await put(db, 'cooks', cooks);
  }
  return toCook(db, stored);
}

const historySchema = z.object({
  days: z.coerce.number().int().min(1).max(30).default(7),
});

function previous(
  meals: Stored[],
  choices: Kv['choices'],
  body: unknown,
): PreviousDishesResponse {
  const since = Date.now() - 90 * DAY_MS;
  const recent = meals
    .filter((m) => !m.deleted && Date.parse(m.eatenAt) >= since)
    .sort((a, b) => b.eatenAt.localeCompare(a.eatenAt) || b.id - a.id);
  return valid(previousDishesSchema, body).dishes.map(
    ({ name, kcalPer100 }) => {
      for (const m of recent) {
        const meal = view(m, choices);
        const hit = meal.items.find(
          (i) =>
            i.source !== 'quick' &&
            nameKey(i.name) === nameKey(name) &&
            (kcalPer100 === undefined ||
              isSimilarDensity((i.kcal / i.grams!) * 100, kcalPer100)),
        );
        // Not a quick dish (filtered above): it has an amount and a pickable illustration.
        if (hit)
          return {
            mealId: m.id,
            eatenAt: m.eatenAt,
            grams: hit.grams!,
            unit: hit.unit!,
            kcal: hit.kcal,
            proteinG: hit.proteinG,
            fatG: hit.fatG,
            carbsG: hit.carbsG,
            ...(hit.micros && { micros: markEstimate(hit.micros, hit.source) }),
            illustration: hit.illustration as IllustrationId,
          };
      }
      return null;
    },
  );
}

function previousWhole(
  meals: Stored[],
  choices: Kv['choices'],
  body: unknown,
): PreviousWholeResponse {
  const since = Date.now() - 90 * DAY_MS;
  const recent = meals
    .filter((m) => !m.deleted && Date.parse(m.eatenAt) >= since)
    .sort((a, b) => b.eatenAt.localeCompare(a.eatenAt) || b.id - a.id);
  return valid(previousWholeSchema, body).names.map((name) => {
    for (const m of recent) {
      const { items } = view(m, choices);
      const hit = items.find(
        (i) => i.partOf && nameKey(i.partOf.name) === nameKey(name),
      )?.partOf;
      if (hit)
        return {
          mealId: m.id,
          eatenAt: m.eatenAt,
          items: items.filter((i) => i.partOf?.id === hit.id),
        };
    }
    return null;
  });
}

async function route(
  db: ServerDb,
  method: string,
  url: URL,
  body: unknown,
): Promise<unknown> {
  const path = url.pathname.replace(/^\/api/, '');
  const key = `${method} ${path
    .replace(
      /^\/(meals|weighings|challenges|drink-entries|fridge\/items|recipes|ready-dishes|supplement-doses|supplements(?=\/\d+$))\/[^/]+$/,
      '/$1/:id',
    )
    .replace(/^\/cooks\/[^/]+\/undo$/, '/cooks/:id/undo')
    .replace(/^\/fridge\/items\/[^/]+\/(add|restore)$/, '/fridge/items/:id/$1')
    .replace(/^\/photos\/[^/]+\/(recognize|barcodes)$/, '/photos/:id/$1')}`;
  const id = path.split('/').pop()!;
  switch (key) {
    case 'GET /config':
      return config;
    case 'GET /auth/me':
      return me(db);
    case 'GET /ai/status':
      return aiStatus;
    case 'GET /sync':
      return sync(db, Number(url.searchParams.get('since')) || 0);
    case 'GET /profile':
      return get(db, 'profile');
    case 'PUT /profile': {
      const request = valid(profileRequestSchema, body);
      // No `diet` or `targetFatPct` keeps the saved one, as on the server (ADR-0029 §2, ADR-0070 §1).
      const { diet, profile } = await get(db, 'profile');
      const saved = {
        diet,
        ...request,
        profile: {
          ...request.profile,
          targetFatPct:
            request.profile.targetFatPct === undefined
              ? profile.targetFatPct
              : request.profile.targetFatPct,
        },
        rev: await bump(db),
      };
      await put(db, 'profile', saved);
      return saved;
    }
    case 'GET /account/settings':
      return get(db, 'settings');
    case 'PATCH /account/settings': {
      const patch = valid(accountSettingsPatchSchema, body);
      delete patch.editedAt;
      const settings = {
        ...(await get(db, 'settings')),
        ...patch,
        settingsRev: await bump(db),
      };
      await put(db, 'settings', settings);
      return settings;
    }
    case 'GET /checkin/explanation': {
      const row = await get(db, 'checkinExplanation');
      return row ? strip(row) : null;
    }
    case 'POST /checkin/explanation':
      return strip(await explainCheckin(db, body));
    case 'GET /illustrations/choices':
      return Object.entries(await get(db, 'choices'))
        .filter(([, c]) => c.illustration)
        .map(([nameKey, c]) => ({ nameKey, illustration: c.illustration }));
    case 'PUT /illustrations/choices': {
      const { name, illustration } = valid(illustrationChoiceInputSchema, body);
      const choices = await get(db, 'choices');
      choices[nameKey(name)] = { illustration, rev: await bump(db) };
      await put(db, 'choices', choices);
      return null;
    }
    case 'POST /dishes/previous':
      return previous(await db.getAll('meals'), await get(db, 'choices'), body);
    case 'POST /dishes/previous-whole':
      return previousWhole(
        await db.getAll('meals'),
        await get(db, 'choices'),
        body,
      );
    case 'POST /meals': {
      const input = valid(mealInputSchema, body);
      // A repeat of clientId returns the saved meal, as the server does for the queue.
      const meal =
        (await db.getAll('meals')).find(
          (m) => m.clientId === input.clientId && !m.deleted,
        ) ?? (await createMeal(db, input));
      return view(meal, await get(db, 'choices'));
    }
    case 'PATCH /meals/:id': {
      const patch = valid(mealPatchSchema, body);
      const meal = await findMeal(db, id);
      if (!meal) throw new ApiError(404, 'not_found');
      // shortcut: last edit wins, no 409 edit_conflict; add it if the demo ever shares a meal between devices.
      const { editedAt, ...fields } = patch;
      delete fields.baseRev;
      const rev = await bump(db);
      const next: Stored = {
        ...meal,
        ...fields,
        rev,
        editRev: rev,
        editedAt: editedAt ?? Date.now(),
        recognized:
          meal.recognized ||
          (!(meal.split && fields.split !== false) &&
            !!fields.items?.some((i) => i.source === 'ai')),
      };
      await db.put('meals', next);
      return view(next, await get(db, 'choices'));
    }
    case 'DELETE /meals/:id': {
      // Idempotent for the queue, as on the server.
      const meal = await findMeal(db, id);
      if (meal)
        await db.put('meals', {
          ...meal,
          deleted: true,
          rev: await bump(db),
        });
      return undefined;
    }
    case 'PUT /account/photo-retention': {
      const { days } = valid(photoRetentionSchema, body);
      const settings = await get(db, 'settings');
      await put(db, 'settings', {
        ...settings,
        photoRetentionDays: days,
        settingsRev: await bump(db),
      });
      return { days };
    }
    case 'PUT /weighings/:id': {
      const date = valid(z.iso.date(), id);
      const req = valid(weighingRequestSchema, body);
      const { weightKg, healthId } = req;
      const profile = await get(db, 'profile');
      if (
        weighingDateError(date, addDays(today(), 1), profile.profile.birthDate)
      )
        throw new ApiError(400, 'validation_failed');
      const weighings = await get(db, 'weighings');
      const old = weighings[date];
      // From Health: never over a typed weighing or the user's deletion of that sample (ADR-0066 §1).
      const kept =
        healthId !== undefined &&
        old &&
        (old.weightKg === null
          ? old.healthId === healthId
          : !old.healthId || old.healthEdited);
      if (!kept) {
        // No key keeps the stored fat, null clears it (ADR-0065 §2).
        const bodyFatPct =
          req.bodyFatPct === undefined
            ? (old?.bodyFatPct ?? null)
            : req.bodyFatPct;
        // Typed over a deleted weighing from Health is the user's own (OCT-1161).
        const live = old?.weightKg != null;
        weighings[date] = {
          date,
          weightKg,
          bodyFatPct,
          healthId: healthId ?? (live ? old.healthId : null) ?? null,
          healthEdited: healthId === undefined && live && !!old.healthId,
          rev: await bump(db),
        };
        await put(db, 'weighings', weighings);
      }
      const now = weighings[date]!;
      return {
        weighing:
          now.weightKg === null
            ? null
            : strip({ ...now, date, weightKg: now.weightKg }),
        profile: await weighingsChanged(db),
      };
    }
    case 'DELETE /weighings/:id': {
      const date = valid(z.iso.date(), id);
      const healthId = url.searchParams.get('healthId');
      const weighings = await get(db, 'weighings');
      await deleteWeighing(db, weighings, date, healthId);
      return { profile: await weighingsChanged(db) };
    }
    case 'DELETE /weighings': {
      if (url.searchParams.get('source') !== 'health')
        throw new ApiError(400, 'validation_failed');
      const weighings = await get(db, 'weighings');
      for (const w of Object.values(weighings))
        if (w.healthId && !w.healthEdited)
          await deleteWeighing(db, weighings, w.date, w.healthId, true);
      return { profile: await weighingsChanged(db) };
    }
    case 'PUT /awards': {
      const awards = await get(db, 'awards');
      const out: StoredAward[] = [];
      for (const input of valid(awardsPutSchema, body).awards) {
        const old = awards[input.key];
        const next = mergeAward(old, input);
        // A replay that changes nothing keeps the rev, so it does not churn sync.
        if (!old || old.earnedOn !== next.earnedOn || old.seen !== next.seen)
          awards[input.key] = { ...next, rev: await bump(db) };
        out.push(next);
      }
      await put(db, 'awards', awards);
      return { awards: out };
    }
    case 'PUT /challenges/:id': {
      const { month } = valid(challengeMonthParamSchema, { month: id });
      const months = await get(db, 'challengeMonths');
      const prev = months[month] && strip<ChallengeMonth>(months[month]);
      const next = mergeMonth(
        prev,
        month,
        valid(challengeMonthPutSchema, body),
      );
      if (JSON.stringify(prev) !== JSON.stringify(next)) {
        months[month] = { ...next, rev: await bump(db) };
        await put(db, 'challengeMonths', months);
      }
      return next;
    }
    case 'POST /drink-entries': {
      const input = valid(drinkEntryInputSchema, body);
      const entries = await get(db, 'drinkEntries');
      const old = entries[input.clientId];
      // A replay of the queued operation gets the entry it already made.
      if (old) return strip<DrinkEntry>(old);
      checkDate(input.date);
      const snap = drinkSnapshot(input);
      const entry: DrinkEntry = {
        ...snap,
        countsWater: input.countsWater ?? snap.countsWater,
        clientId: input.clientId,
        date: input.date,
        takenAt: new Date(input.takenAt).toISOString(),
        drinkKey: 'drinkKey' in input ? input.drinkKey : null,
        ...(input.micros && { micros: input.micros }),
        ...(input.barcode && { barcode: input.barcode }),
        ...(input.healthId && {
          healthId: input.healthId,
          healthEdited: !!input.healthEdited,
        }),
        photo: input.photoId ? { id: input.photoId, full: true } : null,
        deleted: false,
      };
      entries[input.clientId] = { ...entry, rev: await bump(db) };
      await put(db, 'drinkEntries', entries);
      return entry;
    }
    case 'PATCH /drink-entries/:id': {
      const { snapshot, ...patch } = valid(drinkEntryPatchSchema, body);
      // Stored in UTC as POST does, so the entry reads the same as from the server.
      if (patch.takenAt) patch.takenAt = new Date(patch.takenAt).toISOString();
      const entries = await get(db, 'drinkEntries');
      const old = entries[id];
      if (!old || old.deleted) throw new ApiError(404, 'not_found');
      const entry = strip<DrinkEntry>(old);
      const next = editEntry(
        entry,
        patch,
        patch.drinkKey !== undefined && patch.drinkKey !== entry.drinkKey
          ? drinkSnapshot({
              drinkKey: patch.drinkKey,
              ml: patch.ml ?? entry.ml,
              snapshot,
            })
          : undefined,
      );
      if (next.healthId) next.healthEdited = true;
      entries[id] = { ...next, rev: await bump(db) };
      await put(db, 'drinkEntries', entries);
      return next;
    }
    case 'DELETE /drink-entries/:id': {
      const entries = await get(db, 'drinkEntries');
      const entry = entries[id];
      const healthId = url.searchParams.get('healthId');
      // As the server: a Health delete takes only an unedited entry of that sample.
      if (
        healthId !== null &&
        (entry?.healthId !== healthId || entry.healthEdited)
      )
        return null;
      if (!entry) throw new ApiError(404, 'not_found');
      if (!entry.deleted) {
        entries[id] = { ...entry, deleted: true, rev: await bump(db) };
        await put(db, 'drinkEntries', entries);
      }
      return null;
    }
    // shortcut: apps/server/src/supplements/routes.ts in IndexedDB; keep the two in step.
    case 'POST /supplements': {
      const { date, ...input } = valid(supplementCreateSchema, body);
      checkDate(date);
      const all = await get(db, 'supplements');
      const s: Supplement = {
        ...input,
        barcode: input.barcode ?? null,
        composition: input.composition ?? null,
        position: nextSupplementPosition(all),
        id: await nextId(db),
        activeFrom: date,
        stoppedOn: null,
        rev: await bump(db),
      };
      all[s.id] = s;
      await put(db, 'supplements', all);
      return s;
    }
    case 'PUT /supplements/order': {
      const { ids } = valid(supplementOrderSchema, body);
      const all = await get(db, 'supplements');
      const active = new Set(activeSupplements(all).map((s) => s.id));
      if (
        new Set(ids).size !== ids.length ||
        ids.length !== active.size ||
        ids.some((i) => !active.has(i))
      )
        throw new ApiError(400, 'validation_failed');
      for (const [position, i] of ids.entries())
        all[i] = { ...all[i]!, position, rev: await bump(db) };
      await put(db, 'supplements', all);
      return null;
    }
    case 'PATCH /supplements/:id': {
      const { stopped, date, ...fields } = valid(supplementPatchSchema, body);
      checkDate(date);
      const all = await get(db, 'supplements');
      const old = all[id];
      if (!old || old.deleted) throw new ApiError(404, 'not_found');
      const next = { ...old, ...fields };
      if (!dosePaired(next)) throw new ApiError(400, 'validation_failed');
      if (stopped === true && next.stoppedOn === null) next.stoppedOn = date;
      // Taken again: from today at the end; stopped today by mistake: just undo the stop.
      if (stopped === false && old.stoppedOn !== null) {
        const end = nextSupplementPosition(all);
        if (old.stoppedOn !== date) {
          next.position = end;
          next.activeFrom = date;
        }
        next.stoppedOn = null;
      }
      all[id] = { ...next, rev: await bump(db) };
      await put(db, 'supplements', all);
      return all[id];
    }
    case 'DELETE /supplements/:id': {
      const all = await get(db, 'supplements');
      const old = all[id];
      // Idempotent; its doses go with it, as the server's cascade.
      if (old && !old.deleted) {
        all[id] = { ...old, deleted: true, rev: await bump(db) };
        await put(db, 'supplements', all);
        const doses = await get(db, 'supplementDoses');
        for (const [k, d] of Object.entries(doses))
          if (d.supplementId === old.id) delete doses[k];
        await put(db, 'supplementDoses', doses);
      }
      return null;
    }
    case 'POST /supplement-doses': {
      const input = valid(doseInputSchema, body);
      const doses = await get(db, 'supplementDoses');
      const old = doses[input.clientId];
      if (old) return strip<Dose>(old);
      checkDate(input.date);
      const s = (await get(db, 'supplements'))[input.supplementId];
      if (!s || s.deleted) throw new ApiError(404, 'not_found');
      // The dose at the mark time; old queued marks without it get the current one.
      const doseAmount =
        'doseAmount' in input ? (input.doseAmount ?? null) : s.doseAmount;
      const doseUnit =
        'doseUnit' in input ? (input.doseUnit ?? null) : s.doseUnit;
      const dose: Dose = {
        clientId: input.clientId,
        supplementId: s.id,
        date: input.date,
        takenAt: new Date(input.takenAt).toISOString(),
        doseAmount,
        doseUnit,
        composition: doseComposition(s.composition, s, doseAmount, doseUnit),
        deleted: false,
      };
      doses[input.clientId] = { ...dose, rev: await bump(db) };
      await put(db, 'supplementDoses', doses);
      return dose;
    }
    case 'DELETE /supplement-doses/:id': {
      const doses = await get(db, 'supplementDoses');
      const old = doses[id];
      if (old && !old.deleted) {
        doses[id] = { ...old, deleted: true, rev: await bump(db) };
        await put(db, 'supplementDoses', doses);
      }
      return null;
    }
    case 'PUT /water/goal': {
      const { date, goalMl } = valid(waterGoalPutSchema, body);
      checkDate(date);
      // A second change on the same day replaces that day's row (ADR-0028 §1).
      const goals = await get(db, 'waterGoals');
      goals[date] = { fromDate: date, goalMl, rev: await bump(db) };
      await put(db, 'waterGoals', goals);
      return null;
    }
    case 'POST /fridge/items': {
      const input = valid(fridgeCreateSchema, body);
      return onceBy(db, input.clientId, () =>
        createFridgeItems(db, input.items),
      );
    }
    case 'PUT /fridge/items/:id': {
      const { baseRev, ...input } = valid(fridgeItemUpdateSchema, body);
      const items = await get(db, 'fridgeItems');
      const old = items[id];
      if (!old || old.deletedAt) throw new ApiError(404, 'not_found');
      const item = fridgeItem(
        { ...input, qty: input.qty ?? old.qty },
        old.id,
        old.createdAt,
        (old.fridgeRev ?? 0) + 1,
      );
      if (baseRev !== undefined && baseRev !== (old.fridgeRev ?? 0)) {
        const now = fridgeItemSchema.parse(old);
        const text = (i: FridgeItem) =>
          JSON.stringify(fridgeItemSchema.parse({ ...i, fridgeRev: 0 }));
        if (text(item) === text(now)) return now;
        throw new ApiError(409, 'fridge_conflict', now);
      }
      items[id] = { ...item, rev: await bump(db) };
      await put(db, 'fridgeItems', items);
      return item;
    }
    case 'POST /fridge/items/:id/add': {
      const { qty, clientId } = valid(fridgeAddSchema, body);
      const itemId = path.split('/')[3]!;
      return onceBy(db, clientId, async () => {
        const items = await get(db, 'fridgeItems');
        const old = items[itemId];
        if (!old || old.deletedAt) throw new ApiError(404, 'not_found');
        items[itemId] = await changed(db, old, {
          qty: Math.min(old.qty + qty, 100000),
        });
        await put(db, 'fridgeItems', items);
        return fridgeItemSchema.parse(items[itemId]);
      });
    }
    case 'POST /fridge/items/:id/restore': {
      const itemId = path.split('/')[3]!;
      const items = await get(db, 'fridgeItems');
      const old = items[itemId];
      if (!old) throw new ApiError(404, 'not_found');
      if (old.deletedAt) {
        items[itemId] = await changed(db, old, { deletedAt: null });
        await put(db, 'fridgeItems', items);
      }
      return fridgeItemSchema.parse(items[itemId]);
    }
    case 'DELETE /fridge/items/:id': {
      const items = await get(db, 'fridgeItems');
      const old = items[id];
      if (!old) throw new ApiError(404, 'not_found');
      // Idempotent: an already deleted item stays as it is.
      if (!old.deletedAt) {
        items[id] = await changed(db, old, {
          deletedAt: new Date().toISOString(),
        });
        await put(db, 'fridgeItems', items);
      }
      return null;
    }
    case 'PUT /recipes/:id': {
      const { updatedAt, ingredients, ...input } = valid(
        recipeUpdateSchema,
        body,
      );
      const recipes = await get(db, 'recipes');
      const old = recipes[id];
      if (!old) throw new ApiError(404, 'not_found');
      if (Date.parse(old.updatedAt) !== Date.parse(updatedAt))
        throw new ApiError(409, 'recipe_changed');
      const recipe: Recipe = {
        ...old,
        ...input,
        note: input.note || null,
        isDrink: input.isDrink ?? old.isDrink,
        // Remembered with the food, not stored in the recipe, as on the server.
        ingredients: ingredients.map(
          ({ barcode, pack, edible, micros, unit, ...i }) => {
            void [barcode, pack, edible];
            return { ...i, unit: unit ?? 'g', ...(micros && { micros }) };
          },
        ),
        // Strictly newer, so two saves in one millisecond still tell versions apart.
        updatedAt: new Date(
          Math.max(Date.now(), Date.parse(old.updatedAt) + 1),
        ).toISOString(),
      };
      recipes[id] = { ...recipe, rev: await bump(db) };
      await put(db, 'recipes', recipes);
      return recipe;
    }
    // shortcut: ready dishes copy apps/server/src/recipes/ready.ts; move them to @oct/shared if they change.
    case 'POST /ready-dishes': {
      const { recipeId, cookedG, clientId } = valid(readyDishInputSchema, body);
      return onceBy(db, clientId, async () => {
        const recipe = (await get(db, 'recipes'))[recipeId];
        if (!recipe) throw new ApiError(404, 'not_found');
        const { micros, ...n } = per100(recipe);
        const dish: ReadyDish = {
          id: await nextId(db),
          recipeId,
          name: recipe.name,
          per100: {
            ...n,
            ...(micros && Object.keys(micros).length && { micros }),
          },
          // A recipe given per 100 g has no servings but may keep a serving weight (ADR-0035).
          servingG: recipe.servings
            ? cookedG / recipe.servings
            : recipe.servingG,
          poolG: cookedG,
          cookedAt: new Date().toISOString(),
          discardedAt: null,
          addedBy: 'me',
        };
        const dishes = await get(db, 'readyDishes');
        dishes[dish.id] = { ...dish, rev: await bump(db) };
        await put(db, 'readyDishes', dishes);
        return dish;
      });
    }
    case 'PATCH /ready-dishes/:id': {
      const patch = valid(readyDishPatchSchema, body);
      const dishes = await get(db, 'readyDishes');
      const old = dishes[id];
      if (!old) throw new ApiError(404, 'not_found');
      const dish = strip<ReadyDish>(old);
      if ('leftG' in patch) {
        // Grams logged from it and given away; the client counts its unsent ones itself (ADR-0047 §3).
        const logged = (await db.getAll('meals'))
          .filter((m) => !m.deleted)
          .flatMap((m) => m.items)
          .reduce(
            (sum, i) =>
              'readyDishId' in i && i.readyDishId === dish.id
                ? sum + i.grams + (i.givenG ?? 0)
                : sum,
            0,
          );
        const { basePoolG } = patch;
        const poolG = patch.leftG + logged;
        const differs = (g: number) => Math.abs(g - dish.poolG) > 0.01;
        if (basePoolG !== undefined && differs(basePoolG) && differs(poolG))
          throw new ApiError(409, 'fridge_conflict', dish);
        dish.poolG = poolG;
      } else
        dish.discardedAt = patch.discarded ? new Date().toISOString() : null;
      dishes[id] = { ...dish, rev: await bump(db) };
      await put(db, 'readyDishes', dishes);
      return dish;
    }
    case 'POST /cooks': {
      const { clientId, ...input } = valid(cookInputSchema, body);
      return onceBy(db, clientId, () => cook(db, input));
    }
    case 'POST /cooks/:id/undo':
      return undoCook(db, path.split('/')[2]!);
    case 'GET /cooks': {
      const { days } = valid(
        historySchema,
        Object.fromEntries(url.searchParams),
      );
      const since = Date.now() - days * DAY_MS;
      return Promise.all(
        Object.values(await get(db, 'cooks'))
          .filter((c) => c.writeoffs.length && Date.parse(c.cookedAt) >= since)
          .sort((a, b) => b.cookedAt.localeCompare(a.cookedAt) || b.id - a.id)
          .map((c) => toCook(db, c)),
      );
    }
    case 'POST /photos': {
      if (!(body instanceof Blob)) throw new ApiError(400, 'validation_failed');
      const photoId = crypto.randomUUID();
      await db.put('photos', {
        id: photoId,
        blob: body,
        sample: sampleOf(body)?.id,
      });
      // The URL comes from the stored copy, the same way as after a reload.
      const stored = await db.get('photos', photoId);
      keepDemoPhoto(photoId, stored!.blob);
      return { photoId };
    }
    // Nothing is read off the photos: the samples have no barcodes.
    case 'POST /photos/:id/barcodes':
      return { codes: [] };
    // The demo reads no photo: it takes turns between a found bottle and «not read», so both
    // ways of the supplement flow can be tried (OCT-931).
    case 'POST /supplements/photo':
      return (
        supplementPhotos++ % 2
          ? {
              draft: { name: null, doseAmount: null, doseUnit: null },
              source: 'none',
              compositionSource: null,
              barcode: { code: null, status: 'unread' },
              label: 'not_found',
            }
          : {
              draft: {
                name: 'Vitamin D3 2000 IU',
                doseAmount: 2000,
                doseUnit: 'iu',
                composition: [{ key: 'vitDMcg', amount: 2000, unit: 'iu' }],
              },
              source: 'base',
              compositionSource: 'label',
              barcode: { code: '4006381333931', status: 'found' },
              label: 'label',
            }
      ) satisfies SupplementPhoto;
    case 'POST /photos/:id/recognize': {
      // A label reads one prepared juice table with printed micronutrients (ADR-0064 §1); ingredients are not in the demo.
      if (url.searchParams.get('mode') === 'label')
        return {
          dishes: [
            {
              name:
                (await get(db, 'settings')).locale === 'ru'
                  ? 'Апельсиновый сок'
                  : 'Orange juice',
              grams: 330,
              kcal: 149,
              proteinG: 2.3,
              fatG: 0.3,
              carbsG: 34.3,
              confidence: 1,
              unit: 'ml',
              drink: true,
              label: true,
              micros: fromPrinted(
                [
                  { key: 'vitCMg', value: 132, unit: 'mg' },
                  { key: 'potassiumMg', value: 660, unit: 'mg' },
                ],
                330,
              ),
            },
          ],
          questions: [],
        } satisfies PackageRecognition;
      if (url.search) break;
      const photo = await db.get('photos', path.split('/')[2]!);
      if (!photo) throw new ApiError(404, 'not_found');
      const sample = SAMPLES.find((s) => s.id === photo.sample);
      // The user's own photo goes to manual entry before it gets here; a stray one does too.
      if (!sample) throw new ApiError(409, 'ai_not_configured');
      return sampleAnswer(sample, (await get(db, 'settings')).locale);
    }
  }
  // Every other route is a stub the screens show as "not in the demo" (ADR-0043 §3).
  throw new ApiError(503, 'demo_unavailable');
}

let queue: Promise<unknown> = Promise.resolve();
/** Supplement photos sent so far: odd ones are «not read». */
let supplementPhotos = 0;

/** «Recognizing…» of a sample lasts about as long as a fast model (ADR-0043 §3). */
export const RECOGNIZE_MS = 1500;

/** Tells the demo's «not in the demo» sheet which action the user tried (DemoTop). */
export const UNAVAILABLE_EVENT = 'oct-demo:unavailable';
/** GETs the user starts: the norm chat opens with one, a barcode is looked up with one. */
const ACTION_GET = /^\/api\/(norm-agent|barcodes\/)/;

/** `api()` of the demo build: the same paths and schemas, answered from IndexedDB. */
export async function demoApi<T>(
  path: string,
  schema: z.ZodType<T>,
  { method = 'GET', body }: { method?: string; body?: unknown },
): Promise<T> {
  const db = await server();
  // Outside the queue: other requests go on while a sample is «recognized».
  if (/^\/api\/(photos\/[^/]+\/recognize|supplements\/photo)/.test(path))
    await new Promise((r) => setTimeout(r, RECOGNIZE_MS));
  // One request at a time: every write reads and bumps `rev`.
  const done = queue.then(() =>
    route(db, method, new URL(path, location.origin), body),
  );
  queue = done.catch(() => {});
  const data = await done.catch((err: unknown) => {
    // Background reads fail quietly; an action the user took gets the sheet.
    if (
      err instanceof ApiError &&
      err.code === 'demo_unavailable' &&
      (method !== 'GET' || ACTION_GET.test(path))
    )
      window.dispatchEvent(
        new CustomEvent(UNAVAILABLE_EVENT, { detail: path }),
      );
    throw err;
  });
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new ApiError(500, 'internal');
  return parsed.data;
}

/** Canned in place of a provider: the demo has no AI calls (ADR-0058 §2 in the browser). */
const DEMO_CHECKIN_TEXT = {
  en: {
    happened:
      'Most days landed close to your target, and the heavier dinners were balanced by lighter lunches. Your weight trend moved in the planned direction.',
    toTry:
      'Try planning the weekend dinner in advance so Saturday stays as even as the weekdays.',
  },
  ru: {
    happened:
      'Большинство дней вышли около нормы, а плотные ужины уравновешивались лёгкими обедами. Вес двигался в запланированную сторону.',
    toTry:
      'Попробуйте заранее продумать ужин в выходные, чтобы суббота была такой же ровной, как будни.',
  },
};

/** The server's POST in one step: the check-in from the demo data, the answer ready at once. */
async function explainCheckin(db: ServerDb, body: unknown) {
  const { week, today, locale, useProfile, refresh } = valid(
    checkinExplainRequestSchema,
    body,
  );
  const kept = await get(db, 'checkinExplanation');
  const same = kept?.week === week;
  if (same && !refresh) return kept;
  if (same && kept.calls >= CHECKIN_EXPLAIN_WEEK_LIMIT)
    throw new ApiError(429, 'checkin_explain_limit');
  const from = addDays(today, -EXPENDITURE_RULES.loadDays);
  const choices = await get(db, 'choices');
  const meals = (await db.getAll('meals'))
    .filter((m) => !m.deleted)
    .map((m) => view(m, choices));
  const drinks = Object.values(await get(db, 'drinkEntries')).filter(
    (e) => !e.deleted,
  );
  const weighings = Object.values(await get(db, 'weighings')).flatMap(
    ({ date, weightKg }) => (weightKg === null ? [] : [{ date, weightKg }]),
  );
  weighings.sort((a, b) => a.date.localeCompare(b.date));
  const { profile, manual } = await get(db, 'profile');
  const norm = effectiveNorm(profile, manual, today);
  const settings = await get(db, 'settings');
  const checkin = weekCheckin({
    days: periodDays(meals, from, today, drinks),
    weighings,
    // The demo has only today's activity, never a finished day of the past week.
    energy: [],
    profile,
    norm,
    settings: {
      normSuggestEnabled: settings.normSuggestEnabled ?? null,
      normSnoozedUntil: settings.normSnoozedUntil ?? null,
      adaptiveAt: manual?.adaptiveAt,
      checkinSeenWeek: settings.checkinSeenWeek ?? null,
      goalKeptAtKg: settings.goalKeptAtKg ?? null,
    },
    today,
  });
  if (!checkin || !norm || checkin.week.daysWithMeals < 3)
    throw new ApiError(422, 'checkin_too_few_days');
  const now = Date.now();
  const row = {
    week,
    status: 'ready' as const,
    error: null,
    text: DEMO_CHECKIN_TEXT[locale === 'ru' ? 'ru' : 'en'],
    fingerprint: checkinFingerprint(checkin),
    locale,
    useProfile,
    useActivity: false,
    provider: 'Demo',
    model: 'demo',
    calls: (same ? kept.calls : 0) + 1,
    createdAt: same ? kept.createdAt : now,
    updatedAt: now,
    rev: await bump(db),
  };
  await put(db, 'checkinExplanation', row);
  return row;
}
