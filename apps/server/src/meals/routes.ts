import { existsSync } from 'node:fs';
import { Hono } from 'hono';
import {
  applyMealPatch,
  entryDay,
  isSimilarDensity,
  markEstimate,
  mealInputSchema,
  mealPatchSchema,
  nameKey,
  normalizeParts,
  previousDishesSchema,
  previousWholeSchema,
  sameMealContent,
  type Meal,
  type MealInput,
  type MealItemInput,
  type MealPatch,
  type PreviousDish,
  type PreviousDishesResponse,
  type PreviousWholeResponse,
} from '@oct/shared';
import type { AppDeps } from '../app.js';
import { requireUser, type AuthEnv } from '../auth/session.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { photoPath, photoTaken, removePhoto } from '../photos/store.js';
import { mealReadyIds, touchReady } from '../recipes/ready.js';
import { usesFridge } from '../people/links.js';
import { bumpRev } from '../sync/rev.js';
import { markWhole } from '../splits/close.js';
import { CHOICE_JOIN, resolveIllustration } from '../illustrations/routes.js';
import { labelChanged, rememberer } from '../barcodes/remember.js';
import { parseMicros, readMeal, storedMicros, type MealRow } from './read.js';
import { deleteMeals } from './remove.js';
import { enqueueMealSaved } from '../webhooks/outbox.js';
import { markMcpWrite } from '../mcp/mark.js';

const DAY_MS = 86_400_000;
const FUTURE_SLACK_MS = 5 * 60_000;
const HISTORY_DAYS = 90;

/**
 * `eatenAt` as Unix ms, after checking it is not in the future and that `localDate` is the
 * device's date of it, or the day before for 00:00-03:59 ("Вчера", AC-0.1a). The server never
 * derives the day from its own TZ (E-0.1).
 */
export function checkWhen(
  eatenAt: string,
  tzOffsetMin: number,
  localDate: string,
  now = Date.now(),
): number {
  const ms = Date.parse(eatenAt);
  const ok =
    localDate === entryDay(ms, tzOffsetMin, 'today') ||
    localDate === entryDay(ms, tzOffsetMin, 'yesterday');
  if (ms > now + FUTURE_SLACK_MS || !ok)
    throw new ApiError(400, 'validation_failed', [
      {
        path: [ms > now + FUTURE_SLACK_MS ? 'eatenAt' : 'localDate'],
        code: 'custom',
      },
    ]);
  return ms;
}

