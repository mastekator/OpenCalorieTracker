import { openDB, type IDBPDatabase } from 'idb';
import type { z } from 'zod';
import {
  accountSettingsPatchSchema,
  API_VERSION,
  entryDay,
  illustrationChoiceInputSchema,
  isSimilarDensity,
  matchIllustration,
  mealInputSchema,
  mealPatchSchema,
  nameKey,
  previousDishesSchema,
  profileRequestSchema,
  sumDay,
  type AccountSettings,
  type AiStatus,
  type ConfigResponse,
  type IllustrationId,
  type Locale,
  type Meal,
  type MealInput,
  type MealItemInput,
  type MeResponse,
  type PreviousDishesResponse,
  type ProfileResponse,
  type SyncResponse,
} from '@oct/shared';
import { ApiError } from '../api/client';
import { seed } from './seed';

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

type Kv = {
  rev: number;
  nextId: number;
  settings: AccountSettings;
  profile: ProfileResponse;
  choices: Record<string, Choice>;
};

type ServerDb = IDBPDatabase<{
  meals: { key: number; value: Stored };
  kv: { key: string; value: unknown };
}>;

let opened: Promise<ServerDb> | undefined;
/** Test hook: forget the open database (after deleting it). */
export const closeServer = async () => {
  (await opened)?.close();
  opened = undefined;
};

const server = () =>
  (opened ??= openDB(SERVER_DB, 1, {
    upgrade(db) {
      db.createObjectStore('meals', { keyPath: 'id' });
      db.createObjectStore('kv');
    },
  }).then(async (db) => {
    await seedIfEmpty(db as ServerDb);
    return db as ServerDb;
  }));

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

const browserLocale = (): Locale =>
  navigator.language.toLowerCase().startsWith('ru') ? 'ru' : 'en';

async function seedIfEmpty(db: ServerDb) {
  if ((await get(db, 'rev')) !== undefined) return;
  const locale = browserLocale();
  const offset = -new Date().getTimezoneOffset();
  const data = seed(entryDay(Date.now(), offset, 'today'), locale, offset);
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
    timeZone: null,
    waterEnabled: false,
    hiddenDrinks: [],
    // shortcut: off until the demo answers /awards and /challenges (OCT-626), or their 503 holds the queue.
    streaksEnabled: false,
    normSuggestEnabled: null,
    normSnoozedUntil: null,
  });
  await put(db, 'profile', { ...data.profile, rev: await bump(db) });
  for (const meal of data.meals) await createMeal(db, meal);
}

async function createMeal(db: ServerDb, input: MealInput): Promise<Stored> {
  const id = await get(db, 'nextId');
  await put(db, 'nextId', id + 1);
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
  const items = m.items.map((i: MealItemInput) => ({
    name: i.name,
    grams: i.grams,
    unit: i.unit ?? 'g',
    kcal: i.kcal,
    proteinG: i.proteinG,
    fatG: i.fatG,
    carbsG: i.carbsG,
    source: i.source,
    aiProvider: null,
    aiModel: null,
    confidence: i.confidence ?? null,
    aiGrams: i.aiGrams ?? null,
    recipeId: i.recipeId ?? null,
    barcode: i.barcode ?? null,
    foodId: i.foodId ?? null,
    illustration:
      i.illustration ??
      choices[nameKey(i.name)]?.illustration ??
      matchIllustration(i.name),
    illustrationManual: i.illustration !== undefined,
  }));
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
  publicUrl: null,
  authMethods: ['password'],
  registration: 'invite',
  setupError: null,
  setupRequired: false,
};

const aiStatus: AiStatus = {
  recognition: 'not_configured',
  interview: 'not_configured',
  providerName: null,
  baseUrlHost: null,
  refineLimit: null,
  userKeysDisabledNotice: false,
  serverAdminOnly: false,
};

async function sync(db: ServerDb, since: number): Promise<SyncResponse> {
  const choices = await get(db, 'choices');
  const changed = (await db.getAll('meals')).filter((m) => m.rev > since);
  const settings = await get(db, 'settings');
  const profile = await get(db, 'profile');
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
    ...(newChoices.length && {
      illustrationChoices: newChoices.map(([key, c]) => ({
        nameKey: key,
        illustration: c.illustration,
      })),
    }),
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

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
            nameKey(i.name) === nameKey(name) &&
            (kcalPer100 === undefined ||
              isSimilarDensity((i.kcal / i.grams) * 100, kcalPer100)),
        );
        if (hit)
          return {
            mealId: m.id,
            eatenAt: m.eatenAt,
            grams: hit.grams,
            unit: hit.unit,
            kcal: hit.kcal,
            proteinG: hit.proteinG,
            fatG: hit.fatG,
            carbsG: hit.carbsG,
            illustration: hit.illustration,
          };
      }
      return null;
    },
  );
}

async function route(
  db: ServerDb,
  method: string,
  url: URL,
  body: unknown,
): Promise<unknown> {
  const path = url.pathname.replace(/^\/api/, '');
  const key = `${method} ${path.replace(/\/\d+$/, '/:id')}`;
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
      const saved = {
        ...valid(profileRequestSchema, body),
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
          meal.recognized || !!fields.items?.some((i) => i.source === 'ai'),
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
  }
  // Every other route is a stub the screens show as "not in the demo" (ADR-0043 §3).
  throw new ApiError(503, 'demo_unavailable');
}

let queue: Promise<unknown> = Promise.resolve();

/** `api()` of the demo build: the same paths and schemas, answered from IndexedDB. */
export async function demoApi<T>(
  path: string,
  schema: z.ZodType<T>,
  { method = 'GET', body }: { method?: string; body?: unknown },
): Promise<T> {
  const db = await server();
  // One request at a time: every write reads and bumps `rev`.
  const done = queue.then(() =>
    route(db, method, new URL(path, location.origin), body),
  );
  queue = done.catch(() => {});
  const data = await done;
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new ApiError(500, 'internal');
  return parsed.data;
}
