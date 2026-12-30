import { z } from 'zod';
import type { IDBPTransaction } from 'idb';
import {
  doseComposition,
  BUILTIN_DRINKS,
  editEntry,
  entryFrom,
  inputItem,
  per100,
  matchIllustration,
  nameKey,
  resolveParts,
  type AccountSettings,
  type AccountSettingsPatch,
  type ChallengeMonth,
  type ChallengeMonthPut,
  type CopyAction,
  type DrinkEntry,
  type DrinkEntryInput,
  type DrinkEntryPatch,
  type Dose,
  type DoseInput,
  type IllustrationChoice,
  type IllustrationId,
  type Meal,
  type MealInput,
  type DishItemInput,
  type MealItemInput,
  type MealPatch,
  type PhotoRetentionDays,
  type Product,
  type StoredAward,
  type WeighingDeleteResponse,
  type WeighingPutResponse,
} from '@oct/shared';
import { api, ApiError, type ClientErrorCode } from '../api/client';
import { emitChange } from './changes';
import { refreshMyProducts } from './products';
import {
  userIdOf,
  type Choices,
  type Conflict,
  type Db,
  type Op,
  type OctDb,
  type StoredDrinkEntry,
  type StoredPhoto,
} from './db';
import {
  dropChecks,
  followLatest,
  mergeAward,
  pullFresh,
  settingsQueued,
  weighingsQueued,
} from './sync';

const MIN_DELAY = 5_000;
const MAX_DELAY = 5 * 60_000;
// The app's background runner is sending an op: it stops after it, so the app looks again soon.
const RUNNER_WAIT_MS = 2_000;

type State = {
  delay: number;
  timer?: ReturnType<typeof setTimeout>;
  /** seq of the op being sent: merging must not touch it. */
  sending?: number;
  /** 409 client_outdated: nothing is sent until the page reloads. */
  outdated?: boolean;
  running?: Promise<void>;
  /** The app only: taking in what its background runner sent; a change waits, the op it edits may be one of them. */
  reconciling?: Promise<void>;
  again?: boolean;
};
// Per database, like `running` in sync.ts: a user switch starts clean.
const states = new WeakMap<Db, State>();
const stateOf = (db: Db) => {
  let s = states.get(db);
  if (!s) states.set(db, (s = { delay: MIN_DELAY }));
  return s;
};

type Tx = IDBPTransaction<
  OctDb,
  (
    | 'meals'
    | 'outbox'
    | 'kv'
    | 'photos'
    | 'weighings'
    | 'products'
    | 'awards'
    | 'challengeMonths'
    | 'drinks'
    | 'drinkEntries'
    | 'recipes'
    | 'supplements'
    | 'supplementDoses'
  )[],
  'readwrite'
>;

/** Changes the local copy and the queue in one transaction, then sends (ADR-0011 §4). */
async function local<T>(db: Db, change: (tx: Tx) => Promise<T>) {
  const { reconciling } = stateOf(db);
  if (reconciling) await reconciling;
  const tx = db.transaction(
    [
      'meals',
      'outbox',
      'kv',
      'photos',
      'weighings',
      'products',
      'awards',
      'challengeMonths',
      'drinks',
      'drinkEntries',
      'recipes',
      'supplements',
      'supplementDoses',
    ],
    'readwrite',
  );
  let result: T;
  try {
    result = await change(tx);
  } catch (e) {
    // Nothing of a failed change stays: a retry starts clean.
    tx.done.catch(() => {});
    try {
      tx.abort();
    } catch {
      // already aborted by the failed request
    }
    throw e;
  }
  await tx.done;
  emitChange();
  void flush(db).catch(() => {}); // offline: retried on backoff or the next trigger
  return result;
}

/** Queued ops of one clientId that are not being sent right now, in order. */
const queued = async (db: Db, tx: Tx, clientId: string) =>
  (await tx.objectStore('outbox').index('clientId').getAll(clientId)).filter(
    (o) => o.seq !== stateOf(db).sending,
  );

const choicesOf = async (tx: Tx) =>
  ((await tx.objectStore('kv').get('choices')) as Choices | undefined) ?? {};

/** The local copy after a change; the server's answer replaces it later. */
function withChange(
  meal: Meal,
  change: Omit<MealPatch, 'editedAt'>,
  choices: Choices,
): Meal {
  const { items, photoId, ...fields } = change;
  const next = { ...meal, ...fields };
  // The server sets `full` by the retention setting; the sync brings it.
  if (photoId) next.photo = { id: photoId, full: true };
  if (!items) return next;
  const rows = items.map((i) => {
    if (i.source === 'quick')
      return {
        ...i,
        grams: null,
        unit: null,
        recipeId: null,
        barcode: null,
        aiProvider: null,
        aiModel: null,
        confidence: null,
        illustration: 'quick' as const,
        illustrationManual: false,
      };
    const {
      illustration,
      confidence,
      recipeId,
      barcode,
      // `pack` is the product's, not the dish's (ADR-0037 §2).
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      pack,
      partOf,
      ...item
    } = i;
    return {
      ...item,
      unit: item.unit ?? 'g',
      recipeId: recipeId ?? null,
      barcode: barcode ?? null,
      aiProvider: null,
      aiModel: null,
      confidence: confidence ?? null,
      illustration:
        illustration ??
        choices[nameKey(item.name)] ??
        matchIllustration(item.name),
      illustrationManual: illustration !== undefined,
      ...(partOf && {
        partOf: { ...partOf, remembered: choices[nameKey(partOf.name)] },
      }),
    };
  });
  next.items = resolveParts(rows);
  // Sticky, as on the server (ADR-0032 §2); an edit that keeps `split` does not raise it (ADR-0073 §2).
  if (items.some((i) => i.source === 'ai') && !(meal.split && next.split))
    next.recognized = true;
  for (const k of ['kcal', 'proteinG', 'fatG', 'carbsG'] as const)
    next[k] = next.items.reduce((s, i) => s + i[k], 0);
  return next;
}

/** The product the server makes of a manual dish (meals/routes.ts), until `refreshMyProducts` brings it. */
function ownProduct(item: DishItemInput & { barcode: string }): Product {
  const per100 = (v: number) => Math.round((v * 1000) / item.grams) / 10;
  return {
    code: item.barcode,
    name: item.name,
    brand: null,
    kcal100: per100(item.kcal),
    protein100: per100(item.proteinG),
    fat100: per100(item.fatG),
    carbs100: per100(item.carbsG),
    per: item.unit ?? 'g',
    servingG: null,
    servingText: null,
    savedAt: new Date().toISOString(),
  };
}

/** The pack data sent with the dishes, kept on this device's products too: offline the next scan has it (AC-5.4). */
async function rememberPacks(tx: Tx, items: MealInput['items'] | undefined) {
  const products = tx.objectStore('products');
  for (const item of items ?? []) {
    if (item.source === 'quick') continue;
    const { barcode, pack } = item;
    if (!barcode || !pack) continue;
    // A manual dish is the user's product before the server says so: the next scan offline has it (OCT-419).
    const p =
      (await products.get(barcode)) ??
      (item.source === 'manual' && item.kcal > 0
        ? ownProduct({ ...item, barcode })
        : null);
    if (!p) continue;
    await products.put({
      ...p,
      packG: pack.packG ?? p.packG,
      pieces: pack.pieces ?? p.pieces,
      last: pack.amount ?? p.last,
    });
  }
}

/** Runs `save` with the photo; true when there was no room for it and `save` went without. */
async function savedWithoutPhoto(
  photo: Blob | undefined,
  save: (stored?: StoredPhoto) => Promise<void>,
) {
  if (photo) {
    try {
      await save(photo);
      return false;
    } catch {
      // a Safari private window keeps no Blob in IndexedDB (OCT-567)
    }
    const data = await photo.arrayBuffer(); // outside a transaction: awaiting it would close one
    try {
      await save({ data, type: photo.type });
      return false;
    } catch {
      // no room even for the bytes
    }
  }
  await save();
  return !!photo;
}

