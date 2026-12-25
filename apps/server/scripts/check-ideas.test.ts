import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

it('stops at the first case when the quota is used up, with a non-zero exit code', async () => {
  let calls = 0;
  const server = createServer((_req, res) => {
    calls++;
    res
      .writeHead(429, { 'content-type': 'application/json' })
      .end('{"error":{"message":"quota exceeded"}}');
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const child = spawn(
      process.execPath,
      ['--conditions=development', '--import', 'tsx', 'scripts/check-ideas.ts'],
      {
        cwd: fileURLToPath(new URL('..', import.meta.url)),
        env: {
          ...process.env,
          AI_PROVIDER: 'openai-compatible',
          AI_MODEL: 'm',
          AI_API_KEY: 'k',
          AI_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
        },
      },
    );
    let stderr = '';
    child.stderr.on('data', (d) => (stderr += d));
    const [code] = await once(child, 'close');
    expect(stderr).toContain('(quota_exceeded), 21 case(s) not run');
    expect(code).toBe(1);
    expect(calls).toBe(1);
  } finally {
    server.close();
  }
}, 30_000);
