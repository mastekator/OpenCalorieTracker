import { existsSync } from 'node:fs';
import type { Database } from 'better-sqlite3';
import { Hono } from 'hono';
import {
  addDays,
  BUILTIN_DRINKS,
  drinkEntryInputSchema,
  drinkEntryPatchSchema,
  drinkInputSchema,
  drinkNameTaken,
  editEntry,
  entryFrom,
  waterGoalPutSchema,
  type Drink,
  type DrinkEntry,
  type DrinkEntryInput,
  type DrinkEntryPatch,
  type DrinkInput,
  type DrinkSnapshot,
  type IllustrationId,
  type Micros,
  microOverGrams,
  healthIdSchema,
} from '@oct/shared';
import { z } from 'zod';
import type { OwnDrink } from '../ai/questions.js';
import type { AppDeps } from '../app.js';
import { requireUser, type AuthEnv } from '../auth/session.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import {
  photoPath,
  photoTaken,
  removePhoto,
  type PhotoSize,
} from '../photos/store.js';
import { serverToday } from '../profile/routes.js';
import {
  labelChanged,
  microsRememberer,
  productRememberer,
} from '../barcodes/remember.js';
import { markMcpWrite } from '../mcp/mark.js';
import { bumpRev } from '../sync/rev.js';

/** Drinks sent to the model for «What is it?» options: last changed first, at most 100 (ADR-0062 §3). */
export const ownDrinks = (db: Database, userId: number) =>
  db
    .prepare(
      `SELECT id, name, default_ml AS defaultMl, updated_at AS updatedAt,
         kcal, protein_g AS proteinG, fat_g AS fatG, carbs_g AS carbsG
       FROM drinks WHERE user_id = ? AND deleted = 0 ORDER BY updated_at DESC, id DESC LIMIT 100`,
    )
    .all(userId) as OwnDrink[];

export interface DrinkRow {
  id: number;
  name: string;
  illustration: IllustrationId;
  kcal: number;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
  counts_water: 0 | 1;
  photo_id: string | null;
  default_ml: number | null;
  deleted: 0 | 1;
  updated_at: number;
}

export interface EntryRow {
  client_id: string;
  date: string;
  taken_at: number;
  drink_key: string | null;
  name: string | null;
  illustration: IllustrationId;
  ml: number;
  counts_water: 0 | 1;
  kcal: number;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
  micros: string | null;
  barcode: string | null;
  photo_id: string | null;
  photo_full: 0 | 1;
  health_id: string | null;
  health_edited: 0 | 1;
  deleted: 0 | 1;
  rev: number;
}

export const toDrink = (r: DrinkRow): Drink => ({
  id: r.id,
  name: r.name,
  illustration: r.illustration,
  kcal: r.kcal,
  proteinG: r.protein_g,
  fatG: r.fat_g,
  carbsG: r.carbs_g,
  countsWater: r.counts_water === 1,
  photoId: r.photo_id,
  defaultMl: r.default_ml,
  deleted: r.deleted === 1,
  updatedAt: r.updated_at,
});

export const toDrinkEntry = (r: EntryRow): DrinkEntry => ({
  clientId: r.client_id,
  date: r.date,
  takenAt: new Date(r.taken_at).toISOString(),
  drinkKey: r.drink_key,
  ...(r.name === null ? {} : { name: r.name }),
  illustration: r.illustration,
  ml: r.ml,
  countsWater: r.counts_water === 1,
  kcal: r.kcal,
  proteinG: r.protein_g,
  fatG: r.fat_g,
  carbsG: r.carbs_g,
  ...(r.micros !== null && { micros: JSON.parse(r.micros) as Micros }),
  ...(r.barcode !== null && { barcode: r.barcode }),
  photo: r.photo_id ? { id: r.photo_id, full: r.photo_full === 1 } : null,
  ...(r.health_id !== null && {
    healthId: r.health_id,
    healthEdited: r.health_edited === 1,
  }),
  deleted: r.deleted === 1,
});

/** Live drink entries of `from…to` as `DrinkEntry`, for the diary totals (ADR-0028 §4). */
export const readDrinkEntries = (
  db: AppDeps['db'],
  userId: number,
  from: string,
  to: string,
) =>
  (
    db
      .prepare(
        'SELECT * FROM drink_entries WHERE user_id = ? AND date BETWEEN ? AND ? AND deleted = 0',
      )
      .all(userId, from, to) as EntryRow[]
  ).map(toDrinkEntry);

