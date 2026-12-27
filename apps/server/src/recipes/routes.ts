import { existsSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { Hono } from 'hono';
import {
  nameKey,
  recipeHiddenSchema,
  recipeInputSchema,
  recipeUpdateSchema,
  type RecipeInput,
} from '@oct/shared';
import { storedMicros } from '../meals/read.js';
import type { AppDeps } from '../app.js';
import { requireUser, type AuthEnv } from '../auth/session.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { rememberer } from '../barcodes/remember.js';
import { photoPath, photoTaken, removePhoto } from '../photos/store.js';
import { usesFridge } from '../people/links.js';
import { bumpRev } from '../sync/rev.js';
import { markMcpWrite } from '../mcp/mark.js';
import { readOwnRecipe, readRecipe } from './read.js';
import { bumpShared, toShared } from './shared.js';

/** Recipe writes shared by the routes and MCP (ADR-0062 §2). */
export function recipeStore({ config, db }: AppDeps) {
  /** Each photo must be the user's upload, used once in the input and free of other owners. */
  const checkPhotos = (
    userId: number,
    input: RecipeInput,
    recipeId: number | null,
  ) => {
    const wanted: [string, (string | number)[]][] = [];
    if (input.photoId !== null) wanted.push([input.photoId, ['photoId']]);
    input.steps.forEach((s, i) => {
      if (s.photoId !== null) wanted.push([s.photoId, ['steps', i, 'photoId']]);
    });
    const seen = new Set<string>();
    for (const [id, path] of wanted) {
      const preview = photoPath(config.dataDir, userId, id, 'preview');
      if (
        seen.has(id) ||
        !preview ||
        !existsSync(preview) ||
        photoTaken(db, id, recipeId)
      )
        throw new ApiError(400, 'validation_failed', [
          { path, code: 'custom' },
        ]);
      seen.add(id);
    }
  };

  /**
   * Replaces the recipe's ingredients and steps; steps go first so a photo can move between them.
   * Ingredients' barcode, pack and edible choice are remembered like a meal's (ADR-0040 §2),
   * unless `learn` is off: another person's habits are not the user's.
   */
  const write = (
    userId: number,
    recipeId: number,
    input: RecipeInput,
    learn = true,
  ) => {
    db.prepare('DELETE FROM recipe_ingredients WHERE recipe_id = ?').run(
      recipeId,
    );
    const ingredient = db.prepare(
      `INSERT INTO recipe_ingredients (recipe_id, position, name, grams, unit, kcal, protein_g,
         fat_g, carbs_g, source, food_id, fridge_item_id, micros) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    // Only a live item of a fridge the user has is linked; anything else is dropped without an error
    // (ADR-0055 §3, ADR-0075 §4).
    const itemOwner = db
      .prepare(
        'SELECT user_id FROM fridge_items WHERE id = ? AND deleted_at IS NULL',
      )
      .pluck();
    const liveItem = (id: number) => {
      const ownerId = itemOwner.get(id) as number | undefined;
      return ownerId !== undefined && usesFridge(db, ownerId, userId)
        ? id
        : null;
    };
    const remember = rememberer(db);
    const now = Date.now();
    input.ingredients.forEach((i, pos) => {
      ingredient.run(
        recipeId,
        pos,
        i.name,
        i.grams,
        i.unit ?? 'g',
        i.kcal,
        i.proteinG,
        i.fatG,
        i.carbsG,
        i.source,
        i.foodId ?? null,
        i.fridgeItemId == null ? null : liveItem(i.fridgeItemId),
        // An empty object is stored as unknown, like a dish's.
        storedMicros(i.micros),
      );
      if (learn) remember(userId, i, now);
    });
    const step = db.prepare(
      'INSERT INTO recipe_steps (recipe_id, position, text, photo_id) VALUES (?, ?, ?, ?)',
    );
    input.steps.forEach((s, pos) => step.run(recipeId, pos, s.text, s.photoId));
  };

  /** The five per-100-g columns; all null for a recipe with ingredients. */
  const per100Cols = ({ per100: n, servingG }: RecipeInput) => [
    n?.kcal ?? null,
    n?.proteinG ?? null,
    n?.fatG ?? null,
    n?.carbsG ?? null,
    servingG,
  ];

  /**
   * A new recipe; `mcpKey` marks it as the assistant's in the same transaction (ADR-0062 §4),
   * `copiedFrom` — as a copy of another person's (ADR-0075 §3).
   */
  const createRecipe = (
    userId: number,
    input: RecipeInput,
    { mcpKey, copiedFrom }: { mcpKey?: string; copiedFrom?: number } = {},
  ) =>
    db.transaction(() => {
      checkPhotos(userId, input, null);
      const now = Date.now();
      const rev = bumpRev(db, userId);
      const id = db
        .prepare(
          `INSERT INTO recipes (user_id, name, name_key, cooked_g, servings, note, photo_id,
                 per100_kcal, per100_protein_g, per100_fat_g, per100_carbs_g, serving_g, is_drink,
                 copied_from, rev, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
        )
        .pluck()
        .get(
          userId,
          input.name,
          nameKey(input.name),
          input.cookedG,
          input.servings,
          input.note || null,
          input.photoId,
          ...per100Cols(input),
          +(input.isDrink ?? false),
          copiedFrom ?? null,
          rev,
          now,
          now,
        ) as number;
      write(userId, id, input, copiedFrom === undefined);
      bumpShared(db, userId, id);
      if (mcpKey) markMcpWrite(db, userId, mcpKey, 'recipe', String(id), rev);
      return id;
    })();

  /** Photo ids of the recipe and its steps. */
  const photosOf = (recipeId: number) =>
    db
      .prepare(
        `SELECT photo_id FROM recipes WHERE id = ? AND photo_id IS NOT NULL
         UNION ALL SELECT photo_id FROM recipe_steps WHERE recipe_id = ? AND photo_id IS NOT NULL`,
      )
      .pluck()
      .all(recipeId, recipeId) as string[];

  /**
   * Replaces a recipe as `PUT /recipes/:id` does and returns the photo ids it no longer uses;
   * inside a transaction. `updatedAt` — the stored one, the new value is strictly newer.
   */
  const updateRecipe = (
    userId: number,
    id: number,
    input: RecipeInput,
    updatedAt: number,
  ) => {
    checkPhotos(userId, input, id);
    const before = photosOf(id);
    const shared = toShared(readRecipe(db, id));
    db.prepare('DELETE FROM recipe_steps WHERE recipe_id = ?').run(id);
    db.prepare(
      `UPDATE recipes SET name = ?, name_key = ?, cooked_g = ?, servings = ?, note = ?,
         photo_id = ?, per100_kcal = ?, per100_protein_g = ?, per100_fat_g = ?,
         per100_carbs_g = ?, serving_g = ?, is_drink = COALESCE(?, is_drink), rev = ?,
         updated_at = ? WHERE id = ?`,
    ).run(
      input.name,
      nameKey(input.name),
      input.cookedG,
      input.servings,
      input.note || null,
      input.photoId,
      ...per100Cols(input),
      // Omitted by an older client: the flag stays.
      input.isDrink === undefined ? null : +input.isDrink,
      bumpRev(db, userId),
      // Strictly newer, so two saves in one millisecond still tell versions apart.
      Math.max(Date.now(), updatedAt + 1),
      id,
    );
    write(userId, id, input);
    // The editor saves fridge links too; they are the owner's own.
    if (!isDeepStrictEqual(shared, toShared(readRecipe(db, id))))
      bumpShared(db, userId, id);
    const after = new Set(photosOf(id));
    return before.filter((p) => !after.has(p));
  };

  return { photosOf, createRecipe, updateRecipe };
}

/** Create, replace and delete one's own recipes, online only (ADR-0023 §3); reads go through sync. */
export function recipeRoutes(deps: AppDeps) {
  const { config, db } = deps;
  const { photosOf, createRecipe, updateRecipe } = recipeStore(deps);
  const findRecipe = (userId: number, id: string) =>
    /^\d+$/.test(id)
      ? (db
          .prepare('SELECT id FROM recipes WHERE id = ? AND user_id = ?')
          .pluck()
          .get(Number(id), userId) as number | undefined)
      : undefined;

  const removePhotos = (userId: number, ids: string[]) =>
    Promise.all(ids.map((id) => removePhoto(config.dataDir, userId, id)));

  return new Hono<AuthEnv>()
    .post('/recipes', requireUser, validate('json', recipeInputSchema), (c) => {
      const userId = c.var.user.id;
      const input = c.req.valid('json');
      const id = createRecipe(userId, input);
      return c.json(readOwnRecipe(db, userId, id), 201);
    })
    .put(
      '/recipes/:id',
      requireUser,
      validate('json', recipeUpdateSchema),
      async (c) => {
        const userId = c.var.user.id;
        const input = c.req.valid('json');
        const id = findRecipe(userId, c.req.param('id'));
        if (id === undefined) throw new ApiError(404, 'not_found');
        const dropped = db.transaction(() => {
          // Edited from an older version: replacing would drop the newer edits and their photos.
          const updatedAt = db
            .prepare('SELECT updated_at FROM recipes WHERE id = ?')
            .pluck()
            .get(id) as number;
          if (updatedAt !== Date.parse(input.updatedAt))
            throw new ApiError(409, 'recipe_changed');
          return updateRecipe(userId, id, input, updatedAt);
        })();
        // After the commit: a crash in between leaves orphan files for the sweep.
        await removePhotos(userId, dropped);
        return c.json(readOwnRecipe(db, userId, id));
      },
    )
    .put(
      '/recipes/:id/hidden',
      requireUser,
      validate('json', recipeHiddenSchema),
      (c) => {
        const userId = c.var.user.id;
        const { hidden } = c.req.valid('json');
        const id = findRecipe(userId, c.req.param('id'));
        if (id === undefined) throw new ApiError(404, 'not_found');
        db.transaction(() => {
          // `updated_at` stays: an open edit of this recipe must not get `recipe_changed`.
          const { changes } = db
            .prepare(
              'UPDATE recipes SET hidden = ? WHERE id = ? AND hidden <> ?',
            )
            .run(+hidden, id, +hidden);
          if (!changes) return;
          db.prepare('UPDATE recipes SET rev = ? WHERE id = ?').run(
            bumpRev(db, userId),
            id,
          );
          bumpShared(db, userId, id);
          // Others lose the recipe, so their checks of it go too (ADR-0078 §6).
          if (hidden)
            db.prepare(
              'DELETE FROM recipe_checks WHERE recipe_id = ? AND user_id <> ?',
            ).run(id, userId);
        })();
        return c.json(readOwnRecipe(db, userId, id));
      },
    )
    .delete('/recipes/:id', requireUser, async (c) => {
      const userId = c.var.user.id;
      // Idempotent: missing, already deleted or another user's → 204 with no change and no tombstone.
      const id = findRecipe(userId, c.req.param('id'));
      if (id !== undefined) {
        const photos = db.transaction(() => {
          const photos = photosOf(id);
          db.prepare('DELETE FROM recipes WHERE id = ?').run(id);
          db.prepare(
            'INSERT INTO recipe_tombstones (user_id, recipe_id, rev) VALUES (?, ?, ?)',
          ).run(userId, id, bumpRev(db, userId));
          return photos;
        })();
        await removePhotos(userId, photos);
      }
      return c.body(null, 204);
    });
}