/**
 * Saves a new meal. `photo` is a photo taken offline: it is uploaded first
 * and its photoId goes into the meal (ADR-0008); until then `photo` is null.
 */
export const createMeal = async (db: Db, input: MealInput, photo?: Blob) =>
  (await savedWithoutPhoto(photo, (stored) =>
    local(db, (tx) => create(tx, input, stored)),
  ))
    ? ('noPhoto' as const)
    : undefined;

async function create(tx: Tx, input: MealInput, stored?: StoredPhoto) {
  const { clientId, photoId, items, recalcOffer, split, ...when } = input;
  const meal: Meal = {
    id: 0,
    clientId,
    ...when,
    recalcOffer: recalcOffer ?? false,
    photo: photoId ? { id: photoId, full: true } : null,
    items: [],
    kcal: 0,
    proteinG: 0,
    fatG: 0,
    carbsG: 0,
  };
  await tx
    .objectStore('meals')
    .put(
      withChange(meal, { items, ...(split && { split }) }, await choicesOf(tx)),
    );
  await rememberPacks(tx, items);
  const outbox = tx.objectStore('outbox');
  if (stored) {
    await tx.objectStore('photos').put(stored, clientId);
    await outbox.add({ kind: 'uploadPhoto', clientId });
  }
  await outbox.add({ kind: 'createMeal', clientId, body: input });
}

/**
 * Edits a meal. The op carries `baseRev`, the `editRev` it was made on; a merged edit keeps the
 * first one's (ADR-0022 §3). A meal cached before v0.4 has none: then the later `editedAt` wins.
 */
export function patchMeal(
  db: Db,
  clientId: string,
  change: Omit<MealPatch, 'editedAt'>,
) {
  const editedAt = Date.now();
  return local(db, (tx) => patch(db, tx, clientId, change, editedAt));
}

/** False when there is no such meal here. */
async function patch(
  db: Db,
  tx: Tx,
  clientId: string,
  change: Omit<MealPatch, 'editedAt'>,
  editedAt: number,
) {
  const meals = tx.objectStore('meals');
  const meal = await meals.get(clientId);
  if (!meal) return false;
  await meals.put(withChange(meal, change, await choicesOf(tx)));
  await rememberPacks(tx, change.items);
  const outbox = tx.objectStore('outbox');
  let ops = await queued(db, tx, clientId);
  if (ops.some((o) => o.error)) ops = await retry(tx, ops);
  const create = ops.find((o) => o.kind === 'createMeal');
  const last = ops.at(-1);
  // Merge into the last op only: an older op after it would overwrite this edit.
  // A parked op takes the edit too: the choice is then made on the latest local version.
  // A sent createMeal may be on the server already, and a resend ignores its body.
  if (last?.kind === 'createMeal' && !last.error && !last.sent)
    await outbox.put({ ...last, body: { ...last.body, ...change } });
  // A split after a new recognition goes on its own: the server must see the whole first
  // (ADR-0093 §7). shortcut: a parked op still merges, the choice then sends one version.
  else if (
    last?.kind === 'patchMeal' &&
    !last.error &&
    (last.conflict || !(change.split && last.body.split === false))
  )
    await outbox.put({
      ...last,
      body: { ...last.body, ...change, editedAt } as MealPatch,
    });
  else
    await outbox.add({
      kind: 'patchMeal',
      clientId,
      // id 0 while its createMeal is in flight: the answer fills it in.
      id: meal.id,
      body: { ...change, editedAt, baseRev: meal.editRev } as MealPatch,
      // A meal the server refused to create cannot be edited there either.
      error: create?.error,
    });
  return true;
}

/**
 * Saving a refused meal again sends its ops once more (OCT-206). A refused create is not
 * on the server: it goes out unsent with its later edits folded in, or a fixed time would
 * still follow the refused one. A refused photo is dropped with its blob; the meal goes without it.
 */
async function retry(tx: Tx, ops: Op[]) {
  const outbox = tx.objectStore('outbox');
  const kept: Op[] = [];
  for (const o of ops) {
    const create = kept.find((k) => k.kind === 'createMeal');
    if (o.kind === 'uploadPhoto' && o.error) {
      await outbox.delete(o.seq!);
      await tx.objectStore('photos').delete(o.clientId);
    } else if (o.kind === 'patchMeal' && create?.kind === 'createMeal') {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { editedAt, ...patch } = o.body;
      create.body = { ...create.body, ...patch };
      await outbox.delete(o.seq!);
    } else {
      const next = { ...o };
      delete next.error;
      if (next.kind === 'createMeal') delete next.sent;
      kept.push(next);
    }
  }
  for (const o of kept) await outbox.put(o);
  return kept;
}

export const deleteMeal = (db: Db, clientId: string) =>
  local(db, (tx) => drop(db, tx, clientId));

async function drop(db: Db, tx: Tx, clientId: string) {
  const meal = await tx.objectStore('meals').get(clientId);
  if (!meal) return;
  await tx.objectStore('meals').delete(clientId);
  await tx.objectStore('photos').delete(clientId);
  const outbox = tx.objectStore('outbox');
  const ops = await queued(db, tx, clientId);
  const create = ops.find((o) => o.kind === 'createMeal');
  // A sent createMeal stays: its resend gives the id the delete needs.
  const keep = create?.sent && !create.error ? create : undefined;
  for (const o of ops) if (o !== keep) await outbox.delete(o.seq!);
  // Never sent or refused, or deleted there already: the server has nothing to delete.
  if ((create && !keep) || ops.some((o) => o.conflict?.kind === 'deleted'))
    return;
  await outbox.add({ kind: 'deleteMeal', clientId, id: meal.id });
}

/** What `copyMeals` did, for `undoCopy`: the meals it created and the dishes the appended ones had before. */
export type CopyDone = {
  created: string[];
  appended: { clientId: string; items: MealItemInput[] }[];
};

/** Applies a `planCopy` plan: all of it is queued, or nothing (ADR-0044 §2). */
export const copyMeals = (db: Db, plan: CopyAction[]) =>
  local(db, async (tx) => {
    const done: CopyDone = { created: [], appended: [] };
    const editedAt = Date.now();
    for (const a of plan) {
      if (a.kind === 'create') {
        await create(tx, a.input);
        done.created.push(a.input.clientId);
        continue;
      }
      const meal = await tx.objectStore('meals').get(a.clientId);
      // Gone since the plan was made: the copy fails whole, the screen plans again.
      if (!meal) throw new Error('copy target is gone');
      const items = meal.items.map(inputItem);
      await patch(
        db,
        tx,
        a.clientId,
        { items: [...items, ...a.items] },
        editedAt,
      );
      done.appended.push({ clientId: a.clientId, items });
    }
    return done;
  });

/** Undoes `copyMeals` in one transaction: created meals are deleted, appended ones get their dishes back. */
export const undoCopy = (db: Db, done: CopyDone) =>
  local(db, async (tx) => {
    for (const clientId of done.created) await drop(db, tx, clientId);
    const editedAt = Date.now();
    for (const a of done.appended)
      await patch(db, tx, a.clientId, { items: a.items }, editedAt);
  });

export function patchSettings(
  db: Db,
  patch: Omit<AccountSettingsPatch, 'editedAt'>,
) {
  const editedAt = Date.now();
  return local(db, async (tx) => {
    const kv = tx.objectStore('kv');
    const settings = (await kv.get('settings')) as AccountSettings | undefined;
    if (settings) await kv.put({ ...settings, ...patch }, 'settings');
    const last = (await queued(db, tx, 'settings')).at(-1);
    const outbox = tx.objectStore('outbox');
    if (last?.kind === 'patchSettings' && !last.error)
      await outbox.put({ ...last, body: { ...last.body, ...patch, editedAt } });
    else
      await outbox.add({
        kind: 'patchSettings',
        clientId: 'settings',
        body: { ...patch, editedAt },
      });
  });
}

