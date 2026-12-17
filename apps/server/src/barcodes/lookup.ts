import type { Database, Statement } from 'better-sqlite3';
import {
  microsSchema,
  type BarcodeLookup,
  type Locale,
  type MicroKey,
  type Product,
} from '@oct/shared';
import type { Config } from '../config.js';
import { integrationsPolicy } from '../integrations/routes.js';
import type { OffProduct, OffResult } from './off.js';

const statements = new WeakMap<Database, Map<string, Statement>>();
/** Prepared once per database: the product list reads these for every product (OCT-1116). */
function prepared(db: Database, sql: string) {
  let byDb = statements.get(db);
  if (!byDb) statements.set(db, (byDb = new Map()));
  let st = byDb.get(sql);
  if (!st) byDb.set(sql, (st = db.prepare(sql)));
  return st;
}

const DAY = 24 * 60 * 60 * 1000;
export const FOUND_TTL = 30 * DAY;
export const MISSING_TTL = DAY;

interface ProductRow {
  code: string;
  brand: string | null;
  kcal_100: number | null;
  protein_100: number | null;
  fat_100: number | null;
  carbs_100: number | null;
  per: 'g' | 'ml';
  serving_g: number | null;
}
type CacheRow = ProductRow & {
  status: 'found' | 'missing';
  names: string | null;
  serving_text: string | null;
  pack_g: number | null;
  alcohol: number | null;
  micros_100: string | null;
  fetched_at: number;
};
type MineRow = ProductRow & { name: string; updated_at: number };
interface PrefsRow {
  pack_g: number | null;
  pieces: number | null;
  amount_mode: NonNullable<Product['last']>['mode'] | null;
  amount_value: number | null;
}

const fromRow = (
  r: ProductRow,
  name: string | null,
  servingText: string | null,
): Product => ({
  code: r.code,
  name,
  brand: r.brand,
  kcal100: r.kcal_100,
  protein100: r.protein_100,
  fat100: r.fat_100,
  carbs100: r.carbs_100,
  per: r.per,
  servingG: r.serving_g,
  servingText,
  packG: null,
  pieces: null,
  last: null,
});

/**
 * The user's own product with the Open Food Facts micros from the cache, if any (ADR-0064 §3).
 * shortcut: an own product without a cached OFF row has only the remembered micros; fetch OFF if users miss them.
 */
export const mineToProduct = (db: Database, r: MineRow): Product => {
  const micros = parseMicros(
    prepared(
      db,
      "SELECT micros_100 FROM food_products WHERE code = ? AND status = 'found'",
    )
      .pluck()
      .get(r.code) as string | undefined,
  );
  return {
    ...fromRow(r, r.name, null),
    savedAt: new Date(r.updated_at).toISOString(),
    ...(micros && { micros }),
  };
};

/** The micros remembered from the package label over the product's (ADR-0064 §3); `label` lists them. */
export function withLabelMicros(
  db: Database,
  userId: number,
  p: Product,
): Product {
  const own = parseMicros(
    prepared(
      db,
      'SELECT micros_100 FROM user_product_micros WHERE user_id = ? AND code = ?',
    )
      .pluck()
      .get(userId, p.code) as string | undefined,
  );
  if (!own) return p;
  // Stored rows hold the label keys only, never `label` itself.
  return {
    ...p,
    micros: { ...p.micros, ...own, label: Object.keys(own) as MicroKey[] },
  };
}

/**
 * The user's package weight, pieces and last amount over the product (ADR-0037 §3), and the micros
 * remembered from its label (ADR-0064 §3).
 */
export function withPrefs(
  db: Database,
  userId: number,
  product: Product,
): Product {
  const p = withLabelMicros(db, userId, product);
  const r = prepared(
    db,
    'SELECT * FROM product_prefs WHERE user_id = ? AND code = ?',
  ).get(userId, p.code) as PrefsRow | undefined;
  if (!r) return p;
  return {
    ...p,
    packG: r.pack_g ?? p.packG,
    pieces: r.pieces,
    last:
      r.amount_mode && r.amount_value
        ? { mode: r.amount_mode, value: r.amount_value }
        : null,
  };
}

/** A row cached before ADR-0053 or a broken value: no micros, not an error. */
function parseMicros(json: string | null | undefined) {
  if (!json) return undefined;
  try {
    const r = microsSchema.safeParse(JSON.parse(json));
    return r.success ? r.data : undefined;
  } catch {
    return undefined;
  }
}

/** The name in the user's language, else product_name (AC-4.12). */
export const cachedProduct = (r: CacheRow, locale: Locale) => {
  const names = JSON.parse(r.names ?? '{}') as Record<string, string>;
  const micros = parseMicros(r.micros_100);
  return {
    ...fromRow(r, names[locale] ?? names.default ?? null, r.serving_text),
    packG: r.pack_g,
    ...(r.alcohol === 1 && { alcohol: true }),
    ...(micros && { micros }),
  };
};

