import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aiSetup } from '../test/ai.js';
import { FOUND_TTL, MISSING_TTL } from './lookup.js';
import { offComposition, parseOffProduct } from './off.js';

const CODE = '4006381333931';
const OFF_PRODUCT = {
  product_name: 'Choco bar',
  product_name_ru: 'Шоколадка',
  brands: 'Acme, Acme Foods',
  nutriments: {
    'energy-kcal_100g': 530,
    proteins_100g: 6,
    fat_100g: 30,
    carbohydrates_100g: 58,
  },
  serving_quantity: '25',
  serving_size: '1 bar (25 g)',
  product_quantity: '100',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

let cleanup: (() => Promise<void>) | undefined;
afterEach(async () => {
  await cleanup?.();
  cleanup = undefined;
});

async function setup(
  answer: () => Promise<Response> = async () =>
    json({ status: 1, product: OFF_PRODUCT }),
  env: Record<string, string> = {},
) {
  const fetchFn = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
    () => answer(),
  );
  const t = await aiSetup(null, env, fetchFn as unknown as typeof fetch);
  cleanup = t.cleanup;
  const user = await t.signIn('b@example.com');
  const userId = t.db
    .prepare("SELECT id FROM users WHERE email = 'b@example.com'")
    .pluck()
    .get() as number;
  const enable = () =>
    t.db.prepare('UPDATE users SET off_enabled = 1 WHERE id = ?').run(userId);
  const get = (path: string, cookie = user) =>
    t.app.request(path, { headers: cookie ? { cookie } : {} });
  const lookup = async (code = CODE) =>
    (await get(`/api/barcodes/${code}`)).json();
  return { ...t, fetchFn, user, userId, enable, get, lookup };
}

describe('parseOffProduct', () => {
  it('converts kJ to kcal, keeps ml and drops an out-of-range serving', () => {
    expect(
      parseOffProduct({
        product_name: 'Juice',
        nutriments: { energy_100g: 184 },
        product_quantity_unit: 'ml',
        serving_quantity: 2500,
      }),
    ).toEqual({
      names: { default: 'Juice' },
      brand: null,
      kcal100: 44,
      protein100: null,
      fat100: null,
      carbs100: null,
      per: 'ml',
      servingG: null,
      servingText: null,
      packG: null,
      alcohol: false,
    });
    expect(parseOffProduct({ serving_quantity: 0.5 }).servingG).toBeNull();
  });

  it.each([
    ['grams', { product_quantity: '400' }, 400],
    ['ml', { product_quantity: 1000, product_quantity_unit: 'ml' }, 1000],
    ['zero', { product_quantity: 0 }, null],
    ['over 5 kg', { product_quantity: 6000 }, null],
    ['text', { product_quantity: '500 g' }, null],
    ['no field', {}, null],
  ])('reads the package weight: %s', (_, p, packG) => {
    expect(parseOffProduct(p).packG).toBe(packG);
  });

  it('OCT-913: a drink whose volume is only in the name', () => {
    const p = parseOffProduct({
      product_name: 'You c orange 140 ml',
      product_name_en: '12001005 You c orange 140 ml',
      quantity: '5',
      product_quantity: null,
      product_quantity_unit: null,
      serving_size: '140g',
      serving_quantity: 140,
      categories_tags: ['id:Health supplement'],
      nutriments: { 'energy-kcal_100g': 40, carbohydrates_100g: 10 },
    });
    expect(p).toMatchObject({ per: 'ml', packG: 140, servingG: 140 });
    expect(p.names.en).toBe('You c orange 140 ml');
    expect(p.micros).toBeUndefined();
  });

  it.each([
    ['330 ml', { quantity: '330 ml' }, 'ml', 330],
    ['1 l', { quantity: '1 l' }, 'ml', 1000],
    ['0,5 л', { quantity: '0,5 л' }, 'ml', 500],
    ['33 cl', { quantity: '33cl' }, 'ml', 330],
    ['beverages tag', { categories_tags: ['en:beverages'] }, 'ml', null],
    ['ml in serving', { serving_size: '250 ml' }, 'ml', null],
    [
      'chocolate',
      { product_name: 'Шоколад 100 г', quantity: '100 g' },
      'g',
      100,
    ],
    ['1 kg in the name', { product_name: 'Rice 1 kg' }, 'g', 1000],
    ['quantity wins', { product_quantity: 250, quantity: '300 ml' }, 'ml', 250],
  ])('reads free-text amounts: %s', (_, p, per, packG) => {
    expect(parseOffProduct(p)).toMatchObject({ per, packG });
  });

  it.each([
    ['12001005 You c orange', 'You c orange'],
    ['7 Days croissant', '7 Days croissant'],
    ['100% juice', '100% juice'],
    ['12345 bar', '12345 bar'],
  ])('strips a leading code from the name: %s', (raw, name) => {
    expect(parseOffProduct({ product_name: raw }).names.default).toBe(name);
  });

  it.each([
    ['beer by strength', { nutriments: { alcohol_100g: 4.8 } }, true],
    [
      'wine by category',
      { categories_tags: ['en:beverages', 'en:alcoholic-beverages'] },
      true,
    ],
    [
      'non-alcoholic beer, tagged anyway',
      {
        nutriments: { alcohol_100g: 0.4 },
        categories_tags: ['en:alcoholic-beverages'],
      },
      false,
    ],
    ['juice', { categories_tags: ['en:fruit-juices'] }, false],
  ])('ADR-0051 §6: alcohol, %s', (_, p, alcohol) => {
    expect(parseOffProduct(p).alcohol).toBe(alcohol);
  });
});

