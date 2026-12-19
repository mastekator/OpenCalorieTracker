import {
  bodyFatPctSchema,
  round1,
  weightKgSchema,
  type HealthWeighing,
} from '@oct/shared';
import type { HealthSample, OwnSample } from '@oct/health';

/** Local dates `YYYY-MM-DD`: read from Health since `readFrom`, write to it since `writeFrom`. */
export type WeighingWindow = {
  readFrom: string;
  writeFrom: string;
  today: string;
};

export type WeighingPlan = {
  /** Into the weight log through the outbox, with the weight sample's id. */
  put: {
    date: string;
    weightKg: number;
    bodyFatPct: number | null;
    healthId: string;
  }[];
  /** Deleted in Health: the unedited weighing from it goes. */
  del: { date: string; healthId: string }[];
  /** The app's own samples (`oct:`) to write and to erase, by type. */
  write: { weight: OwnSample[]; bodyFat: OwnSample[] };
  erase: { weight: string[]; bodyFat: string[] };
  /** Ids of the day samples planned against: next time only new ones go into empty days. */
  seen: string[];
};

const localDate = (iso: string) => new Date(iso).toLocaleDateString('sv');

/** The day's last sample whose value the manual entry accepts (AC-1.5, AC-1.11), by local date. */
function lastByDay(samples: HealthSample[], valid: (v: number) => boolean) {
  const days = new Map<string, HealthSample>();
  for (const s of samples) {
    const value = round1(s.value);
    if (valid(value)) days.set(localDate(s.time), { ...s, value });
  }
  return days;
}

function* dates(from: string, to: string) {
  for (
    const d = new Date(`${from}T12:00:00`);
    d.toLocaleDateString('sv') <= to;
    d.setDate(d.getDate() + 1)
  )
    yield d.toLocaleDateString('sv');
}

/**
 * Weighings both ways (ADR-0066 §4). A typed or edited weighing wins over Health; a day whose
 * sample was already `seen` is not filled again, so a weighing the user deleted stays deleted
 * (the server checks both once more).
 */
export function planWeighings(
  samples: { weight: HealthSample[]; bodyFat: HealthSample[] },
  local: HealthWeighing[],
  window: WeighingWindow,
  seen: ReadonlySet<string> = new Set(),
  /** Reading is known to be allowed (Android, checked before and after the read): empty means none. */
  known = { weight: false, bodyFat: false },
): WeighingPlan {
  const weights = lastByDay(
    samples.weight,
    (v) => weightKgSchema.safeParse(v).success,
  );
  const fats = lastByDay(
    samples.bodyFat,
    (v) => bodyFatPctSchema.safeParse(v).success,
  );
  // An empty read may be a refused one: then what is known stays.
  const weightRead = weights.size > 0 || known.weight;
  const fatRead = fats.size > 0 || known.bodyFat;
  const rows = new Map(local.map((w) => [w.date, w]));
  const plan: WeighingPlan = {
    put: [],
    del: [],
    write: { weight: [], bodyFat: [] },
    erase: { weight: [], bodyFat: [] },
    seen: [],
  };
  for (const date of dates(window.readFrom, window.today)) {
    const row = rows.get(date);
    // From this device's Health only: another device's weighing is neither deleted nor replaced.
    const fromHealth =
      row?.healthId && !row.healthEdited && seen.has(row.healthId);
    const weight = weights.get(date);
    if (!weight) {
      if (fromHealth && weightRead)
        plan.del.push({ date, healthId: row.healthId! });
      continue;
    }
    plan.seen.push(weight.id);
    const bodyFatPct = fatRead
      ? (fats.get(date)?.value ?? null)
      : (row?.bodyFatPct ?? null);
    if (
      row
        ? fromHealth &&
          (row.healthId !== weight.id ||
            row.weightKg !== weight.value ||
            (row.bodyFatPct ?? null) !== bodyFatPct)
        : !seen.has(weight.id)
    )
      plan.put.push({
        date,
        weightKg: weight.value,
        bodyFatPct,
        healthId: weight.id,
      });
  }
  // What was seen is kept then, so own weighings stay own.
  if (!weightRead) plan.seen = [...seen];
  for (const date of dates(window.writeFrom, window.today)) {
    const row = rows.get(date);
    const id = `oct:w:${date}`;
    // Only weighings entered in OCT go to Health (AC-1.14); one without a rev waits for the server.
    if (row && !row.healthId && row.rev === undefined) continue;
    if (!row || row.healthId) {
      plan.erase.weight.push(id);
      plan.erase.bodyFat.push(`${id}:fat`);
      continue;
    }
    const time =
      row.updatedAt && localDate(row.updatedAt) === date
        ? row.updatedAt
        : new Date(`${date}T12:00:00`).toISOString();
    const version = row.rev!;
    plan.write.weight.push({ id, version, time, value: row.weightKg });
    if (row.bodyFatPct == null) plan.erase.bodyFat.push(`${id}:fat`);
    else
      plan.write.bodyFat.push({
        id: `${id}:fat`,
        version,
        time,
        value: row.bodyFatPct,
      });
  }
  return plan;
}
