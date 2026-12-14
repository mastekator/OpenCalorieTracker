import type { Database } from 'better-sqlite3';
import { Hono } from 'hono';
import {
  addDays,
  doseComposition,
  dosePaired,
  doseInputSchema,
  SUPPLEMENTS_LIMIT,
  supplementCreateSchema,
  supplementOrderSchema,
  supplementPatchSchema,
  type CompositionRow,
  type Dose,
  type DoseInput,
  type Supplement,
  type SupplementUnit,
} from '@oct/shared';
import type { AppDeps } from '../app.js';
import { requireUser, type AuthEnv } from '../auth/session.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { serverToday } from '../profile/routes.js';
import { markMcpWrite } from '../mcp/mark.js';
import { bumpRev } from '../sync/rev.js';

export interface SupplementRow {
  id: number;
  name: string;
  dose_amount: number | null;
  dose_unit: SupplementUnit | null;
  times_per_day: number | null;
  note: string | null;
  barcode: string | null;
  /** JSON CompositionRow[]; null — none. */
  composition: string | null;
  position: number;
  active_from: string;
  stopped_on: string | null;
  rev: number;
}

export interface DoseRow {
  client_id: string;
  supplement_id: number;
  date: string;
  taken_at: number;
  dose_amount: number | null;
  dose_unit: SupplementUnit | null;
  /** JSON snapshot at insert; null — none. */
  composition: string | null;
  deleted: 0 | 1;
  rev: number;
}

const readComposition = (json: string | null) =>
  json === null ? null : (JSON.parse(json) as CompositionRow[]);
const writeComposition = (rows: CompositionRow[] | null | undefined) =>
  rows ? JSON.stringify(rows) : null;

export const toSupplement = (r: SupplementRow): Supplement => ({
  id: r.id,
  name: r.name,
  doseAmount: r.dose_amount,
  doseUnit: r.dose_unit,
  timesPerDay: r.times_per_day,
  note: r.note,
  barcode: r.barcode,
  composition: readComposition(r.composition),
  position: r.position,
  activeFrom: r.active_from,
  stoppedOn: r.stopped_on,
  rev: r.rev,
});

export const toDose = (r: DoseRow): Dose => ({
  clientId: r.client_id,
  supplementId: r.supplement_id,
  date: r.date,
  takenAt: new Date(r.taken_at).toISOString(),
  doseAmount: r.dose_amount,
  doseUnit: r.dose_unit,
  composition: readComposition(r.composition),
  deleted: r.deleted === 1,
});

/** Today + 1: the device may already be in tomorrow (as weighings and drinks). */
const checkDate = (date: string) => {
  if (date > addDays(serverToday(), 1))
    throw new ApiError(400, 'validation_failed', [
      { path: ['date'], code: 'date_in_future' },
    ]);
};

