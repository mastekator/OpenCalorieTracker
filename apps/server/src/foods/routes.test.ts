import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FoodSearchResponse } from '@oct/shared';
import { aiSetup } from '../test/ai.js';

let cleanup: (() => Promise<void>) | undefined;
afterEach(async () => {
  vi.restoreAllMocks();
  await cleanup?.();
  cleanup = undefined;
});

async function setup() {
  const t = await aiSetup(null);
  cleanup = t.cleanup;
  const cookie = await t.signIn('b@example.com');
  const userId = t.db
    .prepare("SELECT id FROM users WHERE email = 'b@example.com'")
    .pluck()
    .get() as number;
  const search = async (q: string, offset?: number, as: string = cookie) => {
    const res = await t.app.request(
      `/api/foods/search?q=${encodeURIComponent(q)}${offset === undefined ? '' : `&offset=${offset}`}`,
      { headers: { cookie: as } },
    );
    return {
      status: res.status,
      body: (await res.json()) as FoodSearchResponse,
    };
  };
  return { ...t, cookie, userId, search };
}

describe('GET /api/foods/:id', () => {
  it('answers one food with its micronutrients, 404 for an unknown id', async () => {
    const t = await setup();
    const get = (id: string, as = t.cookie) =>
      t.app.request(`/api/foods/${encodeURIComponent(id)}`, {
        headers: { cookie: as },
      });
    const res = await get('usda:171688');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      id: 'usda:171688',
      name: 'Apple',
      kcal100: 52,
      micros100: { potassiumMg: 107, vitCMg: 4.6 },
    });
    expect((await get('usda:0')).status).toBe(404);
    expect((await get('usda:171688', '')).status).toBe(401);
  });
});

describe('GET /api/foods/search', () => {
  it('needs a session', async () => {
    const t = await setup();
    expect((await t.search('apple', undefined, '')).status).toBe(401);
  });

  it('answers empty for under 2 letters or digits only', async () => {
    const t = await setup();
    for (const q of ['я', '123', '4006381333931', ' , '])
      expect((await t.search(q)).body).toEqual({ foods: [], more: false });
  });

  it('names foods in the user language', async () => {
    const t = await setup();
    const en = await t.search('apple');
    expect(en.body.foods[0]).toMatchObject({
      id: 'usda:171688',
      name: 'Apple',
      kcal100: 52,
      per: 'g',
      portions: [
        { kind: 'cup', g: 109 },
        { kind: 'piece', g: 182 },
      ],
      micros100: { potassiumMg: 107, vitCMg: 4.6 },
      last: null,
    });
    t.db.prepare("UPDATE users SET locale = 'ru' WHERE id = ?").run(t.userId);
    expect((await t.search('apple')).body.foods[0]!.name).toBe('Яблоко');
  });

  it('says whether any found food is an exact match, on every page and in both languages', async () => {
    const t = await setup();
    const bones = await t.search('Pork bones');
    expect(bones.body.foods).toHaveLength(10);
    expect(bones.body.exact).toBe(false);
    expect((await t.search('Pork bones', 10)).body.exact).toBe(false);
    expect((await t.search('zzzzzz')).body).toEqual({
      foods: [],
      more: false,
      exact: false,
    });
    t.db.prepare("UPDATE users SET locale = 'ru' WHERE id = ?").run(t.userId);
    expect((await t.search('apples')).body.exact).toBe(true);
    expect((await t.search('raw', 1000)).body).toEqual({
      foods: [],
      more: false,
      exact: true,
    });
  });

  it('pages by 10 with more', async () => {
    const t = await setup();
    const p1 = await t.search('raw');
    expect(p1.body.foods).toHaveLength(10);
    expect(p1.body.more).toBe(true);
    const p2 = await t.search('raw', 10);
    const all = [...p1.body.foods, ...p2.body.foods].map((f) => f.id);
    expect(new Set(all).size).toBe(20);
    const few = await t.search('kefir');
    expect(few.body.foods.length).toBeLessThan(10);
    expect(few.body.more).toBe(false);
  });

  it('returns the last weight from product_prefs of this user only', async () => {
    const t = await setup();
    const apple = (await t.search('apple')).body.foods[0]!;
    const remember = (userId: number, mode: string, value: number) =>
      t.db
        .prepare(
          'INSERT OR REPLACE INTO product_prefs (user_id, code, amount_mode, amount_value, updated_at) VALUES (?, ?, ?, ?, 0)',
        )
        .run(userId, apple.id, mode, value);
    const admin = t.db
      .prepare("SELECT id FROM users WHERE email = 'admin@example.com'")
      .pluck()
      .get() as number;
    remember(admin, 'weight', 99);
    expect((await t.search('apple')).body.foods[0]!.last).toBeNull();
    remember(t.userId, 'piece', 2);
    expect((await t.search('apple')).body.foods[0]!.last).toBeNull();
    remember(t.userId, 'weight', 150);
    expect((await t.search('apple')).body.foods[0]!.last).toBe(150);
  });

  it('cuts the query at 100 characters and keeps it out of the error log', async () => {
    const t = await setup();
    // The 101st character on would make "apple" miss.
    expect(
      (await t.search(`apple${' '.repeat(95)}zzzz`)).body.foods[0]!.name,
    ).toBe('Apple');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    t.db.exec('DROP TABLE product_prefs');
    expect((await t.search('secretquery')).status).toBe(500);
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain('secretquery');
  });
});
