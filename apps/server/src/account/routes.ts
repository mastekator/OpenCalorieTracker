import type { Database } from 'better-sqlite3';
import { Hono } from 'hono';
import {
  accountNameSchema,
  accountSettingsPatchSchema,
  fridgeEndedSchema,
  photoRetentionImpactQuerySchema,
  photoRetentionSchema,
  type AccountSettings,
} from '@oct/shared';
import type { AppDeps } from '../app.js';
import { requireUser, type AuthEnv } from '../auth/session.js';
import { validate } from '../http/validate.js';
import { linkedIds } from '../people/links.js';
import { expiredDrinkPhotos, sweepPhotos } from '../photos/sweep.js';
import { bumpPeople, bumpRev } from '../sync/rev.js';

const DAY_MS = 86_400_000;

export const readSettings = (db: Database, userId: number): AccountSettings => {
  const row = db
    .prepare(
      `SELECT locale, theme, units, settings_rev AS settingsRev,
       photo_retention_days AS photoRetentionDays, norm_disclaimer_hidden AS normDisclaimerHidden,
       off_enabled AS offEnabled, off_hint_at AS offHintAt, time_zone AS timeZone,
       mcp_enabled AS mcpEnabled, mcp_diet AS mcpDiet, mcp_write AS mcpWrite, water_enabled AS waterEnabled, supplements_enabled AS supplementsEnabled, micros_enabled AS microsEnabled,
       report_weight AS reportWeight, report_body AS reportBody, report_activity AS reportActivity, report_profile AS reportProfile, hidden_drinks AS hiddenDrinks,
       favorite_drinks AS favoriteDrinks,
       streaks_enabled AS streaksEnabled, norm_suggest_enabled AS normSuggestEnabled,
       checkin_explain_enabled AS checkinExplainEnabled,
       norm_snoozed_until AS normSnoozedUntil,
       checkin_seen_week AS checkinSeenWeek, goal_kept_at_kg AS goalKeptAtKg,
       burned_chart_style AS burnedChartStyle, fridge_ended AS fridgeEnded
       FROM users WHERE id = ?`,
    )
    .get(userId) as Omit<
    AccountSettings,
    | 'normDisclaimerHidden'
    | 'offEnabled'
    | 'mcpEnabled'
    | 'mcpDiet'
    | 'mcpWrite'
    | 'waterEnabled'
    | 'supplementsEnabled'
    | 'microsEnabled'
    | 'reportWeight'
    | 'reportBody'
    | 'reportActivity'
    | 'reportProfile'
    | 'hiddenDrinks'
    | 'favoriteDrinks'
    | 'streaksEnabled'
    | 'normSuggestEnabled'
    | 'checkinExplainEnabled'
    | 'fridgeEnded'
  > & {
    normDisclaimerHidden: 0 | 1;
    offEnabled: 0 | 1;
    mcpEnabled: 0 | 1;
    mcpDiet: 0 | 1;
    mcpWrite: 0 | 1;
    waterEnabled: 0 | 1;
    supplementsEnabled: 0 | 1;
    microsEnabled: 0 | 1;
    reportWeight: 0 | 1;
    reportBody: 0 | 1;
    reportActivity: 0 | 1;
    reportProfile: 0 | 1;
    hiddenDrinks: string;
    favoriteDrinks: string;
    streaksEnabled: 0 | 1 | null;
    normSuggestEnabled: 0 | 1 | null;
    checkinExplainEnabled: 0 | 1 | null;
    fridgeEnded: string | null;
  };
  return {
    ...row,
    normDisclaimerHidden: row.normDisclaimerHidden === 1,
    offEnabled: row.offEnabled === 1,
    mcpEnabled: row.mcpEnabled === 1,
    mcpDiet: row.mcpDiet === 1,
    mcpWrite: row.mcpWrite === 1,
    waterEnabled: row.waterEnabled === 1,
    supplementsEnabled: row.supplementsEnabled === 1,
    microsEnabled: row.microsEnabled === 1,
    reportWeight: row.reportWeight === 1,
    reportBody: row.reportBody === 1,
    reportActivity: row.reportActivity === 1,
    reportProfile: row.reportProfile === 1,
    hiddenDrinks: JSON.parse(
      row.hiddenDrinks,
    ) as AccountSettings['hiddenDrinks'],
    favoriteDrinks: JSON.parse(
      row.favoriteDrinks,
    ) as AccountSettings['favoriteDrinks'],
    streaksEnabled:
      row.streaksEnabled === null ? null : row.streaksEnabled === 1,
    normSuggestEnabled:
      row.normSuggestEnabled === null ? null : row.normSuggestEnabled === 1,
    checkinExplainEnabled:
      row.checkinExplainEnabled === null
        ? null
        : row.checkinExplainEnabled === 1,
    // Parsed by the schema, which drops whose fridge it was: that stays on the server.
    fridgeEnded:
      row.fridgeEnded === null
        ? null
        : fridgeEndedSchema.parse(JSON.parse(row.fridgeEnded)),
  };
};

/** Patch keys whose column name differs from the key. */
const COLUMNS: Record<string, string> = {
  offEnabled: 'off_enabled',
  offHintAt: 'off_hint_at',
  mcpEnabled: 'mcp_enabled',
  mcpDiet: 'mcp_diet',
  mcpWrite: 'mcp_write',
  waterEnabled: 'water_enabled',
  supplementsEnabled: 'supplements_enabled',
  microsEnabled: 'micros_enabled',
  reportWeight: 'report_weight',
  reportBody: 'report_body',
  reportActivity: 'report_activity',
  reportProfile: 'report_profile',
  hiddenDrinks: 'hidden_drinks',
  favoriteDrinks: 'favorite_drinks',
  streaksEnabled: 'streaks_enabled',
  normSuggestEnabled: 'norm_suggest_enabled',
  checkinExplainEnabled: 'checkin_explain_enabled',
  normSnoozedUntil: 'norm_snoozed_until',
  checkinSeenWeek: 'checkin_seen_week',
  goalKeptAtKg: 'goal_kept_at_kg',
  burnedChartStyle: 'burned_chart_style',
};

