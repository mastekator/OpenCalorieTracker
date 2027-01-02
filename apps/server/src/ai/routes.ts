import { createHash } from 'node:crypto';
import { access, readFile } from 'node:fs/promises';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import {
  AI_PROVIDERS,
  dayMicrosRequestSchema,
  IDEA_KCAL_CAP,
  IDEA_MIN_KCAL,
  mealIdeasRequestSchema,
  normalizeGtin,
  recipeParseRequestSchema,
  refineRequestSchema,
  ingredientModelSchema,
  toIngredient,
  type AiStatus,
  type DayMicrosResponse,
  type IngredientModelRow,
  type IngredientsRecognition,
  type LighterResponse,
  type Locale,
  type MealIdeasResponse,
  type Product,
  type RecognizedIngredient,
  type PackageRecognition,
  type Recipe,
  type RecipeParseResponse,
  type RefineResponse,
  type AnsweredBy,
  checkedNames,
  compositionSchema,
  mergeComposition,
  nameKey,
  NO_DIET,
  parseServing,
  recipeCheckState,
  type RecipeCheck,
  type SubstanceRow,
  type SupplementPhoto,
  hasDiet,
} from '@oct/shared';
import type { RouteDeps } from '../app.js';
import { readSettings } from '../account/routes.js';
import { requireUser, type AuthEnv } from '../auth/session.js';
import { lookupBarcode, offOff } from '../barcodes/lookup.js';
import { foodIndex } from '../foods/search.js';
import { offClient } from '../barcodes/off.js';
import { readBarcodes } from '../barcodes/read.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { MAX_PHOTO_BYTES } from '../photos/routes.js';
import {
  normalizeJpeg,
  photoPath,
  photoTaken,
  removePhoto,
} from '../photos/store.js';
import { readProfile } from '../profile/norm.js';
import { readOwnRecipe, readRecipe, visibleRecipeId } from '../recipes/read.js';
import { rowId } from '../recipes/copy.js';
import { questionNames } from '../recipes/names.js';
import { bumpShared } from '../recipes/shared.js';
import { readRecipeCheck, saveRecipeCheck } from '../recipes/checks.js';
import { ownDrinks } from '../drinks/routes.js';
import { mealIdeas } from './ideas.js';
import { fridgeOwner, ownerOf } from '../people/links.js';
import { readFridgeForIdeas } from '../fridge/routes.js';
import { lighterRecipe } from './lighter.js';
import { checkRecipe } from './recipe-check.js';
import { estimateRecipeMicros, askedIngredients } from './recipeMicros.js';
import {
  estimateDayMicros,
  readDayDishes,
  saveDayMicros,
} from './dayMicros.js';
import { storedMicros } from '../meals/read.js';
import { bumpRev } from '../sync/rev.js';
import { parseRecipe } from './parse.js';
import { readEdiblePrefs } from '../edible/prefs.js';
import { userAi } from './consents.js';
import { aiMicros, photoMicros, withBase } from './base.js';
import { applyEdible } from './edible.js';
import { applyIngredientEdible, recognizeIngredients } from './ingredients.js';
import type { AiCall } from './common.js';
import { readLabel, recognizeMeal } from './recognize.js';
import { refineMeal, type Refined } from './refine.js';
import { readSupplementLabel } from './supplementLabel.js';
import {
  baseUrlHost,
  refineLimit,
  userKeysDisabledNotice,
} from './settings.js';
import {
  interviewOf,
  interviewStatus,
  ownResult,
  recognitionStatus,
} from './status.js';

export const RESULT_TTL_MS = 10 * 60_000;
const SESSION_TTL_MS = 24 * 3600_000;

