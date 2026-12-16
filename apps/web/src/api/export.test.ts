import { afterEach, expect, it, vi } from 'vitest';
import { downloadExport } from './export';

afterEach(() => vi.unstubAllGlobals());

const nameFor = async (disposition: string) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response('{}', {
          headers: { 'Content-Disposition': disposition },
        }),
    ),
  );
  const file = await downloadExport('format=json', {
    signal: new AbortController().signal,
    onProgress: () => {},
  });
  return file.name;
};

it('keeps only the last path part of the server file name', async () => {
  expect(await nameFor('attachment; filename="oct-2026.json"')).toBe(
    'oct-2026.json',
  );
  expect(await nameFor('attachment; filename="../x"')).toBe('x');
  expect(await nameFor('attachment; filename="a\\b.json"')).toBe('b.json');
  expect(await nameFor('attachment; filename="../"')).toBe('oct-export');
  expect(await nameFor('attachment; filename=".."')).toBe('oct-export');
  expect(await nameFor('attachment')).toBe('oct-export');
});
