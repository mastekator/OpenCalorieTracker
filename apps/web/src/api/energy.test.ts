import { afterEach, expect, it, vi } from 'vitest';
import type { Db } from '../data/db';
import { deleteEnergy, putEnergy } from './energy';

const api = vi.hoisted(() => vi.fn(async () => undefined));
const pull = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('./client', () => ({ api }));
vi.mock('../data/sync', () => ({ pull }));

const db = {} as Db;
afterEach(() => vi.clearAllMocks());

it('a send pulls right away: Today and Week show the new burned calories', async () => {
  await putEnergy(db, { days: [{ date: '2026-12-14', activeKcal: 500 }] });
  expect(api).toHaveBeenCalledWith('/api/energy', expect.anything(), {
    method: 'PUT',
    body: { days: [{ date: '2026-12-14', activeKcal: 500 }] },
  });
  expect(pull).toHaveBeenCalledWith(db);
});

it('a delete pulls right away: Today and Week drop the burned calories', async () => {
  await deleteEnergy(db);
  expect(api).toHaveBeenCalledWith('/api/energy', expect.anything(), {
    method: 'DELETE',
  });
  expect(pull).toHaveBeenCalledWith(db);
});

it('a failed request pulls nothing and throws', async () => {
  api.mockRejectedValueOnce(new Error('offline'));
  await expect(deleteEnergy(db)).rejects.toThrow('offline');
  expect(pull).not.toHaveBeenCalled();
});
