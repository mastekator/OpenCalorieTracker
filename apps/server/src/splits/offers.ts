import { existsSync } from 'node:fs';
import type { Database } from 'better-sqlite3';
import { Hono } from 'hono';
import {
  isIllustrationId,
  nameKey,
  normalizeParts,
  offerAcceptSchema,
  resolveParts,
  type MealItemInput,
  type MealType,
  type Micros,
  type Offer,
  type OfferItem,
  type SplitStatus,
} from '@oct/shared';
import type { AppDeps } from '../app.js';
import { requireUser, type AuthEnv } from '../auth/session.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { resolveIllustration } from '../illustrations/routes.js';
import { readMeal } from '../meals/read.js';
import { mealStore } from '../meals/routes.js';
import { photoPath, removePhoto } from '../photos/store.js';
import { bumpPeople, bumpRev } from '../sync/rev.js';
import { closeOverdue, closeSplits, removeSplitPhotos } from './close.js';
import type { SplitDish } from './restore.js';

interface OfferRow {
  id: number;
  client_id: string;
  from_user: number;
  eaten_at: number;
  meal_type: MealType;
  prev_day: number;
  items: string | null;
  photo_id: string | null;
  photo_full: number;
  status: SplitStatus;
  expires_at: number;
}

/** The sender's picture for a dish name (AC-4.7), or undefined. */
const senderChoice = (db: Database, r: OfferRow, name: string) =>
  db
    .prepare(
      'SELECT illustration FROM illustration_choices WHERE user_id = ? AND name_key = ?',
    )
    .pluck()
    .get(r.from_user, nameKey(name)) as string | null | undefined;

/**
 * The given part of each dish; the whole and the sender's share stay in the snapshot. One part of a
 * dish goes over as an ordinary row; the snapshot keeps its mark for "get the whole back".
 */
const givenOf = (r: OfferRow) =>
  normalizeParts((JSON.parse(r.items!) as SplitDish[]).map((d) => d.given));

/** Without the ingredients of a dish estimated from a photo: only the mark goes over. */
const offeredMicros = (m: Micros | null | undefined): Micros | null =>
  m ? { ...m, ...(m.photo && { photo: {} }) } : null;

/** The sender's picture for a dish with parts: chosen for it, else for its name; or undefined. */
const pickedForWhole = (
  db: Database,
  r: OfferRow,
  whole: { name: string; illustration?: string },
) =>
  [whole.illustration, senderChoice(db, r, whole.name)].find(isIllustrationId);

/** An explicit list: the recipient learns nothing else of the sender's meal (AC-H.1). */
const toItem = (db: Database, r: OfferRow, i: MealItemInput) => {
  const d = i.source === 'quick' ? undefined : i;
  const picked = d?.partOf && pickedForWhole(db, r, d.partOf);
  return {
    name: i.name,
    grams: d?.grams ?? null,
    unit: d ? (d.unit ?? 'g') : null,
    kcal: i.kcal,
    proteinG: i.proteinG,
    fatG: i.fatG,
    carbsG: i.carbsG,
    micros: offeredMicros(d?.micros),
    illustration: d
      ? resolveIllustration(
          d.illustration ?? senderChoice(db, r, i.name) ?? null,
          i.name,
        )
      : ('quick' as const),
    estimated: i.source === 'ai',
    partOf: d?.partOf
      ? { id: d.partOf.id, name: d.partOf.name, illustration: picked }
      : null,
  };
};

const toItems = (db: Database, r: OfferRow): OfferItem[] =>
  resolveParts(givenOf(r).map((i) => toItem(db, r, i))).map(
    ({ partOf, ...i }) => ({
      ...i,
      ...(partOf && {
        partOf: {
          id: partOf.id,
          name: partOf.name,
          illustration: partOf.illustration,
        },
      }),
    }),
  );

/** The dish as the recipient's own: the same list, a source without links to the sender's data. */
const toInput = (
  db: Database,
  r: OfferRow,
  i: MealItemInput,
): MealItemInput => {
  if (i.source === 'quick') return i;
  // Only a picture the sender chose; an automatic one stays automatic.
  const chosen = i.illustration ?? senderChoice(db, r, i.name);
  const micros = offeredMicros(i.micros);
  const picked = i.partOf && pickedForWhole(db, r, i.partOf);
  return {
    name: i.name,
    grams: i.grams,
    unit: i.unit,
    kcal: i.kcal,
    proteinG: i.proteinG,
    fatG: i.fatG,
    carbsG: i.carbsG,
    source: i.source === 'ai' ? 'ai' : 'manual',
    ...(micros && { micros }),
    ...(chosen && { illustration: resolveIllustration(chosen, i.name) }),
    ...(i.partOf && {
      partOf: {
        id: i.partOf.id,
        name: i.partOf.name,
        ...(picked && { illustration: picked }),
      },
    }),
  };
};

