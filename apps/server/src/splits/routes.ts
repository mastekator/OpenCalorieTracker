import type { Database } from 'better-sqlite3';
import { Hono } from 'hono';
import {
  entryDay,
  groupDishes,
  inputItem,
  MEAL_ITEMS_MAX,
  SPLITS_PENDING_MAX,
  splitHideSchema,
  splitInputSchema,
  splitItems,
  splitRecallSchema,
  splitsRestoreSchema,
  type Split,
  type SplitInput,
  type SplitResult,
  type SplitsRestoreResult,
  type SplitStatus,
} from '@oct/shared';
import type { AppDeps } from '../app.js';
import { requireUser, type AuthEnv } from '../auth/session.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { readMeal, type MealRow } from '../meals/read.js';
import { mealStore } from '../meals/routes.js';
import { sharesWith } from '../people/links.js';
import { copyPhoto } from '../photos/store.js';
import { bumpPeople, bumpRev } from '../sync/rev.js';
import {
  closeOverdue,
  closeSplits,
  removeSplitPhotos,
  SPLIT_TTL_MS,
} from './close.js';
import { restoreDishes, type SplitDish } from './restore.js';

interface SplitRow {
  id: number;
  meal_client_id: string;
  to_name: string | null;
  dish_name: string | null;
  parts: number;
  mine: number;
  items: string | null;
  was_split: number;
  after_rev: number;
  status: SplitStatus;
  expires_at: number;
  restored_at: number | null;
  seen_at: number | null;
  hidden_at: number | null;
  whole_at: number | null;
}

/** An explicit list: of the snapshot only what was given, never the photo or user ids. */
const toSplit = (r: SplitRow): Split => ({
  id: r.id,
  mealClientId: r.meal_client_id,
  toName: r.to_name,
  dishName: r.dish_name,
  status: r.status,
  parts: r.parts,
  mine: r.mine,
  expiresAt: new Date(r.expires_at).toISOString(),
  restored: r.restored_at !== null,
  seen: r.seen_at !== null,
  given: (r.items ? (JSON.parse(r.items) as SplitDish[]) : []).map(
    ({ given: g }) => ({
      name: g.name,
      ...(g.source !== 'quick' && g.partOf && { partOfId: g.partOf.id }),
      kcal: g.kcal,
    }),
  ),
  hidden: r.hidden_at !== null,
  whole: r.whole_at !== null,
});

/** The sender's offers with `rev` in `(since, upTo]`, by rev, for `/api/sync`. */
export const readSplitsByRev = (
  db: Database,
  userId: number,
  since: number,
  upTo: number,
) =>
  (
    db
      .prepare(
        'SELECT * FROM splits WHERE from_user = ? AND rev > ? AND rev <= ? ORDER BY rev',
      )
      .all(userId, since, upTo) as SplitRow[]
  ).map(toSplit);