/** Meal writes shared by the internal API and /api/v1 (ADR-0027 §2). */
export function mealStore({
  config,
  db,
  ai,
}: Pick<AppDeps, 'config' | 'db' | 'ai'>) {
  const findMeal = (userId: number, id: string) =>
    /^\d+$/.test(id)
      ? (db
          .prepare('SELECT * FROM meals WHERE id = ? AND user_id = ?')
          .get(Number(id), userId) as MealRow | undefined)
      : undefined;

  const currentAi = (userId: number) => {
    const r = ai.forUser({ id: userId });
    return r && { ...r.settings, source: r.source };
  };
  /** The model that recognized the meal's photo (ADR-0052 §5); null without one. */
  const photoAi = (mealId: number) =>
    db
      .prepare(
        `SELECT p.provider, p.model, p.source FROM meals m
         JOIN photo_ai p ON p.user_id = m.user_id AND p.photo_id = m.photo_id
         WHERE m.id = ?`,
      )
      .get(mealId) as
      { provider: string; model: string; source: string } | undefined;
  /** The model that answered a text refine (no photo); photo_ai keys it as "session:<id>". */
  const sessionAi = (userId: number, sessionId: string | undefined) =>
    sessionId === undefined
      ? undefined
      : (db
          .prepare(
            'SELECT provider, model, source FROM photo_ai WHERE user_id = ? AND photo_id = ?',
          )
          .get(userId, `session:${sessionId}`) as
          { provider: string; model: string; source: string } | undefined);

  const insertItems = (
    userId: number,
    mealId: number,
    items: MealItemInput[],
    // Provider, model and AI source come from the server, never from the client (AC-4.1).
    by: {
      provider: string | null;
      model: string | null;
      source: string | null;
    } | null = photoAi(mealId) ?? currentAi(userId),
    // The meal's dishes before an edit: their label values are not remembered again (OCT-1114).
    prev: { barcode: string; grams: number; micros: string | null }[] = [],
    // Dishes of a split entry do not make it «logged by photo» (ADR-0073 §2).
    split = false,
  ) => {
    const insert = db.prepare(
      `INSERT INTO meal_items (meal_id, position, name, name_key, grams, unit, kcal, protein_g,
         fat_g, carbs_g, source, ai_provider, ai_model, confidence, ai_grams, illustration, recipe_id, barcode, food_id,
         ready_dish_id, may_contain, micros, given_g,
         part_of_id, part_of_name, part_of_key, part_of_illustration)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const remember = rememberer(db);
    const now = Date.now();
    // Another user's or a deleted recipe (the meal waited in the offline queue) → no link, no error.
    const ownRecipe = db
      .prepare('SELECT id FROM recipes WHERE id = ? AND user_id = ?')
      .pluck();
    // A dish of one's own fridge or of one still open to the user (ADR-0075 §5).
    const readyOwner = db
      .prepare('SELECT user_id FROM ready_dishes WHERE id = ?')
      .pluck();
    const usableReady = (id: number) => {
      const ownerId = readyOwner.get(id) as number | undefined;
      return ownerId !== undefined && usesFridge(db, ownerId, userId)
        ? id
        : null;
    };
    normalizeParts(items).forEach((i, pos) => {
      const isAi = i.source === 'ai';
      // A quick dish has no amount and is never matched by name (ADR-0044 §1).
      const d = i.source === 'quick' ? undefined : i;
      insert.run(
        mealId,
        pos,
        i.name,
        d ? nameKey(i.name) : '',
        d?.grams ?? null,
        d ? (d.unit ?? 'g') : null,
        i.kcal,
        i.proteinG,
        i.fatG,
        i.carbsG,
        i.source,
        isAi ? (by?.provider ?? null) : null,
        isAi ? (by?.model ?? null) : null,
        d?.confidence ?? null,
        d?.aiGrams ?? null,
        d?.illustration ?? null,
        d?.recipeId === undefined
          ? null
          : ((ownRecipe.get(d.recipeId, userId) as number | undefined) ?? null),
        d?.barcode ?? null,
        d?.foodId ?? null,
        d?.readyDishId === undefined ? null : usableReady(d.readyDishId),
        d?.mayContain ? JSON.stringify(d.mayContain) : null,
        // An empty object is stored as unknown; scaleMicros drops `known` entries without a value.
        storedMicros(d?.micros),
        d?.givenG ?? null,
        d?.partOf?.id ?? null,
        d?.partOf?.name ?? null,
        d?.partOf ? nameKey(d.partOf.name) : null,
        d?.partOf?.illustration ?? null,
      );
      if (d)
        remember(
          userId,
          prev.some(
            (p) =>
              p.barcode === d.barcode &&
              !labelChanged(d.micros, d.grams, parseMicros(p.micros), p.grams),
          )
            ? { ...d, micros: undefined }
            : d,
          now,
        );
    });
    const recognized = items.some((i) => i.source === 'ai');
    // `recognized` is sticky (ADR-0032 §2): rewriting the dishes by hand never clears it.
    db.prepare(
      'UPDATE meals SET ai_source = ?, recognized = MAX(recognized, ?) WHERE id = ?',
    ).run(
      recognized ? (by?.source ?? null) : null,
      Number(recognized && !split),
      mealId,
    );
  };

  /** Moves `last_logged_at` of the meal's recipes up to `eatenAt`, never back (ADR-0023 §5). */
  const touchRecipes = (userId: number, mealId: number, eatenAt: number) => {
    const ids = db
      .prepare(
        `SELECT DISTINCT r.id FROM meal_items i JOIN recipes r ON r.id = i.recipe_id
         WHERE i.meal_id = ? AND (r.last_logged_at IS NULL OR r.last_logged_at < ?)`,
      )
      .pluck()
      .all(mealId, eatenAt) as number[];
    const update = db.prepare(
      'UPDATE recipes SET last_logged_at = ?, rev = ? WHERE id = ?',
    );
    for (const id of ids) update.run(eatenAt, bumpRev(db, userId), id);
  };

  /**
   * Checks a photo about to be attached to a meal (ADR-0008) and returns its storage terms:
   * 0 days keeps only the preview, NULL keeps the full photo forever, else N days from `eatenAt`.
   */
  const photoTerms = (
    userId: number,
    photoId: string,
    eatenAt: number,
    mealHasPhoto = false,
  ) => {
    const preview = photoPath(config.dataDir, userId, photoId, 'preview');
    if (!preview || !existsSync(preview)) throw new ApiError(404, 'not_found');
    if (mealHasPhoto || photoTaken(db, photoId, null))
      throw new ApiError(409, 'photo_in_use');
    const days = db
      .prepare('SELECT photo_retention_days FROM users WHERE id = ?')
      .pluck()
      .get(userId) as number | null;
    return {
      full: days === 0 ? 0 : 1,
      expiresAt: days ? eatenAt + days * DAY_MS : null,
    };
  };

  /**
   * Saves a new meal; a repeat of `clientId` returns the saved one with `created: false`
   * before any other check (E-4.1). Synchronous, so a caller can run it inside its own transaction
   * (ADR-0073 §4); with `dropFull` the caller removes the photo's full file after the commit.
   * `mcpKey`: logged by the assistant (ADR-0062 §4), the meal is marked and the key kept for
   * repeats in the same transaction. `offer`: an accepted part of someone's meal, never credited
   * to the user's model or counted as recognized; `offer.full`: its photo has the full file.
   */
  const insertMeal = (
    userId: number,
    input: MealInput,
    { mcpKey, offer }: { mcpKey?: string; offer?: { full: boolean } } = {},
  ) =>
    db.transaction(() => {
      // A repeat (double tap, offline queue) returns the saved meal before any other check,
      // so a retry with a photo is not refused as photo_in_use (E-4.1).
      const existing = db
        .prepare('SELECT id FROM meals WHERE user_id = ? AND client_id = ?')
        .pluck()
        .get(userId, input.clientId) as number | undefined;
      if (existing !== undefined)
        return { id: existing, created: false, dropFull: false };

      const eatenAt = checkWhen(
        input.eatenAt,
        input.tzOffsetMin,
        input.localDate,
      );
      const now = Date.now();
      let { full, expiresAt } =
        input.photoId === undefined
          ? { full: 0, expiresAt: null }
          : photoTerms(userId, input.photoId, eatenAt);
      if (offer && (!offer.full || (expiresAt !== null && expiresAt <= now)))
        ({ full, expiresAt } = { full: 0, expiresAt: null });
      // Accepted from someone, now or before the meal was deleted and created again (ADR-0094 §2).
      const from = db
        .prepare(
          `SELECT u.id, u.name FROM splits s JOIN users u ON u.id = s.from_user
           WHERE s.to_user = ? AND s.client_id = ? AND s.status = 'accepted'
           ORDER BY s.id DESC LIMIT 1`,
        )
        .get(userId, input.clientId) as
        { id: number; name: string } | undefined;
      const rev = bumpRev(db, userId);
      const id = db
        .prepare(
          `INSERT INTO meals (user_id, client_id, eaten_at, tz_offset_min, local_date, meal_type,
           photo_id, photo_full, photo_expires_at, recalc_offer, rev, edit_rev, logged_at, created_at, updated_at, by_assistant, split,
           received, from_user, from_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
        )
        .pluck()
        .get(
          userId,
          input.clientId,
          eatenAt,
          input.tzOffsetMin,
          input.localDate,
          input.mealType,
          input.photoId ?? null,
          full,
          expiresAt,
          input.recalcOffer ? 1 : 0,
          rev,
          rev,
          // The device's "Save" moment, clamped like editedAt; a queued meal keeps its own.
          Math.min(
            input.loggedAt === undefined ? now : Date.parse(input.loggedAt),
            now,
          ),
          now,
          now,
          mcpKey === undefined ? 0 : 1,
          input.split ? 1 : 0,
          from ? 1 : 0,
          from?.id ?? null,
          from?.name ?? null,
        ) as number;
      if (mcpKey !== undefined)
        markMcpWrite(db, userId, mcpKey, 'meal', input.clientId, rev);
      insertItems(
        userId,
        id,
        input.items,
        offer
          ? null
          : (photoAi(id) ??
              sessionAi(userId, input.refineSessionId) ??
              currentAi(userId)),
        [],
        !!offer,
      );
      touchRecipes(userId, id, eatenAt);
      touchReady(db, userId, mealReadyIds(db, id));
      enqueueMealSaved(db, config, userId, 'created', () => readMeal(db, id));
      // Re-created after a delete: the newer rev of the meal must not sit next to a tombstone.
      db.prepare(
        'DELETE FROM meal_tombstones WHERE user_id = ? AND client_id = ?',
      ).run(userId, input.clientId);
      return {
        id,
        created: true,
        dropFull: input.photoId !== undefined && !full,
      };
    })();

  /** `insertMeal` for a request of its own. */
  const createMeal = async (
    userId: number,
    input: MealInput,
    mcpKey?: string,
  ) => {
    const result = insertMeal(userId, input, { mcpKey });
    if (result.dropFull)
      await removePhoto(config.dataDir, userId, input.photoId!, ['full']);
    return { meal: readMeal(db, result.id), created: result.created };
  };

  /**
   * Writes an edit already checked against `baseRev`; synchronous, so a caller can run it inside its
   * own transaction (ADR-0073 §3). Returns a photo whose full file the caller removes after the commit.
   */
  const savePatch = (
    userId: number,
    meal: MealRow,
    patch: MealPatch,
    onSaved?: (rev: number) => void,
  ): string | null => {
    // Attaching a photo to a saved meal (ADR-0009); a repeat of the same id changes nothing.
    const attach =
      patch.photoId !== undefined && patch.photoId !== meal.photo_id
        ? patch.photoId
        : undefined;
    return db.transaction(() => {
      // Same rule as account settings: clamp to server time, an older offline edit loses.
      const now = Date.now();
      const at = Math.min(patch.editedAt ?? now, now);
      const stored = meal.edited_at;
      // With baseRev the revision decides, not the device clock.
      if (
        patch.baseRev === undefined &&
        stored !== null &&
        stored <= now &&
        at < stored
      )
        return null;
      const rev = bumpRev(db, userId);
      onSaved?.(rev);
      let eatenAt = meal.eaten_at;
      let expiresAt = meal.photo_expires_at;
      let full = meal.photo_full;
      if ('eatenAt' in patch) {
        eatenAt = checkWhen(patch.eatenAt, patch.tzOffsetMin, patch.localDate);
        // The retention period counts from when the meal was eaten.
        if (meal.photo_full && expiresAt !== null)
          expiresAt += eatenAt - meal.eaten_at;
      }
      // After the eatenAt change: a new photo's period counts once, from the new time.
      if (attach !== undefined)
        ({ full, expiresAt } = photoTerms(
          userId,
          attach,
          eatenAt,
          meal.photo_id !== null,
        ));
      db.prepare(
        `UPDATE meals SET eaten_at = ?, tz_offset_min = ?, local_date = ?, meal_type = ?,
           photo_id = ?, photo_full = ?, photo_expires_at = ?, recalc_offer = ?, split = ?, rev = ?,
           edit_rev = ?, edited_at = ?, updated_at = ?
           WHERE id = ?`,
      ).run(
        eatenAt,
        'eatenAt' in patch ? patch.tzOffsetMin : meal.tz_offset_min,
        'eatenAt' in patch ? patch.localDate : meal.local_date,
        patch.mealType ?? meal.meal_type,
        attach ?? meal.photo_id,
        full,
        expiresAt,
        patch.recalcOffer === undefined
          ? meal.recalc_offer
          : Number(patch.recalcOffer),
        patch.split === undefined ? meal.split : Number(patch.split),
        rev,
        rev,
        at,
        now,
        meal.id,
      );
      if (patch.items) {
        // A recalculation (items with the offer cleared) is the current model's; an edit keeps the
        // model that last answered for the photo (a refine may have changed it), else the old AI items' (AC-10.10).
        const recognizedBy =
          patch.recalcOffer === false
            ? (sessionAi(userId, patch.refineSessionId) ?? currentAi(userId))
            : (photoAi(meal.id) ??
              sessionAi(userId, patch.refineSessionId) ??
              (db
                .prepare(
                  `SELECT i.ai_provider AS provider, i.ai_model AS model, m.ai_source AS source
               FROM meal_items i JOIN meals m ON m.id = i.meal_id
               WHERE i.meal_id = ? AND i.source = 'ai' LIMIT 1`,
                )
                .get(meal.id) as
                | {
                    provider: string | null;
                    model: string | null;
                    source: string | null;
                  }
                | undefined));
        const prev = db
          .prepare(
            'SELECT barcode, grams, micros FROM meal_items WHERE meal_id = ? AND barcode IS NOT NULL AND grams > 0',
          )
          .all(meal.id) as {
          barcode: string;
          grams: number;
          micros: string | null;
        }[];
        const readyBefore = mealReadyIds(db, meal.id);
        db.prepare('DELETE FROM meal_items WHERE meal_id = ?').run(meal.id);
        insertItems(
          userId,
          meal.id,
          patch.items,
          recognizedBy,
          prev,
          !!meal.split && patch.split !== false,
        );
        touchReady(db, userId, [...readyBefore, ...mealReadyIds(db, meal.id)]);
      }
      touchRecipes(userId, meal.id, eatenAt);
      enqueueMealSaved(db, config, userId, 'updated', () =>
        readMeal(db, meal.id),
      );
      return attach !== undefined && !full ? attach : null;
    })();
  };

  /**
   * Edits a saved meal as `PATCH /meals/:id` does; `onSaved` runs in its transaction with the new
   * revision. A stale `baseRev` is a 409 `edit_conflict` unless the result matches (ADR-0022 §2).
   */
  const patchMeal = async (
    userId: number,
    meal: MealRow,
    patch: MealPatch,
    onSaved?: (rev: number) => void,
  ): Promise<Meal> => {
    // Made on an older version (ADR-0022 §2): a repeat of what is stored is fine, else a conflict.
    if (patch.baseRev !== undefined && patch.baseRev !== meal.edit_rev) {
      const current = readMeal(db, meal.id);
      if (sameMealContent(applyMealPatch(current, patch), current))
        return current;
      throw new ApiError(409, 'edit_conflict', { meal: current });
    }
    const dropFull = savePatch(userId, meal, patch, (rev) => {
      onSaved?.(rev);
      if (meal.split && patch.split === false)
        markWhole(db, userId, meal.client_id);
    });
    if (dropFull) await removePhoto(config.dataDir, userId, dropFull, ['full']);
    return readMeal(db, meal.id);
  };

  return {
    findMeal,
    savePatch,
    patchMeal,
    insertItems,
    touchRecipes,
    photoTerms,
    insertMeal,
    createMeal,
    currentAi,
    photoAi,
    sessionAi,
  };
}

