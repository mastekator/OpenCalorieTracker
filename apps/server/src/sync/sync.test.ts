import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  SYNC_PAGE_SIZE,
  addDays,
  type Drink,
  type Meal,
  type MealInput,
  type SyncResponse,
} from '@oct/shared';
import { ensureAdmin } from '../auth/admin.js';
import { hashPassword } from '../auth/password.js';
import { migrate } from '../db/migrate.js';
import { serverToday } from '../profile/routes.js';
import { setCookie, testApp } from '../test/app.js';
import { sweepPhotos } from '../photos/sweep.js';
import { bumpRev } from './rev.js';

const PASSWORD = 'Correct-horse-battery-9';
const dirs: string[] = [];

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true })));
});

async function setup() {
  const dataDir = await mkdtemp(join(tmpdir(), 'oct-sync-'));
  dirs.push(dataDir);
  const t = testApp({ DATA_DIR: dataDir });
  await ensureAdmin(t.config, t.db);
  const signIn = async (email: string) => {
    const res = await t.app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: PASSWORD }),
    });
    expect(res.status).toBe(200);
    return setCookie(res, 'oct_session')!.split(';')[0]!;
  };
  const call = async (
    cookie: string,
    method: string,
    path: string,
    body?: unknown,
  ) => {
    const res = await t.app.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return {
      status: res.status,
      body: res.status === 204 ? null : await res.json(),
    };
  };
  const cookie = await signIn('admin@example.com');
  const sync = async (since: number, c = cookie) => {
    const res = await call(c, 'GET', `/sync?since=${since}`);
    expect(res.status).toBe(200);
    return res.body as SyncResponse;
  };
  const addMeal = async (patch: Partial<MealInput> = {}, c = cookie) =>
    (await call(c, 'POST', '/meals', input(patch))).body as Meal;
  const addUser = async (email: string) => {
    const id = t.db
      .prepare(
        "INSERT INTO users (email, role, webauthn_user_id, created_at) VALUES (?, 'user', randomblob(16), 0) RETURNING id",
      )
      .pluck()
      .get(email) as number;
    t.db
      .prepare(
        'INSERT INTO passwords (user_id, hash, updated_at) VALUES (?, ?, 0)',
      )
      .run(id, await hashPassword(PASSWORD));
    return signIn(email);
  };
  return { ...t, cookie, signIn, call, sync, addMeal, addUser };
}

const TODAY = serverToday();

const LATTE = {
  name: 'Latte',
  illustration: 'coffee',
  kcal: 50,
  proteinG: 3,
  fatG: 2,
  carbsG: 5,
  countsWater: false,
};
const entry = () => ({
  clientId: randomUUID(),
  date: TODAY,
  takenAt: '2026-01-01T08:00:00.000Z',
  ml: 200,
  drinkKey: 'water',
});

const PROFILE = {
  sex: 'female',
  birthDate: '1990-05-01',
  heightCm: 165,
  weightKg: 70,
  activity: 'moderate',
  goal: 'maintain',
  targetWeightKg: null,
  deadline: null,
};

const input = (patch: Partial<MealInput> = {}): MealInput => ({
  clientId: randomUUID(),
  eatenAt: '2026-01-10T12:00:00.000Z',
  tzOffsetMin: 180,
  localDate: '2026-01-10',
  mealType: 'lunch',
  items: [
    {
      name: 'Борщ',
      grams: 300,
      kcal: 150,
      proteinG: 5,
      fatG: 6,
      carbsG: 15,
      source: 'manual',
    },
  ],
  ...patch,
});

