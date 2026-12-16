import { Hono } from 'hono';
import { energyPutSchema } from '@oct/shared';
import type { AppDeps } from '../app.js';
import { requireUser, type AuthEnv } from '../auth/session.js';
import { validate } from '../http/validate.js';
import { bumpRev } from '../sync/rev.js';

/** The current user's active energy per day, written by the mobile app (ADR-0048 §7). */
export function energyRoutes({ db }: AppDeps) {
  const upsert = db.prepare(
    `INSERT INTO energy_days (user_id, date, active_kcal, rev, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (user_id, date) DO UPDATE SET
       active_kcal = excluded.active_kcal, rev = excluded.rev, updated_at = excluded.updated_at`,
  );
  const current = db
    .prepare(
      'SELECT active_kcal FROM energy_days WHERE user_id = ? AND date = ?',
    )
    .pluck();
  const live = db
    .prepare(
      'SELECT date FROM energy_days WHERE user_id = ? AND active_kcal IS NOT NULL',
    )
    .pluck();
  const clear = db.prepare(
    'UPDATE energy_days SET active_kcal = NULL, rev = ?, updated_at = ? WHERE user_id = ? AND date = ?',
  );
  return new Hono<AuthEnv>()
    .put('/energy', requireUser, validate('json', energyPutSchema), (c) => {
      const userId = c.var.user.id;
      const { days } = c.req.valid('json');
      db.transaction(() => {
        // Each changed row takes its own rev so a sync page can end on any of them (ADR-0011 §3);
        // an unchanged day keeps its rev, or every app start would resend the month to all devices.
        for (const d of days)
          if (current.get(userId, d.date) !== d.activeKcal)
            upsert.run(
              userId,
              d.date,
              d.activeKcal,
              bumpRev(db, userId),
              Date.now(),
            );
      })();
      return c.body(null, 204);
    })
    .delete('/energy', requireUser, (c) => {
      const userId = c.var.user.id;
      db.transaction(() => {
        // NULL keeps the row so other devices learn of the deletion; nothing live is a no-op.
        for (const date of live.all(userId) as string[])
          clear.run(bumpRev(db, userId), Date.now(), userId, date);
      })();
      return c.body(null, 204);
    });
}