/**
 * The server builds a report by its own copy of «Data in the report», so an unsent switch must get
 * there first. Why it did not; null when it did or there was nothing to send.
 */
export const reportSettingsError = (db: Db) =>
  settingsError(db, [
    'reportWeight',
    'reportBody',
    'reportActivity',
    'reportProfile',
  ]);

/** Sends the queued switches among `keys` now; why they did not reach the server, null when they did. */
export async function settingsError(
  db: Db,
  keys: (keyof AccountSettings & keyof AccountSettingsPatch)[],
): Promise<ClientErrorCode | null> {
  const wanted: Partial<Record<(typeof keys)[number], unknown>> = {};
  const seqs: number[] = [];
  for (const op of await db.getAll('outbox')) {
    if (op.kind !== 'patchSettings') continue;
    const mine = keys.filter((key) => op.body[key] !== undefined);
    if (!mine.length) continue;
    seqs.push(op.seq!);
    for (const key of mine) wanted[key] = op.body[key];
  }
  if (!seqs.length) return null;
  await flush(db).catch(() => {});
  for (const seq of seqs) if (await db.get('outbox', seq)) return 'network';
  // A refused op leaves the queue as well as a delivered one: ask the server what it has.
  try {
    const server = await api('/api/account/settings', settingsSchema, {
      userId: userIdOf(db),
    });
    return (Object.keys(wanted) as typeof keys).every(
      (key) => server[key] === wanted[key],
    )
      ? null
      : 'internal';
  } catch (err) {
    return err instanceof ApiError ? err.code : 'internal';
  }
}

/** Remembers an illustration for a dish name; null = back to automatic. */
export function putIllustrationChoice(
  db: Db,
  name: string,
  illustration: IllustrationId | null,
) {
  const key = nameKey(name);
  return local(db, async (tx) => {
    const kv = tx.objectStore('kv');
    const choices = { ...(await choicesOf(tx)) };
    if (illustration) choices[key] = illustration;
    else delete choices[key];
    await kv.put(choices, 'choices');
    const clientId = `choice:${key}`;
    const last = (await queued(db, tx, clientId)).at(-1);
    const op: Op = {
      kind: 'putIllustrationChoice',
      clientId,
      // Stamped when the user picks, not when sent: an older offline choice loses on the server.
      body: { name, illustration, editedAt: Date.now() },
    };
    const outbox = tx.objectStore('outbox');
    if (last && !last.error) await outbox.put({ ...op, seq: last.seq });
    else await outbox.add(op);
  });
}

/** Keeps full photos `days` days from the meal time; one op, the last choice wins. */
export function putPhotoRetention(db: Db, days: PhotoRetentionDays) {
  return local(db, async (tx) => {
    const kv = tx.objectStore('kv');
    const settings = (await kv.get('settings')) as AccountSettings | undefined;
    if (settings)
      await kv.put({ ...settings, photoRetentionDays: days }, 'settings');
    const clientId = 'photoRetention';
    const last = (await queued(db, tx, clientId)).at(-1);
    const op: Op = { kind: 'putPhotoRetention', clientId, body: { days } };
    const outbox = tx.objectStore('outbox');
    if (last && !last.error) await outbox.put({ ...op, seq: last.seq });
    else await outbox.add(op);
  });
}

/**
 * Records the day's weight (`YYYY-MM-DD`); moving a weighing to another day is delete + put.
 * No `bodyFatPct` keeps the day's stored one, `null` clears it (ADR-0065 §2). `healthId`: from a
 * Health sample, dropped over a weighing typed here, as the server would (ADR-0066 §1).
 */
export const putWeighing = (
  db: Db,
  date: string,
  weightKg: number,
  bodyFatPct?: number | null,
  healthId?: string,
) =>
  weighing(db, {
    kind: 'putWeighing',
    clientId: `weighing:${date}`,
    body: {
      date,
      weightKg,
      ...(bodyFatPct !== undefined && { bodyFatPct }),
      ...(healthId !== undefined && { healthId }),
    },
  });

/**
 * Always queued: the day may be on the server already, and the DELETE is idempotent. `healthId`:
 * the sample was deleted in Health, so only an unedited weighing from it goes.
 */
export const deleteWeighing = (db: Db, date: string, healthId?: string) =>
  weighing(db, {
    kind: 'deleteWeighing',
    clientId: `weighing:${date}`,
    date,
    ...(healthId !== undefined && { healthId }),
  });

const healthIdOf = (op: Op & { kind: 'putWeighing' | 'deleteWeighing' }) =>
  op.kind === 'putWeighing' ? op.body.healthId : op.healthId;

function weighing(db: Db, op: Op & { kind: 'putWeighing' | 'deleteWeighing' }) {
  return local(db, async (tx) => {
    const weighings = tx.objectStore('weighings');
    const date = op.kind === 'putWeighing' ? op.body.date : op.date;
    const old = await weighings.get(date);
    const replaced = await queued(db, tx, op.clientId);
    const healthId = healthIdOf(op);
    // From Health: a queued change of the user or a typed weighing wins (ADR-0066 §1).
    if (
      healthId !== undefined &&
      (replaced.some((o) => !healthIdOf(o as typeof op)) ||
        (op.kind === 'putWeighing'
          ? old && (!old.healthId || old.healthEdited)
          : old?.healthId !== healthId || old.healthEdited))
    )
      return;
    if (op.kind === 'putWeighing') {
      // The replaced op's body fat goes on: a put kept it, a delete cleared it.
      const last = replaced.at(-1);
      if (!('bodyFatPct' in op.body) && last) {
        const bodyFatPct =
          last.kind === 'putWeighing' ? last.body.bodyFatPct : null;
        if (bodyFatPct !== undefined)
          op = { ...op, body: { ...op.body, bodyFatPct } };
      }
      await weighings.put({
        bodyFatPct: old?.bodyFatPct,
        ...op.body,
        ...(healthId !== undefined
          ? { healthEdited: false }
          : old?.healthId && { healthId: old.healthId, healthEdited: true }),
      });
    } else await weighings.delete(date);
    // One op per day: the new one replaces an unsent or refused one.
    const outbox = tx.objectStore('outbox');
    for (const o of replaced) await outbox.delete(o.seq!);
    await outbox.add(op);
    await followLatest(tx);
  });
}

/** Replaces the unsent ops of `op.clientId` with `op`: its body already holds theirs. */
async function replaceQueued(db: Db, tx: Tx, op: Op) {
  const outbox = tx.objectStore('outbox');
  for (const o of await queued(db, tx, op.clientId))
    await outbox.delete(o.seq!);
  await outbox.add(op);
}

/** Stores earned awards; as on the server, never taken back: the earlier day and `seen` win (ADR-0032 §3). */
export const putAwards = (db: Db, awards: StoredAward[]) =>
  local(db, async (tx) => {
    const store = tx.objectStore('awards');
    const body = new Map(
      (await queued(db, tx, 'awards')).flatMap((o) =>
        o.kind === 'putAwards' ? o.body.map((a) => [a.key, a] as const) : [],
      ),
    );
    for (const a of awards) {
      const next = mergeAward(await store.get(a.key), a);
      await store.put(next);
      body.set(a.key, next);
    }
    await replaceQueued(db, tx, {
      kind: 'putAwards',
      clientId: 'awards',
      body: [...body.values()],
    });
  });

