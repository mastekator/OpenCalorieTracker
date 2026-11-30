import type { Database } from 'better-sqlite3';
import {
  LOCALES,
  normalizeGtin,
  searchKey,
  type Locale,
  type OffSearchResponse,
} from '@oct/shared';
import type { Config } from '../config.js';
import { lookupBarcode, offOff } from '../barcodes/lookup.js';
import { OFF_TIMEOUT_MS, USER_AGENT, type OffResult } from '../barcodes/off.js';

const SHOWN = 5;
const READS = 8;
const PER_MINUTE = 10;
const CACHE_SIZE = 500;
const CACHE_TTL = 24 * 60 * 60 * 1000;
const MAX_KCAL = 900;

interface Deps {
  db: Database;
  config: Pick<Config, 'outbound' | 'tokens'>;
  fetch?: typeof fetch;
  askOff: (code: string) => Promise<OffResult>;
}
type User = { id: number; locale: Locale };

/**
 * Open Food Facts by name (ADR-0042 §6): one search for codes, then each code read the barcode way
 * (food_products first). Only the query text and OFF's own codes go out.
 * Limit, cache and in-flight sharing are per server, keyed by searchKey(q).
 */
export function offNameSearch(deps: Deps, now = () => Date.now()) {
  const { db, config } = deps;
  const sent: number[] = [];
  // Codes whose product was read; every code of a cached answer sits fresh in food_products.
  const cache = new Map<string, { codes: string[]; at: number }>();
  const inflight = new Map<string, Promise<string[] | null>>();

  const ask = async (
    key: string,
    q: string,
    user: User,
  ): Promise<string[] | null> => {
    const t = now();
    while (sent.length && t - sent[0]! >= 60_000) sent.shift();
    if (sent.length >= PER_MINUTE) return null;
    sent.push(t);
    const deadline = AbortSignal.timeout(OFF_TIMEOUT_MS);
    let codes: string[];
    try {
      const res = await (deps.fetch ?? fetch)(
        `https://search.openfoodfacts.org/search?${new URLSearchParams({
          q,
          page_size: String(READS),
          fields: 'code',
          langs: LOCALES.join(','),
        })}`,
        { headers: { 'user-agent': USER_AGENT }, signal: deadline },
      );
      if (!res.ok) return null;
      const body = (await res.json()) as { hits?: { code?: unknown }[] };
      codes = [
        ...new Set(
          (body.hits ?? []).flatMap((h) => {
            const code = normalizeGtin(String(h.code ?? ''));
            return code ? [code] : [];
          }),
        ),
      ].slice(0, READS);
    } catch {
      // Timeout, network, bad JSON. No logging: the URL carries q.
      return null;
    }
    const late = new Promise<null>((resolve) =>
      deadline.addEventListener('abort', () => resolve(null), { once: true }),
    );
    // A read past the deadline is not shown but still lands in food_products for next time.
    const read = await Promise.all(
      codes.map((code) =>
        Promise.race([
          lookupBarcode(deps, user, code).then((r) => (r.product ? code : '')),
          late,
        ]),
      ),
    );
    const found = read.filter((c): c is string => !!c);
    if (codes.length && !found.length) return null;
    // Only a complete answer is cached: a slow read gets another chance.
    if (!read.includes(null)) {
      cache.delete(key);
      cache.set(key, { codes: found, at: now() });
      if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
    }
    return found;
  };

  return async (user: User, text: string): Promise<OffSearchResponse> => {
    const why = offOff(db, config, user.id);
    if (why) return { products: [], off: why };
    const q = text.trim();
    const key = searchKey(q);
    const hit = cache.get(key);
    let codes = hit && now() - hit.at < CACHE_TTL ? hit.codes : undefined;
    if (!codes) {
      let pending = inflight.get(key);
      if (!pending) {
        pending = ask(key, q, user).finally(() => inflight.delete(key));
        inflight.set(key, pending);
      }
      const found = await pending;
      if (!found) return { products: [], off: 'down' };
      codes = found;
    }
    // Fresh in food_products now: this is a local read, with this user's language, own products and prefs.
    const products = (
      await Promise.all(codes.map((code) => lookupBarcode(deps, user, code)))
    ).flatMap(({ product: p }) =>
      p?.name && p.kcal100 !== null && p.kcal100 <= MAX_KCAL ? [p] : [],
    );
    return { products: products.slice(0, SHOWN), off: 'found' };
  };
}