/** AI status, photo recognition and refining (ADR-0007 "HTTP", ADR-0020 §5). State is per app instance. */
export function aiRoutes({
  config,
  db,
  ai,
  photoBarcodes,
  fetch,
  running,
}: RouteDeps) {
  const askOff = offClient(fetch);
  /** The model that answered for the photo; a meal saved with it takes this one (ADR-0052 §5).
   * photo_ai also holds text refines (no photo) keyed "session:<sessionId>". */
  const rememberPhotoAi = (userId: number, photoId: string, by: AnsweredBy) =>
    db
      .prepare(
        'INSERT OR REPLACE INTO photo_ai (user_id, photo_id, provider, model, source, at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(userId, photoId, by.provider, by.model, by.source, Date.now());
  // Successful and in-flight AI calls by "userId:photoId" or "userId:refine:requestId"; failures are dropped at once.
  const results = new Map<string, Promise<unknown>>();
  // Refinements by "userId:sessionId" (ADR-0020 §6); `charged` keeps a retried requestId from counting twice.
  // shortcut: in memory, a restart resets the counts; fine per ADR-0020 §6.
  const sessions = new Map<
    string,
    { used: number; at: number; charged: Set<string> }
  >();

  // The day estimate runs in the background, so it neither takes nor checks `running` (ADR-0074 §7).
  const estimating = new Set<number>();

  /**
   * Joins a running or finished call first, so a retry after a dropped connection never gets 429.
   * `ttlMs` 0 keeps no finished call: the answer is read back from the database.
   */
  const once = <T>(
    key: string,
    userId: number,
    run: () => Promise<T>,
    lock = running,
    ttlMs = RESULT_TTL_MS,
  ) => {
    const cached = results.get(key) as Promise<T> | undefined;
    if (cached) return cached;
    if (lock.has(userId))
      throw new ApiError(429, 'too_many_attempts', { retryAfterSec: 5 });
    lock.add(userId);
    // No request signal: the call finishes even if the client goes away (ADR-0007).
    const result = run();
    results.set(key, result);
    result.then(
      () => {
        if (ttlMs) setTimeout(() => results.delete(key), ttlMs).unref();
        else results.delete(key);
      },
      () => results.delete(key),
    );
    void result.finally(() => lock.delete(userId)).catch(() => {});
    return result;
  };

  /** The first barcode on the photo found in the base (own products, cache, then OFF), and why not. */
  const findByBarcode = async (
    user: { id: number; locale: Locale },
    jpeg: Uint8Array,
  ): Promise<{
    code: string | null;
    status: SupplementPhoto['barcode']['status'];
    product: Product | null;
  }> => {
    const codes = await readBarcodes(jpeg).catch(() => []);
    if (!codes.length) return { code: null, status: 'unread', product: null };
    let status: 'missing' | 'off' | 'down' = 'missing';
    for (const code of codes) {
      const r = await lookupBarcode({ db, config, askOff }, user, code).catch(
        () => ({ product: null, off: 'down' as const }),
      );
      if (r.product) return { code, status: 'found', product: r.product };
      if (r.off === 'down') status = 'down';
      else if (
        status === 'missing' &&
        (r.off === 'blocked' || r.off === 'disabled')
      )
        status = 'off';
    }
    return { code: codes[0]!, status, product: null };
  };

  /** The base's per-serving composition for a code (ADR-0060 §7); a row that fails the schema is dropped alone. */
  const baseComposition = (code: string): SubstanceRow[] => {
    const r = db
      .prepare(
        "SELECT composition_serving FROM food_products WHERE code = ? AND status = 'found'",
      )
      .get(code) as { composition_serving: string | null } | undefined;
    if (!r?.composition_serving) return [];
    const rows: unknown = JSON.parse(r.composition_serving);
    return Array.isArray(rows)
      ? rows.filter(
          (x): x is SubstanceRow =>
            compositionSchema.safeParse([x]).success && 'key' in x,
        )
      : [];
  };

  /**
   * `?mode=ingredients` (ADR-0040 §3–5): raw products with the weight picked by source. The photo
   * is deleted after the model answers or fails (AC-B9), unless a meal or recipe owns it.
   */
  const recognizeIngredientsOf = async (
    user: { id: number; locale: Locale },
    photoId: string,
    call: AiCall,
  ): Promise<IngredientsRecognition> => {
    const jpg = photoPath(config.dataDir, user.id, photoId, 'full');
    if (!jpg) throw new ApiError(404, 'not_found');
    const preview = photoPath(config.dataDir, user.id, photoId, 'preview')!;
    const photoKey = `${user.id}:${photoId}`;
    const rows = await once(`${photoKey}:ingredients`, user.id, async () => {
      try {
        const bytes = await readJpeg(jpg, preview);
        const codes = await photoBarcodes(photoKey, () =>
          readBarcodes(bytes),
        ).catch(() => []);
        const read = await recognizeIngredients(
          call,
          bytes,
          user.locale,
          codes,
        );
        // One lookup per code in the answer; a failed lookup only leaves the row without a product.
        const lookups = new Map<string, Promise<Product | null>>();
        const find = (code: string | null) => {
          if (!code) return null;
          if (!lookups.has(code))
            lookups.set(
              code,
              lookupBarcode({ db, config, askOff }, user, code)
                .then((r) => r.product)
                .catch(() => null),
            );
          return lookups.get(code)!;
        };
        const found = await Promise.all(
          read.map(
            async (row) =>
              (await find(row.barcode)) ?? (await find(row.printedBarcode)),
          ),
        );
        return read
          .map((row, i) => ({ row, item: toIngredient(row, found[i]!) }))
          .filter((r) => r.item !== null)
          .slice(0, 50) as {
          row: IngredientModelRow;
          item: RecognizedIngredient;
        }[];
      } finally {
        // A failed delete is left to the nightly sweep (ADR-0008).
        if (!photoTaken(db, photoId, null))
          await removePhoto(config.dataDir, user.id, photoId).catch(() => {});
      }
    });
    // The user's shares go on after the cache, like in meal recognition (ADR-0039 §4).
    const items = applyIngredientEdible(rows, (keys) =>
      readEdiblePrefs(db, user.id, keys),
    );
    const index = foodIndex();
    return {
      // Micronutrients for the edible grams; a product found by its code keeps its own data.
      items: items.map((item, i) => {
        const { row } = rows[i]!;
        const micros =
          item.source === 'ai'
            ? aiMicros(
                {
                  food: row.food,
                  fiber100: row.fiber100,
                  kcal100: item.per100.kcal,
                  grams: item.grams,
                  unit: item.unit,
                },
                index,
              )
            : undefined;
        return micros ? { ...item, micros } : item;
      }),
    };
  };

  /**
   * `?mode=ingredients` without AI (OCT-1023): only products whose barcodes are on the photo,
   * in the same answer; nothing found is an empty list. The photo is deleted like above.
   */
  const barcodeIngredientsOf = async (
    user: { id: number; locale: Locale },
    photoId: string,
  ): Promise<IngredientsRecognition> => {
    const jpg = photoPath(config.dataDir, user.id, photoId, 'full');
    if (!jpg) throw new ApiError(404, 'not_found');
    const preview = photoPath(config.dataDir, user.id, photoId, 'preview')!;
    const photoKey = `${user.id}:${photoId}`;
    return once(`${photoKey}:barcodes`, user.id, async () => {
      try {
        const bytes = await readJpeg(jpg, preview);
        const codes = await photoBarcodes(photoKey, () =>
          readBarcodes(bytes),
        ).catch(() => []);
        const read = [...new Set(codes)].slice(0, 50);
        const found = await Promise.all(
          read.map((code) =>
            lookupBarcode({ db, config, askOff }, user, code).catch(() => ({
              product: null,
              off: 'down' as const,
            })),
          ),
        );
        // A row with no weight of its own: the product's package or portion decides the grams.
        const blank = ingredientModelSchema.parse({ name: '-' });
        const items = found.map(
          (r) => r.product && toIngredient(blank, r.product),
        );
        // Read but not found: «not in the database» or «the database didn't answer» (OCT-1056).
        const missed = read.flatMap((code, i) =>
          items[i]
            ? []
            : [
                {
                  code,
                  status:
                    found[i]!.off === 'down'
                      ? ('down' as const)
                      : ('missing' as const),
                },
              ],
        );
        return {
          items: items.filter((item) => item !== null),
          ...(missed.length > 0 && { missed }),
        };
      } finally {
        if (!photoTaken(db, photoId, null))
          await removePhoto(config.dataDir, user.id, photoId).catch(() => {});
      }
    });
  };

  /** Checks a recipe against the diet of whoever asks (ADR-0078 §3); `mayCheck` is asked again before saving. */
  const recipeCheck = async (
    c: Parameters<typeof userAi>[0],
    id: number,
    mayCheck: () => boolean,
  ) => {
    const { call } = await userAi(c, db, ai);
    const user = c.var.user;
    // No await from here to `once`: the check is asked for exactly what is read here.
    if (!mayCheck()) throw new ApiError(404, 'not_found');
    const { ingredients } = readRecipe(db, id);
    const { diet = NO_DIET } = readProfile(db, user.id);
    if (!ingredients.length || !hasDiet(diet))
      throw new ApiError(400, 'validation_failed');
    const stored = readRecipeCheck(db, user.id, id);
    if (stored && recipeCheckState(stored, ingredients, diet) === 'fresh')
      return c.json(stored);
    const names = checkedNames(ingredients);
    // By names and diet, not by rev: logging a serving moves the recipe's rev too.
    const hash = createHash('sha256')
      .update(JSON.stringify([names.map(nameKey).sort(), diet]))
      .digest('hex');
    const result = once<RecipeCheck>(
      `${user.id}:check:${id}:${hash}`,
      user.id,
      // Saved inside the call, so it is saved also after the client is gone.
      async () => {
        const items = await checkRecipe(call, names, diet);
        return db.transaction(() => {
          if (!mayCheck()) throw new ApiError(404, 'not_found');
          // The result must not outlive the diet it tells about (ADR-0078 §2).
          if (!hasDiet(readProfile(db, user.id).diet ?? NO_DIET))
            throw new ApiError(400, 'validation_failed');
          return saveRecipeCheck(db, user.id, id, diet, items);
        })();
      },
      running,
      0,
    );
    return c.json(await result);
  };

  return new Hono<AuthEnv>()
    .get('/ai/status', requireUser, async (c) => {
      // No data goes out here, so no consent check.
      const resolved = ai.forUser(c.var.user);
      const settings = resolved?.settings;
      // An own key is not built here: a non-admin's address would be resolved for a status read.
      const own = resolved?.source === 'own_key';
      const model = own ? null : ((await resolved?.build()) ?? null);
      return c.json({
        recognition: own ? 'ready' : recognitionStatus(model),
        interview: own
          ? interviewOf(ownResult(c.var.user.id)?.state ?? 'unknown')
          : interviewStatus(model),
        providerName: settings ? AI_PROVIDERS[settings.provider].name : null,
        baseUrlHost:
          settings?.provider === 'openai-compatible'
            ? baseUrlHost(settings)
            : null,
        refineLimit: refineLimit(db),
        userKeysDisabledNotice: userKeysDisabledNotice(
          db,
          config,
          c.var.user.id,
        ),
        serverAdminOnly:
          !resolved && ai.current()?.settings.provider === 'chatgpt',
      } satisfies AiStatus);
    })
    .post(
      '/supplements/photo',
      requireUser,
      // Raw bytes like the label route; kept in memory only, never written to disk.
      bodyLimit({
        maxSize: MAX_PHOTO_BYTES,
        onError: () => {
          throw new ApiError(413, 'photo_too_large');
        },
      }),
      async (c) => {
        const requestId = z.uuid().safeParse(c.req.query('requestId'));
        if (!requestId.success) throw new ApiError(400, 'validation_failed');
        const user = c.var.user;
        // AI is optional: without it (or without vision) only the barcode is read.
        const withAi = ai.forUser(user) ? await userAi(c, db, ai) : null;
        const call =
          withAi &&
          (recognitionStatus(withAi.model) !== 'no_vision' ||
            withAi.call.fallback)
            ? withAi.call
            : null;
        const bytes = new Uint8Array(await c.req.arrayBuffer());
        return c.json(
          await once(
            `${user.id}:supplement-photo:${requestId.data}`,
            user.id,
            async (): Promise<SupplementPhoto> => {
              const jpeg = await normalizeJpeg(bytes);
              let aiError: unknown;
              const [found, label] = await Promise.all([
                findByBarcode(user, jpeg),
                call
                  ? readSupplementLabel(call, jpeg).catch((e: unknown) => {
                      aiError = e;
                      return null;
                    })
                  : null,
              ]);
              // A failed label read still answers with the product found in the base (OCT-1077).
              if (aiError !== undefined && !found.product) throw aiError;
              if (!call && found.status === 'down')
                throw new ApiError(503, 'barcode_lookup_unavailable');
              const read = label?.result === 'not_found' ? null : label;
              const serving =
                found.product?.servingText &&
                parseServing(found.product.servingText);
              const name =
                found.product?.name?.trim().slice(0, 80).trim() || read?.name;
              const comp = mergeComposition(
                read?.composition ?? [],
                found.code ? baseComposition(found.code) : [],
              );
              return {
                draft: {
                  name: name ?? null,
                  // The dose is the label's; the base serving only stands in when the label gave none.
                  ...(read?.doseAmount != null
                    ? { doseAmount: read.doseAmount, doseUnit: read.doseUnit }
                    : serving
                      ? { doseAmount: serving.amount, doseUnit: serving.unit }
                      : { doseAmount: null, doseUnit: null }),
                  ...(comp.source && { composition: comp.composition }),
                },
                source: found.product ? 'base' : read ? 'label' : 'none',
                compositionSource: comp.source,
                barcode: { code: found.code, status: found.status },
                label: label?.result ?? null,
                ...(read?.dropped.length && { dropped: read.dropped }),
                ...(read?.truncated && { truncated: true as const }),
              };
            },
          ),
        );
      },
    )
    .post('/photos/:id/recognize', requireUser, async (c) => {
      const user = c.var.user;
      const photoId = c.req.param('id');
      const ingredients = c.req.query('mode') === 'ingredients';
      // Without AI (none, no vision, or off on the device) ingredients come from barcodes alone (OCT-1023).
      const barcodesOnly = ingredients && offOff(db, config, user.id) === null;
      if (ingredients && c.req.query('ai') === 'off') {
        if (!barcodesOnly) throw new ApiError(409, 'ai_not_configured');
        return c.json(await barcodeIngredientsOf(user, photoId));
      }
      // Taken once: a model change mid-request does not touch this call (ADR-0018 §3).
      const got = await userAi(c, db, ai).catch((e: unknown) => {
        if (
          barcodesOnly &&
          e instanceof ApiError &&
          e.code === 'ai_not_configured'
        )
          return null;
        throw e;
      });
      // The fallback may read the photo the primary refused (ADR-0052).
      if (
        !got ||
        (recognitionStatus(got.model) === 'no_vision' && !got.call.fallback)
      ) {
        if (barcodesOnly)
          return c.json(await barcodeIngredientsOf(user, photoId));
        throw new ApiError(409, 'ai_no_vision');
      }
      const { call, answeredBy } = got;

      if (ingredients)
        return c.json(await recognizeIngredientsOf(user, photoId, call));
      const label = c.req.query('mode') === 'label';
      // The code is optional (ADR-0064 §1); one sent must be valid.
      const rawCode = label ? c.req.query('barcode') || null : null;
      const code = rawCode && normalizeGtin(rawCode);
      if (rawCode && !code) throw new ApiError(400, 'barcode_invalid');
      const jpg = photoPath(config.dataDir, user.id, photoId, 'full');
      if (!jpg) throw new ApiError(404, 'not_found');

      const preview = photoPath(config.dataDir, user.id, photoId, 'preview')!;
      const photoKey = `${user.id}:${photoId}`;
      const withIngredients = !!readSettings(db, user.id).microsEnabled;
      const result = label
        ? once(`${photoKey}:label:${code ?? ''}`, user.id, () =>
            readJpeg(jpg, preview)
              .then((bytes) => readLabel(call, bytes, user.locale, code))
              .then((r) => {
                const by = answeredBy();
                rememberPhotoAi(user.id, photoId, by);
                return { ...r, answeredBy: by };
              }),
          )
        : once(
            photoKey + (withIngredients ? ':composition' : ''),
            user.id,
            async () => {
              const bytes = await readJpeg(jpg, preview);
              // Waits for decoding only, never for Open Food Facts (AC-4.13); a failed read means no codes.
              const codes = await photoBarcodes(photoKey, () =>
                readBarcodes(bytes),
              ).catch(() => []);
              const recognized = await recognizeMeal(
                call,
                bytes,
                user.locale,
                undefined,
                undefined,
                codes,
                questionNames(db, user.id),
                readProfile(db, user.id).diet,
                ownDrinks(db, user.id),
                undefined,
                withIngredients,
              );
              const by = answeredBy();
              rememberPhotoAi(user.id, photoId, by);
              // Printed digits left after sanitizing differ from the decoder's codes (ADR-0036 §3).
              const dishes = await Promise.all(
                recognized.dishes.map(async ({ printedBarcode, ...dish }) => {
                  if (!printedBarcode) return dish;
                  // A failed lookup must not fail the recognition: the dish just has no hint.
                  const result = await lookupBarcode(
                    { db, config, askOff },
                    user,
                    printedBarcode,
                  ).catch(() => null);
                  return result
                    ? { ...dish, printed: { code: printedBarcode, result } }
                    : dish;
                }),
              );
              return {
                ...recognized,
                dishes,
                answeredBy: by,
              } satisfies PackageRecognition;
            },
          );
      // The user's shares go on after the cache, so a share saved meanwhile counts (ADR-0039 §4).
      const answer = await result;
      const edible = applyEdible(
        answer,
        (keys) => readEdiblePrefs(db, user.id, keys),
        user.locale,
      );
      return c.json({
        ...edible,
        dishes: withBase(
          photoMicros(edible.dishes, answer.dishes, foodIndex()),
          answer.dishes,
          foodIndex(),
          user.locale,
        ),
        answeredBy: answer.answeredBy,
      });
    })
    .post(
      '/ai/refine',
      requireUser,
      validate('json', refineRequestSchema),
      async (c) => {
        const { model, call, answeredBy } = await userAi(c, db, ai);
        const user = c.var.user;
        const { mode, requestId, sessionId, photoId, text, dishes } =
          c.req.valid('json');
        if (mode === 'again' && !photoId)
          throw new ApiError(400, 'validation_failed', [
            { path: ['photoId'], code: 'invalid_type' },
          ]);

        const now = Date.now();
        for (const [k, s] of sessions)
          if (now - s.at > SESSION_TTL_MS) sessions.delete(k);
        const sessionKey = `${user.id}:${sessionId}`;
        const session = sessions.get(sessionKey) ?? {
          used: 0,
          at: now,
          charged: new Set<string>(),
        };
        const withIngredients = !!readSettings(db, user.id).microsEnabled;
        const key = `${user.id}:refine:${requestId}${withIngredients ? ':composition' : ''}`;
        const limit = refineLimit(db);
        // A retry of a running, finished or charged request is never refused (it costs nothing).
        if (
          limit !== null &&
          session.used >= limit &&
          !results.has(key) &&
          !session.charged.has(requestId)
        )
          throw new ApiError(429, 'refine_limit_reached');
        const charge = () => {
          if (session.charged.has(requestId)) return;
          session.charged.add(requestId);
          session.used++;
          session.at = Date.now();
          sessions.set(sessionKey, session);
        };

        // Ownership before vision: another user's photo is 404 even when it would not be sent.
        let photo: { jpg: string; preview: string } | undefined;
        if (photoId) {
          const jpg = photoPath(config.dataDir, user.id, photoId, 'full');
          const preview = photoPath(
            config.dataDir,
            user.id,
            photoId,
            'preview',
          );
          if (
            !jpg ||
            !preview ||
            !((await exists(jpg)) || (await exists(preview)))
          )
            throw new ApiError(404, 'not_found');
          photo = { jpg, preview };
        }
        if (
          mode === 'again' &&
          recognitionStatus(model) === 'no_vision' &&
          !call.fallback
        )
          throw new ApiError(409, 'ai_no_vision');

        const refine = async () => {
          let jpeg: Uint8Array | undefined;
          if (photo && mode === 'again')
            jpeg = await readJpeg(photo.jpg, photo.preview);
          // Optional photo only when the primary reads photos: a text refine must not fail on a fallback without vision.
          else if (photo && recognitionStatus(model) === 'ready')
            jpeg = await readFile(photo.jpg).then(
              (b) => new Uint8Array(b),
              () => undefined,
            );
          const refined = await refineMeal(call, {
            mode,
            jpeg,
            dishes,
            text,
            locale: user.locale,
            recipes: questionNames(db, user.id),
            drinks: ownDrinks(db, user.id),
            diet: readProfile(db, user.id).diet,
            withIngredients,
          });
          // Thrown inside the call so an empty answer is never cached (ADR-0020 §5).
          if (!refined.dishes.length)
            throw new ApiError(422, 'ai_empty_result');
          const by = answeredBy();
          // A text refine has no photo to key on: the session stands in for it.
          rememberPhotoAi(user.id, photoId ?? `session:${sessionId}`, by);
          return { ...refined, answeredBy: by };
        };
        const result = once<Refined & { answeredBy: AnsweredBy }>(
          key,
          user.id,
          () =>
            refine().then(
              (refined) => {
                charge();
                return refined;
              },
              (err: unknown) => {
                // A timeout may still have cost the provider; other failures do not count.
                if (err instanceof ApiError && err.timedOut) charge();
                throw err;
              },
            ),
        );
        const byId = new Map(dishes.map((d) => [d.id, d]));
        const answer = await result;
        const refined = applyEdible(
          answer,
          (keys) => readEdiblePrefs(db, user.id, keys),
          user.locale,
          // A dish the user set is never asked about again (AC-10.8).
          (d) => !!byId.get(d.ref ?? '')?.fixed.length,
        );
        return c.json({
          ...refined,
          dishes: withBase(
            photoMicros(refined.dishes, answer.dishes, foodIndex()),
            answer.dishes,
            foodIndex(),
            user.locale,
          ),
          answeredBy: answer.answeredBy,
          left:
            limit === null
              ? null
              : // From the map: a retry of a call that charged meanwhile holds a stale copy.
                Math.max(0, limit - (sessions.get(sessionKey)?.used ?? 0)),
        } satisfies RefineResponse);
      },
    )
    .post('/ai/recipes/:id/lighter', requireUser, async (c) => {
      const { call } = await userAi(c, db, ai);
      const user = c.var.user;
      const id = c.req.param('id');
      // The recipe is read here, never taken from the client (ADR-0023 §8).
      const row = /^\d+$/.test(id)
        ? (db
            .prepare(
              'SELECT rev, per100_kcal FROM recipes WHERE id = ? AND user_id = ?',
            )
            .get(Number(id), user.id) as
            { rev: number; per100_kcal: number | null } | undefined)
        : undefined;
      if (row === undefined) throw new ApiError(404, 'not_found');
      // No ingredients to make lighter (ADR-0035 §3).
      if (row.per100_kcal !== null)
        throw new ApiError(400, 'validation_failed');
      const { rev } = row;
      // By rev: a retry of the same recipe joins the call, an edited recipe asks afresh.
      const result = once<LighterResponse>(
        `${user.id}:lighter:${id}:${rev}`,
        user.id,
        () => lighterRecipe(call, readRecipe(db, Number(id)), user.locale),
      );
      return c.json(await result);
    })
    .post('/ai/recipes/:id/check', requireUser, (c) => {
      const id = rowId(c.req.param('id'));
      const owned = db.prepare(
        'SELECT 1 FROM recipes WHERE id = ? AND user_id = ?',
      );
      return recipeCheck(c, id, () => !!owned.get(id, c.var.user.id));
    })
    .post('/ai/people/:personId/recipes/:recipeId/check', requireUser, (c) => {
      const userId = c.var.user.id;
      const id = rowId(c.req.param('recipeId'));
      const personId = rowId(c.req.param('personId'));
      const ownerId = db
        .prepare('SELECT user_id FROM recipes WHERE id = ?')
        .pluck();
      return recipeCheck(
        c,
        id,
        () =>
          ownerId.get(id) === ownerOf(db, userId, personId, 'recipeChecks') &&
          visibleRecipeId(db, userId, id) !== null,
      );
    })
    .post('/ai/recipes/:id/micros', requireUser, async (c) => {
      const { call } = await userAi(c, db, ai);
      const user = c.var.user;
      const id = c.req.param('id');
      const version = db.prepare(
        'SELECT rev, updated_at, per100_kcal FROM recipes WHERE id = ? AND user_id = ?',
      );
      type Version = {
        rev: number;
        updated_at: number;
        per100_kcal: number | null;
      };
      const row = /^\d+$/.test(id)
        ? (version.get(Number(id), user.id) as Version | undefined)
        : undefined;
      if (row === undefined) throw new ApiError(404, 'not_found');
      // Typed in per 100 g: no ingredients to fill (ADR-0063 §3).
      if (row.per100_kcal !== null)
        throw new ApiError(400, 'validation_failed');
      const result = once<Recipe>(
        `${user.id}:micros:${id}:${row.rev}`,
        user.id,
        async () => {
          const recipe = readRecipe(db, Number(id));
          if (!askedIngredients(recipe).length)
            throw new ApiError(422, 'ai_no_data');
          const filled = await estimateRecipeMicros(call, recipe);
          if (!filled.size) throw new ApiError(422, 'ai_no_data');
          db.transaction(() => {
            // Edited while the model answered: the answer is for an older version.
            const now = version.get(Number(id), user.id) as Version | undefined;
            if (now?.rev !== row.rev || now.updated_at !== row.updated_at)
              throw new ApiError(409, 'recipe_changed');
            const set = db.prepare(
              'UPDATE recipe_ingredients SET micros = ? WHERE recipe_id = ? AND position = ?',
            );
            for (const [pos, m] of filled)
              set.run(storedMicros(m), recipe.id, pos);
            // A new rev sends the recipe to other devices; logged servings keep their snapshot.
            db.prepare(
              'UPDATE recipes SET rev = ?, updated_at = ? WHERE id = ?',
            ).run(
              bumpRev(db, user.id),
              Math.max(Date.now(), row.updated_at + 1),
              recipe.id,
            );
            bumpShared(db, user.id, recipe.id);
          })();
          return readOwnRecipe(db, user.id, recipe.id);
        },
      );
      return c.json(await result);
    })
    .post(
      '/ai/day-micros',
      requireUser,
      validate('json', dayMicrosRequestSchema),
      async (c) => {
        const { call } = await userAi(c, db, ai);
        const user = c.var.user;
        const { date } = c.req.valid('json');
        const dishes = readDayDishes(db, user.id, date);
        if (!dishes.length)
          return c.json({
            estimated: 0,
            total: 0,
            missed: [],
            edited: [],
          } satisfies DayMicrosResponse);
        // By the meals' revisions: a retry joins the call, a changed day asks afresh.
        const revs = new Map(dishes.map((d) => [d.mealId, d.editRev]));
        const result = once<DayMicrosResponse>(
          `${user.id}:day-micros:${date}:${[...revs].join()}`,
          user.id,
          // Saved inside the call, so it is saved once and also after the client is gone.
          async () =>
            saveDayMicros(
              db,
              user.id,
              dishes,
              await estimateDayMicros(call, dishes),
            ),
          estimating,
        );
        return c.json(await result);
      },
    )
    .post(
      '/ai/meal-ideas',
      requireUser,
      validate('json', mealIdeasRequestSchema),
      async (c) => {
        const { call } = await userAi(c, db, ai);
        const user = c.var.user;
        const req = c.req.valid('json');
        // Too little left for a meal (ADR-0054 §1).
        if (req.remaining && req.remaining.kcal < IDEA_MIN_KCAL)
          throw new ApiError(400, 'validation_failed');
        const { fromFridge } = req;
        // Checked before `once`: a repeat after the access ended must not get the earlier answer.
        const fridge = fromFridge
          ? readFridgeForIdeas(
              db,
              fridgeOwner(
                db,
                user.id,
                fromFridge === true ? undefined : fromFridge.person,
              ),
            )
          : undefined;
        if (fridge?.length === 0) throw new ApiError(409, 'fridge_empty');
        const { diet, profile } = readProfile(db, user.id);
        // By a hash of the body and the fridge: `once` keeps a result for 10 minutes, so "More ideas"
        // (new exclude), a changed fridge, diet, goal or language asks afresh, while a retry of the same body joins the call.
        const hash = createHash('sha256')
          .update(
            JSON.stringify([req, fridge, diet, profile.goal, user.locale]),
          )
          .digest('hex');
        const result = once<MealIdeasResponse>(
          `${user.id}:ideas:${hash}`,
          user.id,
          () =>
            mealIdeas(
              call,
              req,
              req.remaining && Math.min(req.remaining.kcal, IDEA_KCAL_CAP),
              { diet, goal: profile.goal },
              user.locale,
              fridge,
            ),
        );
        return c.json(await result);
      },
    )
    .post(
      '/ai/recipes/parse',
      requireUser,
      validate('json', recipeParseRequestSchema),
      async (c) => {
        const { call } = await userAi(c, db, ai);
        const user = c.var.user;
        const { text } = c.req.valid('json');
        // By a hash, so the key kept for 10 minutes holds no recipe text; a retry joins the call.
        const hash = createHash('sha256').update(text).digest('hex');
        const result = once<RecipeParseResponse>(
          `${user.id}:parse:${hash}`,
          user.id,
          () => parseRecipe(call, text, user.locale),
        );
        return c.json(await result);
      },
    );
}

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

/** The full photo; 410 when only its preview is left after the retention period (ADR-0008). */
export async function readJpeg(path: string, preview: string) {
  try {
    return new Uint8Array(await readFile(path));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    const expired = await exists(preview);
    throw new ApiError(
      expired ? 410 : 404,
      expired ? 'photo_expired' : 'not_found',
    );
  }
}