/** Stores a month's challenges (`YYYY-MM`); as on the server, the first keys win, `done` merges, `closed` stays on. */
export const putChallengeMonth = (
  db: Db,
  month: string,
  input: ChallengeMonthPut,
) =>
  local(db, async (tx) => {
    const store = tx.objectStore('challengeMonths');
    const old = await store.get(month);
    const keys = old?.keys ?? input.keys;
    const done: Record<string, string> = { ...old?.done };
    for (const [k, day] of Object.entries(input.done))
      if (keys.includes(k) && !(done[k] && done[k] <= day)) done[k] = day;
    const next: ChallengeMonth = {
      month,
      keys,
      done,
      closed: !!old?.closed || input.closed,
    };
    await store.put(next);
    await replaceQueued(db, tx, {
      kind: 'putChallengeMonth',
      clientId: `challenge:${month}`,
      month,
      body: { keys, done, closed: next.closed } as ChallengeMonthPut,
    });
  });

// Distributive: a plain Omit of the union loses `drinkKey` and `photo`.
type NewDrinkEntry = DrinkEntryInput extends infer T
  ? T extends unknown
    ? Omit<T, 'clientId' | 'healthId'>
    : never
  : never;

/**
 * Logs a drink (ADR-0028 §4): the snapshot is built here as on the server, so the day's
 * totals change at once. Resolves to the entry's `clientId`: a uuid, or the sample's `healthId`
 * for water from Health (ADR-0066 §1), so a replay or a deleted one never comes twice.
 */
export async function createDrinkEntry(
  db: Db,
  input: NewDrinkEntry,
  healthId?: string,
) {
  const clientId = healthId ?? crypto.randomUUID();
  const body = {
    ...input,
    clientId,
    ...(healthId && { healthId }),
  } as DrinkEntryInput;
  await local(db, (tx) => addDrinkEntry(tx, body));
  return clientId;
}

const DRINK_PHOTO = 'drinkPhoto:';

/**
 * Logs the drinks of one shot, all or nothing (ADR-0091 §4). `photo` is a shot not uploaded yet:
 * it goes once, before the entries, and all of them get its photoId. `noPhoto`: no room for it.
 */
export async function createDrinkEntries(
  db: Db,
  inputs: NewDrinkEntry[],
  photo?: Blob,
) {
  const bodies = inputs.map(
    (input) => ({ ...input, clientId: crypto.randomUUID() }) as DrinkEntryInput,
  );
  const noPhoto = await savedWithoutPhoto(photo, (stored) =>
    local(db, async (tx) => {
      let photoKey: string | undefined;
      if (stored) {
        photoKey = DRINK_PHOTO + crypto.randomUUID();
        await tx.objectStore('photos').put(stored, photoKey);
        await tx
          .objectStore('outbox')
          .add({ kind: 'uploadPhoto', clientId: photoKey });
      }
      for (const body of bodies) await addDrinkEntry(tx, body, photoKey);
    }),
  );
  return { ids: bodies.map((b) => b.clientId), noPhoto };
}

async function addDrinkEntry(tx: Tx, body: DrinkEntryInput, photoKey?: string) {
  const { clientId, healthId } = body;
  let entry: StoredDrinkEntry;
  const base = {
    clientId,
    date: body.date,
    takenAt: body.takenAt,
    ...(body.micros && { micros: body.micros }),
    ...(body.barcode && { barcode: body.barcode }),
    ...(healthId && { healthId, healthEdited: false }),
    // The server sets `full` by the retention setting; its answer brings it.
    ...(body.photoId && { photo: { id: body.photoId, full: true } }),
    ...(photoKey && { photoKey }),
  };
  if ('photo' in body)
    entry = {
      ...body.photo,
      ...base,
      ml: body.ml,
      drinkKey: null,
      deleted: false,
    };
  else {
    // Numbers from the screen: the own drink may be gone from this device by now (ADR-0062 §3a).
    let logged: ReturnType<typeof entryFrom>;
    if (body.snapshot) logged = { ...body.snapshot, ml: body.ml };
    else {
      const source = await drinkSource(tx, body.drinkKey);
      if (!source) throw new Error(`unknown drink ${body.drinkKey}`);
      const { ml, ...snapshot } = entryFrom(source, body.ml);
      logged = { ...snapshot, ml };
      // The server keeps what was logged here, even if the drink changes before the send.
      if (snapshot.name !== undefined)
        body.snapshot = { ...snapshot, name: snapshot.name };
    }
    entry = { ...logged, ...base, drinkKey: body.drinkKey, deleted: false };
  }
  await tx.objectStore('drinkEntries').put(entry);
  await tx.objectStore('outbox').add({
    kind: 'createDrinkEntry',
    clientId: `drink:${clientId}`,
    body,
    ...(photoKey && { photoKey }),
  });
}

/** The queued creates of the entries that wait for this photo. */
const waitingFor = async (tx: Pick<Tx, 'objectStore'>, photoKey: string) =>
  (await tx.objectStore('outbox').getAll()).filter(
    (o): o is CreateDrinkOp =>
      o.kind === 'createDrinkEntry' && o.photoKey === photoKey,
  );

async function drinkSource(tx: Tx, key: string) {
  const builtin = BUILTIN_DRINKS.find((d) => d.key === key);
  if (builtin) return builtin;
  const [kind, id] = key.split(':');
  if (kind === 'recipe') {
    // A serving of a drink recipe (ADR-0046 §2): snapshot as recipeDrinkEntry builds it.
    const recipe = await tx.objectStore('recipes').get(Number(id));
    return (
      recipe && {
        name: recipe.name,
        illustration: 'drinks' as const,
        per100: per100(recipe),
      }
    );
  }
  const own =
    kind === 'custom'
      ? await tx.objectStore('drinks').get(Number(id))
      : undefined;
  return own && { ...own, per100: own };
}

/**
 * Removes a drink entry by its uuid; an unsent one just leaves the queue, nothing is sent.
 * `healthId`: deleted in Health, the server keeps an entry edited in OCT (ADR-0066 §1);
 * a local edit wins over the Health delete too, even one made while the pass was planning.
 */
export const deleteDrinkEntry = (db: Db, clientId: string, healthId?: string) =>
  local(db, async (tx) => {
    const entries = tx.objectStore('drinkEntries');
    if (healthId !== undefined) {
      // Checked in the transaction: the pass planned on a snapshot taken before its awaits.
      const entry = await entries.get(clientId);
      if (!entry || entry.healthId !== healthId || entry.healthEdited) return;
    }
    await entries.delete(clientId);
    const opId = `drink:${clientId}`;
    const outbox = tx.objectStore('outbox');
    // A create being sent is not in `queued`, a sent one may be there already: both need the delete.
    const ops = await queued(db, tx, opId);
    for (const o of ops) await outbox.delete(o.seq!);
    const create = ops.find(
      (o): o is CreateDrinkOp => o.kind === 'createDrinkEntry',
    );
    if (!create || create.sent)
      await outbox.add({
        kind: 'deleteDrinkEntry',
        clientId: opId,
        ...(healthId !== undefined && { healthId }),
      });
    // The last entry of a shot takes it along; an upload on its way stays, its file is swept there.
    const photoKey = create?.photoKey;
    if (!photoKey || (await waitingFor(tx, photoKey)).length) return;
    await tx.objectStore('photos').delete(photoKey);
    for (const o of await queued(db, tx, photoKey)) await outbox.delete(o.seq!);
  });

type CreateDrinkOp = Extract<Op, { kind: 'createDrinkEntry' }>;
/** A create still editable in the queue: never sent, or refused there (it goes again). */
const unsentCreate = (ops: Op[]) =>
  ops.find(
    (o): o is CreateDrinkOp =>
      o.kind === 'createDrinkEntry' && (!o.sent || !!o.error),
  );

/** Whether the edit sheet can save now (ADR-0051 §4): an unsent entry, or a network. */
export const drinkEntryEditable = async (db: Db, clientId: string) =>
  navigator.onLine ||
  !!unsentCreate(
    (
      await db.getAllFromIndex('outbox', 'clientId', `drink:${clientId}`)
    ).filter((o) => o.seq !== stateOf(db).sending),
  );

export type DrinkEditResult = 'done' | 'offline' | 'gone' | 'drink_gone';