describe('parseOffProduct micros (ADR-0053 §3)', () => {
  const micros = (nutriments: Record<string, unknown>, extra = {}) =>
    parseOffProduct({ nutriments, ...extra }).micros;

  it('converts the full set from grams to mg and µg', () => {
    expect(
      micros({
        fiber_100g: 3.5,
        sodium_100g: 0.4,
        salt_100g: 1,
        potassium_100g: 0.25,
        calcium_100g: '0.12',
        iron_100g: 0.0021,
        magnesium_100g: 0.03,
        'vitamin-c_100g': 0.009,
        'vitamin-d_100g': 0.0000025,
      }),
    ).toEqual({
      fiberG: 3.5,
      sodiumMg: 400,
      potassiumMg: 250,
      calciumMg: 120,
      ironMg: 2.1,
      magnesiumMg: 30,
      vitCMg: 9,
      vitDMcg: 2.5,
    });
  });

  it('takes sodium from salt only without a sodium key', () => {
    expect(micros({ salt_100g: 1 })).toEqual({ sodiumMg: 400 });
    expect(micros({ sodium_100g: 0, salt_100g: 1 })).toEqual({ sodiumMg: 0 });
  });

  it('has no micros for empty fields, keeps an explicit 0', () => {
    expect(micros({ fiber_100g: '', iron_100g: null })).toBeUndefined();
    expect(micros({})).toBeUndefined();
    expect(micros({ fiber_100g: 0, 'vitamin-c_100g': '0' })).toEqual({
      fiberG: 0,
      vitCMg: 0,
    });
  });

  it('drops broken iron and sodium, keeps the rest', () => {
    expect(
      micros({
        iron_100g: 0.5,
        sodium_100g: 41,
        calcium_100g: -0.1,
        fiber_100g: 2,
        potassium_100g: 0.3,
      }),
    ).toEqual({ fiberG: 2, potassiumMg: 300 });
  });

  it('reads a drink per 100 ml the same way', () => {
    const p = parseOffProduct({
      product_quantity_unit: 'ml',
      nutriments: { 'vitamin-c_100g': 0.02, sodium_100g: 0.01 },
    });
    expect(p.per).toBe('ml');
    expect(p.micros).toEqual({ vitCMg: 20, sodiumMg: 10 });
  });
});

