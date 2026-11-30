import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  existsSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { build } from './build.mjs';

const tmp = () => mkdtempSync(join(tmpdir(), 'oct-site-'));
const env = { SITE_URL: 'https://example.org/oct', RELEASE_DATE: '2026-12-12' };

test('fills in version, date and site URL', () => {
  const out = tmp();
  const { VERSION } = build({ out, demo: join(out, 'none'), env });
  const index = readFileSync(join(out, 'index.html'), 'utf8');
  const has = (text) => assert.ok(index.includes(text), text);
  has(`v${VERSION} · Dec 12, 2026`);
  has('© 2026');
  has('<link rel="canonical" href="https://example.org/oct/"');
  has('content="https://example.org/oct/og.png"');
  assert.match(
    readFileSync(join(out, 'sw.js'), 'utf8'),
    new RegExp(`'oct-site-v${VERSION}'`),
  );
  for (const file of ['index.html', 'privacy.html', 'sw.js'])
    assert.doesNotMatch(
      readFileSync(join(out, file), 'utf8'),
      /%[A-Z_]+%/,
      file,
    );
  for (const file of [
    'og.png',
    'tokens.css',
    'img/icon.svg',
    'img/today-dark.png',
  ])
    assert.ok(existsSync(join(out, file)), file);
});

test('loads nothing from other origins and sets no cookies', () => {
  const out = tmp();
  build({ out, demo: join(out, 'none'), env });
  for (const file of ['index.html', 'privacy.html']) {
    const html = readFileSync(join(out, file), 'utf8');
    const loads = [
      ...html.matchAll(
        /<(?:script|img|source|iframe)\b[^>]*\b(?:src|srcset)="([^"]+)"/g,
      ),
      ...html.matchAll(/<link\b(?![^>]*rel="canonical")[^>]*\bhref="([^"]+)"/g),
    ].map((m) => m[1]);
    assert.ok(loads.length > 0);
    for (const url of loads)
      assert.doesNotMatch(url, /^(https?:)?\/\//, `${file}: ${url}`);
  }
  for (const file of ['index.html', 'site.js', 'sw.js'])
    assert.doesNotMatch(
      readFileSync(join(out, file), 'utf8'),
      /document\.cookie/,
      file,
    );
});

test('without a demo build the demo links go to Install', () => {
  const out = tmp();
  build({ out, demo: join(out, 'none'), env });
  const index = readFileSync(join(out, 'index.html'), 'utf8');
  assert.ok(index.includes('data-demo="false"'), 'data-demo');
  assert.ok(!index.includes('href="demo/"'), 'no demo links');
  assert.ok(!existsSync(join(out, 'demo')));
});

test('copies the demo build into demo/', () => {
  const demo = tmp();
  mkdirSync(join(demo, 'assets'));
  writeFileSync(join(demo, 'index.html'), 'demo');
  const out = join(tmp(), 'dist');
  build({ out, demo, env });
  assert.equal(readFileSync(join(out, 'demo/index.html'), 'utf8'), 'demo');
  const index = readFileSync(join(out, 'index.html'), 'utf8');
  assert.ok(index.includes('data-demo="true"'), 'data-demo');
  assert.ok(index.includes('href="demo/" id="try"'), 'Try the demo link');
});

test('rejects a bad RELEASE_DATE or SITE_URL', () => {
  const out = tmp();
  assert.throws(
    () => build({ out, env: { RELEASE_DATE: 'soon' } }),
    /RELEASE_DATE/,
  );
  assert.throws(
    () => build({ out, env: { SITE_URL: 'javascript:alert(1)' } }),
    /SITE_URL/,
  );
});
