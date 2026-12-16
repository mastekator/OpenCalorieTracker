import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MAX_PHOTO_BYTES } from '../photos/routes.js';
import { aiSetup, apiError, mockModel } from '../test/ai.js';

const EAN13 = '4006381333931';
const UPCA = '0036000291452';
const zinc = {
  result: 'label',
  name: 'Zinc',
  doseAmount: 25,
  doseUnit: 'mg',
  composition: [],
};
const fixture = (name: string) =>
  readFile(join(import.meta.dirname, '../barcodes/fixtures', `${name}.jpg`));

let cleanup: (() => Promise<void>) | undefined;
const setup = async (
  model: Parameters<typeof aiSetup>[0],
  off: (url: string) => Response = () => new Response('', { status: 404 }),
  env: Record<string, string> = {},
) => {
  const fetch = vi.fn(async (url: string) => off(url));
  const t = await aiSetup(
    model,
    env,
    fetch as unknown as typeof globalThis.fetch,
  );
  cleanup = t.cleanup;
  t.db.prepare('UPDATE users SET off_enabled = 1').run();
  const photo = (body: Uint8Array, requestId: string = randomUUID()) =>
    t.app.request(`/api/supplements/photo?requestId=${requestId}`, {
      method: 'POST',
      headers: {
        cookie: t.cookie,
        origin: 'http://localhost:3000',
        'content-type': 'image/jpeg',
      },
      body,
    });
  const mine = (code: string, name: string) =>
    t.db
      .prepare(
        `INSERT INTO user_products (user_id, code, name, kcal_100, per, created_at, updated_at)
         VALUES (?, ?, ?, 0, 'g', 0, 0)`,
      )
      .run(
        (
          t.db
            .prepare("SELECT id FROM users WHERE email = 'admin@example.com'")
            .get() as { id: number }
        ).id,
        code,
        name,
      );
  return { ...t, photo, mine, fetch };
};

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  await cleanup?.();
  cleanup = undefined;
});

it('takes the name from the base and the dose from the label; nothing is written to disk', async () => {
  const model = mockModel(zinc);
  const t = await setup(model);
  t.mine(EAN13, 'Zinc Picolinate');
  const id = randomUUID();
  const res = await t.photo(new Uint8Array(await fixture('ean13')), id);
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body).toEqual({
    draft: { name: 'Zinc Picolinate', doseAmount: 25, doseUnit: 'mg' },
    source: 'base',
    compositionSource: null,
    barcode: { code: EAN13, status: 'found' },
    label: 'label',
  });
  await expect(readdir(join(t.dataDir, 'photos'))).rejects.toMatchObject({
    code: 'ENOENT',
  });
  // A retry with the same requestId is the cached answer.
  expect(await (await t.photo(new Uint8Array(), id)).json()).toEqual(body);
  expect(model.doGenerateCalls).toHaveLength(1);
});

it('is the label when the barcode is not in the base', async () => {
  const t = await setup(mockModel(zinc));
  const res = await t.photo(new Uint8Array(await fixture('ean13')));
  expect(await res.json()).toEqual({
    draft: { name: 'Zinc', doseAmount: 25, doseUnit: 'mg' },
    source: 'label',
    compositionSource: null,
    barcode: { code: EAN13, status: 'missing' },
    label: 'label',
  });
  expect(t.fetch).toHaveBeenCalledTimes(1);
});

it('passes the label composition, dropped rows and truncation', async () => {
  const row = (printedName: string, key: string | null, amount: number) => ({
    printedName,
    key,
    amount,
    unit: 'mg',
    percentOnly: false,
  });
  const t = await setup(
    mockModel({
      ...zinc,
      composition: [
        row('Zinc', 'zincMg', 25),
        row('Zinc gluconate', 'zincMg', 5),
        ...Array.from({ length: 40 }, (_, i) => row(`Herb ${i}`, null, 1)),
      ],
    }),
  );
  const body = (await (
    await t.photo(new Uint8Array(await fixture('ean13')))
  ).json()) as Record<string, unknown> & { draft: { composition: unknown[] } };
  expect(body.draft.composition).toHaveLength(40);
  expect(body.draft.composition[0]).toEqual({
    key: 'zincMg',
    amount: 25,
    unit: 'mg',
  });
  expect(body.dropped).toEqual([
    { name: 'Zinc gluconate', reason: 'duplicate' },
  ]);
  expect(body.truncated).toBe(true);
});

it('is the label with status down when the base fails', async () => {
  const t = await setup(
    mockModel(zinc),
    () => new Response('', { status: 500 }),
  );
  const res = await t.photo(new Uint8Array(await fixture('ean13')));
  expect(await res.json()).toMatchObject({
    source: 'label',
    compositionSource: null,
    barcode: { code: EAN13, status: 'down' },
  });
});