/** Create, read, edit and delete one's own meals (ADR-0009 "API", ADR-0010 for deletion). */
export function mealRoutes(deps: AppDeps) {
  const { config, db } = deps;
  const { findMeal, patchMeal, createMeal } = mealStore(deps);

  return new Hono<AuthEnv>()
    .post(
      '/meals',
      requireUser,
      validate('json', mealInputSchema),
      async (c) => {
        const { meal, created } = await createMeal(
          c.var.user.id,
          c.req.valid('json'),
        );
        return c.json(meal, created ? 201 : 200);
      },
    )
    .get('/meals/:id', requireUser, (c) => {
      const meal = findMeal(c.var.user.id, c.req.param('id'));
      if (!meal) throw new ApiError(404, 'not_found');
      return c.json(readMeal(db, meal.id));
    })
    .patch(
      '/meals/:id',
      requireUser,
      validate('json', mealPatchSchema),
      async (c) => {
        const userId = c.var.user.id;
        const meal = findMeal(userId, c.req.param('id'));
        if (!meal) throw new ApiError(404, 'not_found');
        return c.json(await patchMeal(userId, meal, c.req.valid('json')));
      },
    )
    .post(
      '/dishes/previous',
      requireUser,
      validate('json', previousDishesSchema),
      (c) => {
        // Newest first; a daily dish gives ~90 rows, so density is filtered in JS (ADR-0009).
        const candidates = db.prepare(
          `SELECT m.id AS mealId, m.eaten_at AS eatenAt, i.grams, i.unit, i.kcal, i.protein_g AS proteinG,
             i.fat_g AS fatG, i.carbs_g AS carbsG, i.name, i.micros, i.source,
             COALESCE(i.illustration, c.illustration) AS illustration
           FROM meal_items i JOIN meals m ON m.id = i.meal_id ${CHOICE_JOIN}
           WHERE m.user_id = ? AND i.name_key = ? AND m.eaten_at >= ? AND i.source <> 'quick'
           ORDER BY m.eaten_at DESC, m.id DESC, i.position`,
        );
        const since = Date.now() - HISTORY_DAYS * DAY_MS;
        const result: PreviousDishesResponse = c.req
          .valid('json')
          .dishes.map(({ name, kcalPer100 }) => {
            const rows = candidates.all(
              c.var.user.id,
              nameKey(name),
              since,
            ) as (Omit<PreviousDish, 'eatenAt' | 'illustration' | 'micros'> & {
              eatenAt: number;
              name: string;
              micros: string | null;
              source: string;
              illustration: string | null;
            })[];
            const hit = rows.find(
              (r) =>
                kcalPer100 === undefined ||
                isSimilarDensity((r.kcal / r.grams) * 100, kcalPer100),
            );
            if (!hit) return null;
            const { name: dishName, micros, source, ...dish } = hit;
            const parsed = markEstimate(parseMicros(micros), source);
            return {
              ...dish,
              ...(parsed && { micros: parsed }),
              eatenAt: new Date(hit.eatenAt).toISOString(),
              illustration: resolveIllustration(hit.illustration, dishName),
            };
          });
        return c.json(result);
      },
    )
    .post(
      '/dishes/previous-whole',
      requireUser,
      validate('json', previousWholeSchema),
      (c) => {
        const latest = db.prepare(
          `SELECT m.id AS mealId, i.part_of_id AS partId
           FROM meal_items i JOIN meals m ON m.id = i.meal_id
           WHERE m.user_id = ? AND i.part_of_key = ? AND m.eaten_at >= ?
           ORDER BY m.eaten_at DESC, m.id DESC, i.position LIMIT 1`,
        );
        const since = Date.now() - HISTORY_DAYS * DAY_MS;
        const result: PreviousWholeResponse = c.req
          .valid('json')
          .names.map((name) => {
            const hit = latest.get(c.var.user.id, nameKey(name), since) as
              { mealId: number; partId: string } | undefined;
            if (!hit) return null;
            const { eatenAt, items } = readMeal(db, hit.mealId);
            return {
              mealId: hit.mealId,
              eatenAt,
              items: items.filter((i) => i.partOf?.id === hit.partId),
            };
          });
        return c.json(result);
      },
    )
    .delete('/meals/:id', requireUser, async (c) => {
      const userId = c.var.user.id;
      // Idempotent for the offline queue: missing, already deleted or another user's → 204, no change.
      const meal = findMeal(userId, c.req.param('id'));
      if (meal) await deleteMeals(db, config.dataDir, userId, [meal], config);
      return c.body(null, 204);
    });
}