describe('offComposition (ADR-0060 §7)', () => {
  it('reads *_serving grams into catalog units, vitamin A as µg RAE', () => {
    expect(
      offComposition({
        'vitamin-a_serving': 0.0009,
        magnesium_serving: '0.1',
        folates_serving: 0.0004,
        zinc_100g: 0.5,
      }),
    ).toEqual([
      { key: 'magnesiumMg', amount: 100, unit: 'mg' },
      { key: 'vitAMcg', amount: 900, unit: 'mcg' },
      { key: 'folateMcg', amount: 400, unit: 'mcg' },
    ]);
  });

  it('takes vitamin-b9 over folates', () => {
    expect(
      offComposition({
        'vitamin-b9_serving': 0.0002,
        folates_serving: 0.0004,
      }),
    ).toEqual([{ key: 'folateMcg', amount: 200, unit: 'mcg' }]);
  });

  it('drops broken, zero and above-limit values row by row', () => {
    expect(
      offComposition({
        zinc_serving: 'abc',
        iron_serving: -1,
        calcium_serving: 0,
        'vitamin-b12_serving': 1,
        selenium_serving: 0.00005,
      }),
    ).toEqual([{ key: 'seleniumMcg', amount: 50, unit: 'mcg' }]);
    expect(offComposition({ zinc_100g: 0.01 })).toBeUndefined();
  });

  it('is not in the food product without *_serving values', () => {
    expect(
      parseOffProduct({ nutriments: { zinc_serving: 0.01 } })
        .compositionServing,
    ).toEqual([{ key: 'zincMg', amount: 10, unit: 'mg' }]);
    expect(parseOffProduct({ nutriments: {} })).not.toHaveProperty(
      'compositionServing',
    );
  });
});

