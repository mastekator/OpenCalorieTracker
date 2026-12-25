import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { MealType } from '@oct/shared';
import { openUserDb, type Db } from '../../data/db';
import { clearLocal } from '../../data/user';
import {
  readRecent,
  recentNames,
  saveRecent,
  type RecentIdea,
} from './recentIdeas';

const TODAY = '2026-12-25';
const row = (
  name: string,
  date: string,
  mealType: MealType = 'lunch',
): RecentIdea => ({ name, mealType, date });
const names = (...list: string[]) => list.map((name) => ({ name }));

describe('recentNames (ADR-0080 §2)', () => {
  it('the chosen meal first, newer first in each group, a name once', () => {
    expect(
      recentNames(
        [
          row('Old lunch', '2026-12-20'),
          row('Dinner', '2026-12-25', 'dinner'),
          row('Later dinner', '2026-12-25', 'dinner'),
          row('Soup', '2026-12-23'),
          row('Rice', '2026-12-23'),
          row(' SOUP ', '2026-12-24', 'dinner'),
        ],
        'lunch',
        TODAY,
      ),
    ).toEqual(['Rice', 'Soup', 'Old lunch', 'Later dinner', 'Dinner']);
  });

  it('shown today for this meal: left out, with its older rows of other meals too', () => {
    const rows = [
      row('Soup', '2026-12-20', 'dinner'),
      row('soup', TODAY),
      row('Rice', TODAY, 'dinner'),
    ];
    expect(recentNames(rows, 'lunch', TODAY)).toEqual(['Rice']);
    expect(recentNames(rows, 'dinner', TODAY)).toEqual(['Soup']);
  });

  it('at most 60', () => {
    const rows = Array.from({ length: 70 }, (_, i) =>
      row(`Dish ${i}`, '2026-12-24'),
    );
    const sent = recentNames(rows, 'lunch', TODAY);
    expect(sent).toHaveLength(60);
    expect(sent[0]).toBe('Dish 69');
  });
});

describe('the memory in the local database (ADR-0080 §1)', () => {
  let db: Db;
  const stored = (d = db) => d.get('kv', 'recentIdeas');
  beforeEach(async () => {
    db = await openUserDb(1);
  });
  afterEach(async () => {
    await clearLocal(1);
    await clearLocal(2);
  });

  it('14 days stay, 15 are erased, on reading and on saving', async () => {
    const rows = [row('Out', '2026-12-10'), row('Edge', '2026-12-11')];
    await db.put('kv', rows, 'recentIdeas');
    expect(await readRecent(db, 'lunch', TODAY)).toEqual(['Edge']);
    expect(await stored()).toEqual([rows[1]]);

    await db.put('kv', rows, 'recentIdeas');
    await saveRecent(db, names('New'), 'lunch', TODAY);
    expect(await stored()).toEqual([rows[1], row('New', TODAY)]);
  });

  it('one row per name and meal, with the last day; the name is cut to 80', async () => {
    await saveRecent(db, names('Soup', 'Rice'), 'lunch', '2026-12-24');
    await saveRecent(db, names('Soup'), 'dinner', '2026-12-24');
    await saveRecent(db, names('soup ', 'x'.repeat(90)), 'lunch', TODAY);
    expect(await stored()).toEqual([
      row('Rice', '2026-12-24'),
      row('Soup', '2026-12-24', 'dinner'),
      row('soup ', TODAY),
      row('x'.repeat(80), TODAY),
    ]);
  });

  it('two tabs saving and reading at once lose nothing', async () => {
    const tab = await openUserDb(1);
    await db.put('kv', [row('Out', '2026-12-01')], 'recentIdeas');
    await Promise.all([
      readRecent(tab, 'lunch', TODAY),
      saveRecent(db, names('A'), 'lunch', TODAY),
      readRecent(tab, 'lunch', TODAY),
      saveRecent(tab, names('B'), 'lunch', TODAY),
      readRecent(db, 'dinner', TODAY),
    ]);
    expect(await stored()).toEqual([row('A', TODAY), row('B', TODAY)]);
    tab.close();
  });

  it('each user has their own, erased on sign-out', async () => {
    const other = await openUserDb(2);
    await saveRecent(db, names('A'), 'lunch', TODAY);
    expect(await stored(other)).toBeUndefined();
    await saveRecent(other, names('B'), 'lunch', TODAY);
    await clearLocal(1);
    db = await openUserDb(1);
    expect(await stored()).toBeUndefined();
    expect(await stored(other)).toEqual([row('B', TODAY)]);
  });

  it('a failing database: no names, saving does not throw', async () => {
    db.close();
    expect(await readRecent(db, 'lunch', TODAY)).toEqual([]);
    await saveRecent(db, names('A'), 'lunch', TODAY);
  });
});
