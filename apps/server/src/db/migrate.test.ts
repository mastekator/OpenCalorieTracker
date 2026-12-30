import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readRecipe } from '../recipes/read.js';
import { migrate } from './migrate.js';
import { openDb } from './open.js';

const tables = (db: ReturnType<typeof openDb>) =>
  db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    )
    .pluck()
    .all();

/** Undoes 0100. */
const DROP_MEAL_FROM =
  'DROP INDEX meals_from_user; ALTER TABLE meals DROP COLUMN received; ALTER TABLE meals DROP COLUMN from_user; ALTER TABLE meals DROP COLUMN from_name;';

/** Undoes 0099, where the test keeps `splits`. */
const DROP_SPLIT_HIDDEN = 'ALTER TABLE splits DROP COLUMN hidden_at;';

/** Undoes 0101, where the test keeps `splits`. */
const DROP_SPLIT_WHOLE = 'ALTER TABLE splits DROP COLUMN whole_at;';

/** Undoes 0098. */
const DROP_ENTRY_PHOTO =
  'DROP INDEX drink_entries_photo; ALTER TABLE drink_entries DROP COLUMN photo_id; ALTER TABLE drink_entries DROP COLUMN photo_full;';

/** Undoes 0096, 0095, 0094, 0093, 0092, 0091, 0090, 0089, 0088, 0087, 0086, 0085, 0084, 0083, 0082, 0080, 0079, 0078, 0077, 0076, 0075, 0073, 0072, 0071, 0070, 0069, 0068, 0067, 0066 and 0065 so a test can replay an older migration. */
const dropCheckin = (db: ReturnType<typeof openDb>) =>
  db.exec(
    'DROP TABLE recipe_checks; ALTER TABLE checkin_explanations DROP COLUMN use_activity; ALTER TABLE reports DROP COLUMN use_activity; ALTER TABLE ai_consents DROP COLUMN activity; ALTER TABLE users DROP COLUMN report_activity; ALTER TABLE energy_days DROP COLUMN final; ALTER TABLE users DROP COLUMN fridge_ended; DROP INDEX cooks_fridge_cooked; ALTER TABLE cooks DROP COLUMN fridge_user_id; ALTER TABLE ready_dishes DROP COLUMN added_by; ALTER TABLE fridge_items DROP COLUMN added_by; DROP TABLE splits; DROP TABLE people_invites; DROP TABLE people; ALTER TABLE users DROP COLUMN people_rev; ALTER TABLE users DROP COLUMN recipes_rev; ALTER TABLE users DROP COLUMN fridge_rev; ALTER TABLE fridge_items DROP COLUMN fridge_rev; DROP TABLE client_ops; DROP INDEX recipes_copied_from; ALTER TABLE recipes DROP COLUMN copied_from; ALTER TABLE recipes DROP COLUMN hidden; ALTER TABLE recipes DROP COLUMN share_rev; ALTER TABLE meals DROP COLUMN split; DROP INDEX meal_items_part_of_key; ALTER TABLE meal_items DROP COLUMN part_of_id; ALTER TABLE meal_items DROP COLUMN part_of_name; ALTER TABLE meal_items DROP COLUMN part_of_key; ALTER TABLE meal_items DROP COLUMN part_of_illustration; ALTER TABLE meal_items DROP COLUMN given_g; ALTER TABLE profiles DROP COLUMN target_fat_pct; ALTER TABLE ai_consents DROP COLUMN body; ALTER TABLE weighings DROP COLUMN health_id; ALTER TABLE weighings DROP COLUMN health_edited; ALTER TABLE drink_entries DROP COLUMN health_id; ALTER TABLE drink_entries DROP COLUMN health_edited; DROP TABLE checkin_explanations; ALTER TABLE users DROP COLUMN checkin_explain_enabled; ALTER TABLE users DROP COLUMN report_body; ALTER TABLE weighings DROP COLUMN import_id; ALTER TABLE weighings DROP COLUMN body_fat_pct; DROP TABLE user_product_micros; ALTER TABLE drink_entries DROP COLUMN barcode; ALTER TABLE drink_entries DROP COLUMN micros; DROP INDEX api_tokens_grant; ALTER TABLE api_tokens DROP COLUMN grant_id; DROP TABLE oauth_codes; DROP TABLE oauth_grants; DROP TABLE oauth_clients; DROP TABLE mcp_writes; ALTER TABLE meals DROP COLUMN by_assistant; ALTER TABLE users DROP COLUMN mcp_write; ALTER TABLE users DROP COLUMN mcp_diet; ALTER TABLE food_products DROP COLUMN composition_serving; ALTER TABLE supplement_doses DROP COLUMN composition; ALTER TABLE supplements DROP COLUMN composition; ALTER TABLE supplements DROP COLUMN barcode; ALTER TABLE users DROP COLUMN burned_chart_style; ALTER TABLE users DROP COLUMN checkin_seen_week; ALTER TABLE users DROP COLUMN goal_kept_at_kg',
  );

