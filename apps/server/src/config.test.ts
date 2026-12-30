import { chmodSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConfigResponse } from '@oct/shared';
import { dataDirWritable, loadConfig } from './config.js';
import { createApp } from './app.js';
import { migrate } from './db/migrate.js';
import { parseIds } from './privileges.js';
import { testApp } from './test/app.js';

const setupError = async (env: Record<string, string | undefined>) => {
  const res = await testApp(env).app.request('/api/config');
  expect(res.status).toBe(200);
  return ((await res.json()) as { setupError: string | null }).setupError;
};

describe('loadConfig', () => {
  it('applies defaults and treats empty values as unset', () => {
    const config = loadConfig({
      PUBLIC_URL: 'https://food.example.com/',
      ADMIN_PASSWORD: '',
    });
    expect(config).toMatchObject({
      publicUrl: 'https://food.example.com',
      authMethods: ['password', 'passkey'],
      registration: 'invite',
      adminPassword: undefined,
      trustProxyHops: 1,
      dataDir: './data',
      port: 3000,
    });
  });

  it('takes AI_PROVIDER=chatgpt without AI_API_KEY: it signs in on the screen', () => {
    expect(
      loadConfig({ AI_PROVIDER: 'chatgpt', AI_MODEL: 'gpt-5.4' }).ai,
    ).toMatchObject({
      provider: 'chatgpt',
      model: 'gpt-5.4',
      apiKey: undefined,
    });
  });

  it('parses AUTH_METHODS', () => {
    expect(loadConfig({ AUTH_METHODS: ' passkey ' }).authMethods).toEqual([
      'passkey',
    ]);
  });

  it.each([
    ['', undefined],
    ['true', true],
    ['1', true],
    ['false', false],
    ['0', false],
  ])(
    'parses ALLOW_OUTBOUND_REQUESTS, ALLOW_API_TOKENS and ALLOW_USER_AI_KEYS=%j',
    (value, outbound) => {
      expect(loadConfig({ ALLOW_OUTBOUND_REQUESTS: value }).outbound).toBe(
        outbound,
      );
      expect(loadConfig({ ALLOW_API_TOKENS: value }).tokens).toBe(outbound);
      expect(loadConfig({ ALLOW_USER_AI_KEYS: value }).ai.userKeys).toBe(
        outbound,
      );
    },
  );

  it.each([
    { REGISTRATION: 'foo' },
    { AUTH_METHODS: 'x' },
    { PORT: 'abc' },
    { ALLOW_OUTBOUND_REQUESTS: 'yes' },
  ])('rejects nonsense %o', (env) => {
    expect(() => loadConfig(env)).toThrow(/Invalid environment/);
  });
});

describe('setupError (AC-7.1, AC-1.3)', () => {
  it('is null for a valid setup', async () => {
    expect(await setupError({})).toBeNull();
  });

  it.each([
    undefined,
    '',
    'not a url',
    'http://food.example.com',
    'http://192.168.1.10:3000',
    'https://food.example.com/app',
    'https://food.example.com/?x=1',
    'ftp://localhost',
  ])('reports public_url_invalid for PUBLIC_URL=%s', async (url) => {
    expect(await setupError({ PUBLIC_URL: url })).toBe('public_url_invalid');
  });

  it('accepts http only on localhost', async () => {
    expect(
      await setupError({ PUBLIC_URL: 'http://localhost:8080' }),
    ).toBeNull();
  });

  it('reports admin_missing only for ADMIN_PASSWORD without ADMIN_EMAIL', async () => {
    expect(await setupError({ ADMIN_EMAIL: undefined })).toBe('admin_missing');
    expect(
      await setupError({ ADMIN_EMAIL: undefined, ADMIN_PASSWORD: undefined }),
    ).toBeNull();
  });

  it('reports admin_password_missing when password sign-in is on', async () => {
    expect(await setupError({ ADMIN_PASSWORD: undefined })).toBe(
      'admin_password_missing',
    );
    expect(
      await setupError({ ADMIN_PASSWORD: undefined, AUTH_METHODS: 'passkey' }),
    ).toBeNull();
  });

  it('ignores the env admin once users exist', async () => {
    const { app, db } = testApp({ ADMIN_EMAIL: undefined });
    db.prepare(
      "INSERT INTO users (email, role, webauthn_user_id, created_at) VALUES ('a@b.c', 'admin', x'01', 0)",
    ).run();
    const body = (await (await app.request('/api/config')).json()) as {
      setupError: string | null;
    };
    expect(body.setupError).toBeNull();
  });
});

