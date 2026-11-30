import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OffSearchResponse } from '@oct/shared';
import { aiSetup } from '../test/ai.js';

const A = '4006381333931';
const B = '5000112548167';
const C = '0012345678905';
const product = (name: string | undefined, kcal: number) => ({
  product_name: name,
  brands: 'Acme',
  nutriments: { 'energy-kcal_100g': kcal, proteins_100g: 6 },
});
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
const never = (init?: RequestInit) =>
  new Promise<Response>((_, reject) =>
    init?.signal?.addEventListener('abort', () => reject(new Error('abort'))),
  );

let cleanup: (() => Promise<void>) | undefined;
afterEach(async () => {
  vi.useRealTimers();
  await cleanup?.();
  cleanup = undefined;
});

async function setup(
  hits: string[] = [A, B],
  products: Record<string, unknown> = {
    [A]: product('Buckwheat', 340),
    [B]: product('Buckwheat bar', 420),
  },
  env: Record<string, string> = {},
) {
  const fetchFn = vi.fn((url: string, init?: RequestInit) => {
    if (url.startsWith('https://search.openfoodfacts.org/'))
      return Promise.resolve(json({ hits: hits.map((code) => ({ code })) }));
    const code = /product\/(\d+)/.exec(url)?.[1] ?? '';
    const p = products[code];
    if (p === 'slow') return never(init);
    return Promise.resolve(
      p ? json({ status: 1, product: p }) : json({ status: 0 }, 404),
    );
  });
  const t = await aiSetup(null, env, fetchFn as unknown as typeof fetch);
  cleanup = t.cleanup;
  const cookie = await t.signIn('b@example.com');
  const userId = t.db
    .prepare("SELECT id FROM users WHERE email = 'b@example.com'")
    .pluck()
    .get() as number;
  t.db.prepare('UPDATE users SET off_enabled = 1 WHERE id = ?').run(userId);
  const search = async (q: string) => {
    const res = await t.app.request(
      `/api/foods/off?q=${encodeURIComponent(q)}`,
      { headers: { cookie } },
    );
    return {
      status: res.status,
      body: (await res.json()) as OffSearchResponse,
    };
  };
  const searches = () =>
    fetchFn.mock.calls.filter(([u]) => u.includes('search.openfoodfacts'))
      .length;
  return { ...t, fetchFn, userId, search, searches };
}

describe('GET /api/foods/off', () => {
  it('finds products by name and stores them, without q', async () => {
    const t = await setup();
    const { body } = await t.search('  Гречка ');
    expect(body.off).toBe('found');
    expect(body.products.map((p) => [p.code, p.name, p.brand])).toEqual([
      [A, 'Buckwheat', 'Acme'],
      [B, 'Buckwheat bar', 'Acme'],
    ]);
    const url = new URL(t.fetchFn.mock.calls[0]![0]);
    expect(url.searchParams.get('q')).toBe('Гречка');
    expect(url.searchParams.get('langs')).toBe('en,ru');
    expect(
      t.db
        .prepare('SELECT code FROM food_products ORDER BY code')
        .pluck()
        .all(),
    ).toEqual([A, B]);
    // q itself is kept nowhere in the database.
    const dump = t.db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .pluck()
      .all() as string[];
    for (const table of dump)
      expect(
        JSON.stringify(t.db.prepare(`SELECT * FROM "${table}"`).all()),
      ).not.toMatch(/гречка/i);
  });

  it('validates q: 3 to 100 characters after trimming', async () => {
    const t = await setup();
    expect((await t.search('  ab ')).status).toBe(400);
    expect((await t.search('a'.repeat(101))).status).toBe(400);
    expect(t.fetchFn).not.toHaveBeenCalled();
  });

  it('asks nothing when OFF is off for the user or outbound is blocked', async () => {
    const t = await setup();
    t.db.prepare('UPDATE users SET off_enabled = 0 WHERE id = ?').run(t.userId);
    expect((await t.search('buckwheat')).body).toEqual({
      products: [],
      off: 'disabled',
    });
    expect(t.fetchFn).not.toHaveBeenCalled();
  });

  it('asks nothing when outbound requests are forbidden', async () => {
    const t = await setup(undefined, undefined, {
      ALLOW_OUTBOUND_REQUESTS: 'false',
    });
    expect((await t.search('buckwheat')).body).toEqual({
      products: [],
      off: 'blocked',
    });
    expect(t.fetchFn).not.toHaveBeenCalled();
  });

  it('drops no name, no kcal or over 900 kcal, and duplicate codes', async () => {
    const t = await setup([A, B, C, A, 'junk'], {
      [A]: product('Oil', 901),
      [B]: product(undefined, 100),
      [C]: { product_name: 'Water' },
    });
    expect((await t.search('oil')).body).toEqual({
      products: [],
      off: 'found',
    });
    // One read per code.
    expect(t.fetchFn).toHaveBeenCalledTimes(4);
  });

  it('answers a repeat from the cache and shares one in flight', async () => {
    const t = await setup();
    const [one, two] = await Promise.all([
      t.search('buckwheat'),
      t.search('Buckwheat!'),
    ]);
    expect(two.body).toEqual(one.body);
    await t.search('BUCKWHEAT');
    expect(t.fetchFn).toHaveBeenCalledTimes(3);
  });

  it('does not read a product already in food_products', async () => {
    const t = await setup();
    t.db
      .prepare(
        `INSERT INTO food_products (code, status, names, kcal_100, per, fetched_at)
         VALUES (?, 'found', '{"default":"Cached buckwheat"}', 330, 'g', ?)`,
      )
      .run(A, Date.now());
    const { body } = await t.search('buckwheat');
    expect(body.products[0]!.name).toBe('Cached buckwheat');
    expect(t.fetchFn.mock.calls.map(([u]) => u).join()).not.toContain(A);
  });

  it('is down without a fetch past 10 searches a minute', async () => {
    const t = await setup();
    for (let i = 0; i < 10; i++)
      expect((await t.search(`query ${i}`)).body.off).toBe('found');
    const calls = t.fetchFn.mock.calls.length;
    expect((await t.search('query 10')).body).toEqual({
      products: [],
      off: 'down',
    });
    expect(t.fetchFn).toHaveBeenCalledTimes(calls);
    // A cached query costs nothing.
    expect((await t.search('query 3')).body.off).toBe('found');
    expect(t.searches()).toBe(10);
  });

  it('shows only the reads in time and does not cache that', async () => {
    const t = await setup([A, B], {
      [A]: product('Buckwheat', 340),
      [B]: 'slow',
    });
    const { body } = await t.search('buckwheat');
    expect(body.products.map((p) => p.code)).toEqual([A]);
    await t.search('buckwheat');
    expect(t.searches()).toBe(2);
  }, 10_000);

  it('is down when no read made it in time', async () => {
    const t = await setup([B], { [B]: 'slow' });
    expect((await t.search('buckwheat')).body).toEqual({
      products: [],
      off: 'down',
    });
  }, 10_000);
});
