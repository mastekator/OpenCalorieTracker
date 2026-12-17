import type { Database } from 'better-sqlite3';
import {
  round1,
  WEIGHT_KG,
  weightToKg,
  type WeighingMapping,
  type WeighingPreview,
  type WeighingRowReason,
} from '@oct/shared';
import { ApiError } from '../http/errors.js';
import { importWeighing, syncProfileWeight } from '../weight/store.js';
import { COMMIT_BATCH } from './commit.js';
import { dataRows } from './draft.js';
import {
  dateParts,
  guessDateOrder,
  parseDate,
  parseNumber,
  parseTime,
} from './rules.js';

const FAT = { min: 3, max: 60 };

// Header words of scale apps' exports, RU/EN.
const HEADERS: [keyof WeighingMapping['columns'], RegExp][] = [
  ['date', /^(date|day|дата|день)(?!\p{L})/iu],
  ['time', /^(time|время)(?!\p{L})/iu],
  ['weight', /^(body\s*)?(weight|вес|масса тела)(?!\p{L})/iu],
  // Not «Fat mass (kg)»: only the percentage is imported.
  ['fat', /^(body[\s_]*fat|fat|жир)(?!.*(mass|масса|kg|кг|lb))/iu],
];

/** The guessed columns and unit of a weighings CSV: pounds when the weight header says so. */
export function guessWeighingColumns(headers: string[]) {
  const columns: Partial<WeighingMapping['columns']> = {};
  for (const [key, re] of HEADERS) {
    const i = headers.findIndex((h) => re.test(h.trim()));
    if (i >= 0) columns[key] = i;
  }
  const weight = columns.weight === undefined ? '' : headers[columns.weight]!;
  const unit: WeighingMapping['unit'] = /\blbs?\b|pound|фунт/i.test(weight)
    ? 'lb'
    : 'kg';
  return { columns, unit };
}

export interface WeighingRecord {
  date: string;
  weightKg: number;
  bodyFatPct: number | null;
}

/**
 * The file's weighings, one per day: the earliest by time; rows without a time keep the first in
 * the file. Days after `maxDate` are errors of their rows; fat outside 3–60 % is dropped, the
 * weight stays. The same for the preview and the commit.
 */
export async function weighingRecords(
  path: string,
  mapping: WeighingMapping,
  maxDate: string,
) {
  const { columns } = mapping;
  let dateOrder = mapping.dateOrder;
  let ambiguousDates = false;
  if (!dateOrder) {
    const dates = async function* () {
      for await (const { row } of dataRows(path)) yield row[columns.date] ?? '';
    };
    ({ order: dateOrder, ambiguous: ambiguousDates } =
      await guessDateOrder(dates()));
  }
  const days = new Map<
    string,
    { record: WeighingRecord; time: string | null }
  >();
  // Days with more than one weighing in the file: the preview says the earliest is taken.
  const repeated = new Set<string>();
  const unrecognized: WeighingPreview['unrecognized'] = { count: 0, rows: [] };
  const fatOutOfRange: WeighingPreview['fatOutOfRange'] = {
    count: 0,
    rows: [],
  };
  const fail = (line: number, reason: WeighingRowReason) => {
    unrecognized.count++;
    if (unrecognized.rows.length < 50) unrecognized.rows.push({ line, reason });
  };
  for await (const { line, row } of dataRows(path)) {
    const cell = (i: number | undefined) =>
      i === undefined ? '' : (row[i] ?? '').trim();
    const dateText = cell(columns.date);
    if (!dateText) {
      fail(line, 'no_date');
      continue;
    }
    const date = parseDate(dateText, dateOrder);
    if (!date) {
      fail(line, 'bad_date');
      continue;
    }
    if (date > maxDate) {
      fail(line, 'future_date');
      continue;
    }
    const weight = parseNumber(cell(columns.weight), mapping.decimal);
    if (weight === null) {
      fail(line, 'no_weight');
      continue;
    }
    // As the app stores a typed weight, so 150 lb reads back as 150.0 lb.
    const weightKg = weightToKg(
      weight,
      mapping.unit === 'lb' ? 'us' : 'metric',
    );
    if (weightKg < WEIGHT_KG.min || weightKg > WEIGHT_KG.max) {
      fail(line, 'weight_out_of_range');
      continue;
    }
    const fatText = cell(columns.fat);
    let bodyFatPct: number | null = null;
    if (fatText) {
      const fat = parseNumber(fatText.replace(/\s*%$/, ''), mapping.decimal);
      if (fat !== null && fat >= FAT.min && fat <= FAT.max)
        bodyFatPct = round1(fat);
      else {
        fatOutOfRange.count++;
        if (fatOutOfRange.rows.length < 50) fatOutOfRange.rows.push({ line });
      }
    }
    const time =
      parseTime(cell(columns.time)) ??
      parseTime(dateParts(dateText)?.rest ?? '');
    const kept = days.get(date);
    if (kept) repeated.add(date);
    if (!kept || (time && kept.time && time < kept.time))
      days.set(date, { record: { date, weightKg, bodyFatPct }, time });
  }
  const records = [...days.values()]
    .map((d) => d.record)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  return {
    records,
    unrecognized,
    fatOutOfRange,
    ambiguousDates,
    sameDay: repeated.size,
  };
}

/** Days that already have a weighing; a deleted day is free. */
const liveDays = (db: Database, userId: number) =>
  new Set(
    db
      .prepare(
        'SELECT date FROM weighings WHERE user_id = ? AND weight_kg IS NOT NULL',
      )
      .pluck()
      .all(userId) as string[],
  );

export const weighingMappingOf = (mapping: unknown) => {
  if (!mapping) throw new ApiError(400, 'validation_failed');
  return mapping as WeighingMapping;
};

/** The preview of a weighings draft (ADR-0065 §4): reads the file again, writes nothing. */
export async function previewWeighings(
  db: Database,
  userId: number,
  path: string,
  mapping: WeighingMapping,
  maxDate: string,
): Promise<WeighingPreview> {
  const { records, ...rest } = await weighingRecords(path, mapping, maxDate);
  const live = liveDays(db, userId);
  const fresh = records.filter((r) => !live.has(r.date));
  return {
    period: records.length
      ? { from: records[0]!.date, to: records.at(-1)!.date }
      : null,
    weighings: fresh.length,
    withFat: fresh.filter((r) => r.bodyFatPct !== null).length,
    existingDays: records.length - fresh.length,
    first: fresh.slice(0, 10),
    ...rest,
  };
}

/**
 * Writes the weighings of import `importId` in batches; a repeat writes nothing twice. The profile
 * weight follows once at the end. Returns the weighings the import holds.
 */
export async function commitWeighings(
  db: Database,
  userId: number,
  importId: number,
  records: WeighingRecord[],
) {
  const write = db.transaction((batch: WeighingRecord[]) => {
    for (const r of batch)
      importWeighing(db, userId, importId, r.date, r.weightKg, r.bodyFatPct);
  });
  for (let i = 0; i < records.length; i += COMMIT_BATCH) {
    write(records.slice(i, i + COMMIT_BATCH));
    await new Promise(setImmediate);
  }
  db.transaction(() => syncProfileWeight(db, userId))();
  return db
    .prepare(
      'SELECT count(*) FROM weighings WHERE user_id = ? AND import_id = ? AND weight_kg IS NOT NULL',
    )
    .pluck()
    .get(userId, importId) as number;
}