it.each([
  ['disabled', {}],
  ['blocked', { ALLOW_OUTBOUND_REQUESTS: 'false' }],
])(
  'does not ask the outside base when %s, but still finds own products',
  async (_, env) => {
    const t = await setup(mockModel(zinc, zinc), undefined, env);
    if (!Object.keys(env).length)
      t.db.prepare('UPDATE users SET off_enabled = 0').run();
    const photo = new Uint8Array(await fixture('ean13'));
    expect(await (await t.photo(photo)).json()).toMatchObject({
      source: 'label',
      compositionSource: null,
      barcode: { code: EAN13, status: 'off' },
    });
    t.mine(EAN13, 'Zinc Picolinate');
    expect(await (await t.photo(photo)).json()).toMatchObject({
      draft: { name: 'Zinc Picolinate' },
      source: 'base',
      compositionSource: null,
      barcode: { status: 'found' },
    });
    expect(t.fetch).not.toHaveBeenCalled();
  },
);

it('reads no barcode: the label only', async () => {
  const t = await setup(mockModel(zinc));
  const res = await t.photo(new Uint8Array(await fixture('none')));
  expect(await res.json()).toMatchObject({
    source: 'label',
    compositionSource: null,
    barcode: { code: null, status: 'unread' },
  });
});

it('takes the first code found in the base among several', async () => {
  const [a, b] = await Promise.all([fixture('ean13'), fixture('upca')]);
  const meta = await sharp(a).metadata();
  const both = await sharp({
    create: {
      width: meta.width! * 2 + 40,
      height: Math.max(meta.height!, (await sharp(b).metadata()).height!),
      channels: 3,
      background: '#fff',
    },
  })
    .composite([
      { input: a, left: 0, top: 0 },
      { input: b, left: meta.width! + 40, top: 0 },
    ])
    .jpeg()
    .toBuffer();
  const t = await setup(null);
  t.mine(UPCA, 'Vitamin D3');
  expect(await (await t.photo(new Uint8Array(both))).json()).toEqual({
    draft: { name: 'Vitamin D3', doseAmount: null, doseUnit: null },
    source: 'base',
    compositionSource: null,
    barcode: { code: UPCA, status: 'found' },
    label: null,
  });
});

it('is the base product when the label read fails; the AI error when nothing is found', async () => {
  const t = await setup(mockModel(apiError(429), apiError(429)));
  t.db
    .prepare(
      `INSERT INTO food_products (code, status, names, serving_text, composition_serving, fetched_at)
       VALUES (?, 'found', '{"default":"Vitamin D3"}', '1 softgel', ?, ?)`,
    )
    .run(
      EAN13,
      JSON.stringify([{ key: 'vitDMcg', amount: 25, unit: 'mcg' }]),
      Date.now(),
    );
  const res = await t.photo(new Uint8Array(await fixture('ean13')));
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({
    draft: {
      name: 'Vitamin D3',
      doseAmount: 1,
      doseUnit: 'capsule',
      composition: [{ key: 'vitDMcg', amount: 25, unit: 'mcg' }],
    },
    source: 'base',
    compositionSource: 'base',
    barcode: { code: EAN13, status: 'found' },
    label: null,
  });
  const missing = await t.photo(new Uint8Array(await fixture('upca')));
  expect(missing.status).toBe(429);
  expect(await missing.json()).toMatchObject({
    error: { code: 'ai_quota_exceeded' },
  });
});

it('without AI: the base product with its serving as the dose', async () => {
  const t = await setup(null);
  t.db
    .prepare(
      `INSERT INTO food_products (code, status, names, serving_text, fetched_at)
       VALUES (?, 'found', '{"default":"Vitamin D3"}', '1 softgel', ?)`,
    )
    .run(EAN13, Date.now());
  expect(
    await (await t.photo(new Uint8Array(await fixture('ean13')))).json(),
  ).toEqual({
    draft: { name: 'Vitamin D3', doseAmount: 1, doseUnit: 'capsule' },
    source: 'base',
    compositionSource: null,
    barcode: { code: EAN13, status: 'found' },
    label: null,
  });
});

it('without AI: not found, nothing read, or 503 when the base fails', async () => {
  const t = await setup(null);
  expect(
    await (await t.photo(new Uint8Array(await fixture('ean13')))).json(),
  ).toEqual({
    draft: { name: null, doseAmount: null, doseUnit: null },
    source: 'none',
    compositionSource: null,
    barcode: { code: EAN13, status: 'missing' },
    label: null,
  });
  expect(
    await (await t.photo(new Uint8Array(await fixture('none')))).json(),
  ).toMatchObject({
    source: 'none',
    compositionSource: null,
    barcode: { code: null, status: 'unread' },
  });
  t.fetch.mockImplementation(async () => new Response('', { status: 500 }));
  const res = await t.photo(new Uint8Array(await fixture('upca')));
  expect(res.status).toBe(503);
  expect(await res.json()).toEqual({
    error: { code: 'barcode_lookup_unavailable' },
  });
});