describe('migrate', () => {
  it('brings an empty database to the latest version', () => {
    const db = openDb(':memory:');
    migrate(db);
    expect(db.pragma('user_version', { simple: true })).toBe(101);
    expect(tables(db)).toEqual([
      'agent_drafts',
      'agent_messages',
      'ai_consents',
      'ai_fallback',
      'ai_limits',
      'ai_settings',
      'ai_test_runs',
      'api_tokens',
      'awards',
      'challenge_months',
      'chatgpt_auth',
      'checkin_explanations',
      'client_ops',
      'cook_writeoffs',
      'cooks',
      'drink_entries',
      'drinks',
      'edible_prefs',
      'energy_days',
      'food_products',
      'fridge_items',
      'illustration_choices',
      'imports',
      'instance_ai',
      'integration_settings',
      'invites',
      'login_guards',
      'mcp_writes',
      'meal_items',
      'meal_tombstones',
      'meals',
      'native_codes',
      'oauth_clients',
      'oauth_codes',
      'oauth_grants',
      'passkeys',
      'passwords',
      'people',
      'people_invites',
      'photo_ai',
      'product_prefs',
      'profiles',
      'ready_dishes',
      'recipe_checks',
      'recipe_ingredients',
      'recipe_steps',
      'recipe_tombstones',
      'recipes',
      'report_usage',
      'reports',
      'server_flags',
      'sessions',
      'setup_code',
      'splits',
      'sqlite_sequence',
      'supplement_doses',
      'supplement_tombstones',
      'supplements',
      'user_ai_settings',
      'user_product_micros',
      'user_products',
      'users',
      'water_goals',
      'webhook_deliveries',
      'webhook_outbox',
      'webhook_schedule',
      'webhooks',
      'weighings',
    ]);
  });

  it('accepts import and api dish sources (ADR-0026 §5)', () => {
    const db = openDb(':memory:');
    migrate(db);
    db.exec(
      "INSERT INTO users (id, email, role, webauthn_user_id, created_at) VALUES (1, 'a@b.c', 'user', randomblob(16), 0);" +
        "INSERT INTO meals (id, user_id, client_id, eaten_at, tz_offset_min, local_date, meal_type, created_at, updated_at) VALUES (1, 1, 'c', 0, 0, '2024-01-01', 'lunch', 0, 0);",
    );
    const add = db.prepare(
      "INSERT INTO meal_items (meal_id, position, name, name_key, grams, kcal, protein_g, fat_g, carbs_g, source) VALUES (1, 0, 'x', 'x', 0, 0, 0, 0, 0, ?)",
    );
    add.run('import');
    add.run('api');
    expect(() => add.run('other')).toThrow(/CHECK/);
  });

  it('gives every migration its own number', () => {
    // migrate() skips a file whose number is <= user_version, so a duplicate is never applied
    // on a database that already took its twin. The 0005 pair predates any release.
    const numbers = readdirSync(new URL('./migrations/', import.meta.url))
      .filter((f) => /^\d{4}_\w+\.sql$/.test(f))
      .map((f) => f.slice(0, 4));
    expect(numbers.filter((n, i) => numbers.indexOf(n) !== i)).toEqual([
      '0005',
    ]);
  });

  it('does nothing when run again', () => {
    const db = openDb(':memory:');
    migrate(db);
    const before = db
      .prepare('SELECT sql FROM sqlite_master ORDER BY name')
      .pluck()
      .all();
    migrate(db);
    expect(db.pragma('user_version', { simple: true })).toBe(101);
    expect(
      db.prepare('SELECT sql FROM sqlite_master ORDER BY name').pluck().all(),
    ).toEqual(before);
  });

  it('indexes recipe_id of ready dishes and cooks over a 0057 database (0058)', () => {
    const db = openDb(':memory:');
    migrate(db);
    dropCheckin(db);
    db.exec(
      'ALTER TABLE ai_test_runs DROP COLUMN kind; ALTER TABLE ai_settings DROP COLUMN report_model; ALTER TABLE user_ai_settings DROP COLUMN report_model; ALTER TABLE users DROP COLUMN report_profile; ALTER TABLE users DROP COLUMN report_weight; DROP TABLE native_codes; DROP TABLE energy_days; DROP INDEX ready_dishes_recipe_id; DROP INDEX cooks_recipe_id',
    );
    db.exec(DROP_ENTRY_PHOTO);
    db.exec(DROP_MEAL_FROM);
    db.pragma('user_version = 57');
    migrate(db);
    expect(
      db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'index' AND name IN ('cooks_recipe_id', 'ready_dishes_recipe_id') ORDER BY name",
        )
        .pluck()
        .all(),
    ).toEqual(['cooks_recipe_id', 'ready_dishes_recipe_id']);
  });

  it('rebuilds ready dishes keeping data, links and indexes; ids are not reused (0081)', () => {
    const db = openDb(':memory:');
    migrate(db);
    db.exec(
      `INSERT INTO users (id, email, role, webauthn_user_id, created_at) VALUES (1, 'a@b.c', 'user', x'01', 0);
       INSERT INTO meals (id, user_id, client_id, eaten_at, tz_offset_min, local_date, meal_type, created_at, updated_at)
         VALUES (1, 1, 'c', 0, 0, '2024-01-01', 'lunch', 0, 0);
       DROP TABLE ready_dishes;`,
    );
    // The table as 0041, 0055 and 0058 left it.
    const file = (name: string) =>
      readFileSync(new URL(`./migrations/${name}`, import.meta.url), 'utf8');
    db.exec(file('0041_ready_dishes.sql').split('ALTER TABLE')[0]!);
    db.exec(file('0055_ready_micros.sql'));
    db.exec(
      'DROP TABLE recipe_checks; ALTER TABLE people DROP COLUMN recipe_checks; CREATE INDEX ready_dishes_recipe_id ON ready_dishes (recipe_id)',
    );
    db.exec(
      `INSERT INTO ready_dishes (id, user_id, name, kcal_100, protein_100, fat_100, carbs_100, serving_g,
         initial_g, adjust_g, cooked_at, discarded_at, rev, micros_100)
         VALUES (3, 1, 'Stew', 120, 8, 6, 9, 300, 1200, -50.5, 10, NULL, 4, '{"fiberG":2}'),
                (7, 1, 'Soup', 50, 2, 1, 5, NULL, 900, 0, 11, 12, 5, NULL);
       INSERT INTO meal_items (meal_id, position, name, name_key, grams, given_g, kcal, protein_g, fat_g, carbs_g, source, ready_dish_id)
         VALUES (1, 0, 'x', 'x', 100, 200, 0, 0, 0, 0, 'recipe', 3);`,
    );
    const rows = () => db.prepare('SELECT * FROM ready_dishes').all();
    const before = rows();
    db.exec(
      'DROP INDEX meal_items_part_of_key; ALTER TABLE meal_items DROP COLUMN part_of_id; ALTER TABLE meal_items DROP COLUMN part_of_name; ALTER TABLE meal_items DROP COLUMN part_of_key; ALTER TABLE meal_items DROP COLUMN part_of_illustration; ALTER TABLE checkin_explanations DROP COLUMN use_activity; ALTER TABLE reports DROP COLUMN use_activity; ALTER TABLE ai_consents DROP COLUMN activity; ALTER TABLE users DROP COLUMN report_activity; ALTER TABLE energy_days DROP COLUMN final; ALTER TABLE users DROP COLUMN fridge_ended; DROP INDEX cooks_fridge_cooked; ALTER TABLE cooks DROP COLUMN fridge_user_id; ALTER TABLE fridge_items DROP COLUMN added_by; DROP TABLE splits; ALTER TABLE people DROP COLUMN share_fridge; ALTER TABLE people DROP COLUMN share_recipes; ALTER TABLE users DROP COLUMN recipes_rev; ALTER TABLE users DROP COLUMN fridge_rev; ALTER TABLE fridge_items DROP COLUMN fridge_rev; DROP TABLE client_ops; DROP INDEX recipes_copied_from; ALTER TABLE recipes DROP COLUMN copied_from; ALTER TABLE recipes DROP COLUMN hidden; ALTER TABLE recipes DROP COLUMN share_rev',
    );
    db.exec(DROP_ENTRY_PHOTO);
    db.exec(DROP_MEAL_FROM);
    db.pragma('user_version = 80');
    migrate(db);
    // 0087 counts the dishes as the owner's.
    expect(rows()).toEqual(
      before.map((r) => ({ ...(r as object), added_by: 1 })),
    );
    expect(
      db.prepare('SELECT ready_dish_id FROM meal_items').pluck().all(),
    ).toEqual([3]);
    expect(
      db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'ready_dishes' ORDER BY name",
        )
        .pluck()
        .all(),
    ).toEqual(['ready_dishes_recipe_id', 'ready_dishes_user_rev']);

    db.exec('DELETE FROM ready_dishes WHERE id = 7');
    expect(
      db
        .prepare(
          "INSERT INTO ready_dishes (user_id, name, kcal_100, protein_100, fat_100, carbs_100, initial_g, cooked_at, rev) VALUES (1, 'New', 1, 1, 1, 1, 1, 1, 1) RETURNING id",
        )
        .pluck()
        .get(),
    ).toBe(8);
    // The link still works: a deleted dish clears it.
    db.exec('DELETE FROM ready_dishes WHERE id = 3');
    expect(
      db.prepare('SELECT ready_dish_id FROM meal_items').pluck().all(),
    ).toEqual([null]);
  });

  it('cascades user deletion', () => {
    const db = openDb(':memory:');
    migrate(db);
    db.prepare(
      "INSERT INTO users (id, email, role, webauthn_user_id, created_at) VALUES (1, 'a@b.c', 'user', x'01', 0)",
    ).run();
    db.prepare(
      "INSERT INTO passwords (user_id, hash, updated_at) VALUES (1, 'h', 0)",
    ).run();
    db.prepare(
      "INSERT INTO edible_prefs (user_id, key, pct, updated_at) VALUES (1, 'banana', 65, 0)",
    ).run();
    db.prepare(
      "INSERT INTO user_ai_settings (user_id, provider, model, updated_at) VALUES (1, 'google', 'm', 0)",
    ).run();
    db.prepare('DELETE FROM users WHERE id = 1').run();
    expect(db.prepare('SELECT COUNT(*) FROM passwords').pluck().get()).toBe(0);
    expect(db.prepare('SELECT COUNT(*) FROM edible_prefs').pluck().get()).toBe(
      0,
    );
    expect(
      db.prepare('SELECT COUNT(*) FROM user_ai_settings').pluck().get(),
    ).toBe(0);
  });

  it('creates the one instance_ai row with a UUID host id (0033)', () => {
    const db = openDb(':memory:');
    migrate(db);
    expect(db.prepare('SELECT * FROM instance_ai').all()).toEqual([
      {
        id: 1,
        allow_user_keys: 1,
        host_id: expect.stringMatching(
          /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
        ),
      },
    ]);
  });

  it('keeps at most one chatgpt_auth row (0037)', () => {
    const db = openDb(':memory:');
    migrate(db);
    const insert = (id: number) =>
      db
        .prepare(
          "INSERT INTO chatgpt_auth (id, client_id, access_enc, refresh_enc, expires_at, signed_in_at, rev) VALUES (?, 'c', 'a', 'r', 0, 0, 1)",
        )
        .run(id);
    insert(1);
    expect(() => insert(2)).toThrow(/CHECK/);
  });

  it('marks existing meals recognized and logged when created (0034)', () => {
    const db = openDb(':memory:');
    const dir = new URL('./migrations/', import.meta.url);
    // The database as version 33 left it.
    for (const f of readdirSync(dir)
      .filter((f) => /^\d{4}_\w+\.sql$/.test(f) && f < '0034')
      .sort())
      db.exec(readFileSync(new URL(f, dir), 'utf8'));
    db.pragma('user_version = 33');
    db.prepare(
      "INSERT INTO users (id, email, role, webauthn_user_id, created_at) VALUES (1, 'a@b.c', 'user', x'01', 0)",
    ).run();
    const meal = db.prepare(
      `INSERT INTO meals (id, user_id, client_id, eaten_at, tz_offset_min, local_date, meal_type, created_at, updated_at)
       VALUES (?, 1, ?, 0, 0, '1970-01-01', 'lunch', ?, 0)`,
    );
    const item = db.prepare(
      `INSERT INTO meal_items (meal_id, position, name, name_key, grams, kcal, protein_g, fat_g, carbs_g, source)
       VALUES (?, ?, 'x', 'x', 100, 1, 0, 0, 0, ?)`,
    );
    meal.run(1, 'a', 111);
    item.run(1, 0, 'manual');
    item.run(1, 1, 'ai');
    meal.run(2, 'b', 222);
    item.run(2, 0, 'manual');
    db.prepare(
      `INSERT INTO meals (id, user_id, client_id, eaten_at, tz_offset_min, local_date, meal_type, created_at, updated_at)
       VALUES (3, 1, 'import:1:0', 50, 0, '1970-01-01', 'lunch', 333, 0)`,
    ).run();

    migrate(db);
    expect(
      db
        .prepare('SELECT id, recognized, logged_at FROM meals ORDER BY id')
        .all(),
    ).toEqual([
      { id: 1, recognized: 1, logged_at: 111 },
      { id: 2, recognized: 0, logged_at: 222 },
      { id: 3, recognized: 0, logged_at: 50 },
    ]);
    expect(
      db.prepare('SELECT DISTINCT ai_grams FROM meal_items').pluck().all(),
    ).toEqual([null]);
  });

  it('keeps dishes and allows only quick ones without grams (0040)', () => {
    const db = openDb(':memory:');
    const dir = new URL('./migrations/', import.meta.url);
    // The database as version 39 left it.
    for (const f of readdirSync(dir)
      .filter((f) => /^\d{4}_\w+\.sql$/.test(f) && f < '0040')
      .sort())
      db.exec(readFileSync(new URL(f, dir), 'utf8'));
    db.pragma('user_version = 39');
    db.prepare(
      "INSERT INTO users (id, email, role, webauthn_user_id, created_at) VALUES (1, 'a@b.c', 'user', x'01', 0)",
    ).run();
    db.prepare(
      `INSERT INTO meals (id, user_id, client_id, eaten_at, tz_offset_min, local_date, meal_type, created_at, updated_at)
       VALUES (1, 1, 'a', 0, 0, '1970-01-01', 'lunch', 0, 0)`,
    ).run();
    db.prepare(
      `INSERT INTO meal_items (meal_id, position, name, name_key, grams, unit, kcal, protein_g, fat_g, carbs_g, source, ai_grams, food_id)
       VALUES (1, 0, 'Milk', 'milk', 250, 'ml', 150, 8, 8, 12, 'manual', NULL, NULL),
              (1, 1, 'Soup', 'soup', 300, 'g', 200, 10, 5, 20, 'ai', 280, NULL),
              (1, 2, 'Rice', 'rice', 100, 'g', 130, 3, 0, 28, 'food', NULL, 'usda:1')`,
    ).run();
    const indexes = () =>
      db
        .prepare(
          "SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'meal_items' ORDER BY name",
        )
        .all();
    const before = indexes();
    const rows = db.prepare('SELECT * FROM meal_items ORDER BY id').all();

    migrate(db);
    // 0041 and 0094 add columns and indexes on top.
    expect(db.prepare('SELECT * FROM meal_items ORDER BY id').all()).toEqual(
      rows.map((r) => ({
        ...(r as object),
        ready_dish_id: null,
        may_contain: null,
        given_g: null,
        part_of_id: null,
        part_of_name: null,
        part_of_key: null,
        part_of_illustration: null,
        micros: null,
      })),
    );
    expect(
      indexes().filter(
        (i) =>
          !['meal_items_part_of_key', 'meal_items_ready_dish_id'].includes(
            (i as { name: string }).name,
          ),
      ),
    ).toEqual(before);
    const add = (grams: number | null, unit: string | null, source: string) =>
      db
        .prepare(
          `INSERT INTO meal_items (meal_id, position, name, name_key, grams, unit, kcal, protein_g, fat_g, carbs_g, source)
           VALUES (1, 9, '', '', ?, ?, 100, 0, 0, 0, ?)`,
        )
        .run(grams, unit, source);
    add(null, null, 'quick');
    expect(() => add(100, null, 'quick')).toThrow(/CHECK/);
    expect(() => add(null, 'g', 'quick')).toThrow(/CHECK/);
    expect(() => add(null, null, 'manual')).toThrow(/CHECK/);
    expect(() => add(100, null, 'manual')).toThrow(/CHECK/);
  });

  it('keeps edible_prefs.pct within 10..100', () => {
    const db = openDb(':memory:');
    migrate(db);
    db.prepare(
      "INSERT INTO users (id, email, role, webauthn_user_id, created_at) VALUES (1, 'a@b.c', 'user', x'01', 0)",
    ).run();
    const add = db.prepare(
      'INSERT INTO edible_prefs (user_id, key, pct, updated_at) VALUES (1, ?, ?, 0)',
    );
    expect(() => add.run('a', 5)).toThrow(/CHECK/);
    expect(() => add.run('b', 105)).toThrow(/CHECK/);
    add.run('c', 10);
    add.run('d', 100);
  });

  it('keeps users and their data when rebuilding users in 0005', () => {
    const db = openDb(':memory:');
    // The database as version 4 left it.
    const dir = new URL('./migrations/', import.meta.url);
    for (const f of readdirSync(dir).sort().slice(0, 4))
      db.exec(readFileSync(new URL(f, dir), 'utf8'));
    db.pragma('user_version = 4');
    db.prepare(
      "INSERT INTO users (id, email, role, webauthn_user_id, created_at, locale, sync_rev) VALUES (1, 'a@b.c', 'user', x'01', 0, 'ru', 7)",
    ).run();
    db.prepare(
      "INSERT INTO passwords (user_id, hash, updated_at) VALUES (1, 'h', 0)",
    ).run();
    db.prepare(
      `INSERT INTO meals (user_id, client_id, eaten_at, tz_offset_min, local_date, meal_type, created_at, updated_at)
       VALUES (1, 'c', 0, 0, '1970-01-01', 'lunch', 0, 0)`,
    ).run();

    migrate(db);
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(
      db
        .prepare(
          'SELECT email, locale, sync_rev, photo_retention_days, off_enabled, off_hint_at FROM users',
        )
        .get(),
    ).toEqual({
      email: 'a@b.c',
      locale: 'ru',
      sync_rev: 7,
      photo_retention_days: 30,
      off_enabled: 0,
      off_hint_at: null,
    });
    expect(db.prepare('SELECT COUNT(*) FROM meals').pluck().get()).toBe(1);
    db.prepare('UPDATE users SET photo_retention_days = NULL').run();
    db.prepare('DELETE FROM users WHERE id = 1').run();
    expect(db.prepare('SELECT COUNT(*) FROM passwords').pluck().get()).toBe(0);
    expect(db.prepare('SELECT COUNT(*) FROM meals').pluck().get()).toBe(0);
  });

  it('keeps imports and the rows that point at them when 0074 rebuilds imports', () => {
    const db = openDb(':memory:');
    const dir = new URL('./migrations/', import.meta.url);
    for (const f of readdirSync(dir)
      .filter((f) => /^\d{4}_\w+\.sql$/.test(f) && f < '0074')
      .sort())
      db.exec(readFileSync(new URL(f, dir), 'utf8'));
    db.pragma('user_version = 73');
    db.exec(`
      INSERT INTO users (id, email, role, webauthn_user_id, created_at) VALUES (1, 'a@b.c', 'user', x'01', 0);
      INSERT INTO imports (id, user_id, source, file_sha256, status, records, created_at, committed_at)
        VALUES (7, 1, 'csv', 'h', 'done', 1, 0, 0);
      INSERT INTO meals (id, user_id, client_id, eaten_at, tz_offset_min, local_date, meal_type, import_id, created_at, updated_at)
        VALUES (1, 1, 'c', 0, 0, '1970-01-01', 'lunch', 7, 0, 0);
      INSERT INTO weighings (user_id, date, weight_kg, import_id, rev, updated_at) VALUES (1, '2024-03-01', 80, 7, 1, 0);`);
    const before = db.prepare('SELECT * FROM imports').all();

    migrate(db);
    expect(db.prepare('SELECT * FROM imports').all()).toEqual(before);
    expect(db.pragma('foreign_key_check')).toEqual([]);
    db.prepare(
      "INSERT INTO imports (user_id, source, file_sha256, status, created_at) VALUES (1, 'weighings', 'w', 'draft', 0)",
    ).run();
    // The links still clear with their import.
    db.pragma('foreign_keys = ON');
    db.prepare('DELETE FROM imports WHERE id = 7').run();
    expect(db.prepare('SELECT import_id FROM meals').pluck().get()).toBeNull();
    expect(
      db.prepare('SELECT import_id FROM weighings').pluck().get(),
    ).toBeNull();
  });

  it('keeps meals and their dishes when rebuilding meal_items in 0014 and 0018', () => {
    const db = openDb(':memory:');
    const dir = new URL('./migrations/', import.meta.url);
    // The database as version 13 left it.
    for (const f of readdirSync(dir)
      .filter((f) => /^\d{4}_\w+\.sql$/.test(f) && f < '0014')
      .sort())
      db.exec(readFileSync(new URL(f, dir), 'utf8'));
    db.pragma('user_version = 13');
    db.prepare(
      "INSERT INTO users (id, email, role, webauthn_user_id, created_at) VALUES (1, 'a@b.c', 'user', x'01', 0)",
    ).run();
    db.prepare(
      `INSERT INTO meals (id, user_id, client_id, eaten_at, tz_offset_min, local_date, meal_type, created_at, updated_at)
       VALUES (1, 1, 'c', 0, 0, '1970-01-01', 'lunch', 0, 0)`,
    ).run();
    const insert = db.prepare(
      `INSERT INTO meal_items (meal_id, position, name, name_key, grams, kcal, protein_g, fat_g,
         carbs_g, source, ai_provider, ai_model, confidence, illustration)
       VALUES (1, ?, ?, ?, 150, 210.5, 7.1, 3.2, 40.4, ?, ?, ?, ?, ?)`,
    );
    insert.run(0, 'Рис', 'рис', 'ai', 'openai', 'gpt', 0.8, 'rice');
    insert.run(1, 'Чай', 'чай', 'manual', null, null, null, null);
    const before = db.prepare('SELECT * FROM meal_items ORDER BY id').all();

    migrate(db);
    expect(db.pragma('user_version', { simple: true })).toBe(101);
    // Old dishes are grams (ADR-0038 §1).
    expect(db.prepare('SELECT * FROM meal_items ORDER BY id').all()).toEqual(
      before.map((r) => ({
        ...(r as object),
        recipe_id: null,
        barcode: null,
        unit: 'g',
        ai_grams: null,
        food_id: null,
        ready_dish_id: null,
        may_contain: null,
        given_g: null,
        part_of_id: null,
        part_of_name: null,
        part_of_key: null,
        part_of_illustration: null,
        micros: null,
      })),
    );
    db.prepare("UPDATE meal_items SET unit = 'ml' WHERE name = 'Чай'").run();
    expect(() =>
      db.prepare("UPDATE meal_items SET unit = 'oz' WHERE name = 'Чай'").run(),
    ).toThrow();
    // The new source passes the CHECK and the link is cleared with its recipe.
    db.prepare(
      `INSERT INTO recipes (id, user_id, name, name_key, rev, created_at, updated_at)
       VALUES (1, 1, 'Плов', 'плов', 1, 0, 0)`,
    ).run();
    db.prepare(
      "UPDATE meal_items SET source = 'recipe', recipe_id = 1 WHERE name = 'Чай'",
    ).run();
    // 0018 adds the barcode sources.
    db.prepare(
      "UPDATE meal_items SET source = 'label' WHERE name = 'Рис'",
    ).run();
    expect(() =>
      db
        .prepare("UPDATE meal_items SET source = 'photo' WHERE name = 'Рис'")
        .run(),
    ).toThrow();
    db.prepare('DELETE FROM recipes').run();
    expect(
      db.prepare("SELECT recipe_id FROM meal_items WHERE name = 'Чай'").get(),
    ).toEqual({ recipe_id: null });
    db.prepare('DELETE FROM meals').run();
    expect(db.prepare('SELECT COUNT(*) FROM meal_items').pluck().get()).toBe(0);
  });

  it('reads recipes saved before 0019 as before and keeps their ingredients through 0027', () => {
    const db = openDb(':memory:');
    const dir = new URL('./migrations/', import.meta.url);
    for (const f of readdirSync(dir)
      .filter((f) => /^\d{4}_\w+\.sql$/.test(f) && f < '0019')
      .sort())
      db.exec(readFileSync(new URL(f, dir), 'utf8'));
    db.pragma('user_version = 18');
    db.prepare(
      "INSERT INTO users (id, email, role, webauthn_user_id, created_at) VALUES (1, 'a@b.c', 'user', x'01', 0)",
    ).run();
    db.prepare(
      `INSERT INTO recipes (id, user_id, name, name_key, cooked_g, servings, rev, created_at, updated_at)
       VALUES (1, 1, 'Плов', 'плов', 900, 3, 1, 0, 0)`,
    ).run();
    db.prepare(
      `INSERT INTO recipe_ingredients (recipe_id, position, name, grams, kcal, protein_g, fat_g,
         carbs_g, source) VALUES (1, 0, 'Рис', 500, 1750, 35, 5, 390, 'manual')`,
    ).run();

    migrate(db);
    expect(readRecipe(db, 1)).toMatchObject({
      name: 'Плов',
      cookedG: 900,
      servings: 3,
      ingredients: [{ name: 'Рис', grams: 500, unit: 'g', kcal: 1750 }],
      per100: null,
      servingG: null,
    });
    expect(() =>
      db.prepare("UPDATE recipe_ingredients SET unit = 'oz'").run(),
    ).toThrow();
    // 0027 adds the barcode source and keeps the cascade.
    db.prepare("UPDATE recipe_ingredients SET source = 'barcode'").run();
    expect(() =>
      db.prepare("UPDATE recipe_ingredients SET source = 'label'").run(),
    ).toThrow();
    db.prepare('DELETE FROM recipes').run();
    expect(
      db.prepare('SELECT COUNT(*) FROM recipe_ingredients').pluck().get(),
    ).toBe(0);
  });

  it('keeps dishes, ingredients, columns and indexes when rebuilding for food in 0039', () => {
    const db = openDb(':memory:');
    const dir = new URL('./migrations/', import.meta.url);
    for (const f of readdirSync(dir)
      .filter((f) => /^\d{4}_\w+\.sql$/.test(f) && f < '0039')
      .sort())
      db.exec(readFileSync(new URL(f, dir), 'utf8'));
    db.exec(
      `INSERT INTO users (id, email, role, webauthn_user_id, created_at) VALUES (1, 'a@b.c', 'user', x'01', 0);
       INSERT INTO meals (id, user_id, client_id, eaten_at, tz_offset_min, local_date, meal_type, created_at, updated_at)
         VALUES (1, 1, 'c', 0, 0, '1970-01-01', 'lunch', 0, 0);
       INSERT INTO recipes (id, user_id, name, name_key, rev, created_at, updated_at)
         VALUES (1, 1, 'Плов', 'плов', 1, 0, 0);
       INSERT INTO meal_items (meal_id, position, name, name_key, grams, kcal, protein_g, fat_g,
         carbs_g, source, ai_provider, ai_model, confidence, illustration, recipe_id, barcode, unit, ai_grams)
         VALUES (1, 0, 'Рис', 'рис', 150, 210, 7, 3, 40, 'ai', 'openai', 'gpt', 0.8, 'rice', 1, '4006381333931', 'ml', 140);
       INSERT INTO recipe_ingredients (recipe_id, position, name, grams, kcal, protein_g, fat_g, carbs_g, source, unit)
         VALUES (1, 0, 'Рис', 500, 1750, 35, 5, 390, 'barcode', 'g');`,
    );
    const shape = (t: string) => ({
      columns: db.pragma(`table_info(${t})`),
      indexes: db
        .prepare(
          "SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? ORDER BY name",
        )
        .all(t),
      rows: db.prepare(`SELECT * FROM ${t}`).all(),
    });
    const before = [shape('meal_items'), shape('recipe_ingredients')];

    // Only 0039: later rebuilds (0040) change the shape on purpose.
    db.pragma('foreign_keys = OFF');
    db.exec(readFileSync(new URL('0039_food_source.sql', dir), 'utf8'));
    db.pragma('foreign_keys = ON');
    const foodCol = (cid: number) => ({
      cid,
      name: 'food_id',
      type: 'TEXT',
      notnull: 0,
      dflt_value: null,
      pk: 0,
    });
    expect([shape('meal_items'), shape('recipe_ingredients')]).toEqual(
      before.map((b) => ({
        columns: [...(b.columns as object[]), foodCol(b.columns.length)],
        indexes: b.indexes,
        rows: b.rows.map((r) => ({ ...(r as object), food_id: null })),
      })),
    );
    db.prepare(
      "UPDATE meal_items SET source = 'food', food_id = 'usda:1'",
    ).run();
    db.prepare(
      "UPDATE recipe_ingredients SET source = 'food', food_id = 'usda:1'",
    ).run();
    expect(() =>
      db.prepare("UPDATE recipe_ingredients SET source = 'label'").run(),
    ).toThrow();
    // Cascades and the recipe link survive the rebuild.
    db.prepare('DELETE FROM recipes').run();
    expect(db.prepare('SELECT recipe_id FROM meal_items').get()).toEqual({
      recipe_id: null,
    });
    expect(
      db.prepare('SELECT COUNT(*) FROM recipe_ingredients').pluck().get(),
    ).toBe(0);
    db.prepare('DELETE FROM meals').run();
    expect(db.prepare('SELECT COUNT(*) FROM meal_items').pluck().get()).toBe(0);
  });

  it('drops found products cached before 0061 so OFF is asked again (OCT-913)', () => {
    const db = openDb(':memory:');
    const dir = new URL('./migrations/', import.meta.url);
    for (const f of readdirSync(dir)
      .filter((f) => /^\d{4}_\w+\.sql$/.test(f) && f < '0020')
      .sort())
      db.exec(readFileSync(new URL(f, dir), 'utf8'));
    db.pragma('user_version = 19');
    db.prepare(
      `INSERT INTO food_products (code, status, per, fetched_at)
       VALUES ('4000000000006', 'found', 'g', 123), ('4000000000013', 'missing', NULL, 123)`,
    ).run();

    migrate(db);
    expect(db.prepare('SELECT code FROM food_products').all()).toEqual([
      { code: '4000000000013' },
    ]);
  });

  it('turns "Data in the report" on for existing users (0062)', () => {
    const db = openDb(':memory:');
    migrate(db);
    db.exec(
      'ALTER TABLE ai_test_runs DROP COLUMN kind; ALTER TABLE ai_settings DROP COLUMN report_model; ALTER TABLE user_ai_settings DROP COLUMN report_model; ALTER TABLE users DROP COLUMN report_profile; ALTER TABLE users DROP COLUMN report_weight',
    );
    dropCheckin(db);
    db.exec(DROP_ENTRY_PHOTO);
    db.exec(DROP_MEAL_FROM);
    db.pragma('user_version = 61');
    db.prepare(
      "INSERT INTO users (id, email, role, webauthn_user_id, created_at) VALUES (1, 'a@b.c', 'user', x'01', 0)",
    ).run();
    migrate(db);
    expect(
      db.prepare('SELECT report_weight, report_profile FROM users').get(),
    ).toEqual({ report_weight: 1, report_profile: 1 });
  });

  it('reads model test runs saved before 0064 as photo runs', () => {
    const db = openDb(':memory:');
    migrate(db);
    db.exec('ALTER TABLE ai_test_runs DROP COLUMN kind');
    dropCheckin(db);
    db.exec(DROP_ENTRY_PHOTO);
    db.exec(DROP_MEAL_FROM);
    db.pragma('user_version = 63');
    db.prepare(
      `INSERT INTO ai_test_runs (provider, model, status, app_version, prompt_version, started_at, photos)
       VALUES ('openai', 'm', 'done', '0.1.0', 1, 0, '[]')`,
    ).run();
    migrate(db);
    expect(db.prepare('SELECT kind FROM ai_test_runs').pluck().get()).toBe(
      'photos',
    );
  });

  it('adds the body fat goal to existing profiles as null (0078)', () => {
    const db = openDb(':memory:');
    migrate(db);
    db.exec(
      'DROP TABLE recipe_checks; ALTER TABLE checkin_explanations DROP COLUMN use_activity; ALTER TABLE reports DROP COLUMN use_activity; ALTER TABLE ai_consents DROP COLUMN activity; ALTER TABLE users DROP COLUMN report_activity; ALTER TABLE energy_days DROP COLUMN final; ALTER TABLE users DROP COLUMN fridge_ended; DROP INDEX cooks_fridge_cooked; ALTER TABLE cooks DROP COLUMN fridge_user_id; ALTER TABLE ready_dishes DROP COLUMN added_by; ALTER TABLE fridge_items DROP COLUMN added_by; DROP TABLE splits; DROP TABLE people_invites; DROP TABLE people; ALTER TABLE users DROP COLUMN people_rev; ALTER TABLE users DROP COLUMN recipes_rev; ALTER TABLE users DROP COLUMN fridge_rev; ALTER TABLE fridge_items DROP COLUMN fridge_rev; DROP TABLE client_ops; DROP INDEX recipes_copied_from; ALTER TABLE recipes DROP COLUMN copied_from; ALTER TABLE recipes DROP COLUMN hidden; ALTER TABLE recipes DROP COLUMN share_rev; ALTER TABLE meals DROP COLUMN split; DROP INDEX meal_items_part_of_key; ALTER TABLE meal_items DROP COLUMN part_of_id; ALTER TABLE meal_items DROP COLUMN part_of_name; ALTER TABLE meal_items DROP COLUMN part_of_key; ALTER TABLE meal_items DROP COLUMN part_of_illustration; ALTER TABLE meal_items DROP COLUMN given_g; ALTER TABLE profiles DROP COLUMN target_fat_pct',
    );
    db.exec(DROP_ENTRY_PHOTO);
    db.exec(DROP_MEAL_FROM);
    db.pragma('user_version = 77');
    db.exec(
      "INSERT INTO users (id, email, role, webauthn_user_id, created_at) VALUES (1, 'a@b.c', 'user', x'01', 0);" +
        'INSERT INTO profiles (user_id, weight_kg, updated_at) VALUES (1, 70, 0)',
    );
    migrate(db);
    expect(
      db.prepare('SELECT weight_kg, target_fat_pct FROM profiles').get(),
    ).toEqual({ weight_kg: 70, target_fat_pct: null });
  });

  it('keeps meals as they were, not split and nothing given (0079)', () => {
    const db = openDb(':memory:');
    migrate(db);
    db.exec(
      'DROP TABLE recipe_checks; ALTER TABLE people DROP COLUMN recipe_checks; DROP INDEX meal_items_part_of_key; ALTER TABLE meal_items DROP COLUMN part_of_id; ALTER TABLE meal_items DROP COLUMN part_of_name; ALTER TABLE meal_items DROP COLUMN part_of_key; ALTER TABLE meal_items DROP COLUMN part_of_illustration;',
    );
    db.exec(
      'ALTER TABLE checkin_explanations DROP COLUMN use_activity; ALTER TABLE reports DROP COLUMN use_activity; ALTER TABLE ai_consents DROP COLUMN activity; ALTER TABLE users DROP COLUMN report_activity; ALTER TABLE energy_days DROP COLUMN final; ALTER TABLE users DROP COLUMN fridge_ended; DROP INDEX cooks_fridge_cooked; ALTER TABLE cooks DROP COLUMN fridge_user_id; ALTER TABLE ready_dishes DROP COLUMN added_by; ALTER TABLE fridge_items DROP COLUMN added_by; DROP TABLE splits; DROP TABLE people_invites; DROP TABLE people; ALTER TABLE users DROP COLUMN people_rev; ALTER TABLE users DROP COLUMN recipes_rev; ALTER TABLE users DROP COLUMN fridge_rev; ALTER TABLE fridge_items DROP COLUMN fridge_rev; DROP TABLE client_ops; DROP INDEX recipes_copied_from; ALTER TABLE recipes DROP COLUMN copied_from; ALTER TABLE recipes DROP COLUMN hidden; ALTER TABLE recipes DROP COLUMN share_rev; ALTER TABLE meals DROP COLUMN split; ALTER TABLE meal_items DROP COLUMN given_g',
    );
    db.exec(DROP_ENTRY_PHOTO);
    db.exec(DROP_MEAL_FROM);
    db.pragma('user_version = 78');
    db.exec(
      "INSERT INTO users (id, email, role, webauthn_user_id, created_at) VALUES (1, 'a@b.c', 'user', x'01', 0);" +
        "INSERT INTO meals (id, user_id, client_id, eaten_at, tz_offset_min, local_date, meal_type, rev, created_at, updated_at) VALUES (1, 1, 'c', 0, 0, '1970-01-01', 'lunch', 1, 0, 0);" +
        "INSERT INTO meal_items (meal_id, position, name, name_key, grams, unit, kcal, protein_g, fat_g, carbs_g, source) VALUES (1, 0, 'Rice', 'rice', 100, 'g', 130, 2, 0, 28, 'manual')",
    );
    const read = () => ({
      meal: db.prepare('SELECT * FROM meals').get() as object,
      item: db.prepare('SELECT * FROM meal_items').get() as object,
    });
    const before = read();
    migrate(db);
    expect(read()).toEqual({
      meal: {
        ...before.meal,
        split: 0,
        received: 0,
        from_user: null,
        from_name: null,
      },
      item: {
        ...before.item,
        given_g: null,
        part_of_id: null,
        part_of_name: null,
        part_of_key: null,
        part_of_illustration: null,
      },
    });
  });

  it('adds supplement composition over a 0067 database as null (0068)', () => {
    const db = openDb(':memory:');
    migrate(db);
    db.exec(
      'DROP TABLE recipe_checks; ALTER TABLE checkin_explanations DROP COLUMN use_activity; ALTER TABLE reports DROP COLUMN use_activity; ALTER TABLE ai_consents DROP COLUMN activity; ALTER TABLE users DROP COLUMN report_activity; ALTER TABLE energy_days DROP COLUMN final; ALTER TABLE users DROP COLUMN fridge_ended; DROP INDEX cooks_fridge_cooked; ALTER TABLE cooks DROP COLUMN fridge_user_id; ALTER TABLE ready_dishes DROP COLUMN added_by; ALTER TABLE fridge_items DROP COLUMN added_by; DROP TABLE splits; DROP TABLE people_invites; DROP TABLE people; ALTER TABLE users DROP COLUMN people_rev; ALTER TABLE users DROP COLUMN recipes_rev; ALTER TABLE users DROP COLUMN fridge_rev; ALTER TABLE fridge_items DROP COLUMN fridge_rev; DROP TABLE client_ops; DROP INDEX recipes_copied_from; ALTER TABLE recipes DROP COLUMN copied_from; ALTER TABLE recipes DROP COLUMN hidden; ALTER TABLE recipes DROP COLUMN share_rev; ALTER TABLE meals DROP COLUMN split; DROP INDEX meal_items_part_of_key; ALTER TABLE meal_items DROP COLUMN part_of_id; ALTER TABLE meal_items DROP COLUMN part_of_name; ALTER TABLE meal_items DROP COLUMN part_of_key; ALTER TABLE meal_items DROP COLUMN part_of_illustration; ALTER TABLE meal_items DROP COLUMN given_g; ALTER TABLE profiles DROP COLUMN target_fat_pct; ALTER TABLE ai_consents DROP COLUMN body; ALTER TABLE weighings DROP COLUMN health_id; ALTER TABLE weighings DROP COLUMN health_edited; ALTER TABLE drink_entries DROP COLUMN health_id; ALTER TABLE drink_entries DROP COLUMN health_edited; DROP TABLE checkin_explanations; ALTER TABLE users DROP COLUMN checkin_explain_enabled; ALTER TABLE users DROP COLUMN report_body; ALTER TABLE weighings DROP COLUMN import_id; ALTER TABLE weighings DROP COLUMN body_fat_pct; DROP TABLE user_product_micros; ALTER TABLE drink_entries DROP COLUMN barcode; ALTER TABLE drink_entries DROP COLUMN micros; DROP INDEX api_tokens_grant; ALTER TABLE api_tokens DROP COLUMN grant_id; DROP TABLE oauth_codes; DROP TABLE oauth_grants; DROP TABLE oauth_clients; DROP TABLE mcp_writes; ALTER TABLE meals DROP COLUMN by_assistant; ALTER TABLE users DROP COLUMN mcp_write; ALTER TABLE users DROP COLUMN mcp_diet; ALTER TABLE food_products DROP COLUMN composition_serving; ALTER TABLE supplement_doses DROP COLUMN composition; ALTER TABLE supplements DROP COLUMN composition',
    );
    db.exec(DROP_ENTRY_PHOTO);
    db.exec(DROP_MEAL_FROM);
    db.pragma('user_version = 67');
    db.exec(
      "INSERT INTO users (id, email, role, webauthn_user_id, created_at) VALUES (1, 'a@b.c', 'user', x'01', 0);" +
        "INSERT INTO supplements (id, user_id, name, position, active_from, rev, created_at, updated_at) VALUES (1, 1, 'D3', 0, '2026-01-01', 1, 0, 0);" +
        "INSERT INTO supplement_doses (user_id, supplement_id, client_id, date, taken_at, rev) VALUES (1, 1, 'c', '2026-01-01', 0, 2)",
    );
    migrate(db);
    expect(db.pragma('user_version', { simple: true })).toBe(101);
    expect(
      db.prepare('SELECT composition FROM supplements').pluck().get(),
    ).toBeNull();
    expect(
      db.prepare('SELECT composition FROM supplement_doses').pluck().get(),
    ).toBeNull();
    expect(() =>
      db.prepare("UPDATE supplements SET composition = 'not json'").run(),
    ).toThrow(/CHECK/);
  });

  it('keeps recipes closed and numbers them by id, not by the last logged (0084)', () => {
    const db = openDb(':memory:');
    migrate(db);
    db.exec(
      'DROP TABLE recipe_checks; ALTER TABLE people DROP COLUMN recipe_checks; DROP INDEX meal_items_part_of_key; ALTER TABLE meal_items DROP COLUMN part_of_id; ALTER TABLE meal_items DROP COLUMN part_of_name; ALTER TABLE meal_items DROP COLUMN part_of_key; ALTER TABLE meal_items DROP COLUMN part_of_illustration;',
    );
    db.exec(
      'ALTER TABLE checkin_explanations DROP COLUMN use_activity; ALTER TABLE reports DROP COLUMN use_activity; ALTER TABLE ai_consents DROP COLUMN activity; ALTER TABLE users DROP COLUMN report_activity; ALTER TABLE energy_days DROP COLUMN final; ALTER TABLE users DROP COLUMN fridge_ended; DROP INDEX cooks_fridge_cooked; ALTER TABLE cooks DROP COLUMN fridge_user_id; ALTER TABLE ready_dishes DROP COLUMN added_by; ALTER TABLE fridge_items DROP COLUMN added_by; ALTER TABLE people DROP COLUMN share_fridge; ALTER TABLE people DROP COLUMN share_recipes; ALTER TABLE users DROP COLUMN recipes_rev; ALTER TABLE users DROP COLUMN fridge_rev; ALTER TABLE fridge_items DROP COLUMN fridge_rev; DROP TABLE client_ops; DROP INDEX recipes_copied_from; ALTER TABLE recipes DROP COLUMN copied_from; ALTER TABLE recipes DROP COLUMN hidden; ALTER TABLE recipes DROP COLUMN share_rev',
    );
    db.exec(DROP_ENTRY_PHOTO);
    db.exec(DROP_SPLIT_HIDDEN);
    db.exec(DROP_SPLIT_WHOLE);
    db.exec(DROP_MEAL_FROM);
    db.pragma('user_version = 83');
    db.exec(
      `INSERT INTO users (id, email, role, webauthn_user_id, created_at)
         VALUES (1, 'a@b.c', 'user', x'01', 0), (2, 'b@b.c', 'user', x'02', 0), (3, 'c@b.c', 'user', x'03', 0);
       INSERT INTO people (user_id, person_id, created_at) VALUES (1, 2, 0), (2, 1, 0);
       INSERT INTO recipes (id, user_id, name, name_key, rev, created_at, updated_at)
         VALUES (1, 1, 'A', 'a', 9, 0, 0), (2, 2, 'B', 'b', 1, 0, 0), (5, 1, 'C', 'c', 3, 0, 0);`,
    );
    migrate(db);
    expect(
      db.prepare('SELECT id, share_rev, hidden FROM recipes ORDER BY id').all(),
    ).toEqual([
      { id: 1, share_rev: 1, hidden: 0 },
      { id: 2, share_rev: 1, hidden: 0 },
      { id: 5, share_rev: 2, hidden: 0 },
    ]);
    expect(
      db.prepare('SELECT recipes_rev FROM users ORDER BY id').pluck().all(),
    ).toEqual([2, 1, 0]);
    expect(
      db.prepare('SELECT share_recipes FROM people').pluck().all(),
    ).toEqual([0, 0]);
  });

  it('marks no recipe as a copy (0085)', () => {
    const db = openDb(':memory:');
    migrate(db);
    db.exec(
      'DROP TABLE recipe_checks; ALTER TABLE people DROP COLUMN recipe_checks; DROP INDEX meal_items_part_of_key; ALTER TABLE meal_items DROP COLUMN part_of_id; ALTER TABLE meal_items DROP COLUMN part_of_name; ALTER TABLE meal_items DROP COLUMN part_of_key; ALTER TABLE meal_items DROP COLUMN part_of_illustration;',
    );
    db.exec(
      'ALTER TABLE checkin_explanations DROP COLUMN use_activity; ALTER TABLE reports DROP COLUMN use_activity; ALTER TABLE ai_consents DROP COLUMN activity; ALTER TABLE users DROP COLUMN report_activity; ALTER TABLE energy_days DROP COLUMN final; ALTER TABLE users DROP COLUMN fridge_ended; DROP INDEX cooks_fridge_cooked; ALTER TABLE cooks DROP COLUMN fridge_user_id; ALTER TABLE ready_dishes DROP COLUMN added_by; ALTER TABLE fridge_items DROP COLUMN added_by; ALTER TABLE people DROP COLUMN share_fridge; ALTER TABLE users DROP COLUMN fridge_rev; ALTER TABLE fridge_items DROP COLUMN fridge_rev; DROP TABLE client_ops; DROP INDEX recipes_copied_from; ALTER TABLE recipes DROP COLUMN copied_from',
    );
    db.exec(DROP_ENTRY_PHOTO);
    db.exec(DROP_SPLIT_HIDDEN);
    db.exec(DROP_SPLIT_WHOLE);
    db.exec(DROP_MEAL_FROM);
    db.pragma('user_version = 84');
    db.exec(
      `INSERT INTO users (id, email, role, webauthn_user_id, created_at) VALUES (1, 'a@b.c', 'user', x'01', 0);
       INSERT INTO recipes (id, user_id, name, name_key, rev, created_at, updated_at) VALUES (1, 1, 'A', 'a', 1, 0, 0);`,
    );
    migrate(db);
    expect(db.prepare('SELECT copied_from FROM recipes').pluck().all()).toEqual(
      [null],
    );
    expect(db.prepare('SELECT * FROM client_ops').all()).toEqual([]);
  });

  it('counts what is in a fridge as the owner’s and keeps fridges closed (0087)', () => {
    const db = openDb(':memory:');
    migrate(db);
    db.exec(
      'DROP TABLE recipe_checks; ALTER TABLE people DROP COLUMN recipe_checks; DROP INDEX meal_items_part_of_key; ALTER TABLE meal_items DROP COLUMN part_of_id; ALTER TABLE meal_items DROP COLUMN part_of_name; ALTER TABLE meal_items DROP COLUMN part_of_key; ALTER TABLE meal_items DROP COLUMN part_of_illustration;',
    );
    db.exec(
      'ALTER TABLE checkin_explanations DROP COLUMN use_activity; ALTER TABLE reports DROP COLUMN use_activity; ALTER TABLE ai_consents DROP COLUMN activity; ALTER TABLE users DROP COLUMN report_activity; ALTER TABLE energy_days DROP COLUMN final; ALTER TABLE users DROP COLUMN fridge_ended; DROP INDEX cooks_fridge_cooked; ALTER TABLE cooks DROP COLUMN fridge_user_id; ALTER TABLE ready_dishes DROP COLUMN added_by; ALTER TABLE fridge_items DROP COLUMN added_by; ALTER TABLE people DROP COLUMN share_fridge',
    );
    db.exec(DROP_ENTRY_PHOTO);
    db.exec(DROP_SPLIT_HIDDEN);
    db.exec(DROP_SPLIT_WHOLE);
    db.exec(DROP_MEAL_FROM);
    db.pragma('user_version = 86');
    db.exec(
      `INSERT INTO users (id, email, role, webauthn_user_id, created_at)
         VALUES (1, 'a@b.c', 'user', x'01', 0), (2, 'b@b.c', 'user', x'02', 0);
       INSERT INTO people (user_id, person_id, created_at) VALUES (1, 2, 0), (2, 1, 0);
       INSERT INTO fridge_items (user_id, name, name_key, qty, unit, source, created_at, rev)
         VALUES (1, 'A', 'a', 1, 'g', 'manual', 0, 1), (2, 'B', 'b', 1, 'g', 'manual', 0, 1);
       INSERT INTO ready_dishes (user_id, name, kcal_100, protein_100, fat_100, carbs_100, initial_g, cooked_at, rev)
         VALUES (2, 'S', 1, 1, 1, 1, 100, 0, 2);
       INSERT INTO cooks (user_id, name, times, cooked_at) VALUES (1, 'S', 1, 0);`,
    );
    migrate(db);
    const all = (sql: string) => db.prepare(sql).pluck().all();
    expect(all('SELECT added_by FROM fridge_items ORDER BY id')).toEqual([
      1, 2,
    ]);
    expect(all('SELECT added_by FROM ready_dishes')).toEqual([2]);
    expect(all('SELECT fridge_user_id FROM cooks')).toEqual([1]);
    expect(all('SELECT share_fridge FROM people')).toEqual([0, 0]);
    // The owner's account takes the cooks from their fridge along; who added stays as unknown.
    db.exec(`INSERT INTO cooks (user_id, fridge_user_id, name, times, cooked_at) VALUES (2, 1, 'T', 1, 0);
      UPDATE fridge_items SET added_by = 1 WHERE user_id = 2; DELETE FROM users WHERE id = 1`);
    expect(all('SELECT id FROM cooks')).toEqual([]);
    expect(all('SELECT added_by FROM fridge_items')).toEqual([null]);
  });

  it('adds the dish of a part as null, rows and totals as they were (0094)', () => {
    const db = openDb(':memory:');
    migrate(db);
    db.exec(
      'DROP TABLE recipe_checks; ALTER TABLE people DROP COLUMN recipe_checks; DROP INDEX meal_items_part_of_key; ALTER TABLE meal_items DROP COLUMN part_of_id; ALTER TABLE meal_items DROP COLUMN part_of_name; ALTER TABLE meal_items DROP COLUMN part_of_key; ALTER TABLE meal_items DROP COLUMN part_of_illustration;',
    );
    db.exec(DROP_ENTRY_PHOTO);
    db.exec(DROP_SPLIT_HIDDEN);
    db.exec(DROP_SPLIT_WHOLE);
    db.exec(DROP_MEAL_FROM);
    db.pragma('user_version = 93');
    db.exec(
      `INSERT INTO users (id, email, role, webauthn_user_id, created_at) VALUES (1, 'a@b.c', 'user', x'01', 0);
       INSERT INTO meals (id, user_id, client_id, eaten_at, tz_offset_min, local_date, meal_type, created_at, updated_at)
         VALUES (1, 1, 'c', 0, 0, '2026-01-01', 'lunch', 0, 0);
       INSERT INTO meal_items (meal_id, position, name, name_key, grams, unit, kcal, protein_g, fat_g, carbs_g, source)
         VALUES (1, 0, 'Rice', 'rice', 150, 'g', 200, 3, 1, 40, 'manual'), (1, 1, 'Egg', 'egg', 50, 'g', 70, 6, 5, 1, 'manual');`,
    );
    const rows = db.prepare('SELECT * FROM meal_items ORDER BY id').all();
    migrate(db);
    expect(db.prepare('SELECT * FROM meal_items ORDER BY id').all()).toEqual(
      rows.map((r) => ({
        ...(r as object),
        part_of_id: null,
        part_of_name: null,
        part_of_key: null,
        part_of_illustration: null,
      })),
    );
  });

  it('leaves the recipe checks of open accesses unanswered (0096)', () => {
    const db = openDb(':memory:');
    migrate(db);
    db.exec('ALTER TABLE people DROP COLUMN recipe_checks');
    db.exec(DROP_ENTRY_PHOTO);
    db.exec(DROP_SPLIT_HIDDEN);
    db.exec(DROP_SPLIT_WHOLE);
    db.exec(DROP_MEAL_FROM);
    db.pragma('user_version = 95');
    db.exec(
      `INSERT INTO users (id, email, role, webauthn_user_id, created_at)
         VALUES (1, 'a@b.c', 'user', x'01', 0), (2, 'b@b.c', 'user', x'02', 0);
       INSERT INTO people (user_id, person_id, share_recipes, created_at) VALUES (1, 2, 1, 0), (2, 1, 0, 0);`,
    );
    migrate(db);
    expect(
      db.prepare('SELECT share_recipes, recipe_checks FROM people').raw().all(),
    ).toEqual([
      [1, null],
      [0, null],
    ]);
  });

  it('leaves drink entries logged before 0098 without a photo', () => {
    const db = openDb(':memory:');
    migrate(db);
    db.exec(DROP_ENTRY_PHOTO);
    db.exec(DROP_SPLIT_HIDDEN);
    db.exec(DROP_SPLIT_WHOLE);
    db.exec(DROP_MEAL_FROM);
    db.pragma('user_version = 97');
    db.exec(
      `INSERT INTO users (id, email, role, webauthn_user_id, created_at) VALUES (1, 'a@b.c', 'user', x'01', 0);
       INSERT INTO drink_entries (user_id, client_id, date, taken_at, drink_key, illustration, ml, counts_water, kcal, protein_g, fat_g, carbs_g, rev)
         VALUES (1, 'd', '2026-01-01', 0, 'coffee', 'coffee', 250, 1, 0, 0, 0, 0, 7);`,
    );
    migrate(db);
    expect(
      db
        .prepare('SELECT photo_id, photo_full, rev FROM drink_entries')
        .raw()
        .all(),
    ).toEqual([[null, 0, 7]]);
  });

  it('sends every offer again, each with its own rev (0099)', () => {
    const db = openDb(':memory:');
    migrate(db);
    db.exec(DROP_SPLIT_HIDDEN);
    db.exec(DROP_SPLIT_WHOLE);
    db.exec(DROP_MEAL_FROM);
    db.pragma('user_version = 98');
    db.exec(
      `INSERT INTO users (id, email, role, webauthn_user_id, created_at, sync_rev)
         VALUES (1, 'a@b.c', 'user', x'01', 0, 9), (2, 'b@b.c', 'user', x'02', 0, 5);`,
    );
    const add = db.prepare(
      `INSERT INTO splits (client_id, from_user, to_user, to_name, meal_client_id, eaten_at, meal_type,
         prev_day, parts, mine, items, was_split, after_rev, status, expires_at, restored_at, created_at, rev)
       VALUES (?, ?, ?, 'x', 'm', 0, 'lunch', 0, 4, 1, ?, 0, 1, ?, 0, ?, 0, ?)`,
    );
    add.run('a', 1, 2, null, 'accepted', null, 2);
    add.run('b', 1, 2, null, 'recalled', 5, 3);
    add.run('c', 2, 1, '[]', 'declined', null, 4);
    add.run('d', 1, 2, '[]', 'declined', null, 9);
    migrate(db);
    expect(
      db
        .prepare(
          'SELECT client_id, rev, status, items, restored_at, hidden_at FROM splits ORDER BY id',
        )
        .raw()
        .all(),
    ).toEqual([
      ['a', 10, 'accepted', null, null, null],
      ['b', 11, 'recalled', null, 5, null],
      ['c', 6, 'declined', '[]', null, null],
      ['d', 12, 'declined', '[]', null, null],
    ]);
    expect(
      db.prepare('SELECT sync_rev FROM users ORDER BY id').pluck().all(),
    ).toEqual([12, 6]);
  });

  it('marks the meals accepted before and sends them again, each with its own rev (0100)', () => {
    const db = openDb(':memory:');
    migrate(db);
    db.exec(DROP_MEAL_FROM);
    db.exec(DROP_SPLIT_WHOLE);
    db.pragma('user_version = 99');
    db.exec(
      `INSERT INTO users (id, email, name, role, webauthn_user_id, created_at, sync_rev)
         VALUES (1, 'a@b.c', 'Ann', 'user', x'01', 0, 3), (2, 'b@b.c', 'Bob', 'user', x'02', 0, 7),
           (3, 'e@b.c', 'Eve', 'user', x'03', 0, 5);`,
    );
    const meal = db.prepare(
      `INSERT INTO meals (id, user_id, client_id, eaten_at, tz_offset_min, local_date, meal_type, rev, edit_rev, created_at, updated_at)
       VALUES (?, ?, ?, 0, 0, '1970-01-01', 'lunch', ?, ?, 0, 0)`,
    );
    meal.run(1, 2, 'accepted', 2, 2);
    meal.run(2, 2, 'own', 3, 3);
    meal.run(3, 2, 'declined', 4, 4);
    meal.run(4, 2, 'twice', 7, 6);
    // The same number in another diary is not the accepted meal.
    meal.run(5, 3, 'accepted', 5, 5);
    const split = db.prepare(
      `INSERT INTO splits (client_id, from_user, to_user, meal_client_id, eaten_at, meal_type,
         prev_day, parts, mine, was_split, after_rev, status, expires_at, created_at, rev)
       VALUES (?, ?, 2, 'm', 0, 'lunch', 0, 2, 1, 0, 1, ?, 0, 0, 1)`,
    );
    split.run('accepted', 1, 'accepted');
    split.run('declined', 1, 'declined');
    split.run('twice', 1, 'accepted');
    split.run('twice', 3, 'accepted');
    migrate(db);
    expect(
      db
        .prepare(
          'SELECT id, received, from_user, from_name, rev, edit_rev FROM meals ORDER BY id',
        )
        .raw()
        .all(),
    ).toEqual([
      [1, 1, 1, 'Ann', 8, 2],
      [2, 0, null, null, 3, 3],
      [3, 0, null, null, 4, 4],
      [4, 1, 3, 'Eve', 9, 6],
      [5, 0, null, null, 5, 5],
    ]);
    expect(
      db.prepare('SELECT sync_rev FROM users ORDER BY id').pluck().all(),
    ).toEqual([3, 9, 5]);
  });

  it('marks the offers of meals that are whole again, each with its own rev (0101)', () => {
    const db = openDb(':memory:');
    migrate(db);
    db.exec(DROP_SPLIT_WHOLE);
    db.pragma('user_version = 100');
    db.exec(
      `INSERT INTO users (id, email, role, webauthn_user_id, created_at, sync_rev)
         VALUES (1, 'a@b.c', 'user', x'01', 0, 9), (2, 'b@b.c', 'user', x'02', 0, 5),
           (3, 'c@b.c', 'user', x'03', 0, 0);`,
    );
    const meal = db.prepare(
      `INSERT INTO meals (user_id, client_id, eaten_at, tz_offset_min, local_date, meal_type, split, rev, edit_rev, created_at, updated_at)
       VALUES (?, ?, 0, 0, '1970-01-01', 'lunch', ?, 1, 1, 0, 0)`,
    );
    meal.run(1, 'whole', 0);
    meal.run(1, 'part', 1);
    // The same number in another diary is another meal.
    meal.run(2, 'whole', 1);
    meal.run(2, 'part', 0);
    const add = db.prepare(
      `INSERT INTO splits (client_id, from_user, to_user, meal_client_id, eaten_at, meal_type, prev_day,
         parts, mine, items, was_split, after_rev, status, expires_at, restored_at, hidden_at, created_at, rev)
       VALUES (?, ?, 3, ?, 0, 'lunch', 0, 4, 1, '[]', 0, 1, ?, 0, ?, ?, 0, 2)`,
    );
    add.run('declined', 1, 'whole', 'declined', null, null);
    add.run('pending', 1, 'whole', 'pending', null, null);
    add.run('accepted', 1, 'whole', 'accepted', null, null);
    add.run('restored', 1, 'whole', 'declined', 5, null);
    add.run('hidden', 1, 'whole', 'declined', null, 5);
    add.run('part', 1, 'part', 'declined', null, null);
    add.run('no meal', 1, 'gone', 'declined', null, null);
    add.run('other', 2, 'whole', 'declined', null, null);
    add.run('own', 2, 'part', 'expired', null, null);
    migrate(db);
    expect(
      db
        .prepare(
          'SELECT client_id, whole_at IS NOT NULL, rev FROM splits ORDER BY id',
        )
        .raw()
        .all(),
    ).toEqual([
      ['declined', 1, 10],
      ['pending', 1, 11],
      ['accepted', 0, 2],
      ['restored', 0, 2],
      ['hidden', 0, 2],
      ['part', 0, 2],
      ['no meal', 0, 2],
      ['other', 0, 2],
      ['own', 1, 6],
    ]);
    expect(
      db.prepare('SELECT sync_rev FROM users ORDER BY id').pluck().all(),
    ).toEqual([11, 6, 0]);
  });

  it('turns foreign keys back on when a migration fails', () => {
    const db = openDb(':memory:');
    db.pragma('user_version = 4');
    // Tables 0005 rebuilds do not exist, so it throws.
    expect(() => migrate(db)).toThrow();
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
  });
});
