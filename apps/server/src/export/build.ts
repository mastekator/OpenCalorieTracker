import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { Database } from 'better-sqlite3';
import {
  type Micros,
  DRINKS_CSV_HEADER,
  ENERGY_CSV_HEADER,
  MEALS_CSV_HEADER,
  OCT_EXPORT_VERSION,
  SUPPLEMENT_DOSES_CSV_HEADER,
  SUPPLEMENTS_CSV_HEADER,
  WEIGHINGS_CSV_HEADER,
  type ExportQuery,
  type OctExport,
  type OctExportMeal,
} from '@oct/shared';
import { readSettings } from '../account/routes.js';
import {
  toDrink,
  toDrinkEntry,
  type DrinkRow,
  type EntryRow,
} from '../drinks/routes.js';
import { toItem, type FridgeRow } from '../fridge/routes.js';
import { photoPath, type PhotoSize } from '../photos/store.js';
import { expiredDrinkPhotos } from '../photos/sweep.js';
import { readProfile } from '../profile/norm.js';
import {
  toDose,
  toSupplement,
  type DoseRow,
  type SupplementRow,
} from '../supplements/routes.js';
import { toDish, readyRows } from '../recipes/ready.js';
import { appVersion } from '../version.js';
import { zipSize, type ZipEntry } from './zip.js';

interface Row {
  mealId: number;
  clientId: string;
  localDate: string;
  eatenAt: number;
  tzOffsetMin: number;
  mealType: OctExportMeal['mealType'];
  photoId: string | null;
  photoFull: number;
  photoExpiresAt: number | null;
  name: string;
  /** Null only for a 'quick' dish. */
  grams: number | null;
  unit: 'g' | 'ml' | null;
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  source: OctExportMeal['dishes'][number]['source'];
  illustration: OctExportMeal['dishes'][number]['illustration'] | null;
  foodId: string | null;
  micros: string | null;
  partId: string | null;
  partName: string | null;
  partIllustration: OctExportMeal['dishes'][number]['illustration'] | null;
}

/** What GET /export streams and GET /export/summary reports (ADR-0026 §2–3). */
export interface ExportPlan {
  days: number;
  dishes: number;
  photos: number;
  bytes: number;
  /** JSON without photos is sent as is, everything else as a ZIP of these entries. */
  json?: Buffer;
  entries: ZipEntry[];
}

const BOM = '\ufeff';

