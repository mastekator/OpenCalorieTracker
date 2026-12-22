import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { HealthPlugin } from '@oct/health';
import type { Meal } from '@oct/shared';
import { openUserDb, type Db } from '../data/db';
import {
  HEALTH_MEAL_FORMAT as F,
  profileChanges,
  syncHealthMeals,
} from './health';

const now = new Date(2026, 11, 12, 12);
const meal = (
  clientId: string,
  day: number,
  editRev?: number,
  items: unknown[] = [],
) =>
  ({
    id: 1,
    clientId,
    eatenAt: new Date(2026, 11, day, 9).toISOString(),
    tzOffsetMin: 0,
    localDate: new Date(2026, 11, day, 9).toLocaleDateString('sv'),
    mealType: 'breakfast',
    photo: null,
    items,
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
    { id: 'edited', version: F + 2 },
    { id: 'same', version: F + 2 },
  ]);
  expect(await run(plugin)).toEqual({ failed: 0 });
  expect(plugin.writeMeal.mock.calls.map(([m]) => m)).toEqual([
    expect.objectContaining({ id: 'edited', version: F + 3 }),
    {
      id: 'new',
      version: F,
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
    { id: 'kept', version: F },
    { id: 'gone', version: F + 1 },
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

  const again = fake([{ id: 'b', version: F }]);
  await run(again);
  expect(again.writeMeal.mock.calls).toEqual([
    [expect.objectContaining({ id: 'a' })],
  ]);
});

const dish = (kcal: number, micros?: Record<string, unknown>) => ({
  name: 'dish',
  kcal,
  micros,
});

it('writes the meal’s known micros summed over its dishes: unknown left out, zero kept', async () => {
  await db.put(
    'meals',
    meal('m', 12, 0, [
      dish(300, { fiberG: 2, vitCMg: 0, ironMg: 1.5 }),
      dish(200, { fiberG: 1.5, known: { fiberG: 0.5 } }),
      dish(100),
    ]),
  );
  const plugin = fake([]);
  await run(plugin);
  const written = plugin.writeMeal.mock.calls[0]![0];
  expect(written.micros).toEqual({ fiberG: 3.5, vitCMg: 0, ironMg: 1.5 });
});

it('ADR-0074 §8: sodium estimated from a photo stays out, the rest and a label’s sodium go', async () => {
  const photo = { fiberG: 3, sodiumMg: 10, photo: {} };
  await db.put(
    'meals',
    meal('a', 12, 0, [dish(100, photo), dish(100, { sodiumMg: 90 })]),
  );
  await db.put(
    'meals',
    meal('b', 12, 0, [dish(100, { ...photo, label: ['sodiumMg'] })]),
  );
  const plugin = fake([]);
  await run(plugin);
  expect(plugin.writeMeal.mock.calls.map(([m]) => m.micros)).toEqual([
    { fiberG: 3 },
    { fiberG: 3, sodiumMg: 10 },
  ]);
});

it('a meal without micros goes as before, with no micros field', async () => {
  await db.put('meals', meal('plain', 12, 0, [dish(500)]));
  const plugin = fake([]);
  await run(plugin);
  expect(plugin.writeMeal.mock.calls[0]![0]).not.toHaveProperty('micros');
});

it('a meal written in the old format is written again once, an edit once more', async () => {
  await db.put('meals', meal('m', 12, 2, [dish(300, { fiberG: 2 })]));
  const first = fake([{ id: 'm', version: 2 }]); // the version before micros
  await run(first);
  expect(first.writeMeal.mock.calls[0]![0]).toMatchObject({
    version: F + 2,
    micros: { fiberG: 2 },
  });

  const second = fake([{ id: 'm', version: F + 2 }]);
  await run(second);
  expect(second.writeMeal).not.toHaveBeenCalled();

  await db.put('meals', meal('m', 12, 3, [dish(300, { fiberG: 4 })]));
  const edited = fake([{ id: 'm', version: F + 2 }]);
  await run(edited);
  expect(edited.writeMeal.mock.calls).toEqual([
    [expect.objectContaining({ version: F + 3, micros: { fiberG: 4 } })],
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

it('profileChanges: what differs, only values the profile accepts; weight comes through «Weigh-ins»', () => {
  expect(
    profileChanges(
      {
        weightKg: 72.44,
        heightCm: 180.6,
        birthDate: '1990-01-01',
        sex: 'male',
      },
      { heightCm: null, birthDate: null, sex: null },
      '2026-12-14',
    ),
  ).toEqual({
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