/** The sender's side of an offer (ADR-0073 §3, §5): session only, absent from API v1 and MCP. */
export function splitRoutes(deps: AppDeps) {
  const { config, db } = deps;
  const { savePatch } = mealStore(deps);

  const findMeal = (userId: number, clientId: string) =>
    db
      .prepare('SELECT * FROM meals WHERE user_id = ? AND client_id = ?')
      .get(userId, clientId) as MealRow | undefined;

  const findSplit = (userId: number, raw: string) => {
    const row = /^\d+$/.test(raw)
      ? (db
          .prepare('SELECT * FROM splits WHERE id = ? AND from_user = ?')
          .get(Number(raw), userId) as SplitRow | undefined)
      : undefined;
    if (!row) throw new ApiError(404, 'not_found');
    return row;
  };

  const result = (userId: number, row: SplitRow): SplitResult => {
    const meal = findMeal(userId, row.meal_client_id);
    return { split: toSplit(row), meal: meal ? readMeal(db, meal.id) : null };
  };

  const findSent = (userId: number, clientId: string) =>
    db
      .prepare('SELECT * FROM splits WHERE from_user = ? AND client_id = ?')
      .get(userId, clientId) as SplitRow | undefined;

  /** Everything that can refuse an offer, and what it would do. */
  const plan = (userId: number, input: SplitInput, now: number) => {
    const toUser = db
      .prepare('SELECT person_id FROM people WHERE id = ? AND user_id = ?')
      .pluck()
      .get(input.personId, userId) as number | undefined;
    if (toUser === undefined || !sharesWith(db, userId, toUser, 'dishes'))
      throw new ApiError(409, 'split_not_allowed');
    const row = findMeal(userId, input.mealClientId);
    if (!row) throw new ApiError(404, 'not_found');
    const meal = readMeal(db, row.id);
    if (row.edit_rev !== input.baseRev)
      throw new ApiError(409, 'edit_conflict', { meal });
    const waiting = db
      .prepare(
        `SELECT COUNT(*) FROM splits
         WHERE from_user = ? AND to_user = ? AND status = 'pending' AND expires_at > ?`,
      )
      .pluck()
      .get(userId, toUser, now) as number;
    if (waiting >= SPLITS_PENDING_MAX) throw new ApiError(409, 'split_limit');
    const items = meal.items.map(inputItem);
    const { dish } = input;
    const whole =
      typeof dish === 'object'
        ? groupDishes(meal.items).find((g) => g.partOf?.id === dish.partOfId)
        : undefined;
    const at =
      typeof dish === 'object'
        ? (whole?.at ?? [])
        : dish === undefined
          ? items.map((_, i) => i)
          : dish < items.length
            ? [dish]
            : [];
    if (!at.length)
      throw new ApiError(400, 'validation_failed', [
        { path: ['dish'], code: 'custom' },
      ]);
    const before = at.map((i) => items[i]!);
    const parts = splitItems(before, input.parts, input.mine);
    if (!parts)
      throw new ApiError(400, 'split_too_small', {
        name: before.find((i) => !splitItems([i], input.parts, input.mine))!
          .name,
      });
    const dishName =
      dish === undefined ? null : (whole?.partOf?.name ?? before[0]!.name);
    return { toUser, row, items, at, before, parts, dishName };
  };

  /** Puts the given part back; call inside the transaction that marks the offer. */
  const restore = (userId: number, split: SplitRow, now: number) => {
    const meal = findMeal(userId, split.meal_client_id);
    if (!meal) throw new ApiError(409, 'split_meal_gone');
    const current = readMeal(db, meal.id).items.map(inputItem);
    const items = restoreDishes(
      current,
      JSON.parse(split.items!) as SplitDish[],
    );
    // A meal already over the limit may still get its whole back when no dish is added.
    if (items.length > MEAL_ITEMS_MAX && items.length > current.length)
      throw new ApiError(409, 'split_meal_full');
    savePatch(userId, meal, {
      baseRev: meal.edit_rev,
      items,
      // After any other edit the mark stays: a needless warning harms less than a missing one.
      ...(!split.was_split &&
        meal.edit_rev === split.after_rev && { split: false }),
    });
    db.prepare(
      'UPDATE splits SET restored_at = ?, items = NULL, rev = ? WHERE id = ?',
    ).run(now, bumpRev(db, userId), split.id);
  };

  const closed = (split: SplitRow) =>
    new ApiError(409, 'split_closed', {
      status: split.status,
      restored: split.restored_at !== null,
      ...(split.whole_at !== null && { whole: true }),
    });

  /** Restores a closed offer; call inside a transaction. */
  const restoreClosed = (userId: number, id: number, now: number) => {
    const split = findSplit(userId, String(id));
    if (
      split.status === 'pending' ||
      split.status === 'accepted' ||
      split.restored_at !== null ||
      split.hidden_at !== null ||
      split.whole_at !== null
    )
      throw closed(split);
    restore(userId, split, now);
  };

  return new Hono<AuthEnv>()
    .post(
      '/splits',
      requireUser,
      validate('json', splitInputSchema),
      async (c) => {
        const userId = c.var.user.id;
        const input = c.req.valid('json');
        const now = Date.now();
        const sent = findSent(userId, input.clientId);
        if (sent) return c.json(result(userId, sent));

        // Before the copy: nothing is written to the folder of someone who may not be sent to.
        const { toUser, row: source } = plan(userId, input, now);
        const full = !!source.photo_full;
        let photoId: string | null = null;
        if (input.withPhoto) {
          if (!source.photo_id) throw new ApiError(500, 'photo_copy_failed');
          try {
            photoId = await copyPhoto(
              config.dataDir,
              { userId, photoId: source.photo_id, full },
              toUser,
            );
          } catch (err) {
            console.error(
              `[splits] photo copy failed: ${(err as NodeJS.ErrnoException).code}`,
            );
            throw new ApiError(500, 'photo_copy_failed');
          }
        }

        const send = db.transaction(() => {
          // The meal, the link and a parallel repeat may have changed while the files were copied.
          const repeat = findSent(userId, input.clientId);
          if (repeat) return { split: repeat, created: false };
          const p = plan(userId, input, now);
          const items = [...p.items];
          p.at.forEach((pos, i) => (items[pos] = p.parts.mine[i]!));
          savePatch(userId, p.row, {
            baseRev: input.baseRev,
            items,
            split: true,
          });
          // As stored, so an untouched dish compares equal later.
          const saved = readMeal(db, p.row.id);
          const dishes = p.at.map((pos, i): SplitDish => ({
            before: p.before[i]!,
            mine: inputItem(saved.items[pos]!),
            given: p.parts.given[i]!,
          }));
          const split = db
            .prepare(
              `INSERT INTO splits (client_id, from_user, to_user, to_name, meal_client_id, dish_name, eaten_at,
                 meal_type, prev_day, parts, mine, items, was_split, after_rev, photo_id, photo_full,
                 expires_at, created_at, rev)
               VALUES (?, ?, ?, (SELECT name FROM users WHERE id = ?), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               RETURNING *`,
            )
            .get(
              input.clientId,
              userId,
              p.toUser,
              p.toUser,
              input.mealClientId,
              p.dishName,
              p.row.eaten_at,
              p.row.meal_type,
              Number(
                p.row.local_date !==
                  entryDay(p.row.eaten_at, p.row.tz_offset_min, 'today'),
              ),
              input.parts,
              input.mine,
              JSON.stringify(dishes),
              p.row.split,
              saved.editRev,
              photoId,
              Number(photoId !== null && full),
              now + SPLIT_TTL_MS,
              now,
              bumpRev(db, userId),
            ) as SplitRow;
          db.prepare(
            'UPDATE people SET last_shared_at = ? WHERE id = ? AND user_id = ?',
          ).run(now, input.personId, userId);
          bumpPeople(db, userId);
          bumpPeople(db, p.toUser);
          return { split, created: true };
        });
        const dropCopy = () =>
          removeSplitPhotos(
            config.dataDir,
            photoId ? [{ userId: toUser, photoId }] : [],
          );
        let done: ReturnType<typeof send>;
        try {
          done = send.immediate();
        } catch (err) {
          await dropCopy();
          throw err;
        }
        if (!done.created) await dropCopy();
        return c.json(result(userId, done.split), done.created ? 201 : 200);
      },
    )
    .post(
      '/splits/:id/recall',
      requireUser,
      validate('json', splitRecallSchema),
      async (c) => {
        const userId = c.var.user.id;
        const now = Date.now();
        const { id } = findSplit(userId, c.req.param('id'));
        await closeOverdue(db, config.dataDir, id, now);
        const photos = db.transaction(() => {
          const split = findSplit(userId, String(id));
          if (split.status !== 'pending') throw closed(split);
          const photos = closeSplits(db, 'recalled', 'id = @id', { id });
          // Without the meal or room in it this throws and the offer goes on waiting.
          if (c.req.valid('json').restore && split.whole_at === null)
            restore(userId, split, now);
          return photos;
        })();
        await removeSplitPhotos(config.dataDir, photos);
        return c.json(result(userId, findSplit(userId, String(id))));
      },
    )
    .post('/splits/:id/restore', requireUser, async (c) => {
      const userId = c.var.user.id;
      const now = Date.now();
      const { id } = findSplit(userId, c.req.param('id'));
      await closeOverdue(db, config.dataDir, id, now);
      db.transaction(() => restoreClosed(userId, id, now))();
      return c.json(result(userId, findSplit(userId, String(id))));
    })
    .post(
      '/splits/restore',
      requireUser,
      validate('json', splitsRestoreSchema),
      async (c) => {
        const userId = c.var.user.id;
        const now = Date.now();
        // Newest first: an older snapshot knows the dish as it was before the newer split.
        const ids = [...new Set(c.req.valid('json').ids)].sort((a, b) => b - a);
        const read = () => ids.map((id) => findSplit(userId, String(id)));
        const [clientId, ...others] = new Set(
          read().map((s) => s.meal_client_id),
        );
        if (others.length)
          throw new ApiError(400, 'validation_failed', [
            { path: ['ids'], code: 'custom' },
          ]);
        for (const id of ids) await closeOverdue(db, config.dataDir, id, now);
        db.transaction(() => {
          // The others were recognized again with the meal: what they gave is in it already.
          const live = read().filter((s) => s.whole_at === null);
          if (!live.length) throw closed(read()[0]!);
          for (const { id } of live) restoreClosed(userId, id, now);
        })();
        const meal = findMeal(userId, clientId!);
        return c.json({
          splits: read().map(toSplit),
          meal: meal ? readMeal(db, meal.id) : null,
        } satisfies SplitsRestoreResult);
      },
    )
    .post(
      '/splits/:id/hide',
      requireUser,
      validate('json', splitHideSchema),
      async (c) => {
        const userId = c.var.user.id;
        const now = Date.now();
        const { id } = findSplit(userId, c.req.param('id'));
        await closeOverdue(db, config.dataDir, id, now);
        db.transaction(() => {
          const split = findSplit(userId, String(id));
          if (split.hidden_at !== null) return;
          if (split.status === 'pending') throw closed(split);
          if (
            c.req.valid('json').restore &&
            split.restored_at === null &&
            split.whole_at === null
          )
            restoreClosed(userId, id, now);
          db.prepare(
            `UPDATE splits SET hidden_at = @now, seen_at = COALESCE(seen_at, @now), items = NULL,
               rev = @rev WHERE id = @id`,
          ).run({ now, rev: bumpRev(db, userId), id });
        })();
        return c.json(result(userId, findSplit(userId, String(id))));
      },
    )
    .post('/splits/:id/seen', requireUser, async (c) => {
      const userId = c.var.user.id;
      const { id } = findSplit(userId, c.req.param('id'));
      await closeOverdue(db, config.dataDir, id, Date.now());
      db.transaction(() => {
        const split = findSplit(userId, String(id));
        if (split.status !== 'pending' && split.seen_at === null)
          db.prepare('UPDATE splits SET seen_at = ?, rev = ? WHERE id = ?').run(
            Date.now(),
            bumpRev(db, userId),
            id,
          );
      })();
      return c.json(result(userId, findSplit(userId, String(id))));
    });
}