describe('GET /api/sync', () => {
  it('sends never-changed settings on the first load', async () => {
    const t = await setup();
    const first = await t.sync(0);
    expect(first).toMatchObject({ rev: 0, settings: { settingsRev: 0 } });
    await t.addMeal();
    expect((await t.sync(1)).settings).toBeUndefined();
  });

  it('sends everything at since=0, then only what changed', async () => {
    const t = await setup();
    const a = await t.addMeal();
    const b = await t.addMeal();
    await t.call(t.cookie, 'PUT', '/illustrations/choices', {
      name: 'Борщ',
      illustration: 'soup',
    });
    await t.call(t.cookie, 'PATCH', '/account/settings', {
      theme: 'dark',
      burnedChartStyle: 'mirror',
    });

    const first = await t.sync(0);
    expect(first.more).toBe(false);
    expect(first.meals.map((m) => m.clientId)).toEqual([
      a.clientId,
      b.clientId,
    ]);
    expect(first.meals[0]!.items[0]!.illustration).toBe('soup');
    expect(first.deletedMealClientIds).toEqual([]);
    expect(first.illustrationChoices).toEqual([
      { nameKey: 'борщ', illustration: 'soup' },
    ]);
    expect(first.settings).toMatchObject({
      theme: 'dark',
      burnedChartStyle: 'mirror',
    });
    expect(await t.sync(first.rev)).toEqual({
      rev: first.rev,
      more: false,
      meals: [],
      deletedMealClientIds: [],
    });

    // Edit, delete, a new meal, back to automatic, a settings change: only those come back.
    await t.call(t.cookie, 'PATCH', `/meals/${a.id}`, { mealType: 'dinner' });
    expect((await t.call(t.cookie, 'DELETE', `/meals/${b.id}`)).status).toBe(
      204,
    );
    const c = await t.addMeal();
    await t.call(t.cookie, 'PUT', '/illustrations/choices', {
      name: 'борщ',
      illustration: null,
    });
    await t.call(t.cookie, 'PATCH', '/account/settings', { units: 'us' });

    const next = await t.sync(first.rev);
    expect(next.meals.map((m) => [m.clientId, m.mealType])).toEqual([
      [a.clientId, 'dinner'],
      [c.clientId, 'lunch'],
    ]);
    expect(next.meals[0]!.items[0]!.illustration).toBe('soup-borscht');
    expect(next.deletedMealClientIds).toEqual([b.clientId]);
    expect(next.illustrationChoices).toEqual([
      { nameKey: 'борщ', illustration: null },
    ]);
    expect(next.settings).toMatchObject({ theme: 'dark', units: 'us' });

    // A full reload still knows about the deletion and the reset choice.
    const again = await t.sync(0);
    expect(again.meals.map((m) => m.clientId)).toEqual([
      a.clientId,
      c.clientId,
    ]);
    expect(again.deletedMealClientIds).toEqual([b.clientId]);
  });

  it('pages 501 meals as 500 + 1, settings in rev order', async () => {
    const t = await setup();
    const userId = t.db.prepare('SELECT id FROM users').pluck().get() as number;
    const insert = t.db.prepare(
      `INSERT INTO meals (user_id, client_id, eaten_at, tz_offset_min, local_date, meal_type, rev, created_at, updated_at)
       VALUES (?, ?, 0, 0, '1970-01-01', 'snack', ?, 0, 0)`,
    );
    t.db.transaction(() => {
      for (let i = 0; i < 501; i++)
        insert.run(userId, randomUUID(), bumpRev(t.db, userId));
    })();
    await t.call(t.cookie, 'PATCH', '/account/settings', { theme: 'light' });

    const p1 = await t.sync(0);
    expect(p1.more).toBe(true);
    // The never-changed list of people (rev 0) takes the first slot.
    expect(p1.meals).toHaveLength(499);
    expect(p1.settings).toBeUndefined();
    expect(p1.rev).toBe(499);
    const p2 = await t.sync(p1.rev);
    expect(p2.more).toBe(false);
    expect(p2.meals).toHaveLength(2);
    expect(p2.settings).toMatchObject({ theme: 'light' });
    expect(p2.rev).toBe(502);
  });

  it('sends micros with the photo mark (ADR-0074 §4)', async () => {
    const t = await setup();
    const micros = {
      vitCMg: 40,
      photo: { items: [{ name: 'Rice', grams: 80, known: true }] },
    };
    const item = {
      name: 'Rice',
      grams: 80,
      kcal: 104,
      proteinG: 2,
      fatG: 0,
      carbsG: 23,
      source: 'ai' as const,
      micros,
    };
    await t.addMeal({ items: [item] });
    expect((await t.sync(0)).meals[0]!.items[0]!.micros).toEqual(micros);
  });

  it('a meal re-created after a delete is alive', async () => {
    const t = await setup();
    const body = input();
    const meal = (await t.call(t.cookie, 'POST', '/meals', body)).body as Meal;
    await t.call(t.cookie, 'DELETE', `/meals/${meal.id}`);
    expect((await t.call(t.cookie, 'POST', '/meals', body)).status).toBe(201);
    const res = await t.sync(0);
    expect(res.meals.map((m) => m.clientId)).toEqual([body.clientId]);
    expect(res.deletedMealClientIds).toEqual([]);
  });

  it("never sends another user's data", async () => {
    const t = await setup();
    const other = await t.addUser('other@example.com');
    await t.addMeal({}, other);
    const gone = await t.addMeal({}, other);
    await t.call(other, 'DELETE', `/meals/${gone.id}`);
    await t.call(other, 'PUT', '/illustrations/choices', {
      name: 'Борщ',
      illustration: 'soup',
    });
    await t.call(other, 'PATCH', '/account/settings', { theme: 'dark' });
    await t.call(other, 'PUT', '/profile', { profile: PROFILE, manual: null });
    await t.call(other, 'PUT', `/weighings/${TODAY}`, { weightKg: 71 });
    await t.call(other, 'DELETE', `/weighings/${TODAY}`);
    await t.call(other, 'POST', '/drinks', LATTE);
    await t.call(other, 'POST', '/drink-entries', entry());
    await t.call(other, 'PUT', '/water/goal', { date: TODAY, goalMl: 2500 });
    expect(await t.sync(0)).toEqual({
      rev: 0,
      more: false,
      meals: [],
      deletedMealClientIds: [],
      settings: expect.objectContaining({ theme: 'system', settingsRev: 0 }),
      people: [],
      offers: [],
    });
  });

  it('sends the profile after a save, not when unchanged or never saved', async () => {
    const t = await setup();
    expect((await t.sync(0)).profile).toBeUndefined();
    const before = (await t.sync(0)).rev;
    const saved = await t.call(t.cookie, 'PUT', '/profile', {
      profile: PROFILE,
      manual: null,
      diet: { type: 'vegan', avoid: ['halal'], custom: null },
    });
    const next = await t.sync(before);
    expect(next.profile).toEqual(saved.body);
    expect(next.profile.diet.type).toBe('vegan');
    expect(next.rev).toBe(saved.body.rev);
    expect((await t.sync(next.rev)).profile).toBeUndefined();
  });

  it('sends the check-in explanation switch to another device (ADR-0058 §7)', async () => {
    const t = await setup();
    const other = await t.signIn('admin@example.com');
    const rev = (await t.sync(0, other)).rev;
    await t.call(t.cookie, 'PATCH', '/account/settings', {
      checkinExplainEnabled: false,
    });
    expect((await t.sync(rev, other)).settings).toMatchObject({
      checkinExplainEnabled: false,
    });
  });

  it('sends the check-in explanation row when its rev moves, not again (ADR-0058 §2)', async () => {
    const t = await setup();
    const before = (await t.sync(0)).rev;
    expect((await t.sync(0)).checkinExplanation).toBeUndefined();
    const userId = t.db
      .prepare("SELECT id FROM users WHERE email = 'admin@example.com'")
      .pluck()
      .get() as number;
    const write = (status: string, text: string | null) =>
      t.db
        .prepare(
          `INSERT INTO checkin_explanations (user_id, week, status, text, fingerprint, locale, use_profile, calls, created_at, updated_at, rev)
           VALUES (?, '2026-12-07', ?, ?, 'fp', 'en', 1, 1, 1000, 2000, ?)
           ON CONFLICT (user_id) DO UPDATE SET status = excluded.status, text = excluded.text, rev = excluded.rev`,
        )
        .run(userId, status, text, bumpRev(t.db, userId));
    write('pending', null);
    const first = await t.sync(before);
    expect(first.checkinExplanation).toEqual({
      week: '2026-12-07',
      status: 'pending',
      error: null,
      text: null,
      fingerprint: 'fp',
      locale: 'en',
      useProfile: true,
      useActivity: false,
      provider: null,
      model: null,
      calls: 1,
      createdAt: 1000,
      updatedAt: 2000,
    });
    expect((await t.sync(first.rev)).checkinExplanation).toBeUndefined();
    write('ready', JSON.stringify({ happened: 'A', toTry: 'B' }));
    expect((await t.sync(first.rev)).checkinExplanation).toMatchObject({
      status: 'ready',
      text: { happened: 'A', toTry: 'B' },
    });
  });

  it('sends normDisclaimerHidden in settings', async () => {
    const t = await setup();
    const rev = (await t.sync(0)).rev;
    await t.call(t.cookie, 'PATCH', '/account/settings', {
      normDisclaimerHidden: true,
    });
    expect((await t.sync(rev)).settings).toMatchObject({
      normDisclaimerHidden: true,
    });
  });

  it('sends new, changed and deleted weighings by since', async () => {
    const t = await setup();
    const day = (n: number) => addDays(TODAY, -n);
    const put = (n: number, weightKg: number) =>
      t.call(t.cookie, 'PUT', `/weighings/${day(n)}`, { weightKg });
    expect((await put(2, 71)).status).toBe(200);
    await put(1, 70.5);
    const first = await t.sync(0);
    expect(first.weighings).toEqual([
      {
        date: day(2),
        weightKg: 71,
        bodyFatPct: null,
        healthId: null,
        healthEdited: false,
        rev: expect.any(Number),
        updatedAt: expect.any(String),
      },
      {
        date: day(1),
        weightKg: 70.5,
        bodyFatPct: null,
        healthId: null,
        healthEdited: false,
        rev: expect.any(Number),
        updatedAt: expect.any(String),
      },
    ]);
    expect((await t.sync(first.rev)).weighings).toBeUndefined();

    await put(2, 71.2);
    await put(0, 70);
    const next = await t.sync(first.rev);
    expect(next.weighings).toEqual([
      {
        date: day(2),
        weightKg: 71.2,
        bodyFatPct: null,
        healthId: null,
        healthEdited: false,
        rev: expect.any(Number),
        updatedAt: expect.any(String),
      },
      {
        date: day(0),
        weightKg: 70,
        bodyFatPct: null,
        healthId: null,
        healthEdited: false,
        rev: expect.any(Number),
        updatedAt: expect.any(String),
      },
    ]);

    // Deleting an older day leaves the profile weight (latest day) as is: only the deletion comes.
    expect(
      (await t.call(t.cookie, 'DELETE', `/weighings/${day(2)}`)).status,
    ).toBe(200);
    expect(await t.sync(next.rev)).toEqual({
      rev: next.rev + 1,
      more: false,
      meals: [],
      deletedMealClientIds: [],
      weighings: [
        {
          date: day(2),
          weightKg: null,
          bodyFatPct: null,
          healthId: null,
          healthEdited: false,
          rev: expect.any(Number),
          updatedAt: expect.any(String),
        },
      ],
    });
    expect((await t.sync(0)).weighings).toContainEqual({
      date: day(2),
      weightKg: null,
      bodyFatPct: null,
      healthId: null,
      healthEdited: false,
      rev: expect.any(Number),
      updatedAt: expect.any(String),
    });
  });

  it('a page can end on a weighing', async () => {
    const t = await setup();
    const userId = t.db.prepare('SELECT id FROM users').pluck().get() as number;
    const insert = t.db.prepare(
      'INSERT INTO weighings (user_id, date, weight_kg, rev, updated_at) VALUES (?, ?, 70, ?, 0)',
    );
    t.db.transaction(() => {
      for (let i = 0; i <= SYNC_PAGE_SIZE; i++)
        insert.run(userId, addDays('2020-01-01', i), bumpRev(t.db, userId));
    })();
    // Never-changed settings and people (rev 0) take the first two slots of the first page.
    const p1 = await t.sync(0);
    expect(p1.more).toBe(true);
    expect(p1.settings).toBeDefined();
    expect(p1.weighings).toHaveLength(SYNC_PAGE_SIZE - 2);
    expect(p1.rev).toBe(SYNC_PAGE_SIZE - 2);
    const p2 = await t.sync(p1.rev);
    expect(p2.more).toBe(false);
    expect(p2.weighings).toEqual(
      [SYNC_PAGE_SIZE - 2, SYNC_PAGE_SIZE - 1, SYNC_PAGE_SIZE].map((i) => ({
        date: addDays('2020-01-01', i),
        weightKg: 70,
        bodyFatPct: null,
        healthId: null,
        healthEdited: false,
        rev: expect.any(Number),
        updatedAt: expect.any(String),
      })),
    );
  });

  it('sends the weighing moved from the profile by migration 0009 at since=0', async () => {
    const t = await setup();
    const userId = t.db.prepare('SELECT id FROM users').pluck().get() as number;
    t.db
      .prepare(
        'INSERT INTO profiles (user_id, weight_kg, updated_at) VALUES (?, 72.5, ?)',
      )
      .run(userId, Date.now());
    // Replay 0009 (and the migrations after it) over a profile saved before it existed.
    t.db.exec(
      'DROP INDEX meals_from_user; ALTER TABLE meals DROP COLUMN received; ALTER TABLE meals DROP COLUMN from_user; ALTER TABLE meals DROP COLUMN from_name; DROP TABLE recipe_checks; ALTER TABLE users DROP COLUMN report_activity; ALTER TABLE energy_days DROP COLUMN final; ALTER TABLE users DROP COLUMN fridge_ended; DROP INDEX cooks_fridge_cooked; ALTER TABLE cooks DROP COLUMN fridge_user_id; ALTER TABLE ready_dishes DROP COLUMN added_by; ALTER TABLE fridge_items DROP COLUMN added_by; DROP TABLE splits; DROP TABLE people_invites; DROP TABLE people; ALTER TABLE users DROP COLUMN people_rev; ALTER TABLE users DROP COLUMN recipes_rev; ALTER TABLE users DROP COLUMN fridge_rev; DROP TABLE client_ops; DROP INDEX recipes_copied_from; ALTER TABLE recipes DROP COLUMN copied_from; ALTER TABLE recipes DROP COLUMN hidden; ALTER TABLE recipes DROP COLUMN share_rev; ALTER TABLE meals DROP COLUMN split; DROP INDEX meal_items_part_of_key; ALTER TABLE meal_items DROP COLUMN part_of_id; ALTER TABLE meal_items DROP COLUMN part_of_name; ALTER TABLE meal_items DROP COLUMN part_of_key; ALTER TABLE meal_items DROP COLUMN part_of_illustration; ALTER TABLE meal_items DROP COLUMN given_g; ALTER TABLE profiles DROP COLUMN target_fat_pct; ALTER TABLE weighings DROP COLUMN health_id; ALTER TABLE weighings DROP COLUMN health_edited; ALTER TABLE drink_entries DROP COLUMN health_id; ALTER TABLE drink_entries DROP COLUMN health_edited; DROP TABLE checkin_explanations; ALTER TABLE users DROP COLUMN checkin_explain_enabled; ALTER TABLE users DROP COLUMN report_body; ALTER TABLE weighings DROP COLUMN import_id; ALTER TABLE weighings DROP COLUMN body_fat_pct; DROP TABLE user_product_micros; ALTER TABLE drink_entries DROP COLUMN barcode; ALTER TABLE drink_entries DROP COLUMN micros; DROP INDEX api_tokens_grant; ALTER TABLE api_tokens DROP COLUMN grant_id; DROP TABLE oauth_codes; DROP TABLE oauth_grants; DROP TABLE oauth_clients; DROP TABLE mcp_writes; ALTER TABLE meals DROP COLUMN by_assistant; ALTER TABLE users DROP COLUMN mcp_write; ALTER TABLE users DROP COLUMN mcp_diet; ALTER TABLE food_products DROP COLUMN composition_serving; ALTER TABLE supplement_doses DROP COLUMN composition; ALTER TABLE supplements DROP COLUMN composition; ALTER TABLE supplements DROP COLUMN barcode; ALTER TABLE users DROP COLUMN burned_chart_style; ALTER TABLE users DROP COLUMN checkin_seen_week; ALTER TABLE users DROP COLUMN goal_kept_at_kg; ALTER TABLE ai_settings DROP COLUMN report_model; ALTER TABLE user_ai_settings DROP COLUMN report_model; ALTER TABLE users DROP COLUMN report_profile; ALTER TABLE users DROP COLUMN report_weight; DROP TABLE native_codes; DROP TABLE energy_days; DROP INDEX cooks_recipe_id; DROP INDEX ready_dishes_recipe_id; DROP TABLE server_flags; DROP INDEX recipe_ingredients_fridge_item_id; DROP INDEX cook_writeoffs_fridge_item_id; ALTER TABLE cook_writeoffs DROP COLUMN unit; ALTER TABLE ready_dishes DROP COLUMN micros_100; ALTER TABLE meal_items DROP COLUMN micros; ALTER TABLE recipe_ingredients DROP COLUMN micros; ALTER TABLE food_products DROP COLUMN micros_100; ALTER TABLE users DROP COLUMN micros_enabled; DROP TABLE cook_writeoffs; DROP TABLE cooks; ALTER TABLE recipe_ingredients DROP COLUMN fridge_item_id; DROP TABLE fridge_items; DROP TABLE photo_ai; DROP TABLE ai_fallback; ALTER TABLE meal_items DROP COLUMN may_contain; DROP TABLE report_usage; DROP TABLE reports; ALTER TABLE profiles DROP COLUMN diet_custom; ALTER TABLE profiles DROP COLUMN diet_avoid; ALTER TABLE profiles DROP COLUMN diet_type; DROP TABLE supplement_tombstones; DROP TABLE supplement_doses; DROP TABLE supplements; ALTER TABLE users DROP COLUMN supplements_enabled; ALTER TABLE users DROP COLUMN favorite_drinks; DROP INDEX meal_items_ready_dish_id; ALTER TABLE meal_items DROP COLUMN ready_dish_id; DROP TABLE ready_dishes; DROP TABLE weighings; DROP TABLE ai_settings; DROP TABLE setup_code; DROP TABLE ai_test_runs; DROP TABLE ai_limits; ' +
        'DROP TABLE recipe_tombstones; DROP TABLE recipe_steps; DROP TABLE recipe_ingredients; DROP TABLE recipes; ' +
        'DROP TABLE edible_prefs; DROP TABLE product_prefs; DROP TABLE user_products; DROP TABLE food_products; DROP TABLE integration_settings; ALTER TABLE users DROP COLUMN off_enabled; ALTER TABLE users DROP COLUMN off_hint_at; ALTER TABLE meals DROP COLUMN edit_rev; ALTER TABLE users DROP COLUMN last_export_at; ALTER TABLE users DROP COLUMN last_export_format; DROP INDEX meals_import; ALTER TABLE meals DROP COLUMN import_id; DROP TABLE imports; DROP TABLE api_tokens; ALTER TABLE users DROP COLUMN time_zone; DROP TABLE webhook_schedule; DROP TABLE webhook_deliveries; DROP TABLE webhook_outbox; DROP TABLE webhooks; ALTER TABLE users DROP COLUMN mcp_enabled; DROP TABLE ai_consents; ALTER TABLE meals DROP COLUMN ai_source; ALTER TABLE users DROP COLUMN ai_notice_seen; DROP TABLE instance_ai; DROP TABLE user_ai_settings; ALTER TABLE meal_items DROP COLUMN ai_grams; ALTER TABLE meals DROP COLUMN logged_at; ALTER TABLE meals DROP COLUMN recognized; DROP TABLE water_goals; DROP TABLE drink_entries; DROP TABLE drinks; ALTER TABLE users DROP COLUMN hidden_drinks; ALTER TABLE users DROP COLUMN water_enabled; DROP TABLE challenge_months; DROP TABLE awards; ALTER TABLE users DROP COLUMN streaks_enabled; DROP TABLE chatgpt_auth; ALTER TABLE users DROP COLUMN norm_snoozed_until; ALTER TABLE users DROP COLUMN norm_suggest_enabled; ALTER TABLE profiles DROP COLUMN norm_adaptive_at',
    );
    t.db.pragma('user_version = 8');
    migrate(t.db);
    const rev = t.db
      .prepare('SELECT rev FROM weighings WHERE user_id = ?')
      .pluck()
      .get(userId) as number;
    expect(rev).toBeGreaterThan(0);
    const res = await t.sync(0);
    expect(res.weighings).toEqual([
      {
        date: TODAY,
        weightKg: 72.5,
        bodyFatPct: null,
        healthId: null,
        healthEdited: false,
        rev: expect.any(Number),
        updatedAt: expect.any(String),
      },
    ]);
    expect(rev).toBeLessThanOrEqual(res.rev);
    expect((await t.sync(res.rev)).weighings).toBeUndefined();
  });

  it('sends new, changed and deleted drinks, drink entries and water goals by since', async () => {
    const t = await setup();
    const drink = (await t.call(t.cookie, 'POST', '/drinks', LATTE))
      .body as Drink;
    const water = entry();
    await t.call(t.cookie, 'POST', '/drink-entries', water);
    await t.call(t.cookie, 'PUT', '/water/goal', {
      date: TODAY,
      goalMl: 2500,
    });
    const first = await t.sync(0);
    expect(first.drinks).toEqual([drink]);
    expect(first.drinkEntries).toEqual([
      expect.objectContaining({
        clientId: water.clientId,
        deleted: false,
        rev: expect.any(Number),
      }),
    ]);
    expect(first.waterGoals).toEqual([{ fromDate: TODAY, goalMl: 2500 }]);
    expect((await t.sync(first.rev)).drinks).toBeUndefined();

    await t.call(t.cookie, 'DELETE', `/drinks/${drink.id}`);
    await t.call(t.cookie, 'DELETE', `/drink-entries/${water.clientId}`);
    await t.call(t.cookie, 'PUT', '/water/goal', { date: TODAY, goalMl: null });
    const next = await t.sync(first.rev);
    expect(next.drinks).toEqual([
      { ...drink, deleted: true, updatedAt: expect.any(Number) },
    ]);
    expect(next.drinkEntries).toEqual([
      expect.objectContaining({ clientId: water.clientId, deleted: true }),
    ]);
    expect(next.waterGoals).toEqual([{ fromDate: TODAY, goalMl: null }]);
    expect(next.meals).toEqual([]);
  });

  it('migration 0097 sends live own drinks once more, a page can end on one', async () => {
    const t = await setup();
    const userId = t.db.prepare('SELECT id FROM users').pluck().get() as number;
    await t.addUser('other@example.com');
    const insert = t.db.prepare(
      `INSERT INTO drinks (user_id, name, illustration, kcal, protein_g, fat_g, carbs_g, counts_water, deleted, rev, created_at, updated_at)
       VALUES (?, 'Latte', 'coffee', 50, 3, 2, 5, 0, ?, ?, 0, ?)`,
    );
    const total = SYNC_PAGE_SIZE + 5;
    t.db.transaction(() => {
      insert.run(userId, 1, bumpRev(t.db, userId), 7);
      for (let i = 1; i <= total; i++)
        insert.run(userId, 0, bumpRev(t.db, userId), i);
      insert.run(userId + 1, 0, bumpRev(t.db, userId + 1), 5);
    })();
    // A device that has everything.
    const before = total + 1;
    expect((await t.sync(before)).drinks).toBeUndefined();
    t.db.exec(
      'ALTER TABLE splits DROP COLUMN whole_at; ALTER TABLE splits DROP COLUMN hidden_at; DROP INDEX meals_from_user; ALTER TABLE meals DROP COLUMN received; ALTER TABLE meals DROP COLUMN from_user; ALTER TABLE meals DROP COLUMN from_name; DROP INDEX drink_entries_photo; ALTER TABLE drink_entries DROP COLUMN photo_id; ALTER TABLE drink_entries DROP COLUMN photo_full',
    );
    t.db.pragma('user_version = 96');
    migrate(t.db);

    const p1 = await t.sync(before);
    expect(p1.more).toBe(true);
    const p2 = await t.sync(p1.rev);
    expect(p2.more).toBe(false);
    // Every one of them, once, `updated_at` untouched; the deleted one stays.
    expect([...p1.drinks!, ...p2.drinks!].map((d) => d.updatedAt)).toEqual(
      Array.from({ length: total }, (_, i) => i + 1),
    );
    expect(p2.rev).toBe(before + total);
    expect((await t.sync(p2.rev)).drinks).toBeUndefined();
    expect(
      t.db.prepare('SELECT id, sync_rev FROM users ORDER BY id').raw().all(),
    ).toEqual([
      [userId, before + total],
      [userId + 1, 2],
    ]);
  });

  it('sends a dropped full photo of drink entries again (ADR-0091 §3)', async () => {
    const t = await setup();
    const photoId = 'p'.repeat(22);
    for (let i = 0; i < 2; i++)
      await t.call(t.cookie, 'POST', '/drink-entries', entry());
    // Taken in January, 30 days are long over.
    t.db
      .prepare('UPDATE drink_entries SET photo_id = ?, photo_full = 1')
      .run(photoId);
    const { rev, drinkEntries } = await t.sync(0);
    expect(drinkEntries!.map((e) => e.photo)).toEqual(
      Array(2).fill({ id: photoId, full: true }),
    );
    await sweepPhotos(t.db, dirs.at(-1)!, Date.now());
    expect((await t.sync(rev)).drinkEntries!.map((e) => e.photo)).toEqual(
      Array(2).fill({ id: photoId, full: false }),
    );
  });

  it('a page can end on drink entries', async () => {
    const t = await setup();
    for (let i = 0; i <= SYNC_PAGE_SIZE; i++)
      await t.call(t.cookie, 'POST', '/drink-entries', entry());
    const p1 = await t.sync(0);
    expect(p1.more).toBe(true);
    expect(p1.drinkEntries).toHaveLength(SYNC_PAGE_SIZE - 2);
    const p2 = await t.sync(p1.rev);
    expect(p2.more).toBe(false);
    expect(p2.drinkEntries).toHaveLength(3);
  });

  it('needs a session and a valid since', async () => {
    const t = await setup();
    expect((await t.call('', 'GET', '/sync?since=0')).status).toBe(401);
    expect((await t.call(t.cookie, 'GET', '/sync?since=-1')).status).toBe(400);
    expect((await t.call(t.cookie, 'GET', '/sync')).status).toBe(400);
  });
});

