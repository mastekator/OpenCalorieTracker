import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MAX_PHOTO_BYTES } from '../photos/routes.js';
import { aiSetup, mockModel } from '../test/ai.js';

const zinc = { result: 'label', name: 'Zinc', doseAmount: 25, doseUnit: 'mg' };
let cleanup: (() => Promise<void>) | undefined;
const setup = async (model: Parameters<typeof aiSetup>[0]) => {
  const t = await aiSetup(model);
  cleanup = t.cleanup;
  const image = new Uint8Array(
    await sharp({
      create: { width: 64, height: 64, channels: 3, background: '#4c8' },
    })
      .jpeg()
      .toBuffer(),
  );
  const label = (requestId: string = randomUUID(), body = image) =>
    t.app.request(`/api/ai/supplements/label?requestId=${requestId}`, {
      method: 'POST',
      headers: {
        cookie: t.cookie,
        origin: 'http://localhost:3000',
        'content-type': 'image/jpeg',
      },
      body,
    });
  return { ...t, label };
};

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  await cleanup?.();
  cleanup = undefined;
});

it('reads the label and writes nothing to disk', async () => {
  const model = mockModel(zinc);
  const t = await setup(model);
  const res = await t.label();
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual(zinc);
  // The model got a JPEG, not the stored-photo path.
  const file = model.doGenerateCalls[0]!.prompt[1]!.content[0] as {
    mediaType: string;
  };
  expect(file.mediaType).toBe('image/jpeg');
  await expect(readdir(join(t.dataDir, 'photos'))).rejects.toMatchObject({
    code: 'ENOENT',
  });
  const lines = vi.mocked(console.log).mock.calls.map((c) => String(c[0]));
  expect(lines.join('\n')).toMatch(/ai\.supplement_label .* bytes=\d+ /);
  expect(lines.join('\n')).not.toContain('Zinc');
});

it('answers a retry with the same requestId from the cache', async () => {
  const model = mockModel(zinc);
  const t = await setup(model);
  const id = randomUUID();
  expect(await (await t.label(id)).json()).toEqual(zinc);
  const again = await t.label(id);
  expect(again.status).toBe(200);
  expect(await again.json()).toEqual(zinc);
  expect(model.doGenerateCalls).toHaveLength(1);
});

it('is 409 ai_not_configured without AI', async () => {
  const res = await (await setup(null)).label();
  expect(res.status).toBe(409);
  expect(await res.json()).toEqual({ error: { code: 'ai_not_configured' } });
});

it('is 413 photo_too_large over 5 MB', async () => {
  const res = await (
    await setup(mockModel(zinc))
  ).label(randomUUID(), new Uint8Array(MAX_PHOTO_BYTES + 1));
  expect(res.status).toBe(413);
  expect(await res.json()).toEqual({ error: { code: 'photo_too_large' } });
});

it('is 400 for a bad requestId or not an image', async () => {
  const model = mockModel(zinc);
  const t = await setup(model);
  expect((await t.label('nope')).status).toBe(400);
  const res = await t.label(randomUUID(), new Uint8Array([1, 2, 3]));
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: { code: 'photo_invalid' } });
  expect(model.doGenerateCalls).toHaveLength(0);
});
