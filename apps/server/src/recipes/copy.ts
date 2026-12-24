import { Hono } from 'hono';
import { recipeCopySchema, type RecipeCopyResult } from '@oct/shared';
import type { AppDeps } from '../app.js';
import { requireUser, type AuthEnv } from '../auth/session.js';
import { readOp, saveOp } from '../db/clientOps.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { copyPhoto, removePhoto } from '../photos/store.js';
import { readRecipe } from './read.js';
import { recipeStore } from './routes.js';
import { findRecipe, toShared } from './shared.js';

const rowId = (raw: string) => (/^\d{1,15}$/.test(raw) ? Number(raw) : 0);

/** "Save to my recipes": an independent copy the owner is not told about (ADR-0075 §3). */
export function recipeCopyRoutes(deps: AppDeps) {
  const { config, db } = deps;
  const { createRecipe } = recipeStore(deps);

  /** Everything that can refuse a copy; returns whose recipe it is and its version. */
  const check = (
    userId: number,
    personId: number,
    recipeId: number,
    again?: boolean,
  ) => {
    const recipe = findRecipe(db, userId, recipeId, personId);
    const copy = db
      .prepare(
        'SELECT id FROM recipes WHERE user_id = ? AND copied_from = ? ORDER BY id DESC LIMIT 1',
      )
      .pluck()
      .get(userId, recipeId) as number | undefined;
    if (copy !== undefined && !again)
      throw new ApiError(409, 'already_copied', {
        recipeId: copy,
      } satisfies RecipeCopyResult);
    return recipe;
  };

  return new Hono<AuthEnv>().post(
    '/people/:id/recipes/:recipeId/copy',
    requireUser,
    validate('json', recipeCopySchema),
    async (c) => {
      const userId = c.var.user.id;
      const personId = rowId(c.req.param('id'));
      const recipeId = rowId(c.req.param('recipeId'));
      const { clientId, again } = c.req.valid('json');
      // Before the access: a repeat after a revocation still answers what it did.
      const done = readOp<RecipeCopyResult>(db, userId, clientId);
      if (done) return c.json(done);

      const source = db.transaction(() => ({
        ...check(userId, personId, recipeId, again),
        // What the user sees and nothing else: no fridge links, no dates.
        recipe: toShared(readRecipe(db, recipeId)),
      }))();
      /** The files may have taken a while: the access or the recipe may be different by now. */
      const recheck = () => {
        if (
          check(userId, personId, recipeId, again).shareRev !== source.shareRev
        )
          throw new ApiError(409, 'recipe_changed');
      };

      const { id: _, ...recipe } = source.recipe;
      const copied = new Map<string, string>();
      const newPhoto = (id: string | null) =>
        id === null ? null : copied.get(id)!;
      const save = db.transaction(() => {
        const repeat = readOp<RecipeCopyResult>(db, userId, clientId);
        if (repeat) return { result: repeat, created: false };
        recheck();
        const result = {
          recipeId: createRecipe(
            userId,
            {
              ...recipe,
              photoId: newPhoto(recipe.photoId),
              steps: recipe.steps.map((s) => ({
                ...s,
                photoId: newPhoto(s.photoId),
              })),
            },
            { copiedFrom: recipeId },
          ),
        } satisfies RecipeCopyResult;
        saveOp(db, userId, clientId, result);
        return { result, created: true };
      });
      // A file that stays is an orphan for the photo sweep.
      const dropFiles = () =>
        Promise.all(
          [...copied.values()].map((id) =>
            removePhoto(config.dataDir, userId, id).catch((err) =>
              console.error(
                `[recipes] photo not removed: ${(err as NodeJS.ErrnoException).code}`,
              ),
            ),
          ),
        );

      let saved: ReturnType<typeof save>;
      try {
        for (const photoId of [
          recipe.photoId,
          ...recipe.steps.map((s) => s.photoId),
        ])
          if (photoId !== null)
            copied.set(
              photoId,
              await copyPhoto(
                config.dataDir,
                { userId: source.ownerId, photoId, full: true },
                userId,
              ).catch((err: NodeJS.ErrnoException) => {
                // Gone because the owner deleted or edited the recipe: say that instead.
                recheck();
                console.error(`[recipes] photo copy failed: ${err.code}`);
                throw new ApiError(500, 'photo_copy_failed');
              }),
            );
        saved = save.immediate();
      } catch (err) {
        await dropFiles();
        throw err;
      }
      if (!saved.created) await dropFiles();
      return c.json(saved.result, saved.created ? 201 : 200);
    },
  );
}
