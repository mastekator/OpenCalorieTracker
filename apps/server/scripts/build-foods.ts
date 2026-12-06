// Builds data/foods.json from USDA FoodData Central CSVs and data/foods-ru.tsv (ADR-0042 §1–2). Manual, offline.
// Usage: pnpm --filter @oct/server build-foods <SR Legacy CSV dir> <Foundation Foods CSV dir>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  foodsFileSchema,
  MICRO_MAX_100,
  type Food,
  type MicroKey,
  type Micros,
  type PortionKind,
} from '@oct/shared';

const TSV_FILE = new URL('../data/foods-ru.tsv', import.meta.url);
const OUT_FILE = new URL('../data/foods.json', import.meta.url);

/** RFC 4180 CSV: quoted fields may hold commas, doubled quotes and newlines. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  const row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') field += text[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',' || c === '\n') {
      row.push(field);
      field = '';
      if (c === '\n') rows.push(row.splice(0));
    } else if (c !== '\r') field += c;
  }
  if (field || row.length) rows.push([...row, field]);
  const [head = [], ...body] = rows;
  return body.map((r) =>
    Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])),
  );
}

/** Words of a USDA household measure → our portion kind; a lower `rank` wins within the kind. */
const PORTION_WORDS: Record<string, [PortionKind, number]> = {
  cup: ['cup', 0],
  tbsp: ['tbsp', 0],
  tablespoon: ['tbsp', 0],
  tablespoons: ['tbsp', 0],
  tsp: ['tsp', 0],
  teaspoon: ['tsp', 0],
  slice: ['slice', 0],
  slices: ['slice', 1],
  serving: ['serving', 0],
  medium: ['piece', 0],
  piece: ['piece', 1],
  each: ['piece', 1],
  unit: ['piece', 1],
  item: ['piece', 1],
  whole: ['piece', 1],
  fruit: ['piece', 1],
  large: ['piece', 2],
  small: ['piece', 3],
};

/** The measure is the unit name, or the modifier's first word when the unit is "undetermined" (SR Legacy). */
export function portionKind(unit: string, modifier: string) {
  const word = (unit && unit !== 'undetermined' ? unit : modifier)
    .toLowerCase()
    .match(/^[a-z]+/)?.[0];
  return word ? PORTION_WORDS[word] : undefined;
}

export interface UsdaPortion {
  unit: string;
  modifier: string;
  amount: number;
  grams: number;
}

/** Nutrient amounts per 100 g by nutrient id. */
export type Nutrients = Map<string, number>;

/** Energy: Atwater general (1008), then specific (2048), then general for Foundation (2047). */
export const kcalOf = (n: Nutrients) =>
  n.get('1008') ?? n.get('2048') ?? n.get('2047');

/** USDA nutrient ids of our micros (ADR-0053 §3); the units match the key's. */
const MICRO_IDS: Record<MicroKey, string> = {
  fiberG: '1079',
  sodiumMg: '1093',
  potassiumMg: '1092',
  calciumMg: '1087',
  ironMg: '1089',
  magnesiumMg: '1090',
  vitCMg: '1162',
  vitDMcg: '1114',
};

const round = (x: number, step: number) => Math.round(x / step) * step;
const amount = (x: number) => +round(x, x < 10 ? 0.1 : 1).toFixed(1);
const ML_PER_CUP = 236.6;
const GLASS_ML = 250;

export interface TsvRow {
  fdcId: string;
  ru: string;
  en: string;
  per: 'g' | 'ml';
}

export function parseTsv(text: string): TsvRow[] {
  return text
    .split('\n')
    .slice(1)
    .filter((l) => l.trim())
    .map((l, i) => {
      const [fdcId = '', ru = '', en = '', per = ''] = l.split('\t');
      if (!/^\d+$/.test(fdcId) || !ru || !en || (per !== 'g' && per !== 'ml'))
        throw new Error(
          `foods-ru.tsv line ${i + 2}: expected fdc_id, ru, en, g|ml`,
        );
      return { fdcId, ru, en, per };
    });
}

/** Micros per 100 g/ml; no value, or a broken one above `MICRO_MAX_100`, leaves the key out. */
export function microsOf(nutrients: Nutrients, density: number) {
  const out: Micros = {};
  for (const [key, id] of Object.entries(MICRO_IDS) as [MicroKey, string][]) {
    const v = nutrients.get(id);
    if (v === undefined || !(v >= 0)) continue;
    const x = amount(v * density);
    if (x <= MICRO_MAX_100[key]) out[key] = x;
  }
  return Object.keys(out).length ? out : undefined;
}

