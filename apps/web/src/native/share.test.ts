import { afterEach, expect, it, vi } from 'vitest';
import { nativeShare, nativeShareText } from './share';

const fs = vi.hoisted(() => ({
  loaded: vi.fn(),
  rmdir: vi.fn(async () => {}),
  writeFile: vi.fn(async ({ path }: { path: string }) => ({
    uri: `file:///cache/${path}`,
  })),
  appendFile: vi.fn(async () => {}),
}));
const share = vi.hoisted(() => vi.fn());
vi.mock('@capacitor/filesystem', () => {
  fs.loaded();
  return { Filesystem: fs, Directory: { Cache: 'CACHE' } };
});
vi.mock('@capacitor/share', () => ({ Share: { share } }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

const file = (bytes: number, name = 'a.png') =>
  new File([new Uint8Array(bytes).fill(65)], name);

it('outside the app build never loads the plugins', async () => {
  expect(await nativeShare([file(1)])).toBe(false);
  expect(await nativeShareText({ text: 'a' })).toBe(false);
  expect(fs.loaded).not.toHaveBeenCalled();
  expect(share).not.toHaveBeenCalled();
});

it('writes the files in pieces to the cache and opens the share menu', async () => {
  vi.stubEnv('MODE', 'native');
  share.mockResolvedValue({});
  const big = (3 << 20) + 2;
  expect(await nativeShare([file(big, 'x.zip'), file(0, 'e.png')])).toBe(true);
  expect(fs.writeFile).toHaveBeenCalledTimes(2);
  expect(fs.appendFile).toHaveBeenCalledOnce();
  // The tail piece decodes on its own: 2 bytes of 'A' are "QUE=".
  expect(fs.appendFile).toHaveBeenCalledWith({
    path: 'share/x.zip',
    data: 'QUE=',
    directory: 'CACHE',
  });
  expect(share).toHaveBeenCalledWith({
    files: ['file:///cache/share/x.zip', 'file:///cache/share/e.png'],
  });
  // Only the copy from before: the shared one may still be read by the target app.
  expect(fs.rmdir).toHaveBeenCalledOnce();
});

it('a closed menu is no error; the copy goes', async () => {
  vi.stubEnv('MODE', 'native');
  share.mockRejectedValue(new Error('Share canceled'));
  expect(await nativeShare([file(1)])).toBe(false);
  expect(fs.rmdir).toHaveBeenCalledTimes(2);
});

it('a failure goes to the caller; the copy goes', async () => {
  vi.stubEnv('MODE', 'native');
  fs.writeFile.mockRejectedValueOnce(new Error('disk full'));
  await expect(nativeShare([file(1)])).rejects.toThrow('disk full');
  expect(share).not.toHaveBeenCalled();
  expect(fs.rmdir).toHaveBeenCalledTimes(2);
});

it('sends a link or a text without touching the files', async () => {
  vi.stubEnv('MODE', 'native');
  share.mockResolvedValue({ activityType: 'com.example.chat' });
  for (const message of [
    { url: 'https://x.test/join#c' },
    { text: 'Report' },
  ]) {
    expect(await nativeShareText(message)).toBe(true);
    expect(share).toHaveBeenLastCalledWith(message);
  }
  expect(fs.rmdir).not.toHaveBeenCalled();
  expect(fs.writeFile).not.toHaveBeenCalled();
});

it('a closed menu or no chosen app is not sent; a failure goes to the caller', async () => {
  vi.stubEnv('MODE', 'native');
  share
    .mockRejectedValueOnce(new Error('Share canceled'))
    .mockResolvedValueOnce({ activityType: '' })
    .mockRejectedValueOnce(new Error('no activity'));
  expect(await nativeShareText({ text: 'a' })).toBe(false);
  expect(await nativeShareText({ text: 'a' })).toBe(false);
  await expect(nativeShareText({ text: 'a' })).rejects.toThrow('no activity');
});