/** The supplement list (online only) and "taken" marks (offline queue), ADR-0025 §3; reads come through /api/sync. */
/** Supplement lookups and dose marks shared by the routes and MCP (ADR-0062 §5). */
export function supplementStore(db: Database) {
  const find = (userId: number, id: string | number) =>
    db
      .prepare('SELECT * FROM supplements WHERE id = ? AND user_id = ?')
      .get(Number(id) || 0, userId) as SupplementRow | undefined;
  const findDose = (userId: number, clientId: string) =>
    db
      .prepare(
        'SELECT * FROM supplement_doses WHERE user_id = ? AND client_id = ?',
      )
      .get(userId, clientId) as DoseRow | undefined;

  /** Marks a dose; a replay of the same clientId gets the mark it already made. */
  const addDose = (userId: number, input: DoseInput, mcpKey?: string) => {
    const existing = findDose(userId, input.clientId);
    if (existing) return { dose: toDose(existing), created: false };
    checkDate(input.date);
    // A stopped supplement takes marks too: past days (AC-5.4).
    const s = find(userId, input.supplementId);
    if (!s) throw new ApiError(404, 'not_found');
    // The dose at the mark time; old queued marks without it get the current one.
    const doseAmount =
      'doseAmount' in input ? (input.doseAmount ?? null) : s.dose_amount;
    const doseUnit =
      'doseUnit' in input ? (input.doseUnit ?? null) : s.dose_unit;
    db.transaction(() => {
      const rev = bumpRev(db, userId);
      db.prepare(
        `INSERT INTO supplement_doses (user_id, supplement_id, client_id, date, taken_at,
         dose_amount, dose_unit, composition, rev) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        userId,
        s.id,
        input.clientId,
        input.date,
        Date.parse(input.takenAt),
        doseAmount,
        doseUnit,
        // The server takes the snapshot: later edits of the composition leave this mark as is.
        writeComposition(
          doseComposition(
            readComposition(s.composition),
            { doseAmount: s.dose_amount, doseUnit: s.dose_unit },
            doseAmount,
            doseUnit,
          ),
        ),
        rev,
      );
      if (mcpKey !== undefined)
        markMcpWrite(db, userId, mcpKey, 'dose', input.clientId, rev);
    })();
    return { dose: toDose(findDose(userId, input.clientId)!), created: true };
  };

  /** Marks a live dose deleted; it stays for sync. */
  const deleteDose = (userId: number, clientId: string) =>
    db.transaction(() =>
      db
        .prepare(
          'UPDATE supplement_doses SET deleted = 1, rev = ? WHERE user_id = ? AND client_id = ?',
        )
        .run(bumpRev(db, userId), userId, clientId),
    )();

  return { find, findDose, addDose, deleteDose };
}

export function supplementRoutes({ db }: AppDeps) {
  const { find, findDose, addDose, deleteDose } = supplementStore(db);
  const activeIds = (userId: number) =>
    db
      .prepare(
        'SELECT id FROM supplements WHERE user_id = ? AND stopped_on IS NULL',
      )
      .pluck()
      .all(userId) as number[];
  /** Position after the last active one; 409 when the active list is full (AC-2.4). */
  const nextPosition = (userId: number) => {
    if (activeIds(userId).length >= SUPPLEMENTS_LIMIT)
      throw new ApiError(409, 'limit_reached');
    return (
      ((db
        .prepare(
          'SELECT max(position) FROM supplements WHERE user_id = ? AND stopped_on IS NULL',
        )
        .pluck()
        .get(userId) as number | null) ?? -1) + 1
    );
  };

  return (
    new Hono<AuthEnv>()
      .post(
        '/supplements',
        requireUser,
        validate('json', supplementCreateSchema),
        (c) => {
          const userId = c.var.user.id;
          const s = c.req.valid('json');
          checkDate(s.date);
          const now = Date.now();
          const id = db.transaction(
            () =>
              db
                .prepare(
                  `INSERT INTO supplements (user_id, name, dose_amount, dose_unit, times_per_day, note,
                 barcode, composition, position, active_from, rev, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                )
                .run(
                  userId,
                  s.name,
                  s.doseAmount,
                  s.doseUnit,
                  s.timesPerDay,
                  s.note,
                  s.barcode ?? null,
                  writeComposition(s.composition),
                  nextPosition(userId),
                  s.date,
                  bumpRev(db, userId),
                  now,
                  now,
                ).lastInsertRowid,
          )();
          return c.json(toSupplement(find(userId, Number(id))!), 201);
        },
      )
      // Before /supplements/:id, so "order" is not taken for an id.
      .put(
        '/supplements/order',
        requireUser,
        validate('json', supplementOrderSchema),
        (c) => {
          const userId = c.var.user.id;
          const { ids } = c.req.valid('json');
          db.transaction(() => {
            const active = new Set(activeIds(userId));
            if (
              new Set(ids).size !== ids.length ||
              ids.length !== active.size ||
              ids.some((id) => !active.has(id))
            )
              throw new ApiError(400, 'validation_failed', [
                { path: ['ids'], code: 'custom' },
              ]);
            const set = db.prepare(
              'UPDATE supplements SET position = ?, rev = ?, updated_at = ? WHERE id = ?',
            );
            const now = Date.now();
            ids.forEach((id, i) => set.run(i, bumpRev(db, userId), now, id));
          })();
          return c.body(null, 204);
        },
      )
      .patch(
        '/supplements/:id',
        requireUser,
        validate('json', supplementPatchSchema),
        (c) => {
          const userId = c.var.user.id;
          const row = find(userId, c.req.param('id'));
          if (!row) throw new ApiError(404, 'not_found');
          const { stopped, date, ...fields } = c.req.valid('json');
          checkDate(date);
          const next = { ...toSupplement(row), ...fields };
          if (!dosePaired(next))
            throw new ApiError(400, 'validation_failed', [
              { path: ['doseUnit'], code: 'custom' },
            ]);
          db.transaction(() => {
            let { position, active_from, stopped_on } = row;
            if (stopped === true && stopped_on === null) stopped_on = date;
            // Taken again: from today, at the end of the active list (ADR-0025 §1).
            // Stopped today by mistake: just undo the stop, the history and place stay.
            if (stopped === false && stopped_on !== null) {
              const end = nextPosition(userId); // checks the limit either way
              if (stopped_on !== date) {
                position = end;
                active_from = date;
              }
              stopped_on = null;
            }
            db.prepare(
              `UPDATE supplements SET name = ?, dose_amount = ?, dose_unit = ?, times_per_day = ?,
             note = ?, barcode = ?, composition = ?, position = ?, active_from = ?, stopped_on = ?, rev = ?, updated_at = ?
             WHERE id = ?`,
            ).run(
              next.name,
              next.doseAmount,
              next.doseUnit,
              next.timesPerDay,
              next.note,
              next.barcode ?? null,
              writeComposition(next.composition),
              position,
              active_from,
              stopped_on,
              bumpRev(db, userId),
              Date.now(),
              row.id,
            );
          })();
          return c.json(toSupplement(find(userId, row.id)!));
        },
      )
      .delete('/supplements/:id', requireUser, (c) => {
        const userId = c.var.user.id;
        // Idempotent: missing, already deleted or another user's → 204 with no change.
        const row = find(userId, c.req.param('id'));
        if (row)
          db.transaction(() => {
            // Its doses go by cascade; other devices drop them on the tombstone.
            db.prepare('DELETE FROM supplements WHERE id = ?').run(row.id);
            db.prepare(
              'INSERT INTO supplement_tombstones (user_id, supplement_id, rev) VALUES (?, ?, ?)',
            ).run(userId, row.id, bumpRev(db, userId));
          })();
        return c.body(null, 204);
      })
      .post(
        '/supplement-doses',
        requireUser,
        validate('json', doseInputSchema),
        (c) => {
          const { dose, created } = addDose(c.var.user.id, c.req.valid('json'));
          return c.json(dose, created ? 201 : 200);
        },
      )
      .delete('/supplement-doses/:clientId', requireUser, (c) => {
        const userId = c.var.user.id;
        const dose = findDose(userId, c.req.param('clientId'));
        // Idempotent; a mark gone with its supplement is gone too.
        if (dose && !dose.deleted) deleteDose(userId, dose.client_id);
        return c.body(null, 204);
      })
  );
}
