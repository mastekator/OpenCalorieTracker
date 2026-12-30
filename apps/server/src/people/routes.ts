import { readFileSync } from 'node:fs';
import type { Database } from 'better-sqlite3';
import { Hono, type Context } from 'hono';
import { etag } from 'hono/etag';
import { z } from 'zod';
import {
  PEOPLE_INVITES_MAX,
  peopleCodeSchema,
  personDeclineSchema,
  personPatchSchema,
  type NewPeopleInvite,
  type PeopleInvite,
  type PeopleInviteCheck,
  type Person,
  type SharedResponse,
} from '@oct/shared';
import type { AppDeps } from '../app.js';
import { requireUser, type AuthEnv } from '../auth/session.js';
import { clearFridgeEnded, endFridgeAccess } from '../fridge/end.js';
import { readSharedFridge } from '../fridge/shared.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { photoPath } from '../photos/store.js';
import { endRecipeAccess } from '../recipes/checks.js';
import { isSharedPhoto, readSharedRecipes } from '../recipes/shared.js';
import { randomCode, setupCodeHash } from '../setup/code.js';
import { removeSplitPhotos } from '../splits/close.js';
import { bumpPeople } from '../sync/rev.js';
import {
  ownerOf,
  personOf,
  readPeople,
  relinkReceived,
  removeLink,
  sharesWith,
} from './links.js';

const HOUR = 60 * 60 * 1000;
export const PEOPLE_INVITE_TTL = 24 * HOUR;
/** Wrong codes per user per hour (ADR-0072 §2). */
export const PEOPLE_CODE_MAX_FAILS = 10;

const ACTIVE = 'used_at IS NULL AND revoked_at IS NULL AND expires_at > ?';

const rowId = (raw: string) => {
  const n = Number(raw);
  if (!Number.isSafeInteger(n)) throw new ApiError(404, 'not_found');
  return n;
};

const cursorSchema = z
  .string()
  .regex(/^\d{1,15}$/)
  .transform(Number)
  .optional();
const sharedQuery = z
  .object({ recipes: cursorSchema, fridge: cursorSchema })
  .refine((q) => q.recipes !== undefined || q.fridge !== undefined);

const readName = (db: Database, userId: number) =>
  db.prepare('SELECT name FROM users WHERE id = ?').pluck().get(userId) as
    string | null;

/** The email never stands in for a missing name (AC-A.4). */
function requireName(db: Database, userId: number) {
  if (!readName(db, userId)) throw new ApiError(409, 'name_required');
}

/**
 * The invitation behind a code that `userId` may accept. Whether the code works is checked first:
 * a dead one must not reveal whose it was.
 */
function findInvite(db: Database, code: string, userId: number, now: number) {
  const invite = db
    .prepare(
      `SELECT id, user_id AS inviterId FROM people_invites WHERE code_hash = ? AND ${ACTIVE}`,
    )
    .get(setupCodeHash(code), now) as
    { id: number; inviterId: number } | undefined;
  if (!invite) throw new ApiError(404, 'invite_invalid');
  if (invite.inviterId === userId) throw new ApiError(409, 'invite_own');
  if (
    db
      .prepare('SELECT 1 FROM people WHERE user_id = ? AND person_id = ?')
      .get(userId, invite.inviterId)
  )
    throw new ApiError(409, 'already_linked');
  return invite;
}