function storeOff(db: Database, code: string, off: OffResult, now: number) {
  const p: Partial<OffProduct> = off.status === 'found' ? off.product : {};
  db.prepare(
    `INSERT OR REPLACE INTO food_products (code, status, names, brand, kcal_100, protein_100, fat_100,
       carbs_100, per, serving_g, serving_text, pack_g, alcohol, micros_100, composition_serving, fetched_at)
     VALUES (@code, @status, @names, @brand, @kcal, @protein, @fat, @carbs, @per, @servingG, @servingText, @packG, @alcohol, @micros, @composition, @now)`,
  ).run({
    code,
    status: off.status,
    names: p.names ? JSON.stringify(p.names) : null,
    brand: p.brand ?? null,
    kcal: p.kcal100 ?? null,
    protein: p.protein100 ?? null,
    fat: p.fat100 ?? null,
    carbs: p.carbs100 ?? null,
    per: p.per ?? null,
    servingG: p.servingG ?? null,
    servingText: p.servingText ?? null,
    packG: p.packG ?? null,
    alcohol: p.alcohol === undefined ? null : Number(p.alcohol),
    micros: p.micros ? JSON.stringify(p.micros) : null,
    composition: p.compositionServing
      ? JSON.stringify(p.compositionServing)
      : null,
    now,
  });
}

/** Why Open Food Facts may not be asked for this user, or null when it may. */
export function offOff(
  db: Database,
  config: Pick<Config, 'outbound' | 'tokens'>,
  userId: number,
): 'blocked' | 'disabled' | null {
  if (!integrationsPolicy(db, config).outbound) return 'blocked';
  const enabled = db
    .prepare('SELECT off_enabled FROM users WHERE id = ?')
    .pluck()
    .get(userId);
  return enabled === 1 ? null : 'disabled';
}

/** The user's own product or a cached one, without asking OFF (MCP never goes online, AC-4.5). */
export function localProduct(
  db: Database,
  user: { id: number; locale: Locale },
  code: string,
) {
  const mine = db
    .prepare('SELECT * FROM user_products WHERE user_id = ? AND code = ?')
    .get(user.id, code) as MineRow | undefined;
  if (mine) return withLabelMicros(db, user.id, mineToProduct(db, mine));
  const cached = db
    .prepare("SELECT * FROM food_products WHERE code = ? AND status = 'found'")
    .get(code) as CacheRow | undefined;
  return cached
    ? withLabelMicros(db, user.id, cachedProduct(cached, user.locale))
    : null;
}

/** Own product → cache → Open Food Facts (ADR-0034 §3, §4), with the user's prefs on top. */
export async function lookupBarcode(
  deps: Parameters<typeof findProduct>[0],
  user: { id: number; locale: Locale },
  code: string,
  now = Date.now(),
): Promise<BarcodeLookup> {
  const found = await findProduct(deps, user, code, now);
  return found.product
    ? { ...found, product: withPrefs(deps.db, user.id, found.product) }
    : found;
}

/** `code` is already normalized. */
async function findProduct(
  {
    db,
    config,
    askOff,
  }: {
    db: Database;
    config: Pick<Config, 'outbound' | 'tokens'>;
    askOff: (code: string) => Promise<OffResult>;
  },
  user: { id: number; locale: Locale },
  code: string,
  now = Date.now(),
): Promise<BarcodeLookup> {
  const mine = db
    .prepare('SELECT * FROM user_products WHERE user_id = ? AND code = ?')
    .get(user.id, code) as MineRow | undefined;
  // The user's own product wins and OFF is not asked (E-8).
  if (mine)
    return { product: mineToProduct(db, mine), from: 'mine', off: 'skipped' };

  const cached = db
    .prepare('SELECT * FROM food_products WHERE code = ?')
    .get(code) as CacheRow | undefined;
  const found = (r: CacheRow, off: 'found' | 'down'): BarcodeLookup => ({
    product: cachedProduct(r, user.locale),
    from: 'off',
    off,
  });
  const none = (off: BarcodeLookup['off']): BarcodeLookup => ({
    product: null,
    from: null,
    off,
  });
  if (cached) {
    const ttl = cached.status === 'found' ? FOUND_TTL : MISSING_TTL;
    if (now - cached.fetched_at < ttl)
      return cached.status === 'found'
        ? found(cached, 'found')
        : none('missing');
  }

  const why = offOff(db, config, user.id);
  if (why) return none(why);

  const off = await askOff(code);
  if (off.status === 'down')
    // A stale product beats nothing while OFF is down.
    return cached?.status === 'found' ? found(cached, 'down') : none('down');
  storeOff(db, code, off, now);
  if (off.status === 'missing') return none('missing');
  return found(
    db
      .prepare('SELECT * FROM food_products WHERE code = ?')
      .get(code) as CacheRow,
    'found',
  );
}