describe('GET /api/barcodes/:code (ADR-0034 §3, §4)', () => {
  it('caches and serves micros; an old row without them still reads (ADR-0053 §3)', async () => {
    const t = await setup(async () =>
      json({
        status: 1,
        product: {
          ...OFF_PRODUCT,
          nutriments: {
            ...OFF_PRODUCT.nutriments,
            fiber_100g: 7,
            salt_100g: 0.25,
          },
        },
      }),
    );
    t.enable();
    expect((await t.lookup()).product.micros).toEqual({
      fiberG: 7,
      sodiumMg: 100,
    });
    expect(
      t.db.prepare('SELECT micros_100 FROM food_products').pluck().get(),
    ).toBe('{"fiberG":7,"sodiumMg":100}');
    expect((await t.lookup()).product.micros).toEqual({
      fiberG: 7,
      sodiumMg: 100,
    });
    t.db.prepare('UPDATE food_products SET micros_100 = NULL').run();
    expect((await t.lookup()).product).not.toHaveProperty('micros');
    t.db.prepare(`UPDATE food_products SET micros_100 = '{"ironMg":-1}'`).run();
    expect((await t.lookup()).product).not.toHaveProperty('micros');
    expect(t.fetchFn).toHaveBeenCalledTimes(1);
  });

  it('needs a session and a valid code', async () => {
    const t = await setup();
    expect((await t.get(`/api/barcodes/${CODE}`, '')).status).toBe(401);
    const res = await t.get('/api/barcodes/4006381333932');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: { code: 'barcode_invalid' } });
  });

  it('does not ask OFF when the admin forbids outbound requests', async () => {
    const t = await setup(undefined, { ALLOW_OUTBOUND_REQUESTS: 'false' });
    t.enable();
    expect(await t.lookup()).toEqual({
      product: null,
      from: null,
      off: 'blocked',
    });
    expect(t.fetchFn).not.toHaveBeenCalled();
  });

  it('does not ask OFF until the user turns it on (AC-0.1)', async () => {
    const t = await setup();
    expect((await t.lookup()).off).toBe('disabled');
    expect(t.fetchFn).not.toHaveBeenCalled();
  });

  it('sends only the code and names the product in the user language (AC-4.10, AC-4.12)', async () => {
    const t = await setup();
    t.enable();
    expect(await t.lookup()).toEqual({
      product: {
        code: CODE,
        name: 'Choco bar',
        brand: 'Acme',
        kcal100: 530,
        protein100: 6,
        fat100: 30,
        carbs100: 58,
        per: 'g',
        servingG: 25,
        servingText: '1 bar (25 g)',
        packG: 100,
        pieces: null,
        last: null,
      },
      from: 'off',
      off: 'found',
    });
    const [url, init] = t.fetchFn.mock.calls[0]!;
    expect(url).toBe(
      `https://world.openfoodfacts.org/api/v2/product/${CODE}.json?fields=product_name,product_name_en,product_name_ru,brands,nutriments,serving_quantity,serving_size,quantity,product_quantity,product_quantity_unit,categories_tags`,
    );
    expect(Object.keys(init!.headers!)).toEqual(['user-agent']);
    expect((init!.headers as Record<string, string>)['user-agent']).toMatch(
      /^OpenCalorieTracker\/[\d.]+ \(\+https:\/\/github\.com\/mastekator\/OpenCalorieTracker\)$/,
    );

    t.db.prepare("UPDATE users SET locale = 'ru' WHERE id = ?").run(t.userId);
    expect((await t.lookup()).product).toMatchObject({
      name: 'Шоколадка',
      packG: 100,
    });
    // Served from the cache.
    expect(t.fetchFn).toHaveBeenCalledTimes(1);
  });

  it('asks OFF again once the cache expires', async () => {
    const t = await setup();
    t.enable();
    await t.lookup();
    t.db
      .prepare('UPDATE food_products SET fetched_at = ?')
      .run(Date.now() - FOUND_TTL - 1);
    expect((await t.lookup()).off).toBe('found');
    expect(t.fetchFn).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['404', () => json({ status: 0 }, 404)],
    [
      'status: 0',
      () => json({ status: 0, status_verbose: 'product not found' }),
    ],
  ])('treats %s as missing and caches it for a day', async (_, answer) => {
    const t = await setup(async () => answer());
    t.enable();
    expect(await t.lookup()).toEqual({
      product: null,
      from: null,
      off: 'missing',
    });
    expect((await t.lookup()).off).toBe('missing');
    expect(t.fetchFn).toHaveBeenCalledTimes(1);
    t.db
      .prepare('UPDATE food_products SET fetched_at = ?')
      .run(Date.now() - MISSING_TTL - 1);
    await t.lookup();
    expect(t.fetchFn).toHaveBeenCalledTimes(2);
  });

  it('answers down on errors and serves a stale product then', async () => {
    let answer: () => Promise<Response> = async () => json({}, 503);
    const t = await setup(() => answer());
    t.enable();
    expect(await t.lookup()).toEqual({
      product: null,
      from: null,
      off: 'down',
    });
    answer = async () => json({ status: 1, product: OFF_PRODUCT });
    await t.lookup();
    t.db
      .prepare('UPDATE food_products SET fetched_at = ?')
      .run(Date.now() - FOUND_TTL - 1);
    answer = () => Promise.reject(new DOMException('timeout', 'TimeoutError'));
    const stale = await t.lookup();
    expect(stale.off).toBe('down');
    expect(stale.product.name).toBe('Choco bar');
  });

  it('shares one request between concurrent lookups of a code', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const t = await setup(async () => {
      await gate;
      return json({ status: 1, product: OFF_PRODUCT });
    });
    t.enable();
    const both = Promise.all([t.lookup(), t.lookup()]);
    await vi.waitFor(() => expect(t.fetchFn).toHaveBeenCalled());
    release();
    const [a, b] = await both;
    expect(a).toEqual(b);
    expect(a.off).toBe('found');
    expect(t.fetchFn).toHaveBeenCalledTimes(1);
  });
});