/** All offers waiting for the user, for `/api/sync` (ADR-0072 §4). */
export const readOffers = (
  db: Database,
  userId: number,
  now: number,
): Offer[] =>
  (
    db
      .prepare(
        `SELECT s.*, u.name AS from_name FROM splits s JOIN users u ON u.id = s.from_user
         WHERE s.to_user = ? AND s.status = 'pending' AND s.expires_at > ? ORDER BY s.id`,
      )
      .all(userId, now) as (OfferRow & { from_name: string })[]
  ).map((r) => ({
    id: r.id,
    fromName: r.from_name,
    eatenAt: new Date(r.eaten_at).toISOString(),
    mealType: r.meal_type,
    prevDay: !!r.prev_day,
    photo: r.photo_id ? { id: r.photo_id, full: !!r.photo_full } : null,
    expiresAt: new Date(r.expires_at).toISOString(),
    items: toItems(db, r),
  }));

/** The recipient's side of an offer (ADR-0073 §4): session only, absent from API v1 and MCP. */
export function offerRoutes(deps: AppDeps) {
  const { config, db } = deps;
  const { insertMeal } = mealStore(deps);

  const findOffer = (userId: number, raw: string) => {
    const row = /^\d+$/.test(raw)
      ? (db
          .prepare('SELECT * FROM splits WHERE id = ? AND to_user = ?')
          .get(Number(raw), userId) as OfferRow | undefined)
      : undefined;
    if (!row) throw new ApiError(404, 'not_found');
    return row;
  };

  const closed = (r: OfferRow) =>
    new ApiError(409, 'offer_closed', { status: r.status });

  const hasFile = (userId: number, photoId: string, size: 'full' | 'preview') =>
    existsSync(photoPath(config.dataDir, userId, photoId, size)!);

  return new Hono<AuthEnv>()
    .post(
      '/offers/:id/accept',
      requireUser,
      validate('json', offerAcceptSchema),
      async (c) => {
        const userId = c.var.user.id;
        const { id } = findOffer(userId, c.req.param('id'));
        await closeOverdue(db, config.dataDir, id, Date.now());
        const done = db.transaction(() => {
          const offer = findOffer(userId, String(id));
          if (offer.status === 'accepted') {
            // A repeat or the second device; an accepted meal deleted since is not created again.
            const mealId = db
              .prepare(
                'SELECT id FROM meals WHERE user_id = ? AND client_id = ?',
              )
              .pluck()
              .get(userId, offer.client_id) as number | undefined;
            if (mealId === undefined) throw closed(offer);
            return { id: mealId, created: false, dropPhoto: null };
          }
          if (offer.status !== 'pending') throw closed(offer);
          // First, so the photo is no longer the offer's when the meal takes it.
          db.prepare(
            "UPDATE splits SET status = 'accepted', items = NULL, rev = ? WHERE id = ?",
          ).run(bumpRev(db, offer.from_user), id);
          bumpPeople(db, userId);
          // A file lost from the disk must not make the offer impossible to accept.
          const photoId =
            offer.photo_id && hasFile(userId, offer.photo_id, 'preview')
              ? offer.photo_id
              : undefined;
          const meal = insertMeal(
            userId,
            {
              ...c.req.valid('json'),
              clientId: offer.client_id,
              photoId,
              split: true,
              items: givenOf(offer).map((i) => toInput(db, offer, i)),
            },
            {
              offer: {
                full:
                  !!offer.photo_full &&
                  photoId !== undefined &&
                  hasFile(userId, photoId, 'full'),
              },
            },
          );
          // The sender made this id up: a meal that has it already is not this offer's.
          if (!meal.created)
            throw new ApiError(400, 'validation_failed', [
              { path: ['clientId'], code: 'custom' },
            ]);
          return { ...meal, dropPhoto: meal.dropFull ? photoId! : null };
        })();
        if (done.dropPhoto)
          // Accepted already: a file that stays must not turn the answer into an error.
          await removePhoto(config.dataDir, userId, done.dropPhoto, [
            'full',
          ]).catch((err) =>
            console.error(
              `[splits] photo not removed: ${(err as NodeJS.ErrnoException).code}`,
            ),
          );
        return c.json(readMeal(db, done.id), done.created ? 201 : 200);
      },
    )
    .post('/offers/:id/decline', requireUser, async (c) => {
      const userId = c.var.user.id;
      const { id } = findOffer(userId, c.req.param('id'));
      await closeOverdue(db, config.dataDir, id, Date.now());
      const photos = db.transaction(() => {
        const offer = findOffer(userId, String(id));
        if (offer.status !== 'pending') throw closed(offer);
        return closeSplits(db, 'declined', 'id = @id', { id });
      })();
      await removeSplitPhotos(config.dataDir, photos);
      return c.body(null, 204);
    });
}