export function buildFood(
  row: TsvRow,
  nutrients: Nutrients | undefined,
  portions: UsdaPortion[],
): Food {
  const kcal = nutrients && kcalOf(nutrients);
  const [protein, fat, carbs] = ['1003', '1004', '1005'].map((id) =>
    nutrients?.get(id),
  );
  if (
    kcal === undefined ||
    protein === undefined ||
    fat === undefined ||
    carbs === undefined
  )
    throw new Error(
      `usda:${row.fdcId} ${row.en}: no kcal, protein, fat or carbs`,
    );

  const best = new Map<PortionKind, { rank: number; grams: number }>();
  // The shortest modifier is the plainest measure ("cup" before "cup, chopped").
  for (const p of [...portions].sort(
    (a, b) => a.modifier.length - b.modifier.length,
  )) {
    const hit = portionKind(p.unit, p.modifier);
    if (!hit || !(p.amount > 0) || !(p.grams > 0)) continue;
    const [kind, rank] = hit;
    const prev = best.get(kind);
    if (!prev || rank < prev.rank)
      best.set(kind, { rank, grams: p.grams / p.amount });
  }
  // shortcut: a drink without a cup portion is taken as 1 g = 1 ml; upgrade if USDA density data is added.
  const density =
    row.per === 'ml' ? (best.get('cup')?.grams ?? ML_PER_CUP) / ML_PER_CUP : 1;
  if (row.per === 'ml') {
    best.delete('cup');
    best.set('glass', { rank: 0, grams: GLASS_ML * density });
  }
  const micros = microsOf(nutrients!, density);
  return {
    id: `usda:${row.fdcId}`,
    names: { en: row.en, ru: row.ru },
    kcal: Math.round(kcal * density),
    protein: +round(protein * density, 0.1).toFixed(1),
    fat: +round(fat * density, 0.1).toFixed(1),
    // Carbs "by difference" go slightly below 0 for pure meat in Foundation Foods.
    carbs: +round(Math.max(0, carbs) * density, 0.1).toFixed(1),
    per: row.per,
    portions: [...best].map(([kind, { grams }]) => ({
      kind,
      g: amount(grams / density),
    })),
    ...(micros && { micros }),
  };
}

/** Reads one FoodData Central CSV release, keeping only the wanted foods. */
function readRelease(dir: string, wanted: Set<string>) {
  const csv = (name: string) => parseCsv(readFileSync(join(dir, name), 'utf8'));
  const units = new Map(csv('measure_unit.csv').map((u) => [u.id!, u.name!]));
  const nutrients = new Map<string, Nutrients>();
  for (const n of csv('food_nutrient.csv')) {
    if (!wanted.has(n.fdc_id!) || n.amount === '') continue;
    if (!nutrients.has(n.fdc_id!)) nutrients.set(n.fdc_id!, new Map());
    nutrients.get(n.fdc_id!)!.set(n.nutrient_id!, Number(n.amount));
  }
  const portions = new Map<string, UsdaPortion[]>();
  for (const p of csv('food_portion.csv')) {
    if (!wanted.has(p.fdc_id!)) continue;
    if (!portions.has(p.fdc_id!)) portions.set(p.fdc_id!, []);
    portions.get(p.fdc_id!)!.push({
      unit: units.get(p.measure_unit_id!) ?? '',
      modifier: p.modifier!,
      amount: Number(p.amount || NaN),
      grams: Number(p.gram_weight || NaN),
    });
  }
  return { nutrients, portions };
}

function main([srDir, foundationDir]: string[]) {
  if (!srDir || !foundationDir) {
    console.error(
      'Usage: build-foods <SR Legacy CSV dir> <Foundation Foods CSV dir>',
    );
    process.exit(1);
  }
  const rows = parseTsv(readFileSync(TSV_FILE, 'utf8'));
  const wanted = new Set(rows.map((r) => r.fdcId));
  const releases = [
    readRelease(srDir, wanted),
    readRelease(foundationDir, wanted),
  ];
  const foods = rows.map((r) => {
    const release = releases.find((rel) => rel.nutrients.has(r.fdcId));
    if (!release) throw new Error(`usda:${r.fdcId} ${r.en}: not in the CSVs`);
    return buildFood(
      r,
      release.nutrients.get(r.fdcId),
      release.portions.get(r.fdcId) ?? [],
    );
  });
  const parsed = foodsFileSchema.safeParse(foods);
  if (!parsed.success) {
    for (const issue of parsed.error.issues)
      console.error(
        `${foods[issue.path[0] as number]?.id}: ${issue.path.slice(1).join('.')} ${issue.message}`,
      );
    process.exit(1);
  }
  writeFileSync(OUT_FILE, JSON.stringify(parsed.data, null, 2) + '\n');
  console.log(`${foods.length} foods → ${OUT_FILE.pathname}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
  main(process.argv.slice(2));
