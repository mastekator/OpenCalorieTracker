// Sets the app version to the release version (ADR-0048 §9): the tag in CI, else apps/server/package.json.
// The build number is major·10000 + minor·100 + patch, so it grows with every release.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tag =
  process.env.GITHUB_REF_TYPE === 'tag'
    ? process.env.GITHUB_REF_NAME
    : undefined;
const version = tag
  ? tag.replace(/^v/, '')
  : JSON.parse(readFileSync(join(root, '../server/package.json'), 'utf8'))
      .version;

export function buildNumber(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v);
  assert(m, `Not a release version: ${v}`);
  const [major, minor, patch] = m.slice(1).map(Number);
  assert(
    minor < 100 && patch < 100,
    `Minor and patch must stay below 100: ${v}`,
  );
  return major * 10000 + minor * 100 + patch;
}
assert.equal(buildNumber('0.7.1'), 701);
assert.equal(buildNumber('1.12.3'), 11203);
assert.throws(() => buildNumber('0.100.0'));
assert.throws(() => buildNumber('0.8'));

const code = buildNumber(version);
const edit = (file, pairs) => {
  const path = join(root, file);
  let text = readFileSync(path, 'utf8');
  for (const [re, to] of pairs) text = text.replace(re, to);
  writeFileSync(path, text);
};
edit('android/app/build.gradle', [
  [/versionCode \d+/, `versionCode ${code}`],
  [/versionName "[^"]*"/, `versionName "${version}"`],
]);
edit('ios/App/App.xcodeproj/project.pbxproj', [
  [/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${code};`],
  [/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`],
]);
console.log(`App version ${version} (${code})`);