describe('PATCH /api/meals/:id editedAt', () => {
  it('ignores an edit older than the stored one, applies an equal one', async () => {
    const t = await setup();
    const meal = await t.addMeal();
    const now = Date.now();
    const edit = (mealType: string, editedAt: number) =>
      t.call(t.cookie, 'PATCH', `/meals/${meal.id}`, { mealType, editedAt });

    expect((await edit('dinner', now - 1000)).body).toMatchObject({
      mealType: 'dinner',
    });
    const old = await edit('snack', now - 2000);
    expect(old.status).toBe(200);
    expect(old.body).toMatchObject({ mealType: 'dinner' });
    expect((await edit('breakfast', now - 1000)).body).toMatchObject({
      mealType: 'breakfast',
    });
    // Unchanged meals do not move the rev.
    const { rev } = await t.sync(0);
    await edit('snack', now - 5000);
    expect((await t.sync(rev)).meals).toEqual([]);
  });

  it('clamps a future editedAt to server time', async () => {
    const t = await setup();
    const meal = await t.addMeal();
    await t.call(t.cookie, 'PATCH', `/meals/${meal.id}`, {
      mealType: 'dinner',
      editedAt: Date.now() + 86_400_000,
    });
    const res = await t.call(t.cookie, 'PATCH', `/meals/${meal.id}`, {
      mealType: 'snack',
    });
    expect(res.body).toMatchObject({ mealType: 'snack' });
  });
});
