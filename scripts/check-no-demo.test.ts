import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, expect, it } from 'vitest';

const SCRIPT = resolve(__dirname, 'check-no-demo.sh');
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true })));

function run(file: string) {
  const dir = mkdtempSync(join(tmpdir(), 'oct-no-demo-'));
  dirs.push(dir);
  writeFileSync(join(dir, 'app.js'), file);
  return spawnSync('sh', [SCRIPT, dir], { encoding: 'utf8' }).status;
}

it('passes a build without the demo server', () => {
  expect(run('openDB("oct-1")')).toBe(0);
});

it('fails a build with the demo server', () => {
  expect(run('openDB("oct-demo-server")')).toBe(1);
});

it('fails a build with the demo sample picker styles', () => {
  expect(run('.demo-samples__grid{display:grid}')).toBe(1);
});