/**
 * Edits a drink entry (ADR-0051 §4), no new op: an unsent one has its queued create
 * rewritten, a sent one is PATCHed online after the queue, the answer goes to the copy.
 */
export async function editDrinkEntry(
  db: Db,
  clientId: string,
  patch: Omit<DrinkEntryPatch, 'snapshot'>,
): Promise<DrinkEditResult> {
  const opId = `drink:${clientId}`;
  const queuedEdit = await local(db, async (tx) => {
    const entry = await tx.objectStore('drinkEntries').get(clientId);
    if (!entry) return 'gone' as const;
    let snap;
    if (patch.drinkKey !== undefined && patch.drinkKey !== entry.drinkKey) {
      const source = await drinkSource(tx, patch.drinkKey);
      if (!source) return 'drink_gone' as const;
      snap = entryFrom(source, patch.ml ?? entry.ml);
    }
    const create = unsentCreate(await queued(db, tx, opId));
    if (!create) {
      if (snap?.name === undefined) return {};
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { ml: _ml, ...snapshot } = snap;
      // An own drink or recipe goes with its snapshot, as on create.
      return { snapshot: { ...snapshot, name: snap.name } };
    }
    const edited = editEntry(entry, patch, snap);
    // Edited before its create went: the server must know it, or a Health delete takes it.
    const next = edited.healthId ? { ...edited, healthEdited: true } : edited;
    const { date, takenAt, ml, countsWater, drinkKey } = next;
    const { micros, barcode } = next;
    const base = {
      clientId,
      date,
      takenAt,
      ml,
      countsWater,
      ...(micros && { micros }),
      ...(barcode && { barcode }),
      ...(create.body.photoId && { photoId: create.body.photoId }),
      // Water from Health: its clientId is the sample's id and needs it alongside.
      ...(next.healthId && {
        healthId: next.healthId,
        healthEdited: true as const,
      }),
    };
    const totals = {
      name: next.name!,
      illustration: next.illustration,
      kcal: next.kcal,
      proteinG: next.proteinG,
      fatG: next.fatG,
      carbsG: next.carbsG,
      countsWater,
    };
    const body: DrinkEntryInput =
      drinkKey === null
        ? { ...base, photo: totals }
        : next.name === undefined
          ? { ...base, drinkKey }
          : { ...base, drinkKey, snapshot: totals };
    // A refused create goes again with the edit.
    await tx.objectStore('outbox').put({ ...create, body, error: undefined });
    await tx.objectStore('drinkEntries').put(next);
    return 'done' as const;
  });
  if (typeof queuedEdit === 'string') return queuedEdit;
  // The PATCH must not overtake its create: a create still queued after the send is offline.
  await flush(db).catch(() => {});
  const ops = await db.getAllFromIndex('outbox', 'clientId', opId);
  if (ops.some((o) => o.kind === 'createDrinkEntry')) return 'offline';
  try {
    const saved = await api(
      `/api/drink-entries/${clientId}`,
      drinkEntrySchema,
      {
        method: 'PATCH',
        body: { ...patch, ...queuedEdit },
        userId: userIdOf(db),
      },
    );
    await db.put('drinkEntries', saved);
    emitChange();
    return 'done';
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    if (err.status === 0) return 'offline';
    if (err.status !== 404) throw err;
    if (
      (err.details as { reason?: string } | undefined)?.reason === 'drink_gone'
    )
      return 'drink_gone';
    await db.delete('drinkEntries', clientId);
    emitChange();
    return 'gone';
  }
}

/**
 * Logs one dose of a supplement (ADR-0025 §4): in the local copy at once, with the dose
 * the supplement has now. Resolves to the dose's uuid `clientId`.
 */
export const createDose = (db: Db, input: Omit<DoseInput, 'clientId'>) =>
  local(db, async (tx) => {
    const s = await tx.objectStore('supplements').get(input.supplementId);
    if (!s) throw new Error(`unknown supplement ${input.supplementId}`);
    // The server keeps this dose, even if the supplement changes before the send.
    const body = {
      ...input,
      clientId: crypto.randomUUID(),
      doseAmount: s.doseAmount,
      doseUnit: s.doseUnit,
    };
    // The local copy takes the server's snapshot until the answer replaces it (ADR-0060 §4).
    const composition = doseComposition(
      s.composition,
      s,
      body.doseAmount,
      body.doseUnit,
    );
    await tx
      .objectStore('supplementDoses')
      .put({ ...body, composition, deleted: false });
    await tx
      .objectStore('outbox')
      .add({ kind: 'createDose', clientId: `dose:${body.clientId}`, body });
    return body.clientId;
  });

/** Removes a dose by its uuid; an unsent one just leaves the queue, nothing is sent. */
export const deleteDose = (db: Db, clientId: string) =>
  local(db, async (tx) => {
    await tx.objectStore('supplementDoses').delete(clientId);
    const opId = `dose:${clientId}`;
    const outbox = tx.objectStore('outbox');
    // As deleteDrinkEntry: a create being sent or already sent still needs the delete.
    const ops = await queued(db, tx, opId);
    for (const o of ops) await outbox.delete(o.seq!);
    const create = ops.find((o) => o.kind === 'createDose');
    if (!create || create.sent)
      await outbox.add({ kind: 'deleteDose', clientId: opId });
  });

const DAY_MS = 86_400_000;

/** Full photos a shorter period deletes now, by the local copy (OCT-25 §4); as the server's expiry. */
export async function expiringPhotos(
  db: Db,
  days: PhotoRetentionDays,
  now = Date.now(),
) {
  if (days === null) return 0;
  // By photo: drink entries may share one, it lives as long as its latest entry (ADR-0091 §3).
  const latest = new Map<string, number>();
  const add = (photo: Meal['photo'] | undefined, at: string) => {
    if (photo?.full)
      latest.set(
        photo.id,
        Math.max(latest.get(photo.id) ?? -Infinity, Date.parse(at)),
      );
  };
  for (const m of await db.getAll('meals')) add(m.photo, m.eatenAt);
  for (const e of await db.getAll('drinkEntries')) add(e.photo, e.takenAt);
  return [...latest.values()].filter((at) => at + days * DAY_MS < now).length;
}

/**
 * Sends the queue one op at a time, in order, then pulls (ADR-0011 §4).
 * One run per database; a call during a run makes it go round once more.
 */
export function flush(db: Db): Promise<void> {
  const s = stateOf(db);
  if (s.running) {
    s.again = true;
    return s.running;
  }
  s.running = (async () => {
    for (;;) {
      s.again = false;
      if (!(await send(db, s)) || !s.again) return;
    }
  })().finally(() => (s.running = undefined));
  return s.running;
}

/** True when the queue was emptied (refused ops aside) and pulled. */
async function send(db: Db, s: State): Promise<boolean> {
  if (s.outdated) return false;
  clearTimeout(s.timer);
  // Inline, not NATIVE from native/flag: Rollup drops a dead dynamic import only when the test is in place.
  if (import.meta.env.MODE === 'native') {
    let inflight = false;
    // A failed collect never blocks the queue: the ops are idempotent.
    s.reconciling = reconcile(db)
      .then((busy) => void (inflight = busy))
      .catch(() => {})
      .finally(() => (s.reconciling = undefined));
    await s.reconciling;
    // Sent from here too, it would come back as a conflict with the user's own edit, or a 404.
    if (inflight) {
      s.timer = setTimeout(
        () => void flush(db).catch(() => {}),
        RUNNER_WAIT_MS,
      );
      return false;
    }
  }
  for (;;) {
    // Refused and parked ops wait; the rest of the queue goes on.
    let op = (await db.getAll('outbox')).find((o) => !o.error && !o.conflict);
    if (!op) break;
    s.sending = op.seq;
    if (
      (op.kind === 'createMeal' ||
        op.kind === 'createDrinkEntry' ||
        op.kind === 'createDose') &&
      !op.sent
    )
      await db.put('outbox', (op = { ...op, sent: true }));
    try {
      await deliver(db, op);
      s.delay = MIN_DELAY;
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      // Another user's session is not a refusal: the op waits until it is this user's again (ADR-0076).
      if (
        err.status === 0 ||
        err.status >= 500 ||
        err.code === 'account_changed'
      ) {
        s.timer = setTimeout(() => void flush(db).catch(() => {}), s.delay);
        s.delay = Math.min(s.delay * 2, MAX_DELAY);
        return false;
      }
      // api() has already raised "session expired"; a new sign-in remounts DataProvider.
      if (err.status === 401) return false;
      if (err.code === 'client_outdated') {
        s.outdated = true;
        return false;
      }
      await refuse(db, op, err);
      // A safeguard: offline, the refused local value stays until the next change.
      await restore(db, op).catch(() => {});
    } finally {
      s.sending = undefined;
    }
    emitChange();
  }
  await pullFresh(db); // a timed pull may be on its way with what was before the queue
  return true;
}