describe('setupRequired (ADR-0021 §1, §6, §9)', () => {
  const wizardEnv = { ADMIN_EMAIL: undefined, ADMIN_PASSWORD: undefined };
  const required = async (app: {
    request: (p: string) => Promise<Response> | Response;
  }) =>
    ((await (await app.request('/api/config')).json()) as ConfigResponse)
      .setupRequired;

  it('is true on a healthy empty install without ADMIN_*', async () => {
    expect(await required(testApp(wizardEnv).app)).toBe(true);
  });

  it.each([
    ['a setup error', { ...wizardEnv, PUBLIC_URL: undefined }],
    ['ADMIN_PASSWORD without ADMIN_EMAIL', { ADMIN_EMAIL: undefined }],
    ['a config install', {}],
    ['an invalid config install', { ADMIN_EMAIL: 'nope' }],
  ])('is false with %s', async (_, env) => {
    expect(await required(testApp(env).app)).toBe(false);
  });

  it('is false with an unwritable data dir', async () => {
    const t = testApp(wizardEnv);
    t.config.dataDirWritable = false;
    expect(await required(createApp(t))).toBe(false);
  });

  it('is false once users exist, also on a v0.1.0 database', async () => {
    const t = testApp(wizardEnv);
    // A v0.1.0 database: an admin, migrations up to 0010, no setup_code table.
    t.db
      .prepare(
        "INSERT INTO users (email, role, webauthn_user_id, created_at) VALUES ('a@b.c', 'admin', x'01', 0)",
      )
      .run();
    t.db.exec(
      'DROP INDEX meals_from_user; ALTER TABLE meals DROP COLUMN received; ALTER TABLE meals DROP COLUMN from_user; ALTER TABLE meals DROP COLUMN from_name; DROP TABLE recipe_checks; ALTER TABLE users DROP COLUMN report_activity; ALTER TABLE energy_days DROP COLUMN final; ALTER TABLE users DROP COLUMN fridge_ended; DROP INDEX cooks_fridge_cooked; ALTER TABLE cooks DROP COLUMN fridge_user_id; ALTER TABLE ready_dishes DROP COLUMN added_by; ALTER TABLE fridge_items DROP COLUMN added_by; DROP TABLE splits; DROP TABLE people_invites; DROP TABLE people; ALTER TABLE users DROP COLUMN people_rev; ALTER TABLE users DROP COLUMN recipes_rev; ALTER TABLE users DROP COLUMN fridge_rev; DROP TABLE client_ops; DROP INDEX recipes_copied_from; ALTER TABLE recipes DROP COLUMN copied_from; ALTER TABLE recipes DROP COLUMN hidden; ALTER TABLE recipes DROP COLUMN share_rev; ALTER TABLE meals DROP COLUMN split; DROP INDEX meal_items_part_of_key; ALTER TABLE meal_items DROP COLUMN part_of_id; ALTER TABLE meal_items DROP COLUMN part_of_name; ALTER TABLE meal_items DROP COLUMN part_of_key; ALTER TABLE meal_items DROP COLUMN part_of_illustration; ALTER TABLE meal_items DROP COLUMN given_g; ALTER TABLE profiles DROP COLUMN target_fat_pct; ALTER TABLE weighings DROP COLUMN health_id; ALTER TABLE weighings DROP COLUMN health_edited; ALTER TABLE drink_entries DROP COLUMN health_id; ALTER TABLE drink_entries DROP COLUMN health_edited; DROP TABLE checkin_explanations; ALTER TABLE users DROP COLUMN checkin_explain_enabled; ALTER TABLE users DROP COLUMN report_body; ALTER TABLE weighings DROP COLUMN import_id; ALTER TABLE weighings DROP COLUMN body_fat_pct; DROP TABLE user_product_micros; ALTER TABLE drink_entries DROP COLUMN barcode; ALTER TABLE drink_entries DROP COLUMN micros; DROP INDEX api_tokens_grant; ALTER TABLE api_tokens DROP COLUMN grant_id; DROP TABLE oauth_codes; DROP TABLE oauth_grants; DROP TABLE oauth_clients; DROP TABLE mcp_writes; ALTER TABLE meals DROP COLUMN by_assistant; ALTER TABLE users DROP COLUMN mcp_write; ALTER TABLE users DROP COLUMN mcp_diet; ALTER TABLE food_products DROP COLUMN composition_serving; ALTER TABLE supplement_doses DROP COLUMN composition; ALTER TABLE supplements DROP COLUMN composition; ALTER TABLE supplements DROP COLUMN barcode; ALTER TABLE users DROP COLUMN burned_chart_style; ALTER TABLE users DROP COLUMN checkin_seen_week; ALTER TABLE users DROP COLUMN goal_kept_at_kg; ALTER TABLE ai_settings DROP COLUMN report_model; ALTER TABLE user_ai_settings DROP COLUMN report_model; ALTER TABLE users DROP COLUMN report_profile; ALTER TABLE users DROP COLUMN report_weight; DROP TABLE native_codes; DROP TABLE energy_days; DROP INDEX cooks_recipe_id; DROP INDEX ready_dishes_recipe_id; DROP TABLE server_flags; DROP INDEX recipe_ingredients_fridge_item_id; DROP INDEX cook_writeoffs_fridge_item_id; ALTER TABLE cook_writeoffs DROP COLUMN unit; ALTER TABLE ready_dishes DROP COLUMN micros_100; ALTER TABLE meal_items DROP COLUMN micros; ALTER TABLE recipe_ingredients DROP COLUMN micros; ALTER TABLE food_products DROP COLUMN micros_100; ALTER TABLE users DROP COLUMN micros_enabled; DROP TABLE cook_writeoffs; DROP TABLE cooks; ALTER TABLE recipe_ingredients DROP COLUMN fridge_item_id; DROP TABLE fridge_items; DROP TABLE photo_ai; DROP TABLE ai_fallback; ALTER TABLE meal_items DROP COLUMN may_contain; DROP TABLE report_usage; DROP TABLE reports; ALTER TABLE profiles DROP COLUMN diet_custom; ALTER TABLE profiles DROP COLUMN diet_avoid; ALTER TABLE profiles DROP COLUMN diet_type; DROP TABLE supplement_tombstones; DROP TABLE supplement_doses; DROP TABLE supplements; ALTER TABLE users DROP COLUMN supplements_enabled; ALTER TABLE users DROP COLUMN favorite_drinks; DROP INDEX meal_items_ready_dish_id; ALTER TABLE meal_items DROP COLUMN ready_dish_id; DROP TABLE ready_dishes; DROP TABLE setup_code; DROP TABLE ai_test_runs; DROP TABLE ai_limits; ' +
        'DROP TABLE recipe_tombstones; DROP TABLE recipe_steps; DROP TABLE recipe_ingredients; DROP TABLE recipes; ' +
        'DROP TABLE edible_prefs; DROP TABLE product_prefs; DROP TABLE user_products; DROP TABLE food_products; DROP TABLE integration_settings; ALTER TABLE users DROP COLUMN off_enabled; ALTER TABLE users DROP COLUMN off_hint_at; ALTER TABLE meals DROP COLUMN edit_rev; ALTER TABLE users DROP COLUMN last_export_at; ALTER TABLE users DROP COLUMN last_export_format; DROP INDEX meals_import; ALTER TABLE meals DROP COLUMN import_id; DROP TABLE imports; DROP TABLE api_tokens; ALTER TABLE users DROP COLUMN time_zone; DROP TABLE webhook_schedule; DROP TABLE webhook_deliveries; DROP TABLE webhook_outbox; DROP TABLE webhooks; ALTER TABLE users DROP COLUMN mcp_enabled; DROP TABLE ai_consents; ALTER TABLE meals DROP COLUMN ai_source; ALTER TABLE users DROP COLUMN ai_notice_seen; DROP TABLE instance_ai; DROP TABLE user_ai_settings; ALTER TABLE meal_items DROP COLUMN ai_grams; ALTER TABLE meals DROP COLUMN logged_at; ALTER TABLE meals DROP COLUMN recognized; DROP TABLE water_goals; DROP TABLE drink_entries; DROP TABLE drinks; ALTER TABLE users DROP COLUMN hidden_drinks; ALTER TABLE users DROP COLUMN water_enabled; DROP TABLE challenge_months; DROP TABLE awards; ALTER TABLE users DROP COLUMN streaks_enabled; DROP TABLE chatgpt_auth; ALTER TABLE users DROP COLUMN norm_snoozed_until; ALTER TABLE users DROP COLUMN norm_suggest_enabled; ALTER TABLE profiles DROP COLUMN norm_adaptive_at',
    );
    t.db.pragma('user_version = 10');
    migrate(t.db);
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM setup_code').get()).toEqual({
      n: 0,
    });
    expect(await required(t.app)).toBe(false);
  });
});