/** Links between users (ADR-0072 §3): session only, absent from API v1 and MCP. */
export function peopleRoutes({ config, db }: Pick<AppDeps, 'config' | 'db'>) {
  // shortcut: per-process fixed window; fine for one container, a restart resets it.
  const fails = new Map<number, { start: number; count: number }>();

  /** Runs `use` unless the user guessed too often; only a wrong code counts as a guess. */
  const guarded = <T>(
    c: Pick<Context, 'header'>,
    userId: number,
    now: number,
    use: () => T,
  ): T => {
    let w = fails.get(userId);
    if (w && now - w.start >= HOUR) {
      fails.delete(userId);
      w = undefined;
    }
    if (w && w.count >= PEOPLE_CODE_MAX_FAILS) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((w.start + HOUR - now) / 1000),
      );
      c.header('Retry-After', String(retryAfterSec));
      throw new ApiError(429, 'too_many_attempts', { retryAfterSec });
    }
    try {
      return use();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'invite_invalid')
        fails.set(userId, {
          start: w?.start ?? now,
          count: (w?.count ?? 0) + 1,
        });
      throw err;
    }
  };

  return new Hono<AuthEnv>()
    .get('/people/invites', requireUser, (c) => {
      const rows = db
        .prepare(
          `SELECT id, expires_at AS expiresAt FROM people_invites WHERE user_id = ? AND ${ACTIVE} ORDER BY id`,
        )
        .all(c.var.user.id, Date.now()) as {
        id: number;
        expiresAt: number;
      }[];
      return c.json(
        rows.map((r): PeopleInvite => ({
          id: r.id,
          expiresAt: new Date(r.expiresAt).toISOString(),
        })),
      );
    })
    .post('/people/invites', requireUser, (c) => {
      const userId = c.var.user.id;
      const now = Date.now();
      const expiresAt = now + PEOPLE_INVITE_TTL;
      const code = randomCode();
      const id = db.transaction(() => {
        requireName(db, userId);
        const active = db
          .prepare(
            `SELECT COUNT(*) FROM people_invites WHERE user_id = ? AND ${ACTIVE}`,
          )
          .pluck()
          .get(userId, now) as number;
        if (active >= PEOPLE_INVITES_MAX)
          throw new ApiError(409, 'invite_limit');
        return db
          .prepare(
            'INSERT INTO people_invites (user_id, code_hash, expires_at) VALUES (?, ?, ?)',
          )
          .run(userId, setupCodeHash(code), expiresAt)
          .lastInsertRowid as number;
      })();
      return c.json(
        {
          id,
          code,
          expiresAt: new Date(expiresAt).toISOString(),
        } satisfies NewPeopleInvite,
        201,
      );
    })
    .delete('/people/invites/:id', requireUser, (c) => {
      const now = Date.now();
      const { changes } = db
        .prepare(
          `UPDATE people_invites SET revoked_at = ? WHERE id = ? AND user_id = ? AND ${ACTIVE}`,
        )
        .run(now, rowId(c.req.param('id')), c.var.user.id, now);
      if (!changes) throw new ApiError(404, 'not_found');
      return c.body(null, 204);
    })
    .post(
      '/people/invites/check',
      requireUser,
      validate('json', peopleCodeSchema),
      (c) => {
        const now = Date.now();
        const { code } = c.req.valid('json');
        const { inviterId } = guarded(c, c.var.user.id, now, () =>
          findInvite(db, code, c.var.user.id, now),
        );
        return c.json({
          name: readName(db, inviterId)!,
        } satisfies PeopleInviteCheck);
      },
    )
    .post(
      '/people/invites/accept',
      requireUser,
      validate('json', peopleCodeSchema),
      (c) => {
        const userId = c.var.user.id;
        const now = Date.now();
        const { code } = c.req.valid('json');
        // Any error rolls back, so a 409 does not burn the code.
        const accept = db.transaction((): Person => {
          const { id, inviterId } = findInvite(db, code, userId, now);
          requireName(db, userId);
          db.prepare('UPDATE people_invites SET used_at = ? WHERE id = ?').run(
            now,
            id,
          );
          const link = db.prepare(
            'INSERT INTO people (user_id, person_id, created_at) VALUES (?, ?, ?)',
          );
          link.run(inviterId, userId, now);
          const { lastInsertRowid } = link.run(userId, inviterId, now);
          bumpPeople(db, inviterId);
          bumpPeople(db, userId);
          relinkReceived(db, userId, inviterId);
          return readPeople(db, userId).find((p) => p.id === lastInsertRowid)!;
        });
        // Immediate: the code is read and marked used under one write lock.
        return c.json(
          guarded(c, userId, now, () => accept.immediate()),
          201,
        );
      },
    )
    .patch(
      '/people/:id',
      requireUser,
      validate('json', personPatchSchema),
      (c) => {
        const userId = c.var.user.id;
        const id = rowId(c.req.param('id'));
        const { shareDishes, shareRecipes, shareFridge, recipeChecks } =
          c.req.valid('json');
        const bit = (on?: boolean) => (on === undefined ? null : +on);
        const person = db.transaction(() => {
          const personId = personOf(db, userId, id);
          if (personId === undefined) throw new ApiError(404, 'not_found');
          if (recipeChecks !== undefined) {
            const open =
              shareRecipes ?? sharesWith(db, userId, personId, 'recipes');
            // Once allowed, it ends only with the recipes (ADR-0078 §6).
            const allowed = sharesWith(db, userId, personId, 'recipeChecks');
            if (!open || (allowed && !recipeChecks))
              throw new ApiError(400, 'validation_failed');
          }
          // The fridge is only opened here: closing it leaves each their own.
          const { changes } = db
            .prepare(
              `UPDATE people SET share_dishes = COALESCE(@dishes, share_dishes),
                 share_recipes = COALESCE(@recipes, share_recipes),
                 share_fridge = MAX(share_fridge, @fridge)
               WHERE id = @id AND (share_dishes <> @dishes OR share_recipes <> @recipes
                 OR share_fridge < @fridge)`,
            )
            .run({
              id,
              dishes: bit(shareDishes),
              recipes: bit(shareRecipes),
              fridge: +(shareFridge === true),
            });
          // IS NOT: the column is NULL until the owner answers.
          const answered =
            recipeChecks !== undefined &&
            db
              .prepare(
                'UPDATE people SET recipe_checks = @on WHERE id = @id AND recipe_checks IS NOT @on',
              )
              .run({ id, on: +recipeChecks }).changes > 0;
          if (shareRecipes === false) endRecipeAccess(db, userId, personId);
          if (shareFridge === false) endFridgeAccess(db, userId, personId);
          if (shareFridge) clearFridgeEnded(db, userId, personId);
          // A repeat tells the other side nothing.
          if (changes || answered) bumpPeople(db, userId);
          // Nor does "not now".
          if (changes || (answered && recipeChecks)) bumpPeople(db, personId);
          return readPeople(db, userId).find((p) => p.id === id)!;
        })();
        return c.json(person);
      },
    )
    .post(
      '/people/:id/decline',
      requireUser,
      // Dishes are declined one by one (ADR-0073).
      validate('json', personDeclineSchema),
      (c) => {
        const userId = c.var.user.id;
        const id = rowId(c.req.param('id'));
        const person = db.transaction(() => {
          const ownerId = personOf(db, userId, id);
          if (ownerId === undefined) throw new ApiError(404, 'not_found');
          if (c.req.valid('json').kind === 'fridge')
            endFridgeAccess(db, ownerId, userId);
          else {
            const { changes } = db
              .prepare(
                'UPDATE people SET share_recipes = 0 WHERE user_id = ? AND person_id = ? AND share_recipes = 1',
              )
              .run(ownerId, userId);
            if (changes) {
              endRecipeAccess(db, ownerId, userId);
              bumpPeople(db, userId);
              bumpPeople(db, ownerId);
            }
          }
          return readPeople(db, userId).find((p) => p.id === id)!;
        })();
        return c.json(person);
      },
    )
    .get(
      '/people/:id/shared',
      requireUser,
      validate('query', sharedQuery),
      (c) => {
        const id = rowId(c.req.param('id'));
        const userId = c.var.user.id;
        const { recipes, fridge } = c.req.valid('query');
        return c.json(
          db.transaction((): SharedResponse => {
            const ownerId = personOf(db, userId, id);
            if (ownerId === undefined) throw new ApiError(404, 'not_found');
            const out: SharedResponse = {};
            if (
              recipes !== undefined &&
              sharesWith(db, ownerId, userId, 'recipes')
            )
              out.recipes = readSharedRecipes(db, ownerId, recipes);
            if (
              fridge !== undefined &&
              sharesWith(db, ownerId, userId, 'fridge')
            )
              out.fridge = readSharedFridge(db, ownerId, userId, fridge);
            if (!out.recipes && !out.fridge)
              throw new ApiError(404, 'not_found');
            return out;
          })(),
        );
      },
    )
    .get('/people/:id/photos/:photoId', requireUser, etag(), (c) => {
      // etag() answers 304 only after this handler has checked the access.
      const size = c.req.query('size') ?? 'preview';
      if (size !== 'preview' && size !== 'full')
        throw new ApiError(400, 'validation_failed');
      const id = rowId(c.req.param('id'));
      const photoId = c.req.param('photoId');
      // Read synchronously: no revocation can come between the check and the file.
      const data = db.transaction(() => {
        const ownerId = ownerOf(db, c.var.user.id, id, 'recipes');
        const path = photoPath(config.dataDir, ownerId, photoId, size);
        if (!path || !isSharedPhoto(db, ownerId, photoId))
          throw new ApiError(404, 'not_found');
        try {
          return readFileSync(path);
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code === 'ENOENT')
            throw new ApiError(404, 'not_found');
          throw err;
        }
      })();
      return c.body(new Uint8Array(data), 200, {
        'Content-Type': size === 'full' ? 'image/jpeg' : 'image/webp',
        // Asked again every time, so a revoked photo does not live on in the cache.
        'Cache-Control': 'private, no-cache',
        ETag: `"${photoId}-${size}"`,
      });
    })
    .delete('/people/:id', requireUser, async (c) => {
      const userId = c.var.user.id;
      const id = rowId(c.req.param('id'));
      const photos = db.transaction(() => {
        const personId = personOf(db, userId, id);
        if (personId === undefined) throw new ApiError(404, 'not_found');
        return removeLink(db, userId, personId);
      })();
      await removeSplitPhotos(config.dataDir, photos);
      return c.body(null, 204);
    });
}
