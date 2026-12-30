import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testApp } from './test/app.js';

let dist: string;
beforeAll(() => {
  dist = mkdtempSync(join(tmpdir(), 'oct-page-'));
  writeFileSync(
    join(dist, 'index.html'),
    '<!doctype html><html><head><title>App</title></head><body></body></html>',
  );
  writeFileSync(join(dist, 'app.js'), 'let a;');
});
afterAll(() => rmSync(dist, { recursive: true }));

const PUBLIC_URL = 'https://food.example.com';
const get = (
  path: string,
  env: Record<string, string | undefined> = {},
  init?: RequestInit,
) => testApp({ WEB_DIST: dist, PUBLIC_URL, ...env }).app.request(path, init);
/** Every tag's name and value. */
const tags = (html: string) =>
  Object.fromEntries(
    [
      ...html.matchAll(/<meta (?:name|property)="(.+?)" content="(.*?)" \/>/g),
    ].map((m) => [m[1], m[2]]),
  );

const en = {
  description: 'Food diary: calories, protein, fat and carbs',
  'og:title': 'OpenCalorieTracker',
  'og:description': 'Food diary: calories, protein, fat and carbs',
  'og:type': 'website',
  'og:image': `${PUBLIC_URL}/og.png`,
  'og:image:width': '1200',
  'og:image:height': '630',
  'og:image:alt':
    'OpenCalorieTracker logo with a salad, soup, coffee and a banana',
  'twitter:card': 'summary_large_image',
};
const ru = {
  ...en,
  description: 'Дневник питания: калории, белки, жиры и углеводы',
  'og:description': 'Дневник питания: калории, белки, жиры и углеводы',
  'og:image:alt': 'Логотип OpenCalorieTracker, салат, суп, кофе и банан',
};

describe('link preview', () => {
  it.each([
    ['/', en],
    ['/index.html', en],
    ['/people/join', en],
    ['/invite?lang=en', en],
    ['/recover?lang=%22%3E%3Cscript%3E', en],
    ['/?lang=ru', ru],
    ['/index.html?lang=ru', ru],
    ['/people/join?lang=ru', ru],
  ])('%s', async (path, expected) => {
    const res = await get(path);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(
      /^text\/html; charset=utf-8$/i,
    );
    const html = await res.text();
    // Exactly these: no og:url and nothing from the address.
    expect(tags(html)).toEqual(expected);
    expect(html).not.toContain('<script>');
    expect(html).toContain('<title>App</title>');
  });

  it.each([undefined, 'not an address', 'http://food.example.com/path'])(
    'PUBLIC_URL %s: no image, also not from the headers',
    async (url) => {
      const res = await get(
        '/invite',
        { PUBLIC_URL: url },
        { headers: { host: 'evil.test', 'x-forwarded-host': 'evil.test' } },
      );
      const html = await res.text();
      expect(Object.keys(tags(html)).filter((k) => /image/.test(k))).toEqual(
        [],
      );
      expect(tags(html)['og:title']).toBe('OpenCalorieTracker');
      expect(html).not.toContain('evil.test');
    },
  );

  it('HEAD has the headers of GET and no body; other files stay as they are', async () => {
    const full = await get('/invite?lang=ru');
    const head = await get('/invite?lang=ru', {}, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect([...head.headers]).toEqual([...full.headers]);
    expect(head.headers.get('last-modified')).toBeTruthy();
    expect(Number(head.headers.get('content-length'))).toBe(
      (await full.arrayBuffer()).byteLength,
    );
    expect(await head.text()).toBe('');
    expect(await (await get('/app.js')).text()).toBe('let a;');
  });

  it('without a build is 404', async () => {
    expect((await get('/', { WEB_DIST: join(dist, 'none') })).status).toBe(404);
  });

  it('the consent page still cannot be framed', async () => {
    const { app } = testApp({ WEB_DIST: dist, PUBLIC_URL });
    const redirect = 'https://client.example/cb';
    const client = await app.request('/oauth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ client_name: 'A', redirect_uris: [redirect] }),
    });
    const { client_id } = (await client.json()) as { client_id: string };
    const res = await app.request(
      `/oauth/authorize?${new URLSearchParams({
        response_type: 'code',
        client_id,
        redirect_uri: redirect,
        code_challenge: 'a'.repeat(43),
        code_challenge_method: 'S256',
        scope: 'diary:read',
        state: 's',
      })}`,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('content-security-policy')).toBe(
      "frame-ancestors 'none'",
    );
    expect(await res.text()).toContain('og:title');
  });
});