describe('data dir (ADR-0017)', () => {
  it('is writable when it can be created, and leaves no probe behind', () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'oct-')), 'data');
    expect(dataDirWritable(dir)).toBe(true);
    expect(readdirSync(dir)).toEqual([]);
  });

  it.skipIf(process.getuid?.() === 0)('reports a read-only folder', () => {
    const dir = mkdtempSync(join(tmpdir(), 'oct-'));
    chmodSync(dir, 0o555);
    expect(dataDirWritable(dir)).toBe(false);
    expect(dataDirWritable(join(dir, 'data'))).toBe(false);
  });

  it('names the problem first in /api/config, without the path or ids', async () => {
    const t = testApp({ DATA_DIR: '/srv/secret-dir' });
    t.config.dataDirWritable = false;
    const res = await createApp(t).request('/api/config');
    const body = await res.text();
    expect(JSON.parse(body).setupError).toBe('data_dir_not_writable');
    expect(body).not.toContain('secret-dir');
  });
});

describe('parseIds', () => {
  it('defaults to 1000:1000, also for empty values', () => {
    expect(parseIds({})).toEqual({ uid: 1000, gid: 1000 });
    expect(parseIds({ PUID: '', PGID: '' })).toEqual({ uid: 1000, gid: 1000 });
  });

  it('takes the NAS user', () => {
    expect(parseIds({ PUID: '1026', PGID: '100' })).toEqual({
      uid: 1026,
      gid: 100,
    });
  });

  it.each(['0', '-1', 'abc', '10.5', ' 1026', '0x10'])(
    'refuses %j, so the app never runs as root',
    (v) => {
      expect(() => parseIds({ PUID: v })).toThrow(/PUID/);
      expect(() => parseIds({ PGID: v })).toThrow(/PGID/);
    },
  );
});