/** The server remembers a dish saved with a barcode as the user's product: bring it to this device. */
const remembered = (db: Db, body: Pick<MealPatch, 'items'>) => {
  if (body.items?.some((i) => i.source !== 'quick' && i.barcode))
    void refreshMyProducts(db).catch(() => {});
};

const photoSchema = z.object({ photoId: z.string() });
const drinkEntrySchema = z.custom<DrinkEntry>();

/** The op's HTTP request; the app's background runner sends the same one (ADR-0048 §5). `uploadPhoto` has its photo for a body. */
export function requestOf(op: Op): {
  method: string;
  path: string;
  body?: unknown;
} {
  switch (op.kind) {
    case 'uploadPhoto':
      return { method: 'POST', path: '/api/photos' };
    case 'createMeal':
      return { method: 'POST', path: '/api/meals', body: op.body };
    case 'patchMeal':
      return { method: 'PATCH', path: `/api/meals/${op.id}`, body: op.body };
    case 'deleteMeal':
      return { method: 'DELETE', path: `/api/meals/${op.id}` };
    case 'patchSettings':
      // The new settings come back with the pull at the end of flush().
      return { method: 'PATCH', path: '/api/account/settings', body: op.body };
    case 'putIllustrationChoice':
      return {
        method: 'PUT',
        path: '/api/illustrations/choices',
        body: op.body,
      };
    case 'putPhotoRetention':
      return {
        method: 'PUT',
        path: '/api/account/photo-retention',
        body: op.body,
      };
    case 'putWeighing':
      return {
        method: 'PUT',
        path: `/api/weighings/${op.body.date}`,
        body: {
          weightKg: op.body.weightKg,
          bodyFatPct: op.body.bodyFatPct,
          healthId: op.body.healthId,
        },
      };
    case 'deleteWeighing':
      return {
        method: 'DELETE',
        path: `/api/weighings/${op.date}${op.healthId === undefined ? '' : `?healthId=${encodeURIComponent(op.healthId)}`}`,
      };
    case 'putAwards':
      return { method: 'PUT', path: '/api/awards', body: { awards: op.body } };
    case 'putChallengeMonth':
      return {
        method: 'PUT',
        path: `/api/challenges/${op.month}`,
        body: op.body,
      };
    case 'createDrinkEntry':
      return { method: 'POST', path: '/api/drink-entries', body: op.body };
    case 'deleteDrinkEntry':
      return {
        method: 'DELETE',
        path: `/api/drink-entries/${op.clientId.slice('drink:'.length)}${op.healthId === undefined ? '' : `?healthId=${encodeURIComponent(op.healthId)}`}`,
      };
    case 'createDose':
      return { method: 'POST', path: '/api/supplement-doses', body: op.body };
    case 'deleteDose':
      return {
        method: 'DELETE',
        path: `/api/supplement-doses/${op.clientId.slice('dose:'.length)}`,
      };
  }
}

/** Whether two requests are the same one. */
export const requestKey = (op: Op) => {
  const { path, body } = requestOf(op);
  return JSON.stringify([path, body]);
};

/** A create that may reach the server from now on: an edit of it becomes an op of its own. Undefined when the op is gone. */
export async function markSent(db: Db, op: Op): Promise<Op | undefined> {
  if (
    op.kind !== 'createMeal' &&
    op.kind !== 'createDrinkEntry' &&
    op.kind !== 'createDose'
  )
    return op;
  // Read again with the mark: an edit could have gone into its body meanwhile.
  const tx = db.transaction('outbox', 'readwrite');
  const now = await tx.store.get(op.seq!);
  const next = now && ({ ...now, sent: true } as Op);
  if (next) await tx.store.put(next);
  await tx.done;
  return next;
}

async function deliver(db: Db, op: Op) {
  if (op.kind === 'uploadPhoto') return upload(db, op);
  const { path, ...options } = requestOf(op);
  await settle(
    db,
    op,
    await api(path, z.unknown(), { ...options, userId: userIdOf(db) }),
  );
}

/** The server took the op: out of the queue, its answer into the local copy. */
async function settle(db: Db, op: Op, answer: unknown) {
  switch (op.kind) {
    case 'uploadPhoto':
      return uploaded(db, op, (answer as { photoId: string }).photoId);
    case 'createMeal':
    case 'patchMeal':
      await saved(db, op, answer as Meal);
      return remembered(db, op.body);
    case 'putWeighing':
    case 'deleteWeighing':
      return weighed(
        db,
        op,
        answer as WeighingPutResponse | WeighingDeleteResponse,
      );
    case 'putAwards':
      return merged(
        db,
        op,
        'awards',
        (answer as { awards: StoredAward[] }).awards,
      );
    case 'putChallengeMonth':
      return merged(db, op, 'challengeMonths', [answer as ChallengeMonth]);
    case 'createDrinkEntry':
      return logged(db, op, 'drinkEntries', answer as DrinkEntry);
    case 'createDose':
      return logged(db, op, 'supplementDoses', answer as Dose);
    default:
      await db.delete('outbox', op.seq!);
  }
}

/**
 * What the app's background runner sent while the app was away leaves the queue before anything
 * is sent here (ADR-0048 §5), as if it went out from here. True while the runner is sending an op.
 */
async function reconcile(db: Db) {
  const { collectSent, forgetSent } = await import('../native/outboxMirror');
  const { sent, inflight } = await collectSent(db.name);
  if (!sent.length) return inflight;
  // Settling rewrites later ops, so what each one asked for is noted first.
  const requests = new Map(
    (await db.getAll('outbox')).map((o) => [o.seq, requestKey(o)]),
  );
  for (const d of sent) {
    const op = await db.get('outbox', d.seq);
    // Already settled, or another queue with the same numbers.
    if (op?.kind !== d.kind || op.clientId !== d.clientId) continue;
    if (requests.get(d.seq) === d.request) await settle(db, op, d.answer);
    // Edited after the runner got its copy: it goes again, on top of what the runner sent.
    else if (op.kind === 'patchMeal') {
      const meal = d.answer as Meal;
      await db.put('outbox', {
        ...op,
        id: meal.id,
        body: { ...op.body, baseRev: meal.editRev ?? op.body.baseRev },
      });
    }
  }
  await forgetSent(sent.map((d) => d.seq));
  emitChange();
  return inflight;
}

/** The server's merge replaces the local copy (its month keys win), unless a newer change waits. */
async function merged<S extends 'awards' | 'challengeMonths'>(
  db: Db,
  op: Op,
  store: S,
  values: OctDb[S]['value'][],
) {
  const tx = db.transaction(['outbox', store], 'readwrite');
  const outbox = tx.objectStore('outbox');
  await outbox.delete(op.seq!);
  if (!(await outbox.index('clientId').count(op.clientId)))
    for (const v of values) await tx.objectStore(store).put(v);
  await tx.done;
}