/** Language, theme, units and photo retention of one's own account (ADR-0011 §3, AC-0.3, ADR-0008). */
export function accountRoutes({ db, config }: AppDeps) {
  const read = (userId: number) => readSettings(db, userId);

  // Same expiry as a new meal gets (eaten_at + days) and the same `< now` as the sweep,
  // so the impact count matches what PUT deletes. days = 0 expires at eaten_at.
  const expiry =
    'CASE WHEN @days IS NULL THEN NULL ELSE eaten_at + @days * @dayMs END';

  return new Hono<AuthEnv>()
    .get('/account/settings', requireUser, (c) => c.json(read(c.var.user.id)))
    .get(
      '/account/photo-retention/impact',
      requireUser,
      validate('query', photoRetentionImpactQuerySchema),
      (c) => {
        const userId = c.var.user.id;
        const { days } = c.req.valid('query');
        const now = Date.now();
        const meals = db
          .prepare(
            `SELECT COUNT(*) FROM meals
             WHERE user_id = @userId AND photo_full = 1 AND ${expiry} < @now`,
          )
          .pluck()
          .get({ userId, days, dayMs: DAY_MS, now }) as number;
        return c.json({
          willDelete: meals + expiredDrinkPhotos(db, now, userId, days).length,
        });
      },
    )
    .put(
      '/account/name',
      requireUser,
      validate('json', accountNameSchema),
      (c) => {
        const userId = c.var.user.id;
        const { name } = c.req.valid('json');
        db.transaction(() => {
          db.prepare('UPDATE users SET name = ? WHERE id = ?').run(
            name,
            userId,
          );
          for (const id of [userId, ...linkedIds(db, userId)])
            bumpPeople(db, id);
        })();
        return c.json({ name });
      },
    )
    .put(
      '/account/photo-retention',
      requireUser,
      validate('json', photoRetentionSchema),
      async (c) => {
        const userId = c.var.user.id;
        const { days } = c.req.valid('json');
        db.transaction(() => {
          // settings_rev moves so other devices pick up the new period on sync (ADR-0011 §3).
          db.prepare(
            'UPDATE users SET photo_retention_days = ?, settings_rev = ? WHERE id = ?',
          ).run(days, bumpRev(db, userId), userId);
          // Clients never see photo_expires_at, so rev is bumped only when the sweep drops a photo.
          db.prepare(
            `UPDATE meals SET photo_expires_at = ${expiry}
             WHERE user_id = @userId AND photo_full = 1`,
          ).run({ userId, days, dayMs: DAY_MS });
        })();
        // The setting is saved; a failed sweep is retried hourly and must not fail the request.
        await sweepPhotos(db, config.dataDir, Date.now()).catch((err) =>
          console.error(`[photos] sweep failed: ${(err as Error).message}`),
        );
        return c.json({ days });
      },
    )
    .patch(
      '/account/settings',
      requireUser,
      validate('json', accountSettingsPatchSchema),
      (c) => {
        const userId = c.var.user.id;
        const {
          editedAt,
          normDisclaimerHidden,
          fridgeEnded,
          timeZone,
          ...fields
        } = c.req.valid('json');
        const changes = Object.entries(fields)
          .filter(([, v]) => v !== undefined)
          // SQLite has no booleans or arrays.
          .map(([k, v]) => [
            COLUMNS[k] ?? k,
            typeof v === 'boolean'
              ? +v
              : Array.isArray(v)
                ? JSON.stringify([...new Set(v)])
                : v,
          ]);
        db.transaction(() => {
          // The device's zone, not an edit: no last-edit-wins and no settingsRev, so two devices
          // in different zones do not bounce settings through sync (ADR-0027 §4).
          if (timeZone)
            db.prepare('UPDATE users SET time_zone = ? WHERE id = ?').run(
              timeZone,
              userId,
            );
          // Only ever set, so it cannot conflict and an old offline edit must not lose it.
          if (normDisclaimerHidden)
            db.prepare(
              'UPDATE users SET norm_disclaimer_hidden = 1, settings_rev = ? WHERE id = ? AND norm_disclaimer_hidden = 0',
            ).run(bumpRev(db, userId), userId);
          // Only ever cleared here, so the same goes for it (ADR-0082).
          if (fridgeEnded === null)
            db.prepare(
              'UPDATE users SET fridge_ended = NULL, settings_rev = ? WHERE id = ? AND fridge_ended IS NOT NULL',
            ).run(bumpRev(db, userId), userId);
          if (!changes.length) return;
          const { settings_edited_at: stored } = db
            .prepare('SELECT settings_edited_at FROM users WHERE id = ?')
            .get(userId) as { settings_edited_at: number | null };
          // Clamp to server time: a device with its clock ahead must not freeze settings.
          const now = Date.now();
          const at = Math.min(editedAt ?? now, now);
          // An offline edit made before the stored one loses (last edit wins); a future stored
          // time, written before clamping existed, blocks nothing.
          if (stored !== null && stored <= now && at < stored) return;
          // Keys come from the zod schema, never from the client, so interpolating them is safe.
          const set = changes.map(([k]) => `${k} = ?`).join(', ');
          db.prepare(
            `UPDATE users SET ${set}, settings_edited_at = ?, settings_rev = ? WHERE id = ?`,
          ).run(...changes.map(([, v]) => v), at, bumpRev(db, userId), userId);
        })();
        return c.json(read(userId));
      },
    );
}
