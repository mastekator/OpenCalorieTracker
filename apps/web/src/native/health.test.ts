import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { HealthPlugin } from '@oct/health';
import type { Meal } from '@oct/shared';
import { openUserDb, type Db } from '../data/db';
import { profileChanges, syncHealthMeals } from './health';

const now = new Date(2026, 11, 12, 12);
const meal = (clientId: string, day: number, editRev?: number) =>
  ({
    id: 1,
    clientId,
    eatenAt: new Date(2026, 11, day, 9).toISOString(),
    tzOffsetMin: 0,
    localDate: new Date(2026, 11, day, 9).toLocaleDateString('sv'),
    mealType: 'breakfast',
    photo: null,
    items: [],
    kcal: 500,
    proteinG: 20,
    fatG: 15,
    carbsG: 60,
    editRev,
  }) as unknown as Meal;

const fake = (written: { id: string; version: number }[]) => ({
  listMeals: vi.fn<HealthPlugin['listMeals']>(async () => ({ meals: written })),
  writeMeal: vi.fn<HealthPlugin['writeMeal']>(async () => {}),
  deleteMeal: vi.fn<HealthPlugin['deleteMeal']>(async () => {}),
});
const run = (plugin: ReturnType<typeof fake>) =>
  syncHealthMeals(db, plugin as unknown as HealthPlugin, now);

let db: Db;
beforeEach(async () => {
  db = await openUserDb(736);
});
afterEach(async () => {
  await db.clear('meals');
  await db.clear('kv');
  db.close();
});

it('writes new and edited meals of the last 30 days, leaves the same version alone', async () => {
  await db.put('meals', meal('new', 12));
  await db.put('meals', meal('edited', 10, 3));
  await db.put('meals', meal('same', 5, 2));
  await db.put('meals', meal('old', 1 - 30)); // 31 days back: outside the window
  const plugin = fake([
    { id: 'edited', version: 2 },
    { id: 'same', version: 2 },
  ]);
  expect(await run(plugin)).toEqual({ failed: 0 });
  expect(plugin.writeMeal.mock.calls.map(([m]) => m)).toEqual([
    expect.objectContaining({ id: 'edited', version: 3 }),
    {
      id: 'new',
      version: 0,
      date: meal('new', 12).eatenAt,
      kcal: 500,
      proteinG: 20,
      fatG: 15,
      carbsG: 60,
    },
  ]);
  const from = new Date(plugin.listMeals.mock.calls[0]![0].from);
  expect(from).toEqual(new Date(2026, 10, 13));
});

it('deletes from Health what left a complete diary copy', async () => {
  await db.put('kv', 1, 'fullSyncAt');
  await db.put('meals', meal('kept', 11));
  const plugin = fake([
    { id: 'kept', version: 0 },
    { id: 'gone', version: 1 },
  ]);
  await run(plugin);
  expect(plugin.writeMeal).not.toHaveBeenCalled();
  expect(plugin.deleteMeal.mock.calls).toEqual([[{ id: 'gone' }]]);
});

it('deletes nothing before the first full pull: a new install has no meals yet', async () => {
  const plugin = fake([{ id: 'a', version: 0 }]);
  await run(plugin);
  expect(plugin.deleteMeal).not.toHaveBeenCalled();
});

it('a failed write is counted, the rest goes on, the next pass writes it again', async () => {
  await db.put('meals', meal('a', 11));
  await db.put('meals', meal('b', 12));
  const plugin = fake([]);
  plugin.writeMeal.mockRejectedValueOnce(new Error('denied'));
  expect(await run(plugin)).toEqual({ failed: 1 });
  expect(plugin.writeMeal).toHaveBeenCalledTimes(2);

  const again = fake([{ id: 'b', version: 0 }]);
  await run(again);
  expect(again.writeMeal.mock.calls).toEqual([
    [expect.objectContaining({ id: 'a' })],
  ]);
});

const app = {
  weightKg: 73.1,
  heightCm: 172,
  birthDate: '1991-04-12',
  sex: 'female' as const,
};

it('profileChanges: nothing when Health matches within rounding', () => {
  expect(
    profileChanges(
      {
        weightKg: 73.14,
        heightCm: 172.4,
        birthDate: '1991-04-12',
        sex: 'female',
      },
      app,
      '2026-12-14',
    ),
  ).toEqual({});
  expect(profileChanges({}, app, '2026-12-14')).toEqual({});
});

it('profileChanges: what differs, only values the profile accepts', () => {
  expect(
    profileChanges(
      {
        weightKg: 72.44,
        heightCm: 180.6,
        birthDate: '1990-01-01',
        sex: 'male',
      },
      { weightKg: null, heightCm: null, birthDate: null, sex: null },
      '2026-12-14',
    ),
  ).toEqual({
    weightKg: 72.4,
    heightCm: 181,
    birthDate: '1990-01-01',
    sex: 'male',
  });
  expect(
    profileChanges(
      { weightKg: 20, heightCm: 260, birthDate: '2027-01-01' },
      app,
      '2026-12-14',
    ),
  ).toEqual({});
});