/** A photo waiting in the queue. */
export async function queuedPhoto(db: Db, clientId: string) {
  const stored = await db.get('photos', clientId);
  return stored && 'data' in stored
    ? new Blob([stored.data], { type: stored.type })
    : stored;
}

async function upload(db: Db, op: Op) {
  const blob = await queuedPhoto(db, op.clientId);
  // shortcut: a break after the upload sends the photo again; sweepPhotos removes the orphan.
  const photoId = blob
    ? (
        await api('/api/photos', photoSchema, {
          method: 'POST',
          body: blob,
          userId: userIdOf(db),
        })
      ).photoId
    : undefined;
  await uploaded(db, op, photoId);
}

async function uploaded(db: Db, op: Op, photoId: string | undefined) {
  const tx = db.transaction(['outbox', 'photos', 'drinkEntries'], 'readwrite');
  const outbox = tx.objectStore('outbox');
  await outbox.delete(op.seq!);
  await tx.objectStore('photos').delete(op.clientId);
  if (op.clientId.startsWith(DRINK_PHOTO)) {
    const entries = tx.objectStore('drinkEntries');
    for (const o of await waitingFor(tx, op.clientId)) {
      const entry = await entries.get(o.body.clientId);
      delete o.photoKey;
      delete entry?.photoKey;
      if (photoId) {
        o.body.photoId = photoId;
        if (entry) entry.photo = { id: photoId, full: true };
      }
      await outbox.put(o);
      if (entry) await entries.put(entry);
    }
  }
  for (const o of await outbox.index('clientId').getAll(op.clientId))
    if (photoId && o.kind === 'createMeal')
      await outbox.put({ ...o, body: { ...o.body, photoId } });
  await tx.done;
}

/**
 * The server's meal: later ops of it learn its id and build on its `editRev`;
 * with none left it replaces the local copy.
 */
async function saved(db: Db, op: Op, meal: Meal) {
  const tx = db.transaction(['outbox', 'meals'], 'readwrite');
  const outbox = tx.objectStore('outbox');
  const meals = tx.objectStore('meals');
  await outbox.delete(op.seq!);
  const later = await outbox.index('clientId').getAll(op.clientId);
  for (const o of later)
    if (o.kind === 'deleteMeal' && !o.id)
      await outbox.put({ ...o, id: meal.id });
    else if (o.kind === 'patchMeal')
      await outbox.put({
        ...o,
        id: o.id || meal.id,
        body: { ...o.body, baseRev: meal.editRev ?? o.body.baseRev },
      });
  const local = await meals.get(op.clientId);
  if (!later.length) await meals.put(meal);
  else if (local)
    await meals.put({ ...local, id: meal.id, editRev: meal.editRev });
  await tx.done;
}

/** The server's entry or dose replaces the local one, unless a later delete of it waits. */
async function logged<S extends 'drinkEntries' | 'supplementDoses'>(
  db: Db,
  op: Op,
  store: S,
  value: OctDb[S]['value'],
) {
  const tx = db.transaction(['outbox', store], 'readwrite');
  const outbox = tx.objectStore('outbox');
  await outbox.delete(op.seq!);
  if (!(await outbox.index('clientId').count(op.clientId))) {
    const entry = value as DrinkEntry;
    // A create of water from Health the user deleted before answers with the deleted entry.
    if (store === 'drinkEntries' && entry.deleted)
      await tx.objectStore(store).delete(entry.clientId);
    else await tx.objectStore(store).put(value);
  }
  await tx.done;
}

/** The server's profile, with the weight of weighings still queued on top. */
async function weighed(
  db: Db,
  op: Op & { kind: 'putWeighing' | 'deleteWeighing' },
  answer: WeighingPutResponse | WeighingDeleteResponse,
) {
  const tx = db.transaction(
    ['outbox', 'kv', 'weighings', 'recipeChecks'],
    'readwrite',
  );
  const outbox = tx.objectStore('outbox');
  await outbox.delete(op.seq!);
  await tx.objectStore('kv').put(answer.profile, 'profile');
  await dropChecks(tx.objectStore('recipeChecks'), answer.profile);
  // The day as the server has it: a Health write it refused changes no rev, so no pull would fix it.
  if (
    'weighing' in answer &&
    op.kind === 'putWeighing' &&
    !(await outbox.index('clientId').count(op.clientId))
  ) {
    if (answer.weighing) await tx.objectStore('weighings').put(answer.weighing);
    else await tx.objectStore('weighings').delete(op.body.date);
  }
  if (await weighingsQueued(outbox.index('clientId'))) await followLatest(tx);
  await tx.done;
}

/** Queued by the app itself: sent like the rest, but never an entry the user made. */
const isServiceOp = (op: Op) =>
  op.kind === 'putAwards' || op.kind === 'putChallengeMonth';

const notMeal = (op: Op) =>
  op.kind === 'patchSettings' ||
  op.kind === 'putIllustrationChoice' ||
  op.kind === 'putPhotoRetention' ||
  // shortcut: a refused award or month keeps its local value until the next full pull; no GET to restore from.
  isServiceOp(op);

/** Window event: a queued drink entry was dropped, its own drink deleted before the send. */
export const DRINK_GONE = 'oct:drink-gone';

async function refuse(db: Db, op: Op, err: ApiError) {
  // The drinks go without the refused photo: losing them would be worse (ADR-0091 §4).
  if (op.kind === 'uploadPhoto' && op.clientId.startsWith(DRINK_PHOTO))
    return uploaded(db, op, undefined);
  const tx = db.transaction(
    ['outbox', 'meals', 'drinkEntries', 'supplementDoses'],
    'readwrite',
  );
  const outbox = tx.objectStore('outbox');
  if (op.kind === 'createDose' || op.kind === 'deleteDose') {
    // 404 and any other 4xx alike (gone there, supplement deleted, date_in_future): drop it, never retried.
    // shortcut: a refused delete keeps the dose hidden here until the next full pull; the server never refuses one today.
    await outbox.delete(op.seq!);
    if (op.kind === 'createDose')
      await tx.objectStore('supplementDoses').delete(op.body.clientId);
    await tx.done;
    return;
  }
  if (op.kind === 'createDrinkEntry' || op.kind === 'deleteDrinkEntry') {
    // The photo went to a meal or a recipe meanwhile: the drink is sent again without it.
    if (
      op.kind === 'createDrinkEntry' &&
      op.body.photoId &&
      err.code === 'photo_in_use'
    ) {
      const body = { ...op.body };
      delete body.photoId;
      await outbox.put({ ...op, body });
      const entries = tx.objectStore('drinkEntries');
      const entry = await entries.get(body.clientId);
      if (entry) await entries.put({ ...entry, photo: null });
      return tx.done;
    }
    // 404: the entry is gone there already, or its own drink was deleted before it went out.
    if (err.status !== 404) await outbox.put({ ...op, error: err.code });
    else {
      await outbox.delete(op.seq!);
      if (op.kind === 'createDrinkEntry')
        await tx.objectStore('drinkEntries').delete(op.body.clientId);
    }
    await tx.done;
    // A delete of an entry gone there is done anyway; a lost create is told (OCT-595 E-3).
    if (err.status === 404 && op.kind === 'createDrinkEntry')
      dispatchEvent(new Event(DRINK_GONE));
    return;
  }
  const creates = op.kind === 'createMeal' || op.kind === 'uploadPhoto';
  const here = !!(await tx.objectStore('meals').get(op.clientId));
  // Made on an older version, or deleted there: park it for the user's choice, the local copy stays (ADR-0022 §3).
  if (
    op.kind === 'patchMeal' &&
    (err.code === 'edit_conflict' || (err.status === 404 && here))
  ) {
    const conflict: Conflict =
      err.code === 'edit_conflict'
        ? { kind: 'edit', theirs: (err.details as { meal: Meal }).meal }
        : { kind: 'deleted', deletedAt: Date.now() };
    // Edits made while it was in flight fold in: one parked op per meal.
    let body = op.body;
    for (const o of await outbox.index('clientId').getAll(op.clientId))
      if (o.kind === 'patchMeal' && o.seq !== op.seq) {
        body = { ...body, ...o.body, baseRev: op.body.baseRev } as MealPatch;
        await outbox.delete(o.seq!);
      }
    await outbox.put({ ...op, body, conflict });
    return tx.done;
  }
  // Nothing marks a refused settings or choice op: drop it, restore() takes the server's value back.
  // 404 on an edit or delete: the meal is already gone on the server.
  if (
    notMeal(op) ||
    (err.status === 404 &&
      (op.kind === 'patchMeal' || op.kind === 'deleteMeal'))
  )
    await outbox.delete(op.seq!);
  // A refused create of a meal deleted here: no badge can show it, so drop all its ops.
  else if (creates && !here)
    for (const o of await outbox.index('clientId').getAll(op.clientId))
      await outbox.delete(o.seq!);
  else {
    await outbox.put({ ...op, error: err.code });
    // Without the meal on the server its later ops would go out with id 0.
    if (creates)
      for (const o of await outbox.index('clientId').getAll(op.clientId))
        if (!o.error) await outbox.put({ ...o, error: err.code });
  }
  await tx.done;
}