it('is 400 for a bad requestId or not an image', async () => {
  const t = await setup(mockModel(zinc));
  expect((await t.photo(new Uint8Array(), 'nope')).status).toBe(400);
  const res = await t.photo(new Uint8Array([1, 2, 3]));
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: { code: 'photo_invalid' } });
});

it('answers a retry with the same requestId from the cache', async () => {
  const model = mockModel(zinc);
  const t = await setup(model);
  const body = new Uint8Array(await fixture('upca'));
  const id = randomUUID();
  const first = await (await t.photo(body, id)).json();
  const again = await t.photo(body, id);
  expect(again.status).toBe(200);
  expect(await again.json()).toEqual(first);
  expect(model.doGenerateCalls).toHaveLength(1);
});

it('is 413 photo_too_large over 5 MB', async () => {
  const res = await (
    await setup(mockModel(zinc))
  ).photo(new Uint8Array(MAX_PHOTO_BYTES + 1));
  expect(res.status).toBe(413);
  expect(await res.json()).toEqual({ error: { code: 'photo_too_large' } });
});

it('merges the base composition per serving with the label (ADR-0060 §7)', async () => {
  const off = () =>
    Response.json({
      status: 1,
      product: {
        product_name: 'Daily Multi',
        nutriments: {
          zinc_serving: 0.015,
          'vitamin-d_serving': 0.00005,
          'vitamin-b12_serving': 1, // 1 g: above the limit, dropped
        },
      },
    });
  const label = mockModel({
    ...zinc,
    composition: [
      {
        printedName: 'Zinc',
        key: 'zincMg',
        amount: 25,
        unit: 'mg',
        percentOnly: false,
      },
      {
        printedName: 'Herb',
        key: null,
        amount: 100,
        unit: 'mg',
        percentOnly: false,
      },
    ],
  });
  const t = await setup(label, off);
  const both = await (
    await t.photo(new Uint8Array(await fixture('ean13')))
  ).json();
  expect(both.compositionSource).toBe('both');
  expect(both.draft.composition).toEqual([
    { key: 'zincMg', amount: 25, unit: 'mg' },
    { name: 'Herb', amount: 100, unit: 'mg' },
    { key: 'vitDMcg', amount: 50, unit: 'mcg' },
  ]);
  // Food answers do not carry it.
  expect(
    (
      await (
        await t.app.request(`/api/barcodes/${EAN13}`, {
          headers: { cookie: t.cookie },
        })
      ).json()
    ).product,
  ).not.toHaveProperty('compositionServing');

  await t.cleanup();
  const base = await setup(null, off);
  const body = await (
    await base.photo(new Uint8Array(await fixture('ean13')))
  ).json();
  expect(body.compositionSource).toBe('base');
  expect(body.draft.composition).toEqual([
    { key: 'vitDMcg', amount: 50, unit: 'mcg' },
    { key: 'zincMg', amount: 15, unit: 'mg' },
  ]);
});

it('is the label composition when the base has none', async () => {
  const t = await setup(
    mockModel({
      ...zinc,
      composition: [
        {
          printedName: 'Zinc',
          key: 'zincMg',
          amount: 25,
          unit: 'mg',
          percentOnly: false,
        },
      ],
    }),
    () => Response.json({ status: 1, product: { product_name: 'Zinc' } }),
  );
  const body = await (
    await t.photo(new Uint8Array(await fixture('ean13')))
  ).json();
  expect(body.compositionSource).toBe('label');
  expect(body.draft.composition).toEqual([
    { key: 'zincMg', amount: 25, unit: 'mg' },
  ]);
});

it('drops a broken cached base row alone', async () => {
  const t = await setup(null);
  t.db
    .prepare(
      `INSERT INTO food_products (code, status, names, per, composition_serving, fetched_at)
       VALUES (?, 'found', '{"default":"Multi"}', 'g', ?, ?)`,
    )
    .run(
      EAN13,
      JSON.stringify([
        { key: 'zincMg', amount: -1, unit: 'mg' },
        { key: 'vitDMcg', amount: 50, unit: 'mcg' },
      ]),
      Date.now(),
    );
  const body = await (
    await t.photo(new Uint8Array(await fixture('ean13')))
  ).json();
  expect(body).toMatchObject({
    compositionSource: 'base',
    draft: { composition: [{ key: 'vitDMcg', amount: 50, unit: 'mcg' }] },
  });
});