/** Today + 1: the device may already be in tomorrow (as weighings, ADR-0028 §3). */
const checkDate = (date: string) => {
  if (date > addDays(serverToday(), 1))
    throw new ApiError(400, 'validation_failed', [
      { path: ['date'], code: 'date_in_future' },
    ]);
};

const drinkCols = (d: DrinkInput) =>
  [
    d.name,
    d.illustration,
    d.kcal,
    d.proteinG,
    d.fatG,
    d.carbsG,
    +d.countsWater,
  ] as const;

/** Drink lookups and entry writes shared by the routes and MCP (ADR-0062 §5). */
export function drinkStore({ db, config }: Pick<AppDeps, 'db' | 'config'>) {
  const findDrink = (userId: number, id: string) =>
    db
      .prepare('SELECT * FROM drinks WHERE id = ? AND user_id = ?')
      .get(Number(id) || 0, userId) as DrinkRow | undefined;
  const findEntry = (userId: number, clientId: string) =>
    db
      .prepare(
        'SELECT * FROM drink_entries WHERE user_id = ? AND client_id = ?',
      )
      .get(userId, clientId) as EntryRow | undefined;

  /**
   * The snapshot of a drink by key. An own drink, deleted too, takes the client's `snapshot`
   * when sent (older clients send none); a missing or another user's own drink, or a deleted
   * one when `live` (an edit, ADR-0051 §3) → 404 `drink_gone`.
   */
  const snapshotOf = (
    userId: number,
    key: string,
    ml: number,
    snapshot?: Omit<DrinkSnapshot, 'ml'>,
    live = false,
  ): DrinkSnapshot => {
    const builtin = BUILTIN_DRINKS.find((d) => d.key === key);
    if (builtin) return entryFrom(builtin, ml);
    // The recipe is not read: a recipe deleted while the entry was queued keeps the entry (ADR-0046 §3).
    if (key.startsWith('recipe:')) {
      if (!snapshot)
        throw new ApiError(400, 'validation_failed', [
          { path: ['snapshot'], code: 'custom' },
        ]);
      return { ...snapshot, ml };
    }
    const own = findDrink(userId, key.slice('custom:'.length));
    if (!own || (live && own.deleted))
      throw new ApiError(404, 'not_found', { reason: 'drink_gone' });
    if (snapshot) return { ...snapshot, ml };
    return entryFrom(
      {
        name: own.name,
        illustration: own.illustration,
        per100: {
          kcal: own.kcal,
          proteinG: own.protein_g,
          fatG: own.fat_g,
          carbsG: own.carbs_g,
        },
        countsWater: own.counts_water === 1,
      },
      ml,
    );
  };

  const rememberMicros = microsRememberer(db);
  const rememberProduct = productRememberer(db);
  const offKnows = db
    .prepare("SELECT 1 FROM food_products WHERE code = ? AND status = 'found'")
    .pluck();

  /**
   * The photo an entry is logged with (ADR-0091 §2). Entries of one shot share it; a meal's, a
   * recipe's, an own drink's or an offer's → 409. Call inside the write's transaction.
   */
  const photoTerms = (userId: number, photoId: string) => {
    const shared = db
      .prepare(
        'SELECT photo_full FROM drink_entries WHERE user_id = ? AND photo_id = ?',
      )
      .pluck()
      .get(userId, photoId) as 0 | 1 | undefined;
    if (shared !== undefined) return { full: shared, dropFull: false };
    if (photoTaken(db, photoId, null)) throw new ApiError(409, 'photo_in_use');
    const days = db
      .prepare('SELECT photo_retention_days FROM users WHERE id = ?')
      .pluck()
      .get(userId) as number | null;
    return { full: +(days !== 0), dropFull: days === 0 };
  };

  /** Removes files after the commit; the entry is saved already, so a failure is left to the sweep. */
  const removeEntryPhoto = async (
    userId: number,
    photoId: string | null,
    sizes?: readonly PhotoSize[],
  ) => {
    if (photoId)
      await removePhoto(config.dataDir, userId, photoId, sizes).catch((err) =>
        console.error(`[photos] removal failed: ${(err as Error).message}`),
      );
  };

  /**
   * Logs an entry; a replay of the same clientId gets the one it already made. With `dropFull` the
   * caller removes that photo's full file after the commit.
   */
  const addDrinkEntry = (
    userId: number,
    input: DrinkEntryInput,
    mcpKey?: string,
  ) => {
    const existing = findEntry(userId, input.clientId);
    if (existing)
      return { entry: toDrinkEntry(existing), created: false, dropFull: null };
    checkDate(input.date);
    const snap: DrinkSnapshot =
      'drinkKey' in input
        ? snapshotOf(userId, input.drinkKey, input.ml, input.snapshot)
        : { ...input.photo, ml: input.ml };
    // A missing or another user's file: the drink matters more than its shot. Not a 404, which the
    // app reads as `drink_gone` and drops the entry (ADR-0091 §2).
    const preview =
      input.photoId === undefined
        ? null
        : photoPath(config.dataDir, userId, input.photoId, 'preview');
    const photoId = preview && existsSync(preview) ? input.photoId! : null;
    const dropFull = db.transaction(() => {
      const photo = photoId
        ? photoTerms(userId, photoId)
        : { full: 0, dropFull: false };
      const rev = bumpRev(db, userId);
      db.prepare(
        `INSERT INTO drink_entries (user_id, client_id, date, taken_at, drink_key, name,
         illustration, ml, counts_water, kcal, protein_g, fat_g, carbs_g, micros, barcode, photo_id, photo_full, health_id, health_edited, rev)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        userId,
        input.clientId,
        input.date,
        Date.parse(input.takenAt),
        'drinkKey' in input ? input.drinkKey : null,
        snap.name ?? null,
        snap.illustration,
        snap.ml,
        +(input.countsWater ?? snap.countsWater),
        snap.kcal,
        snap.proteinG,
        snap.fatG,
        snap.carbsG,
        input.micros ? JSON.stringify(input.micros) : null,
        input.barcode ?? null,
        photoId,
        photo.full,
        input.healthId ?? null,
        +!!input.healthEdited,
        rev,
      );
      if (mcpKey !== undefined)
        markMcpWrite(db, userId, mcpKey, 'drink', input.clientId, rev);
      const now = Date.now();
      rememberMicros(userId, input.barcode, input.micros, snap.ml, now);
      // A scanned drink OFF does not know is found again with its label values, as food is (OCT-1116).
      if (
        'photo' in input &&
        input.barcode &&
        snap.kcal > 0 &&
        snap.ml > 0 &&
        !offKnows.get(input.barcode)
      )
        rememberProduct(
          userId,
          input.barcode,
          input.photo.name,
          snap,
          snap.ml,
          'ml',
          now,
        );
      return photo.dropFull ? photoId : null;
    })();
    return {
      entry: toDrinkEntry(findEntry(userId, input.clientId)!),
      created: true,
      dropFull,
    };
  };

  /** Edits a live entry as `PATCH /drink-entries/:clientId` does; last edit wins (ADR-0051 §3). */
  const editDrinkEntry = (
    userId: number,
    row: EntryRow,
    patch: Omit<DrinkEntryPatch, 'snapshot'>,
    snapshot?: DrinkEntryPatch['snapshot'],
  ) => {
    const entry = toDrinkEntry(row);
    const next = editEntry(
      entry,
      patch,
      patch.drinkKey !== undefined && patch.drinkKey !== entry.drinkKey
        ? snapshotOf(
            userId,
            patch.drinkKey,
            patch.ml ?? entry.ml,
            snapshot,
            true,
          )
        : undefined,
    );
    // Last edit wins, as for own drinks (ADR-0051 §3).
    db.transaction(() =>
      db
        .prepare(
          `UPDATE drink_entries SET taken_at = ?, drink_key = ?, name = ?, illustration = ?,
           ml = ?, counts_water = ?, kcal = ?, protein_g = ?, fat_g = ?, carbs_g = ?, micros = ?,
           barcode = ?, health_edited = health_id IS NOT NULL, rev = ?
           WHERE user_id = ? AND client_id = ?`,
        )
        .run(
          Date.parse(next.takenAt),
          next.drinkKey,
          next.name ?? null,
          next.illustration,
          next.ml,
          +next.countsWater,
          next.kcal,
          next.proteinG,
          next.fatG,
          next.carbsG,
          next.micros ? JSON.stringify(next.micros) : null,
          next.barcode ?? null,
          bumpRev(db, userId),
          userId,
          row.client_id,
        ),
    )();
    // Same merge as on create (ADR-0064 §3), only for new label values (OCT-1114).
    if (
      next.barcode !== entry.barcode ||
      labelChanged(next.micros, next.ml, entry.micros, entry.ml)
    )
      rememberMicros(userId, next.barcode, next.micros, next.ml, Date.now());
    return toDrinkEntry(findEntry(userId, row.client_id)!);
  };

  /**
   * Marks a live entry deleted; it stays for sync. Returns its photo when no other entry shares it:
   * the caller gives it to `removeEntryPhoto` after the commit (ADR-0091 §3).
   */
  const deleteDrinkEntry = (
    userId: number,
    { client_id, photo_id }: EntryRow,
  ) =>
    db.transaction(() => {
      db.prepare(
        'UPDATE drink_entries SET deleted = 1, photo_id = NULL, photo_full = 0, rev = ? WHERE user_id = ? AND client_id = ?',
      ).run(bumpRev(db, userId), userId, client_id);
      return photo_id && !photoTaken(db, photo_id, null) ? photo_id : null;
    })();

  return {
    findDrink,
    findEntry,
    snapshotOf,
    addDrinkEntry,
    editDrinkEntry,
    deleteDrinkEntry,
    removeEntryPhoto,
  };
}

const healthQuery = z.object({ healthId: healthIdSchema.optional() });

/** The user's own drinks, water goal and drink entries (ADR-0028 §3); reads come through /api/sync. */
export function drinkRoutes(deps: AppDeps) {
  const { config, db } = deps;
  const {
    findDrink,
    findEntry,
    addDrinkEntry,
    editDrinkEntry,
    deleteDrinkEntry,
    removeEntryPhoto,
  } = drinkStore(deps);

  /** A photo to attach: the user's upload (404) not owned by anything but this drink (409), as for meals. */
  const checkPhoto = (
    userId: number,
    photoId: string,
    drinkId: number | null,
  ) => {
    const preview = photoPath(config.dataDir, userId, photoId, 'preview');
    if (!preview || !existsSync(preview)) throw new ApiError(404, 'not_found');
    if (photoTaken(db, photoId, null, drinkId))
      throw new ApiError(409, 'photo_in_use');
  };

  /** All of them, not the 100 the model gets: call inside the write's transaction (ADR-0062 §3a). */
  const liveDrinks = (userId: number) =>
    (
      db
        .prepare('SELECT * FROM drinks WHERE user_id = ? AND deleted = 0')
        .all(userId) as DrinkRow[]
    ).map(toDrink);

  return new Hono<AuthEnv>()
    .post('/drinks', requireUser, validate('json', drinkInputSchema), (c) => {
      const userId = c.var.user.id;
      const input = c.req.valid('json');
      const photoId = input.photoId ?? null;
      const defaultMl = input.defaultMl ?? null;
      const { id, created } = db.transaction(() => {
        const drinks = liveDrinks(userId);
        // The same save sent again, its photo already attached: the drink it made.
        const wanted = { ...input, photoId, defaultMl };
        const same = drinks.find((d) =>
          (Object.keys(wanted) as (keyof typeof wanted)[]).every(
            (k) => d[k] === wanted[k],
          ),
        );
        if (same) return { id: same.id, created: false };
        if (drinkNameTaken(input.name, drinks))
          throw new ApiError(409, 'drink_name_taken');
        if (photoId) checkPhoto(userId, photoId, null);
        const now = Date.now();
        const { lastInsertRowid } = db
          .prepare(
            `INSERT INTO drinks (user_id, name, illustration, kcal, protein_g, fat_g, carbs_g,
               counts_water, photo_id, default_ml, rev, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            userId,
            ...drinkCols(input),
            photoId,
            defaultMl,
            bumpRev(db, userId),
            now,
            now,
          );
        return { id: lastInsertRowid, created: true };
      })();
      return c.json(
        toDrink(findDrink(userId, String(id))!),
        created ? 201 : 200,
      );
    })
    .patch(
      '/drinks/:id',
      requireUser,
      validate('json', drinkInputSchema),
      async (c) => {
        const userId = c.var.user.id;
        const drink = findDrink(userId, c.req.param('id'));
        if (!drink || drink.deleted) throw new ApiError(404, 'not_found');
        const input = c.req.valid('json');
        // Omitted (older clients) keeps the stored value; photoId null removes the photo.
        const photoId =
          input.photoId === undefined ? drink.photo_id : input.photoId;
        db.transaction(() => {
          if (drinkNameTaken(input.name, liveDrinks(userId), drink))
            throw new ApiError(409, 'drink_name_taken');
          if (photoId && photoId !== drink.photo_id)
            checkPhoto(userId, photoId, drink.id);
          db.prepare(
            `UPDATE drinks SET name = ?, illustration = ?, kcal = ?, protein_g = ?, fat_g = ?,
               carbs_g = ?, counts_water = ?, photo_id = ?, default_ml = ?, rev = ?, updated_at = ?
               WHERE id = ?`,
          ).run(
            ...drinkCols(input),
            photoId,
            input.defaultMl === undefined ? drink.default_ml : input.defaultMl,
            bumpRev(db, userId),
            Date.now(),
            drink.id,
          );
        })();
        // Database first, then files (as sweepPhotos).
        if (drink.photo_id && drink.photo_id !== photoId)
          await removePhoto(config.dataDir, userId, drink.photo_id);
        return c.json(toDrink(findDrink(userId, String(drink.id))!));
      },
    )
    .delete('/drinks/:id', requireUser, async (c) => {
      const userId = c.var.user.id;
      const drink = findDrink(userId, c.req.param('id'));
      if (!drink) throw new ApiError(404, 'not_found');
      // Idempotent: an already deleted one is left as is, with no new rev.
      if (!drink.deleted)
        db.transaction(() =>
          db
            .prepare(
              'UPDATE drinks SET deleted = 1, photo_id = NULL, rev = ?, updated_at = ? WHERE id = ?',
            )
            .run(bumpRev(db, userId), Date.now(), drink.id),
        )();
      if (drink.photo_id)
        await removePhoto(config.dataDir, userId, drink.photo_id);
      return c.body(null, 204);
    })
    .put(
      '/water/goal',
      requireUser,
      validate('json', waterGoalPutSchema),
      (c) => {
        const userId = c.var.user.id;
        const { date, goalMl } = c.req.valid('json');
        checkDate(date);
        // A second change on the same day replaces that day's row (ADR-0028 §1).
        db.transaction(() =>
          db
            .prepare(
              `INSERT INTO water_goals (user_id, from_date, goal_ml, rev) VALUES (?, ?, ?, ?)
             ON CONFLICT (user_id, from_date) DO UPDATE SET goal_ml = excluded.goal_ml, rev = excluded.rev`,
            )
            .run(userId, date, goalMl, bumpRev(db, userId)),
        )();
        return c.body(null, 204);
      },
    )
    .post(
      '/drink-entries',
      requireUser,
      validate('json', drinkEntryInputSchema),
      async (c) => {
        const userId = c.var.user.id;
        const { entry, created, dropFull } = addDrinkEntry(
          userId,
          c.req.valid('json'),
        );
        await removeEntryPhoto(userId, dropFull, ['full']);
        return c.json(entry, created ? 201 : 200);
      },
    )
    .patch(
      '/drink-entries/:clientId',
      requireUser,
      validate('json', drinkEntryPatchSchema),
      (c) => {
        const userId = c.var.user.id;
        const row = findEntry(userId, c.req.param('clientId'));
        if (!row || row.deleted) throw new ApiError(404, 'not_found');
        const { snapshot, ...patch } = c.req.valid('json');
        // The schema checks micros against a new `ml` only; else against the stored one.
        const over =
          patch.ml === undefined && microOverGrams(patch.micros, row.ml);
        if (over)
          throw new ApiError(400, 'validation_failed', [
            { path: ['micros', over], code: 'custom' },
          ]);
        return c.json(editDrinkEntry(userId, row, patch, snapshot));
      },
    )
    .delete(
      '/drink-entries/:clientId',
      requireUser,
      validate('query', healthQuery),
      async (c) => {
        const userId = c.var.user.id;
        const { healthId } = c.req.valid('query');
        const entry = findEntry(userId, c.req.param('clientId'));
        // Deleted in Health (ADR-0066 §1): only an unedited entry of that sample goes, else a no-op.
        if (healthId !== undefined) {
          if (
            entry?.health_id === healthId &&
            !entry.health_edited &&
            !entry.deleted
          )
            await removeEntryPhoto(userId, deleteDrinkEntry(userId, entry));
          return c.body(null, 204);
        }
        if (!entry) throw new ApiError(404, 'not_found');
        if (!entry.deleted)
          await removeEntryPhoto(userId, deleteDrinkEntry(userId, entry));
        return c.body(null, 204);
      },
    );
}