describe('own products (E-8)', () => {
  it('win over OFF, are listed and go with the user', async () => {
    const t = await setup();
    t.enable();
    t.db
      .prepare(
        `INSERT INTO user_products (user_id, code, name, kcal_100, per, created_at, updated_at)
         VALUES (?, ?, 'My bar', 400, 'g', 0, 0)`,
      )
      .run(t.userId, CODE);
    const mine = {
      code: CODE,
      name: 'My bar',
      brand: null,
      kcal100: 400,
      protein100: null,
      fat100: null,
      carbs100: null,
      per: 'g',
      servingG: null,
      servingText: null,
      packG: null,
      pieces: null,
      last: null,
      savedAt: '1970-01-01T00:00:00.000Z',
    };
    expect(await t.lookup()).toEqual({
      product: mine,
      from: 'mine',
      off: 'skipped',
    });
    expect(t.fetchFn).not.toHaveBeenCalled();
    expect(await (await t.get('/api/products/mine')).json()).toEqual({
      products: [mine],
    });
    expect((await t.get('/api/products/mine', '')).status).toBe(401);

    t.db.prepare('DELETE FROM users WHERE id = ?').run(t.userId);
    expect(
      t.db.prepare('SELECT COUNT(*) FROM user_products').pluck().get(),
    ).toBe(0);
  });
});

describe('label micros (ADR-0064 §3)', () => {
  it('go over OFF micros, survive an own product and stay with the user', async () => {
    const t = await setup();
    t.db
      .prepare(
        `INSERT INTO food_products (code, status, names, kcal_100, per, micros_100, fetched_at)
         VALUES (?, 'found', '{"default":"Choco bar"}', 530, 'g', '{"fiberG":3,"vitCMg":5}', ?)`,
      )
      .run(CODE, Date.now());
    t.db
      .prepare(
        `INSERT INTO user_product_micros (user_id, code, micros_100, updated_at)
         VALUES (?, ?, '{"vitCMg":20}', 0)`,
      )
      .run(t.userId, CODE);
    const merged = { fiberG: 3, vitCMg: 20, label: ['vitCMg'] };
    expect(await t.lookup()).toMatchObject({
      product: { micros: merged },
      from: 'off',
    });

    t.db
      .prepare(
        `INSERT INTO user_products (user_id, code, name, kcal_100, per, created_at, updated_at)
         VALUES (?, ?, 'My bar', 400, 'g', 0, 0)`,
      )
      .run(t.userId, CODE);
    expect(await t.lookup()).toMatchObject({
      product: { name: 'My bar', micros: merged },
      from: 'mine',
      off: 'skipped',
    });
    expect(
      (await (await t.get('/api/products/mine')).json()).products[0].micros,
    ).toEqual(merged);
    expect(t.fetchFn).not.toHaveBeenCalled();

    const other = await t.signIn('admin@example.com');
    expect(
      (await (await t.get(`/api/barcodes/${CODE}`, other)).json()).product
        .micros,
    ).toEqual({ fiberG: 3, vitCMg: 5 });

    // shortcut from the ADR: an own product without the OFF cache has only the remembered micros.
    t.db.prepare('DELETE FROM food_products').run();
    expect((await t.lookup()).product.micros).toEqual({
      vitCMg: 20,
      label: ['vitCMg'],
    });
  });
});

describe('POST /photos/:id/barcodes', () => {
  it('reads the code from the photo and looks it up without AI; 404 for another user', async () => {
    const t = await setup();
    t.enable();
    const photo = await readFile(
      join(import.meta.dirname, 'fixtures', 'ean13.jpg'),
    );
    const upload = await t.app.request('/api/photos', {
      method: 'POST',
      headers: { 'content-type': 'image/jpeg', cookie: t.user },
      body: new Uint8Array(photo),
    });
    const { photoId } = (await upload.json()) as { photoId: string };
    const post = (id: string, cookie = t.user) =>
      t.app.request(`/api/photos/${id}/barcodes`, {
        method: 'POST',
        headers: { cookie, origin: 'http://localhost:3000' },
      });

    const res = await post(photoId);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      codes: [{ code: CODE, result: await t.lookup() }],
    });
    expect(t.fetchFn).toHaveBeenCalledTimes(1);

    expect((await post(photoId, t.cookie)).status).toBe(404);
    expect((await post('A'.repeat(22))).status).toBe(404);
    expect((await post('bad')).status).toBe(404);
  });
});
