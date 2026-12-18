import { Hono } from 'hono';
import { z } from 'zod';
import {
  addDays,
  healthIdSchema,
  weighingDateError,
  weighingRequestSchema,
  type WeighingDeleteResponse,
  type WeighingPutResponse,
} from '@oct/shared';
import type { AppDeps } from '../app.js';
import { requireUser, type AuthEnv } from '../auth/session.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { readProfile } from '../profile/norm.js';
import { serverToday } from '../profile/routes.js';
import {
  deleteHealthWeighings,
  deleteWeighing,
  putWeighing,
  syncProfileWeight,
} from './store.js';

const dateParam = z.object({ date: z.iso.date() });
const healthQuery = z.object({ healthId: healthIdSchema.optional() });
const sourceQuery = z.object({ source: z.literal('health') });

/** The current user's weight diary (ADR-0016 §3). */
export function weightRoutes({ db }: AppDeps) {
  return new Hono<AuthEnv>()
    .put(
      '/weighings/:date',
      requireUser,
      validate('param', dateParam),
      validate('json', weighingRequestSchema),
      (c) => {
        const userId = c.var.user.id;
        const { date } = c.req.valid('param');
        const { weightKg, bodyFatPct, healthId } = c.req.valid('json');
        // Today + 1: the device may already be in tomorrow (ADR-0016 §3).
        const code = weighingDateError(
          date,
          addDays(serverToday(), 1),
          readProfile(db, userId).profile.birthDate,
        );
        if (code)
          throw new ApiError(400, 'validation_failed', [
            { path: ['date'], code },
          ]);
        db.transaction(() => {
          if (putWeighing(db, userId, date, weightKg, bodyFatPct, healthId))
            syncProfileWeight(db, userId);
        })();
        const row = db
          .prepare(
            'SELECT weight_kg AS weightKg, body_fat_pct AS bodyFatPct, health_id AS healthId, health_edited AS edited, rev, updated_at AS updatedAt FROM weighings WHERE user_id = ? AND date = ?',
          )
          .get(userId, date) as {
          weightKg: number | null;
          bodyFatPct: number | null;
          healthId: string | null;
          edited: number;
          rev: number;
          updatedAt: number;
        };
        return c.json({
          // The current row: a Health write over a typed or deleted weighing did not apply.
          weighing:
            row.weightKg === null
              ? null
              : {
                  date,
                  weightKg: row.weightKg,
                  bodyFatPct: row.bodyFatPct,
                  healthId: row.healthId,
                  healthEdited: row.edited === 1,
                  rev: row.rev,
                  updatedAt: new Date(row.updatedAt).toISOString(),
                },
          profile: readProfile(db, userId),
        } satisfies WeighingPutResponse);
      },
    )
    .delete(
      '/weighings/:date',
      requireUser,
      validate('param', dateParam),
      validate('query', healthQuery),
      (c) => {
        const userId = c.var.user.id;
        const { date } = c.req.valid('param');
        const { healthId } = c.req.valid('query');
        // A Health deletion of a typed, edited or other weighing is a no-op, not a 404: the queue goes on.
        db.transaction(() => {
          if (deleteWeighing(db, userId, date, healthId))
            syncProfileWeight(db, userId);
        })();
        return c.json({
          profile: readProfile(db, userId),
        } satisfies WeighingDeleteResponse);
      },
    )
    .delete('/weighings', requireUser, validate('query', sourceQuery), (c) => {
      const userId = c.var.user.id;
      db.transaction(() => {
        deleteHealthWeighings(db, userId);
        syncProfileWeight(db, userId);
      })();
      return c.json({
        profile: readProfile(db, userId),
      } satisfies WeighingDeleteResponse);
    });
}
