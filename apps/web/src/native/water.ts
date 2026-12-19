import { DRINK_ML, type DrinkEntry } from '@oct/shared';
import type { HealthSample, OwnSample } from '@oct/health';

export type WaterPlan = {
  /** Into the diary through the outbox, `clientId = healthId`. */
  create: { healthId: string; ml: number; takenAt: string; date: string }[];
  /** Deleted in Health: the unedited entry from it goes. */
  del: { clientId: string; healthId: string }[];
  /** The app's own water (`oct:d:<clientId>`) to write and to erase. */
  write: OwnSample[];
  erase: string[];
  /** Ids of the samples planned against: one the user deleted in OCT is not logged again. */
  seen: string[];
  /** Own ids now in Health, as far as this plan knows: what a later pass may have to erase. */
  written: string[];
};

const ownId = (clientId: string) => `oct:d:${clientId}`;

/**
 * Water both ways (ADR-0066 §4): only entries with `drinkKey = 'water'` go to Health; other
 * apps' samples of the window come in. Our own samples are never read back (`oct:`), so nothing
 * doubles. `from` is the window's first local date; `emptyKnown`: an empty read means none is there
 * (iOS may hide a refused read as an empty one); `written` — own ids written by earlier passes.
 */
export function planWater(
  samples: HealthSample[],
  local: DrinkEntry[],
  from: string,
  emptyKnown: boolean,
  seen: ReadonlySet<string> = new Set(),
  written: readonly string[] = [],
): WaterPlan {
  const ids = new Set(local.map((e) => e.clientId));
  const plan: WaterPlan = {
    create: [],
    del: [],
    write: [],
    erase: [],
    seen: [],
    written: [],
  };
  for (const s of samples) {
    const ml = Math.round(s.value);
    if (ml < DRINK_ML.min || ml > DRINK_ML.max) continue;
    plan.seen.push(s.id);
    if (!ids.has(s.id) && !seen.has(s.id))
      plan.create.push({
        healthId: s.id,
        ml,
        takenAt: s.time,
        date: new Date(s.time).toLocaleDateString('sv'),
      });
  }
  // A maybe-refused empty read keeps what was seen: water deleted in OCT does not come back later.
  if (!samples.length && !emptyKnown) plan.seen = [...seen];
  const inHealth = new Set(samples.map((s) => s.id));
  const own = new Set<string>();
  const pending = new Set<string>();
  // The read starts at this local midnight; after a time zone change an entry dated `from` may be earlier.
  const start = new Date(`${from}T00:00`).getTime();
  for (const e of local) {
    if (e.date < from || Date.parse(e.takenAt) < start) {
      // Out of the window (or of the read): left in Health as it is, and no longer tracked.
      if (!e.healthId && e.drinkKey === 'water') own.add(ownId(e.clientId));
      continue;
    }
    // Only a sample this device saw in its own Health: another device's entry is never deleted.
    if (
      e.healthId &&
      !e.healthEdited &&
      seen.has(e.healthId) &&
      !inHealth.has(e.healthId)
    ) {
      if (samples.length || emptyKnown)
        plan.del.push({ clientId: e.clientId, healthId: e.healthId });
      continue;
    }
    if (e.healthId || e.drinkKey !== 'water' || e.deleted) continue;
    const id = ownId(e.clientId);
    own.add(id);
    // One without a rev waits for the server; an earlier copy of it stays.
    if (e.rev === undefined) pending.add(id);
    else plan.write.push({ id, version: e.rev, time: e.takenAt, value: e.ml });
  }
  plan.erase = written.filter((id) => !own.has(id));
  plan.written = [
    ...plan.write.map((w) => w.id),
    ...written.filter((id) => pending.has(id)),
  ];
  return plan;
}