/** RFC 4180: quote a field holding a comma, a quote or a line break; double the quotes. Text that a spreadsheet would run as a formula gets a leading `'`. */
export const csvField = (v: string | number | null) => {
  const s =
    typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
const csvLine = (fields: (string | number | null)[]) =>
  fields.map(csvField).join(',') + '\r\n';

const isoDateTime = (ms: number) => new Date(ms).toISOString();

/** Reads the user's diary for `q` and lays out the export; the database is read in one synchronous pass. */
export async function planExport(
  db: Database,
  dataDir: string,
  userId: number,
  q: ExportQuery,
  now: Date,
): Promise<ExportPlan> {
  const period = q.from && q.to ? { from: q.from, to: q.to } : null;
  const params = { userId, from: period?.from ?? null, to: period?.to ?? null };
  const inPeriod = (col: string) =>
    `(@from IS NULL OR ${col} BETWEEN @from AND @to)`;

  // shortcut: the text part is built in memory (a few MB for years of meals); stream it if diaries get far bigger.
  const meals: OctExportMeal[] = [];
  // Meals with a photo; `full` is false once the full photo expired.
  const withPhoto: { meal: { photo?: string }; id: string; full: boolean }[] =
    [];
  let dishes = 0;
  let last: number | undefined;
  for (const r of db
    .prepare(
      `SELECT m.id AS mealId, m.client_id AS clientId, m.local_date AS localDate, m.eaten_at AS eatenAt,
         m.tz_offset_min AS tzOffsetMin, m.meal_type AS mealType, m.photo_id AS photoId,
         m.photo_full AS photoFull, m.photo_expires_at AS photoExpiresAt,
         i.name, i.grams, i.unit, i.kcal, i.protein_g AS proteinG, i.fat_g AS fatG,
         i.carbs_g AS carbsG, i.source, i.illustration, i.food_id AS foodId, i.micros,
         i.part_of_id AS partId, i.part_of_name AS partName, i.part_of_illustration AS partIllustration
       FROM meals m JOIN meal_items i ON i.meal_id = m.id
       WHERE m.user_id = @userId AND ${inPeriod('m.local_date')}
       ORDER BY m.local_date, m.eaten_at, m.id, i.position`,
    )
    .iterate(params) as IterableIterator<Row>) {
    if (r.mealId !== last) {
      last = r.mealId;
      const meal: OctExportMeal = {
        clientId: r.clientId,
        localDate: r.localDate,
        eatenAt: isoDateTime(r.eatenAt),
        tzOffsetMin: r.tzOffsetMin,
        mealType: r.mealType,
        dishes: [],
      };
      meals.push(meal);
      if (r.photoId)
        withPhoto.push({
          meal,
          id: r.photoId,
          // An expired full photo the sweep has not removed yet counts as gone.
          full:
            r.photoFull === 1 &&
            (r.photoExpiresAt === null || r.photoExpiresAt > now.getTime()),
        });
    }
    dishes++;
    meals.at(-1)!.dishes.push({
      name: r.name,
      grams: r.grams,
      unit: r.unit,
      kcal: r.kcal,
      proteinG: r.proteinG,
      fatG: r.fatG,
      carbsG: r.carbsG,
      source: r.source,
      // Only a choice made by hand; the automatic one follows from the name.
      ...(r.illustration ? { illustration: r.illustration } : {}),
      ...(r.foodId ? { foodId: r.foodId } : {}),
      ...(r.micros ? { micros: JSON.parse(r.micros) as Micros } : {}),
      ...(r.partId && r.partName
        ? {
            partOf: {
              id: r.partId,
              name: r.partName,
              ...(r.partIllustration && { illustration: r.partIllustration }),
            },
          }
        : {}),
    });
  }
  const weighings = db
    .prepare(
      `SELECT date, weight_kg AS weightKg, body_fat_pct AS bodyFatPct FROM weighings
       WHERE user_id = @userId AND weight_kg IS NOT NULL AND ${inPeriod('date')} ORDER BY date`,
    )
    .all(params) as OctExport['weighings'];
  const energyDays = (
    db
      .prepare(
        `SELECT date, active_kcal AS activeKcal, final FROM energy_days
       WHERE user_id = @userId AND active_kcal IS NOT NULL AND ${inPeriod('date')} ORDER BY date`,
      )
      .all(params) as { date: string; activeKcal: number; final: number }[]
  ).map((e) => ({ ...e, final: e.final === 1 }));
  // `deleted: undefined` drops the key from the JSON.
  // The whole group decides, entries outside the period too (ADR-0091 §3).
  const expiredShots = new Set(
    expiredDrinkPhotos(db, now.getTime(), userId).map((p) => p.photoId),
  );
  const drinkEntries = (
    db
      .prepare(
        `SELECT * FROM drink_entries
         WHERE user_id = @userId AND deleted = 0 AND ${inPeriod('date')} ORDER BY date, taken_at, id`,
      )
      .all(params) as EntryRow[]
  ).map((r) => {
    const { photo, ...e } = toDrinkEntry(r);
    const entry: Omit<typeof e, 'deleted'> & {
      deleted?: undefined;
      photo?: string;
    } = {
      ...e,
      deleted: undefined,
      healthId: undefined,
      healthEdited: undefined,
    };
    if (photo)
      withPhoto.push({
        meal: entry,
        id: photo.id,
        full: photo.full && !expiredShots.has(photo.id),
      });
    return entry;
  });
  // Own drinks and goals are settings, exported whole: a period's first-day goal may come from an earlier row.
  const drinks = (
    db
      .prepare(
        'SELECT * FROM drinks WHERE user_id = ? AND deleted = 0 ORDER BY id',
      )
      .all(userId) as DrinkRow[]
  ).map((r) => {
    const { photoId, ...d } = toDrink(r);
    // `undefined` drops the key from the JSON.
    const drink = {
      key: `custom:${r.id}`,
      ...d,
      id: undefined,
      deleted: undefined,
      updatedAt: undefined,
    } as NonNullable<OctExport['drinks']>[number];
    // Kept whole like a recipe's (ADR-0046 §1); goes to the ZIP like a meal's.
    if (photoId) withPhoto.push({ meal: drink, id: photoId, full: true });
    return drink;
  });
  const waterGoals = db
    .prepare(
      'SELECT from_date AS fromDate, goal_ml AS goalMl FROM water_goals WHERE user_id = ? ORDER BY from_date',
    )
    .all(userId) as NonNullable<OctExport['waterGoals']>;
  // The list is settings, exported whole with stopped ones; deleted supplements are gone from the table.
  const supplements = (
    db
      .prepare(
        'SELECT * FROM supplements WHERE user_id = ? ORDER BY position, id',
      )
      .all(userId) as SupplementRow[]
  ).map((r) => ({ ...toSupplement(r), rev: undefined }));
  const supplementDoses = (
    db
      .prepare(
        `SELECT * FROM supplement_doses
         WHERE user_id = @userId AND deleted = 0 AND ${inPeriod('date')} ORDER BY date, taken_at, id`,
      )
      .all(params) as DoseRow[]
  ).map((r) => ({ ...toDose(r), clientId: undefined, deleted: undefined }));
  const { profile, manual, diet } = readProfile(db, userId);
  const settings = readSettings(db, userId);
  // Kitchen state as of now, not by period. Cooks are left out: without recipes they mean
  // nothing, and a dish's leftovers follow from initialG + adjustG and the meals (OCT-886).
  const fridgeItems = (
    db
      .prepare(
        'SELECT * FROM fridge_items WHERE user_id = ? AND deleted_at IS NULL ORDER BY id',
      )
      .all(userId) as FridgeRow[]
  ).map((r) => ({ ...toItem(r), deletedAt: undefined, fridgeRev: undefined }));
  // The file keeps its own two fields; adjustG also holds what others took (ADR-0075 §5).
  const readyDishes = readyRows(
    db,
    userId,
    'd.user_id = ? ORDER BY d.id',
    userId,
  ).map((r) => {
    const { poolG, ...dish } = toDish(r);
    return { ...dish, initialG: r.initial_g, adjustG: poolG - r.initial_g };
  });

  // Counted even without photos=1, so the screen can warn before the switch is on.
  const photos = new Map<string, ZipEntry>();
  for (const { meal, id, full } of withPhoto) {
    const sizes: PhotoSize[] = full ? ['full', 'preview'] : ['preview'];
    for (const size of sizes) {
      const path = photoPath(dataDir, userId, id, size);
      const st = path && (await stat(path).catch(() => null));
      if (!path || !st) continue;
      const name = `photos/${id}.${size === 'full' ? 'jpg' : 'webp'}`;
      if (q.photos === '1') meal.photo = name;
      // By name: drink entries of one shot share the file.
      photos.set(name, {
        name,
        size: st.size,
        data: () => createReadStream(path),
      });
      break;
    }
  }

  const text: { name: string; data: Buffer }[] = [];
  if (q.format === 'json') {
    const file: OctExport = {
      format: 'oct-export',
      version: OCT_EXPORT_VERSION,
      exportedAt: now.toISOString(),
      app: appVersion,
      period,
      profile,
      diet,
      norm: manual,
      settings: {
        locale: settings.locale,
        theme: settings.theme,
        units: settings.units,
        offEnabled: settings.offEnabled,
        waterEnabled: settings.waterEnabled,
        hiddenDrinks: settings.hiddenDrinks,
        microsEnabled: settings.microsEnabled,
        reportWeight: settings.reportWeight,
        reportBody: settings.reportBody,
        reportActivity: settings.reportActivity,
        reportProfile: settings.reportProfile,
        supplementsEnabled: settings.supplementsEnabled,
        favoriteDrinks: settings.favoriteDrinks,
        checkinExplainEnabled: settings.checkinExplainEnabled,
      },
      meals,
      weighings,
      energyDays,
      drinkEntries,
      drinks,
      waterGoals,
      supplements,
      supplementDoses,
      fridgeItems,
      readyDishes,
    };
    text.push({
      name: 'oct-export.json',
      data: Buffer.from(JSON.stringify(file)),
    });
  } else {
    let csv = BOM + csvLine([...MEALS_CSV_HEADER]);
    for (const m of meals) {
      // Local time on the device: eatenAt shifted by its offset, read as UTC.
      const time = new Date(Date.parse(m.eatenAt) + m.tzOffsetMin * 60_000)
        .toISOString()
        .slice(11, 16);
      for (const d of m.dishes)
        csv += csvLine([
          m.localDate,
          time,
          m.mealType,
          d.name,
          d.grams,
          d.unit,
          d.kcal,
          d.proteinG,
          d.fatG,
          d.carbsG,
          d.source,
          m.photo ?? '',
          d.partOf?.name ?? '',
        ]);
    }
    text.push({ name: 'meals.csv', data: Buffer.from(csv) });
    text.push({
      name: 'weighings.csv',
      data: Buffer.from(
        BOM +
          csvLine([...WEIGHINGS_CSV_HEADER]) +
          weighings
            .map((w) => csvLine([w.date, w.weightKg, w.bodyFatPct ?? '']))
            .join(''),
      ),
    });
    text.push({
      name: 'energy.csv',
      data: Buffer.from(
        BOM +
          csvLine([...ENERGY_CSV_HEADER]) +
          energyDays.map((e) => csvLine([e.date, e.activeKcal])).join(''),
      ),
    });
    // Entries keep no offset: local time in the account's zone, as the public API reads it.
    const hhmm = (iso: string) =>
      new Date(iso)
        .toLocaleTimeString('sv', { timeZone: settings.timeZone ?? undefined })
        .slice(0, 5);
    text.push({
      name: 'drinks.csv',
      data: Buffer.from(
        BOM +
          csvLine([...DRINKS_CSV_HEADER]) +
          drinkEntries
            .map((e) =>
              csvLine([
                e.date,
                hhmm(e.takenAt),
                e.name ?? e.drinkKey ?? '',
                e.ml,
                e.kcal,
                e.proteinG,
                e.fatG,
                e.carbsG,
                e.photo ?? '',
              ]),
            )
            .join(''),
      ),
    });
    const supplementName = new Map(supplements.map((s) => [s.id, s.name]));
    text.push(
      {
        name: 'supplements.csv',
        data: Buffer.from(
          BOM +
            csvLine([...SUPPLEMENTS_CSV_HEADER]) +
            supplements
              .map((s) =>
                csvLine([
                  s.name,
                  s.doseAmount,
                  s.doseUnit,
                  s.timesPerDay,
                  s.activeFrom,
                  s.stoppedOn,
                  s.note,
                ]),
              )
              .join(''),
        ),
      },
      {
        name: 'supplement_doses.csv',
        data: Buffer.from(
          BOM +
            csvLine([...SUPPLEMENT_DOSES_CSV_HEADER]) +
            supplementDoses
              .map((d) =>
                csvLine([
                  d.date,
                  hhmm(d.takenAt),
                  supplementName.get(d.supplementId) ?? '',
                  d.doseAmount,
                  d.doseUnit,
                ]),
              )
              .join(''),
        ),
      },
    );
  }

  const counts = {
    days: new Set([
      ...meals.map((m) => m.localDate),
      ...drinkEntries.map((e) => e.date),
    ]).size,
    dishes,
    photos: photos.size,
  };
  if (q.format === 'json' && q.photos === '0')
    return {
      ...counts,
      bytes: text[0]!.data.length,
      json: text[0]!.data,
      entries: [],
    };
  const entries: ZipEntry[] = [
    ...text.map(({ name, data }) => ({
      name,
      size: data.length,
      data: () => [data],
    })),
    ...(q.photos === '1' ? photos.values() : []),
  ];
  return { ...counts, bytes: zipSize(entries), entries };
}