const settingsSchema = z.custom<AccountSettings>();
const choicesSchema = z.custom<IllustrationChoice[]>();

/** A refused op changed only the local copy: put the server's value back, unless a newer change waits. */
async function restore(db: Db, op: Op) {
  if (op.kind === 'patchSettings' || op.kind === 'putPhotoRetention') {
    const settings = await api('/api/account/settings', settingsSchema, {
      userId: userIdOf(db),
    });
    const tx = db.transaction(['outbox', 'kv'], 'readwrite');
    if (!(await settingsQueued(tx.objectStore('outbox').index('clientId'))))
      await tx.objectStore('kv').put(settings, 'settings');
    await tx.done;
  } else if (op.kind === 'putIllustrationChoice') {
    const key = nameKey(op.body.name);
    const server = (
      await api('/api/illustrations/choices', choicesSchema, {
        userId: userIdOf(db),
      })
    ).find((c) => c.nameKey === key)?.illustration;
    const tx = db.transaction(['outbox', 'kv'], 'readwrite');
    const kv = tx.objectStore('kv');
    // Only this nameKey: the other choices may still be in the queue.
    if (
      !(await tx.objectStore('outbox').index('clientId').count(op.clientId))
    ) {
      const choices = { ...((await kv.get('choices')) as Choices | undefined) };
      if (server) choices[key] = server;
      else delete choices[key];
      await kv.put(choices, 'choices');
    }
    await tx.done;
  }
}

export type MealStatus = 'pending' | 'error' | 'conflict' | 'synced';

/** For the meal badge: unsent, refused by the server, waiting for a version choice, or saved there. */
export async function mealStatus(
  db: Db,
  clientId: string,
): Promise<MealStatus> {
  const ops = await db.getAllFromIndex('outbox', 'clientId', clientId);
  if (!ops.length) return 'synced';
  if (ops.some((o) => o.error)) return 'error';
  return ops.some((o) => o.conflict) ? 'conflict' : 'pending';
}

/** Meals waiting for a version choice. */
export const conflictCount = async (db: Db) =>
  (await db.getAll('outbox')).filter((o) => o.conflict).length;

/** The conflict of a meal as the screen shows it; pass it back to the choice. */
export const conflictOf = async (db: Db, clientId: string) =>
  (await db.getAllFromIndex('outbox', 'clientId', clientId)).find(
    (o) => o.conflict,
  )?.conflict ?? null;

const contentOf = (meal: Meal) => ({
  mealType: meal.mealType,
  eatenAt: meal.eatenAt,
  tzOffsetMin: meal.tzOffsetMin,
  localDate: meal.localDate,
  split: !!meal.split,
  items: meal.items.map(inputItem),
});

/** `stale`: the conflict changed since it was shown (a pull brought a newer version); nothing is done. */
export type Choice = 'done' | 'stale';

/** One choice: a local transaction and the queue, so it works offline (ADR-0022 §4). */
function choose<K extends Conflict['kind']>(
  db: Db,
  clientId: string,
  shown: Conflict,
  kinds: K[],
  act: (
    tx: Tx,
    op: Op & { kind: 'patchMeal' },
    conflict: Conflict & { kind: K },
    meal: Meal,
  ) => Promise<void>,
) {
  return local(db, async (tx): Promise<Choice> => {
    const op = (await queued(db, tx, clientId)).find((o) => o.conflict);
    const meal = await tx.objectStore('meals').get(clientId);
    const c = op?.conflict;
    if (
      op?.kind !== 'patchMeal' ||
      !c ||
      !meal ||
      !kinds.includes(c.kind as K) ||
      c.kind !== shown.kind ||
      (c.kind === 'edit' &&
        c.theirs.editRev !== (shown as typeof c).theirs.editRev)
    )
      return 'stale';
    await act(tx, op, c as Conflict & { kind: K }, meal);
    return 'done';
  });
}

/** Mine over theirs: the whole local version goes on top of theirs, not the merged patch. */
export const keepMine = (db: Db, clientId: string, shown: Conflict) =>
  choose(db, clientId, shown, ['edit'], async (tx, op, c, meal) => {
    const next: Op = {
      kind: 'patchMeal',
      clientId,
      seq: op.seq,
      id: c.theirs.id,
      body: {
        ...contentOf(meal),
        // Theirs has another photo or none: mine goes with it; the same id changes nothing.
        ...(meal.photo && { photoId: meal.photo.id }),
        editedAt: Date.now(),
        baseRev: c.theirs.editRev,
      },
    };
    await tx.objectStore('outbox').put(next);
  });

/** Theirs replaces the local copy; nothing is sent. */
export const keepTheirs = (db: Db, clientId: string, shown: Conflict) =>
  choose(db, clientId, shown, ['edit'], async (tx, op, c) => {
    await tx.objectStore('meals').put(c.theirs);
    await tx.objectStore('outbox').delete(op.seq!);
  });

/** Deletes the meal; deleted there already, only the local copy goes. */
export const deleteConflicted = (db: Db, clientId: string, shown: Conflict) =>
  choose(db, clientId, shown, ['edit', 'deleted'], (tx) =>
    drop(db, tx, clientId),
  );

/** Deleted there, mine comes back: one createMeal with the same clientId, without the photo. */
export const restoreMine = (db: Db, clientId: string, shown: Conflict) =>
  choose(db, clientId, shown, ['deleted'], async (tx, _op, _c, meal) => {
    const outbox = tx.objectStore('outbox');
    for (const o of await queued(db, tx, clientId)) await outbox.delete(o.seq!);
    await outbox.add({
      kind: 'createMeal',
      clientId,
      body: {
        clientId,
        ...contentOf(meal),
        recalcOffer: meal.recalcOffer,
        // Still logged when it was first saved (ADR-0032 §2).
        ...(meal.loggedAt && { loggedAt: meal.loggedAt }),
      },
    });
    await tx
      .objectStore('meals')
      .put({ ...meal, id: 0, photo: null, editRev: undefined });
  });

/** The code the server refused a meal's first op with; null when none was refused. */
export async function mealError(db: Db, clientId: string) {
  const ops = await db.getAllFromIndex('outbox', 'clientId', clientId);
  return ops.find((o) => o.error)?.error ?? null;
}

/**
 * The user's unsent changes, refused meal ops included: they are lost on sign-out. Refused settings and
 * choices are dropped. Awards and challenges do not count: to know if there is anything to send, count 'outbox'.
 */
export const pendingCount = async (db: Db) =>
  (await db.getAll('outbox')).filter((op) => !isServiceOp(op)).length;
