import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildReport,
  dayFacts,
  dayMicros,
  mlToFlOz,
  planCopy,
  streakState,
  waterOfDay,
  type Meal,
  type MealInput,
  type RecipeInput,
} from '@oct/shared';
import { z } from 'zod';
import { readSettings } from '../account/routes.js';
import { readDrinkEntries } from '../drinks/routes.js';
import { foodIndex } from '../foods/search.js';
import { readMeals } from '../meals/read.js';
import { photoPath } from '../photos/store.js';
import { serverToday } from '../profile/routes.js';
import { reportInput } from '../reports/routes.js';
import { aiSetup } from '../test/ai.js';
import { visibleTools, type Tool } from './read.js';
import { MAX_BATCH, MCP_INSTRUCTIONS } from './server.js';

let cleanup: (() => Promise<void>) | undefined;
const setup = async ({
  enabled = true,
  scope = 'read' as 'read' | 'write',
} = {}) => {
  const t = await aiSetup(null);
  cleanup = t.cleanup;
  const user = await t.signIn('b@example.com');
  const call = (method: string, path: string, body?: unknown) =>
    t.app.request(path, {
      method,
      headers: {
        cookie: user,
        origin: 'http://localhost:3000',
        'content-type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  if (enabled)
    expect(
      (await call('PATCH', '/api/account/settings', { mcpEnabled: true }))
        .status,
    ).toBe(200);
  const { token } = (await (
    await call('POST', '/api/tokens', { name: 'MCP', scope })
  ).json()) as { token: string };
  const mcp = (
    body: unknown,
    { method = 'POST', headers = {} as Record<string, string> } = {},
  ) =>
    t.app.request('/mcp', {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...headers,
      },
      body:
        body === undefined
          ? undefined
          : typeof body === 'string'
            ? body
            : JSON.stringify(body),
    });
  const rpc = async (method: string, params?: unknown, id = 1) => {
    const res = await mcp({ jsonrpc: '2.0', id, method, params });
    expect(res.status).toBe(200);
    return res.json();
  };
  const log = async (localDate: string, kcal: number) => {
    const body: MealInput = {
      clientId: randomUUID(),
      eatenAt: `${localDate}T09:00:00.000Z`,
      tzOffsetMin: 0,
      localDate,
      mealType: 'lunch',
      items: [
        {
          name: 'Soup',
          grams: 300,
          kcal,
          proteinG: 10,
          fatG: 4,
          carbsG: 20,
          source: 'manual',
        },
      ],
    };
    expect((await call('POST', '/api/meals', body)).status).toBe(201);
  };
  return { ...t, call, mcp, rpc, log };
};

afterEach(async () => {
  await cleanup?.();
  cleanup = undefined;
});

describe('MCP over Streamable HTTP (ADR-0027 §7)', () => {
  it('runs initialize → initialized → tools/list → tools/call', async () => {
    const t = await setup();
    const init = await t.rpc('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' },
    });
    expect(init).toMatchObject({
      jsonrpc: '2.0',
      id: 1,
      result: {
        protocolVersion: '2025-03-26',
        capabilities: { tools: {} },
        serverInfo: { name: 'OpenCalorieTracker' },
        instructions: MCP_INSTRUCTIONS,
      },
    });
    const unknownVersion = await t.rpc('initialize', {
      protocolVersion: '2099-01-01',
    });
    expect(unknownVersion.result.protocolVersion).toBe('2025-06-18');

    const note = await t.mcp({
      jsonrpc: '2.0',
      method: 'notifications/initialized',
    });
    expect(note.status).toBe(202);
    expect(await note.text()).toBe('');

    const list = await t.rpc('tools/list', {}, 2);
    expect(
      list.result.tools.map((x: { name: string }) => x.name).sort(),
    ).toEqual([
      'find_recipes',
      'get_day',
      'get_days',
      'get_kitchen',
      'get_profile',
      'get_reports',
      'get_weight',
      'list_meals',
      'search_foods',
    ]);
    for (const tool of list.result.tools) {
      expect(tool.inputSchema.type).toBe('object');
      expect(tool.annotations).toEqual({
        readOnlyHint: true,
        openWorldHint: false,
      });
    }
    // AC-4.2: the whole list stays within ~5 000 tokens.
    expect(JSON.stringify(list.result.tools).length).toBeLessThanOrEqual(
      20_000,
    );

    await t.log('2026-03-02', 450);
    const day = await t.rpc(
      'tools/call',
      { name: 'get_day', arguments: { date: '2026-03-02' } },
      3,
    );
    expect(day.result.isError).toBeUndefined();
    expect(day.result.structuredContent).toMatchObject({
      date: '2026-03-02',
      eaten: { kcal: 450 },
    });
    expect(JSON.parse(day.result.content[0].text)).toEqual(
      day.result.structuredContent,
    );

    const meals = await t.rpc('tools/call', {
      name: 'list_meals',
      arguments: { from: '2026-03-01', to: '2026-03-03' },
    });
    expect(meals.result.structuredContent.meals).toHaveLength(1);
    expect(meals.result.structuredContent.truncated).toBeUndefined();
  });

  it('answers a batch, ping, unknown methods and bad JSON', async () => {
    const t = await setup();
    const batch = await t.mcp([
      { jsonrpc: '2.0', id: 'a', method: 'ping' },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 'b', method: 'resources/list' },
    ]);
    expect(batch.status).toBe(200);
    expect(await batch.json()).toEqual([
      { jsonrpc: '2.0', id: 'a', result: {} },
      {
        jsonrpc: '2.0',
        id: 'b',
        error: { code: -32601, message: 'Method not found' },
      },
    ]);

    const unknownTool = await t.rpc('tools/call', { name: 'delete_all' });
    expect(unknownTool.error.code).toBe(-32602);

    const bad = await t.mcp('{"jsonrpc":');
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.code).toBe(-32700);

    expect((await t.mcp(undefined, { method: 'GET' })).status).toBe(405);
  });

  it('caps the batch length', async () => {
    const t = await setup();
    const pings = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        jsonrpc: '2.0',
        id: i,
        method: 'ping',
      }));
    const full = await t.mcp(pings(MAX_BATCH));
    expect(full.status).toBe(200);
    expect(await full.json()).toHaveLength(MAX_BATCH);

    const over = await t.mcp(pings(MAX_BATCH + 1));
    expect(over.status).toBe(400);
    // One error object, not an array of answers: no message was handled.
    expect(await over.json()).toEqual({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: `Batch too large (max ${MAX_BATCH})` },
    });
  });

  it('returns tool errors as isError', async () => {
    const t = await setup();
    const badDate = await t.rpc('tools/call', {
      name: 'get_day',
      arguments: { date: 'yesterday' },
    });
    expect(badDate.result.isError).toBe(true);
    const tooLong = await t.rpc('tools/call', {
      name: 'get_days',
      arguments: { from: '2024-01-01', to: '2026-01-01' },
    });
    expect(tooLong.result.isError).toBe(true);
    expect(tooLong.result.content[0].text).toContain('period_too_long');
  });

  it('cuts list_meals at 31 days and at 200 meals', async () => {
    const t = await setup();
    await t.log('2026-01-01', 100);
    await t.log('2026-02-01', 200);
    const days = await t.rpc('tools/call', {
      name: 'list_meals',
      arguments: { from: '2026-01-01', to: '2026-03-01' },
    });
    expect(days.result.structuredContent).toMatchObject({
      from: '2026-01-01',
      to: '2026-01-31',
      truncated: true,
    });
    expect(days.result.structuredContent.meals).toHaveLength(1);

    const userId = t.db
      .prepare("SELECT id FROM users WHERE email = 'b@example.com'")
      .pluck()
      .get() as number;
    const meal = t.db
      .prepare('SELECT * FROM meals WHERE user_id = ? LIMIT 1')
      .get(userId) as Record<string, unknown>;
    const insert = t.db.prepare(
      `INSERT INTO meals (${Object.keys(meal).join(', ')})
       VALUES (${Object.keys(meal)
         .map((k) => `@${k}`)
         .join(', ')})`,
    );
    t.db.transaction(() => {
      for (let i = 0; i < 210; i++)
        insert.run({
          ...meal,
          id: null,
          client_id: randomUUID(),
          local_date: '2026-05-10',
        });
    })();
    const many = await t.rpc('tools/call', {
      name: 'list_meals',
      arguments: { from: '2026-05-10', to: '2026-05-10' },
    });
    expect(many.result.structuredContent.meals).toHaveLength(200);
    expect(many.result.structuredContent.truncated).toBe(true);
  });

  it('gives height and weight in the user units', async () => {
    const t = await setup();
    t.db
      .prepare(
        "INSERT INTO profiles (user_id, height_cm, weight_kg, updated_at) SELECT id, 180.34, 81.6466266, 0 FROM users WHERE email = 'b@example.com'",
      )
      .run();
    await t.call('PATCH', '/api/account/settings', { units: 'us' });
    const res = await t.rpc('tools/call', { name: 'get_profile' });
    expect(res.result.structuredContent).toMatchObject({
      units: 'us',
      profile: { height: 71, heightUnit: 'in', weight: 180, weightUnit: 'lb' },
    });
  });
});

describe('MCP access', () => {
  it('needs a token, the user switch and the own origin', async () => {
    const t = await setup({ enabled: false });
    const off = await t.mcp({ jsonrpc: '2.0', id: 1, method: 'ping' });
    expect(off.status).toBe(403);
    expect(await off.json()).toEqual({ error: { code: 'mcp_disabled' } });
    expect(
      (await (await t.call('GET', '/api/integrations')).json()).mcp,
    ).toEqual({ enabled: false, blocked: false });

    await t.call('PATCH', '/api/account/settings', { mcpEnabled: true });
    expect(
      (await (await t.call('GET', '/api/integrations')).json()).mcp,
    ).toEqual({ enabled: true, blocked: false });
    const ping = { jsonrpc: '2.0', id: 1, method: 'ping' };
    expect((await t.mcp(ping)).status).toBe(200);
    expect(
      (await t.mcp(ping, { headers: { origin: 'https://evil.example' } }))
        .status,
    ).toBe(403);
    expect(
      (await t.mcp(ping, { headers: { origin: 'http://localhost:3000' } }))
        .status,
    ).toBe(200);
    expect((await t.mcp(ping, { headers: { authorization: '' } })).status).toBe(
      401,
    );
  });
});

describe('MCP tool visibility (ADR-0062 §1)', () => {
  it('lists only the tools the context allows', async () => {
    const t = await setup();
    const tool = (visible?: Tool['visible']): Tool => ({
      description: '',
      args: z.object({}),
      annotations: {},
      visible,
      run: () => null,
    });
    const settings = readSettings(t.db, 1);
    const tools = {
      always: tool(),
      water: tool((c) => c.settings.waterEnabled === true),
      diet: tool((c) => c.diet),
    };
    const off = { settings, canWrite: false, diet: false };
    expect(Object.keys(visibleTools(tools, off))).toEqual(['always']);
    expect(
      Object.keys(
        visibleTools(tools, {
          settings: { ...settings, waterEnabled: true },
          canWrite: false,
          diet: true,
        }),
      ),
    ).toEqual(['always', 'water', 'diet']);
  });

  it('stores mcpDiet in the account settings', async () => {
    const t = await setup();
    expect(
      (await t.call('PATCH', '/api/account/settings', { mcpDiet: true }))
        .status,
    ).toBe(200);
    const sync = (await (await t.call('GET', '/api/sync?since=0')).json()) as {
      settings: { mcpDiet: boolean };
    };
    expect(sync.settings.mcpDiet).toBe(true);
  });
});

describe('MCP read tools (ADR-0062 §2)', () => {
  const recipe = (name: string): RecipeInput => ({
    name,
    cookedG: 1000,
    servings: 4,
    note: 'Best the next day',
    photoId: null,
    ingredients: [
      {
        name: 'Beet',
        grams: 600,
        kcal: 258,
        proteinG: 9.6,
        fatG: 1,
        carbsG: 57.6,
        source: 'manual',
      },
      {
        name: 'Beef',
        grams: 400,
        kcal: 742,
        proteinG: 70.4,
        fatG: 48,
        carbsG: 0,
        source: 'manual',
      },
    ],
    steps: [{ text: 'Boil the beef', photoId: null }],
    per100: null,
    servingG: null,
  });
  const tool = async (
    t: Awaited<ReturnType<typeof setup>>,
    name: string,
    args: unknown = {},
  ) => (await t.rpc('tools/call', { name, arguments: args })).result;

  it('finds recipes: a list for several matches, the whole recipe by id', async () => {
    const t = await setup();
    const ids: number[] = [];
    for (const name of ['Borscht', 'Green borscht', 'Pilaf']) {
      const res = await t.call('POST', '/api/recipes', recipe(name));
      expect(res.status).toBe(201);
      ids.push(((await res.json()) as { id: number }).id);
    }

    const list = await tool(t, 'find_recipes', { query: 'borscht' });
    expect(list.structuredContent.recipes).toEqual([
      {
        id: ids[0],
        name: 'Borscht',
        servings: 4,
        kcalPerServing: 250,
        ready: [],
      },
      {
        id: ids[1],
        name: 'Green borscht',
        servings: 4,
        kcalPerServing: 250,
        ready: [],
      },
    ]);

    const one = await tool(t, 'find_recipes', { id: ids[0] });
    expect(one.structuredContent).toMatchObject({
      id: ids[0],
      name: 'Borscht',
      servings: 4,
      servingG: 250,
      note: 'Best the next day',
      ingredients: [
        { name: 'Beet', grams: 600, kcal: 258 },
        { name: 'Beef', grams: 400, kcal: 742 },
      ],
      steps: ['Boil the beef'],
      per100: { kcal: 100, proteinG: 8, fatG: 4.9, carbsG: 5.8 },
      perServing: { kcal: 250, proteinG: 20, fatG: 12.3, carbsG: 14.4 },
    });
    expect(one.structuredContent.rev).toEqual(expect.any(Number));
  });

  it("answers not_found for another user's or a missing id", async () => {
    const t = await setup();
    const other = await t.signIn('admin@example.com');
    const res = await t.app.request('/api/recipes', {
      method: 'POST',
      headers: {
        cookie: other,
        origin: 'http://localhost:3000',
        'content-type': 'application/json',
      },
      body: JSON.stringify(recipe('Secret')),
    });
    const { id } = (await res.json()) as { id: number };
    for (const [name, args] of [
      ['find_recipes', { id }],
      ['get_reports', { id: 999 }],
    ] as const) {
      const r = await tool(t, name, args);
      expect(r.isError).toBe(true);
      expect(JSON.parse(r.content[0].text).error).toBe('not_found');
    }
  });

  it('shows the fridge, leftovers, weighings and reports', async () => {
    const t = await setup();
    const userId = t.db
      .prepare("SELECT id FROM users WHERE email = 'b@example.com'")
      .pluck()
      .get() as number;
    t.db
      .prepare(
        `INSERT INTO fridge_items (user_id, name, name_key, qty, unit, kcal_100, protein_100, fat_100, carbs_100, source, created_at, rev)
         VALUES (?, 'Milk', 'milk', 0, 'ml', 52, 3, 2.5, 4.7, 'manual', 1, 1)`,
      )
      .run(userId);
    t.db
      .prepare(
        `INSERT INTO ready_dishes (user_id, name, kcal_100, protein_100, fat_100, carbs_100, serving_g, initial_g, cooked_at, rev)
         VALUES (?, 'Stew', 120, 8, 6, 9, 300, 1200, 1, 1)`,
      )
      .run(userId);
    // Another person took 300 g of it (ADR-0075 §5).
    t.db
      .prepare(
        `INSERT INTO meals (id, user_id, client_id, eaten_at, tz_offset_min, local_date, meal_type, created_at, updated_at)
         SELECT 900, id, 'theirs', 0, 0, '2024-01-01', 'lunch', 0, 0 FROM users WHERE id <> ? LIMIT 1`,
      )
      .run(userId);
    t.db
      .prepare(
        `INSERT INTO meal_items (meal_id, position, name, name_key, grams, kcal, protein_g, fat_g, carbs_g, source, ready_dish_id)
         SELECT 900, 0, 'x', 'x', 300, 0, 0, 0, 0, 'recipe', id FROM ready_dishes WHERE name = 'Stew'`,
      )
      .run();
    t.db
      .prepare(
        `INSERT INTO weighings (user_id, date, weight_kg, rev, updated_at) VALUES (?, '2026-03-01', 80.25, 1, 0), (?, '2026-04-01', 79, 1, 0)`,
      )
      .run(userId, userId);

    const kitchen = await tool(t, 'get_kitchen');
    expect(kitchen.structuredContent).toEqual({
      fridge: [
        {
          id: expect.any(Number),
          name: 'Milk',
          qty: 0,
          unit: 'ml',
          per100: { kcal: 52, proteinG: 3, fatG: 2.5, carbsG: 4.7 },
          finished: true,
        },
      ],
      readyDishes: [
        expect.objectContaining({
          name: 'Stew',
          leftG: 900,
          servingsLeft: 3,
          recipeId: null,
        }),
      ],
    });

    const weight = await tool(t, 'get_weight', {
      from: '2026-03-01',
      to: '2026-03-31',
    });
    expect(weight.structuredContent).toEqual({
      unit: 'kg',
      weighings: [{ date: '2026-03-01', weight: 80.3, bodyFatPct: null }],
    });
    const long = await tool(t, 'get_weight', {
      from: '2025-01-01',
      to: '2026-03-31',
    });
    expect(JSON.parse(long.content[0].text).error).toBe('period_too_long');

    expect((await tool(t, 'get_reports')).structuredContent).toEqual({
      reports: [],
    });
  });

  it('get_reports marks a preliminary weight change (ADR-0085)', async () => {
    const t = await setup();
    const userId = t.db
      .prepare("SELECT id FROM users WHERE email = 'b@example.com'")
      .pluck()
      .get() as number;
    const { input } = reportInput(
      t.db,
      userId,
      '2026-03-01',
      '2026-03-07',
      '2026-03-07',
    );
    const data = buildReport({
      ...input,
      weight: true,
      weighings: [2, 3, 4, 5, 6, 7].map((d) => ({
        date: `2026-03-0${d}`,
        weightKg: 80 - d / 10,
      })),
    });
    const id = Number(
      t.db
        .prepare(
          "INSERT INTO reports (user_id, from_date, to_date, use_profile, status, data, text, locale, input_hash, created_at, updated_at) VALUES (?, '2026-03-01', '2026-03-07', 0, 'ready', ?, '{\"v\":2}', 'en', '', 1, 1)",
        )
        .run(userId, JSON.stringify(data)).lastInsertRowid,
    );
    const report = (await tool(t, 'get_reports', { id })).structuredContent;
    expect(report.data.weight).toMatchObject({
      preliminary: true,
      few: true,
      change: expect.any(Number),
      perWeek: null,
      verdict: null,
      span: { from: '2026-03-02', to: '2026-03-07', count: 6 },
    });
  });

  it('get_reports names a dish with parts, not its parts (ADR-0084 §9), and counts drinks', async () => {
    const t = await setup();
    const part = (name: string) => ({
      name,
      grams: 100,
      kcal: 200,
      proteinG: 5,
      fatG: 5,
      carbsG: 5,
      source: 'manual',
      partOf: { id: 'x', name: 'Siomay' },
    });
    const res = await t.call('POST', '/api/meals', {
      clientId: randomUUID(),
      eatenAt: '2026-03-02T08:00:00.000Z',
      tzOffsetMin: 0,
      localDate: '2026-03-02',
      mealType: 'lunch',
      items: [part('Tofu'), part('Egg')],
    });
    expect(res.status).toBe(201);
    // Its days have the drinks, as `get_days` (ADR-0086 §8).
    const drink = await t.call('POST', '/api/drink-entries', {
      clientId: randomUUID(),
      date: '2026-03-02',
      takenAt: '2026-03-02T09:00:00.000Z',
      ml: 200,
      drinkKey: 'milk',
    });
    expect(drink.status).toBe(201);
    const { userId } = t.db
      .prepare('SELECT user_id AS userId FROM meals')
      .get() as { userId: number };
    const { input } = reportInput(
      t.db,
      userId,
      '2026-03-01',
      '2026-03-07',
      '2026-03-07',
    );
    const id = Number(
      t.db
        .prepare(
          "INSERT INTO reports (user_id, from_date, to_date, use_profile, status, data, text, locale, input_hash, created_at, updated_at) VALUES (?, '2026-03-01', '2026-03-07', 0, 'ready', ?, '{\"v\":2}', 'en', '', 1, 1)",
        )
        .run(userId, JSON.stringify(buildReport(input))).lastInsertRowid,
    );
    const report = (await tool(t, 'get_reports', { id })).structuredContent;
    expect(report.data.dishes.frequent).toMatchObject([
      { name: 'Siomay', times: 1, totalKcal: 400 },
    ]);
    expect(report.data.days[1]).toMatchObject({ kcal: 504, meals: 1 });
    expect(report.data.mealTimes.drinks).toBe(104);
  });

  it('get_reports gives activity only with the diet switch (ADR-0079)', async () => {
    const t = await setup();
    const userId = t.db
      .prepare("SELECT id FROM users WHERE email = 'b@example.com'")
      .pluck()
      .get() as number;
    const values = { average: 311, usual: 477 };
    const other = {
      id: 'kcal.above',
      kind: 'improve',
      topic: 'diet',
      values: {},
      score: 1,
      details: 'calories',
    };
    const activity = {
      level: 'dropped',
      days: 6,
      of: 7,
      averageKcal: 311,
      usualKcal: 477,
      profileKcal: null,
      step: { kind: 'any' },
    };
    const data = {
      v: 2,
      weight: null,
      activity,
      findings: [
        other,
        {
          ...other,
          id: 'activity.dropped',
          topic: 'activity',
          values,
          details: 'activity',
        },
      ],
      weightBlock: {
        verdict: 'slower',
        reasons: [{ id: 'activity_drop', likelihood: 'medium', values }],
      },
      takeaway: 'weight',
    };
    const old = {
      v: 2,
      weight: null,
      findings: [other],
      weightBlock: { verdict: 'none', why: 'off' },
      takeaway: 'kcal.above',
    };
    const v1 = { ...old, v: 1, findings: undefined, weightBlock: undefined };
    const add = (snapshot: unknown) =>
      Number(
        t.db
          .prepare(
            "INSERT INTO reports (user_id, from_date, to_date, use_profile, status, data, text, locale, input_hash, created_at, updated_at) VALUES (?, '2026-03-01', '2026-03-07', 0, 'ready', ?, '{\"v\":2}', 'en', '', 1, 1)",
          )
          .run(userId, JSON.stringify(snapshot)).lastInsertRowid,
      );
    const id = add(data);
    const read = async (reportId: number) =>
      (await tool(t, 'get_reports', { id: reportId })).structuredContent;

    const off = await read(id);
    expect(off.data).toEqual({
      ...data,
      activity: null,
      findings: [other],
      weightBlock: { verdict: 'slower', reasons: [] },
    });
    expect(off.text).toEqual({ v: 2 });
    // A text of a model that got the activity is hidden, also while a new one is written.
    t.db.exec(`UPDATE reports SET use_activity = 1 WHERE id = ${id}`);
    expect(await read(id)).toEqual({ ...off, text: null });
    t.db.exec(`UPDATE reports SET status = 'pending' WHERE id = ${id}`);
    expect((await read(id)).text).toBeNull();
    t.db.exec(`UPDATE reports SET status = 'ready' WHERE id = ${id}`);
    // Snapshots from before ADR-0079 come as they are.
    expect((await read(add(old))).data).toEqual(old);
    expect((await read(add(v1))).data).toEqual(JSON.parse(JSON.stringify(v1)));

    await t.call('PATCH', '/api/account/settings', { mcpDiet: true });
    expect(await read(id)).toMatchObject({ data, text: { v: 2 } });
  });

  it('searches own products first, then the built-in base, without AI', async () => {
    const t = await setup();
    const userId = t.db
      .prepare("SELECT id FROM users WHERE email = 'b@example.com'")
      .pluck()
      .get() as number;
    t.db
      .prepare(
        `INSERT INTO user_products (user_id, code, name, kcal_100, per, created_at, updated_at)
         VALUES (?, '4600000000001', 'Apple chips', 350, 'g', 0, 0)`,
      )
      .run(userId);
    const found = (await tool(t, 'search_foods', { query: 'apple' }))
      .structuredContent;
    expect(found.foods[0]).toMatchObject({
      own: true,
      name: 'Apple chips',
      kcal100: 350,
    });
    expect(found.foods.length).toBeGreaterThan(1);
    expect(found.foods.length).toBeLessThanOrEqual(10);
    expect(found.foods[1].own).toBe(false);

    const spoken = (await tool(t, 'search_foods', { query: 'eggs' }))
      .structuredContent;
    expect(spoken.foods[0].name).toMatch(/^Egg, /);

    const none = (await tool(t, 'search_foods', { query: 'zzqxqzz' }))
      .structuredContent;
    expect(none.foods).toEqual([]);
    expect(none.hint).toEqual(expect.any(String));
  });
});

describe('MCP module data (ADR-0062 §2–§3)', () => {
  it('adds module blocks by the switches, computed by the shared functions', async () => {
    const t = await setup();
    const day = serverToday();
    const userId = t.db
      .prepare("SELECT id FROM users WHERE email = 'b@example.com'")
      .pluck()
      .get() as number;
    t.db
      .prepare(
        `INSERT INTO profiles (user_id, sex, birth_date, height_cm, weight_kg, activity, goal, diet_type, updated_at)
         VALUES (?, 'female', '1990-01-01', 165, 60, 'light', 'maintain', 'vegetarian', 0)`,
      )
      .run(userId);
    const calcium = JSON.stringify([
      { key: 'calciumMg', amount: 500, unit: 'mg' },
    ]);
    const suppId = t.db
      .prepare(
        `INSERT INTO supplements (user_id, name, dose_amount, dose_unit, times_per_day, position, active_from, rev, created_at, updated_at, composition)
         VALUES (?, 'Calcium', 1, 'tablet', 2, 0, '2026-01-01', 1, 0, 0, ?)`,
      )
      .run(userId, calcium).lastInsertRowid;
    t.db
      .prepare(
        `INSERT INTO supplement_doses (user_id, supplement_id, client_id, date, taken_at, dose_amount, dose_unit, rev, composition)
         VALUES (?, ?, 'd1', ?, 0, 1, 'tablet', 1, ?)`,
      )
      .run(userId, suppId, day, calcium);
    const meal: MealInput = {
      clientId: randomUUID(),
      // Now in the server zone: `day` is the server's today.
      eatenAt: new Date().toISOString(),
      tzOffsetMin: -new Date().getTimezoneOffset(),
      localDate: day,
      mealType: 'lunch',
      items: [
        {
          name: 'Oats',
          grams: 100,
          kcal: 380,
          proteinG: 13,
          fatG: 7,
          carbsG: 60,
          source: 'ai',
          micros: {
            fiberG: 10.04,
            calciumMg: 50,
            label: ['calciumMg'],
            photo: {},
          },
        },
        {
          name: 'Jam',
          grams: 20,
          kcal: 50,
          proteinG: 0,
          fatG: 0,
          carbsG: 12,
          source: 'manual',
        },
      ],
    };
    expect((await t.call('POST', '/api/meals', meal)).status).toBe(201);
    expect(
      (
        await t.call('POST', '/api/drink-entries', {
          clientId: randomUUID(),
          date: day,
          takenAt: new Date().toISOString(),
          ml: 250,
          drinkKey: 'milk',
          micros: { vitCMg: 132 },
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await t.call('PUT', '/api/energy', {
          days: [{ date: day, activeKcal: 320 }],
        })
      ).status,
    ).toBe(204);
    const tool = async (name: string, args: unknown = {}) =>
      (await t.rpc('tools/call', { name, arguments: args })).result
        .structuredContent;
    const settings = (on: boolean) =>
      t.call('PATCH', '/api/account/settings', {
        units: 'us',
        waterEnabled: on,
        supplementsEnabled: on,
        microsEnabled: on,
        streaksEnabled: on,
        mcpDiet: on,
      });

    expect((await settings(true)).status).toBe(200);
    const on = await tool('get_day', { date: day });
    const drinks = readDrinkEntries(t.db, userId, day, day);
    const meals = readMeals(t.db, userId, day, day);
    // AC-1.2: the same shared functions on the same data.
    const food = dayMicros([...meals.flatMap((m) => m.items), ...drinks]);
    const days = dayFacts(meals);
    const streak = streakState(days, { today: day, firstDay: day });
    expect(on.water).toMatchObject({
      unit: 'fl oz', // AC-1.7
      drunk: mlToFlOz(waterOfDay(drinks)),
      drinks: [{ volume: mlToFlOz(250), name: 'milk' }],
    });
    expect(on.supplements).toEqual([
      {
        id: Number(suppId),
        name: 'Calcium',
        taken: 1,
        timesPerDay: 2,
        doseIds: ['d1'],
      },
    ]);
    expect(on.micros.fiberG).toEqual({
      total: 10,
      reference: 25,
      estimated: true, // ADR-0074 §4
    });
    expect(on.micros.calciumMg).not.toHaveProperty('estimated');
    // Food plus the supplement mark (ADR-0060).
    expect(on.micros.calciumMg.total).toBe(550);
    expect(on.micros.vitDMcg.total).toBeNull(); // AC-1.3
    // A drink's micros count, as in the app (OCT-1114).
    expect(on.micros.vitCMg.total).toBe(132);
    expect(on.micros.coverage).toBe(Math.round(food.minCoverage! * 10) / 10);
    expect(on.streak).toMatchObject({
      current: streak.current,
      best: streak.best,
    });
    expect(on.activeKcal).toBe(320);

    const listed = await tool('list_meals', { from: day, to: day });
    expect(listed.meals[0].rev).toEqual(expect.any(Number));
    expect(
      listed.meals[0].dishes.map((d: { micros: unknown }) => d.micros),
    ).toEqual([{ fiberG: 10, calciumMg: 50, estimated: true }, null]);
    expect((await tool('get_profile')).diet).toMatchObject({
      type: 'vegetarian',
    });
    expect((await tool('get_supplements')).supplements).toEqual([
      expect.objectContaining({
        name: 'Calcium',
        timesPerDay: 2,
        composition: [{ key: 'calciumMg', amount: 500, unit: 'mg' }],
        stoppedOn: null,
      }),
    ]);

    // AC-1.4, AC-1.8: switched off — no blocks, drink kcal stay, the remainder holds.
    expect((await settings(false)).status).toBe(200);
    const off = await tool('get_day', { date: day });
    expect(off).toEqual({
      date: day,
      eaten: on.eaten,
      norm: on.norm,
      remaining: on.remaining,
    });
    expect(off.eaten.kcal).toBe(430 + drinks[0]!.kcal);
    const plain = await tool('list_meals', { from: day, to: day });
    expect(plain.meals[0].dishes[0]).not.toHaveProperty('micros');
    expect(await tool('get_profile')).not.toHaveProperty('diet');
    const names = (await t.rpc('tools/list')).result.tools.map(
      (x: { name: string }) => x.name,
    );
    expect(names).not.toContain('get_supplements');
  });

  it.each([
    ['an old AI dish', 'ai', {}, true],
    ['a manual dish', 'manual', {}, false],
    [
      'an AI dish with fiber from the label',
      'ai',
      { label: ['fiberG'] },
      false,
    ],
  ] as const)(
    'marks fiber as an estimate: %s',
    async (_, source, mark, estimated) => {
      const t = await setup();
      t.db
        .prepare(
          `INSERT INTO profiles (user_id, sex, birth_date, height_cm, weight_kg, activity, goal, updated_at)
         SELECT id, 'female', '1990-01-01', 165, 60, 'light', 'maintain', 0 FROM users WHERE email = 'b@example.com'`,
        )
        .run();
      expect(
        (
          await t.call('PATCH', '/api/account/settings', {
            microsEnabled: true,
          })
        ).status,
      ).toBe(200);
      const day = '2026-07-01';
      const meal = {
        clientId: randomUUID(),
        eatenAt: `${day}T09:00:00.000Z`,
        tzOffsetMin: 0,
        localDate: day,
        mealType: 'lunch',
        items: [
          {
            name: 'Oats',
            grams: 100,
            kcal: 380,
            proteinG: 13,
            fatG: 7,
            carbsG: 60,
            source,
            micros: { fiberG: 4, ...mark },
          },
        ],
      };
      const res = await t.call('POST', '/api/meals', meal);
      expect(res.status).toBe(201);
      // OCT-1495: a copy is the same estimate or exact value.
      const copyDay = '2026-07-02';
      const [copy] = planCopy([(await res.json()) as Meal], [], copyDay);
      expect(copy).toMatchObject({ kind: 'create' });
      expect(
        (
          await t.call(
            'POST',
            '/api/meals',
            (copy as { input: MealInput }).input,
          )
        ).status,
      ).toBe(201);
      const tool = async (name: string, args: unknown) =>
        (await t.rpc('tools/call', { name, arguments: args })).result
          .structuredContent;
      const flag = estimated ? { estimated: true } : {};
      for (const date of [day, copyDay]) {
        expect((await tool('get_day', { date })).micros.fiberG).toEqual({
          total: 4,
          reference: 25,
          ...flag,
        });
        expect(
          (await tool('list_meals', { from: date, to: date })).meals[0]
            .dishes[0].micros,
        ).toEqual({ fiberG: 4, ...flag });
      }
    },
  );
});

describe('MCP log_meal (ADR-0062 §4, §5)', () => {
  const writer = async ({ write = true, scope = 'write' as const } = {}) => {
    const t = await setup({ scope });
    if (write)
      expect(
        (await t.call('PATCH', '/api/account/settings', { mcpWrite: true }))
          .status,
      ).toBe(200);
    const log = async (args: unknown) =>
      (await t.rpc('tools/call', { name: 'log_meal', arguments: args })).result;
    const meals = () =>
      t.db.prepare('SELECT COUNT(*) FROM meals').pluck().get() as number;
    return { ...t, log, meals };
  };
  const dish = { name: 'Porridge', grams: 250, kcal: 300 };

  it('is hidden without the switch or with a read token (AC-2.1, 2.2)', async () => {
    for (const opts of [{ write: false }, { scope: 'read' as const }]) {
      const t = await writer(opts as never);
      const names = (await t.rpc('tools/list')).result.tools.map(
        (x: { name: string }) => x.name,
      );
      expect(names).not.toContain('log_meal');
      const res = await t.rpc('tools/call', {
        name: 'log_meal',
        arguments: { key: 'k-12345678', dishes: [dish] },
      });
      expect(res.error).toEqual({ code: -32602, message: 'Unknown tool' });
      expect(t.meals()).toBe(0);
      await cleanup?.();
      cleanup = undefined;
    }
  });

  it('logs once per key, never brings a deleted meal back (E-7), marks it in sync', async () => {
    const t = await writer();
    const list = (await t.rpc('tools/list')).result.tools;
    expect(
      list.find((x: { name: string }) => x.name === 'log_meal'),
    ).toMatchObject({
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    });
    expect(JSON.stringify(list).length).toBeLessThanOrEqual(20_000);

    const args = {
      key: 'breakfast-1',
      mealType: 'breakfast',
      dishes: [dish, { kcal: 120, name: 'Latte' }],
    };
    const first = await t.log(args);
    expect(first.isError).toBeUndefined();
    expect(first.structuredContent).toMatchObject({
      created: true,
      meal: {
        localDate: serverToday(),
        mealType: 'breakfast',
        kcal: 420,
        byAssistant: true,
        dishes: [
          { name: 'Porridge', grams: 250, kcal: 300, source: 'api' },
          { name: 'Latte', kcal: 120, source: 'quick' },
        ],
      },
    });
    const again = (await t.log(args)).structuredContent;
    expect(again).toEqual({ ...first.structuredContent, created: false });
    expect(t.meals()).toBe(1);

    const sync = (await (await t.call('GET', '/api/sync?since=0')).json()) as {
      meals: { id: number; byAssistant: boolean }[];
    };
    expect(sync.meals.map((m) => m.byAssistant)).toEqual([true]);

    expect(
      (await t.call('DELETE', `/api/meals/${sync.meals[0]!.id}`)).status,
    ).toBe(204);
    expect((await t.log(args)).structuredContent).toEqual({ deleted: true });
    expect(t.meals()).toBe(0);
  });

  it('counts recipe, ready dish, food and product portions on the server (E-4)', async () => {
    const t = await writer();
    const recipe = (await (
      await t.call('POST', '/api/recipes', {
        name: 'Stew',
        cookedG: 1000,
        servings: 4,
        note: '',
        photoId: null,
        ingredients: [
          {
            name: 'Beef',
            grams: 1000,
            kcal: 1500,
            proteinG: 200,
            fatG: 80,
            carbsG: 0,
            source: 'manual',
          },
        ],
        steps: [],
        per100: null,
        servingG: null,
      } satisfies RecipeInput)
    ).json()) as { id: number };
    const ready = (await (
      await t.call('POST', '/api/ready-dishes', {
        recipeId: recipe.id,
        cookedG: 300,
      })
    ).json()) as { id: number };
    const userId = t.db
      .prepare("SELECT id FROM users WHERE email = 'b@example.com'")
      .pluck()
      .get();
    t.db
      .prepare(
        `INSERT INTO user_products (user_id, code, name, kcal_100, per, created_at, updated_at)
         VALUES (?, '4600000000008', 'Apple chips', 350, 'g', 0, 0)`,
      )
      .run(userId);
    const food = foodIndex()[0]!.food;
    const res = await t.log({
      key: 'lunch-0001',
      dishes: [
        { recipeId: recipe.id, grams: 200 },
        { readyDishId: ready.id, grams: 500 },
        { foodId: food.id, grams: 100 },
        { productCode: '4600000000008', grams: 50 },
      ],
    });
    expect(res.isError).toBeUndefined();
    expect(res.structuredContent.meal.dishes).toMatchObject([
      { name: 'Stew', grams: 200, kcal: 300, proteinG: 40, source: 'recipe' },
      // Past the 300 g left: logged anyway, the remainder is 0.
      { name: 'Stew', grams: 500, kcal: 750, source: 'recipe' },
      { grams: 100, kcal: food.kcal, foodId: food.id, source: 'food' },
      { name: 'Apple chips', grams: 50, kcal: 175, source: 'barcode' },
    ]);

    const missing = await t.log({
      key: 'lunch-0002',
      dishes: [{ recipeId: 999, grams: 100 }],
    });
    expect(missing.isError).toBe(true);
    expect(missing.content[0].text).toContain('dishes[0].recipeId');
    expect(t.meals()).toBe(1);
  });

  it('names the field and the range of a bad value (AC-2.11), refuses the future (E-5)', async () => {
    const t = await writer();
    const big = await t.log({
      key: 'big-00001',
      dishes: [dish, { ...dish, grams: 6000 }],
    });
    expect(big.isError).toBe(true);
    expect(big.content[0].text).toMatch(/5000[\s\S]*dishes\[1\]\.grams/);
    const future = await t.log({
      key: 'future-01',
      date: '2999-01-01',
      dishes: [dish],
    });
    expect(future.isError).toBe(true);
    expect(future.content[0].text).toContain('at date');
    // All or nothing: the good first dish is not saved either.
    expect(t.meals()).toBe(0);
  });

  it('logs a past day at the given local time and sends meal.saved (AC-2.12)', async () => {
    const t = await writer();
    t.db.prepare("UPDATE users SET time_zone = 'Europe/Moscow'").run();
    expect(
      (
        await t.call('POST', '/api/webhooks', {
          name: 'HA',
          url: 'https://example.com/hook',
          events: ['meal.saved'],
        })
      ).status,
    ).toBe(201);
    const res = await t.log({
      key: 'dinner-01',
      date: '2026-03-02',
      time: '19:30',
      dishes: [dish],
    });
    expect(res.structuredContent.meal).toMatchObject({
      localDate: '2026-03-02',
      eatenAt: '2026-03-02T16:30:00.000Z',
      mealType: 'dinner',
    });
    const sent = t.db
      .prepare('SELECT body FROM webhook_outbox')
      .pluck()
      .all() as string[];
    expect(sent).toHaveLength(1);
    expect(JSON.parse(sent[0]!)).toMatchObject({
      event: 'meal.saved',
      data: { action: 'created' },
    });
    expect(sent[0]).not.toContain('byAssistant');
  });
});

describe('MCP write tools (ADR-0062 §2, §7)', () => {
  const writer = async (modules = true) => {
    const t = await setup({ scope: 'write' });
    expect(
      (
        await t.call('PATCH', '/api/account/settings', {
          mcpWrite: true,
          waterEnabled: modules,
          supplementsEnabled: modules,
        })
      ).status,
    ).toBe(200);
    const userId = t.db
      .prepare("SELECT id FROM users WHERE email = 'b@example.com'")
      .pluck()
      .get() as number;
    const res = async (name: string, args: unknown) =>
      (await t.rpc('tools/call', { name, arguments: args })).result;
    const tool = async (name: string, args: unknown) =>
      (await res(name, args)).structuredContent;
    const count = (table: string) =>
      t.db.prepare(`SELECT COUNT(*) FROM ${table}`).pluck().get() as number;
    const sync = async () =>
      (await (await t.call('GET', '/api/sync?since=0')).json()) as {
        drinkEntries: { clientId: string }[];
        supplementDoses: { clientId: string }[];
        weighings: { date: string; weightKg: number | null }[];
      };
    return { ...t, userId, res, tool, count, sync };
  };

  it('hides drink and supplement tools with their modules off', async () => {
    const t = await writer(false);
    const names = (await t.rpc('tools/list')).result.tools.map(
      (x: { name: string }) => x.name,
    );
    expect(names).toEqual(expect.arrayContaining(['log_weight', 'set_goal']));
    expect(names).not.toContain('log_drink');
    expect(names).not.toContain('log_supplement');
    const res = await t.rpc('tools/call', {
      name: 'log_drink',
      arguments: { key: 'drink-0001', volume: 250 },
    });
    expect(res.error).toEqual({ code: -32602, message: 'Unknown tool' });
  });

  it('logs a drink once per key, never brings a deleted one back', async () => {
    const t = await writer();
    const list = (await t.rpc('tools/list')).result.tools;
    expect(JSON.stringify(list).length).toBeLessThanOrEqual(20_000);
    const args = { key: 'drink-0001', drinkKey: 'tea', volume: 300 };
    const first = await t.tool('log_drink', args);
    expect(first).toMatchObject({
      created: true,
      entry: { date: serverToday(), name: 'tea', volume: 300, unit: 'ml' },
    });
    expect(await t.tool('log_drink', args)).toEqual({
      ...first,
      created: false,
    });
    const water = await t.tool('log_drink', { key: 'water-001', volume: 250 });
    expect(water.entry).toMatchObject({ name: 'water', countsWater: true });
    expect(t.count('drink_entries')).toBe(2);
    const { drinkEntries } = await t.sync();
    expect(drinkEntries).toHaveLength(2);

    const own = await t.res('log_drink', {
      key: 'own-00001',
      drinkKey: 'custom:99',
      volume: 250,
    });
    expect(own.isError).toBe(true);
    expect(own.content[0].text).toContain('no own drinks');
    const big = await t.res('log_drink', { key: 'big-00001', volume: 5000 });
    expect(big.content[0].text).toMatch(/10–2000 ml[\s\S]*volume/);

    const tea = t.db
      .prepare("SELECT client_id FROM drink_entries WHERE drink_key = 'tea'")
      .pluck()
      .get() as string;
    expect((await t.call('DELETE', `/api/drink-entries/${tea}`)).status).toBe(
      204,
    );
    expect(await t.tool('log_drink', args)).toEqual({ deleted: true });
    expect(t.count('drink_entries WHERE deleted = 0')).toBe(1);
    const used = await t.res('log_weight', { key: 'drink-0001', weight: 70 });
    expect(used.content[0].text).toContain('at key');
  });

  it('shows an entry of an own drink with the numbers it was logged with (ADR-0062 §3a)', async () => {
    const t = await writer();
    const per100 = { kcal: 60, proteinG: 3, fatG: 3, carbsG: 5 };
    const look = { illustration: 'coffee', countsWater: true };
    const made = await t.call('POST', '/api/drinks', {
      ...{ name: 'Magic coffee', defaultMl: 160 },
      ...per100,
      ...look,
    });
    const { id } = (await made.json()) as { id: number };
    const logged = await t.call('POST', '/api/drink-entries', {
      clientId: crypto.randomUUID(),
      ...{ date: serverToday(), takenAt: new Date().toISOString() },
      ...{ ml: 160, drinkKey: `custom:${id}` },
      snapshot: {
        ...{ name: 'Magic coffee', kcal: 77, proteinG: 4 },
        ...{ fatG: 4, carbsG: 6 },
        ...look,
      },
    });
    expect(logged.status).toBe(201);
    const day = await t.tool('get_day', { date: serverToday() });
    expect(day.water.drinks).toMatchObject([
      { name: 'Magic coffee', volume: 160, kcal: 77 },
    ]);
  });

  it('shows the macros of each drink, and food plus drinks make `eaten` (OCT-1581)', async () => {
    const t = await writer();
    const dish = { name: 'Oats', grams: 50, kcal: 185 };
    const macros = { proteinG: 6.5, fatG: 3.5, carbsG: 30 };
    await t.tool('log_meal', {
      key: 'meal-0001',
      dishes: [{ ...dish, ...macros }],
    });
    const log = { key: 'drink-0001', drinkKey: 'milk', volume: 233 };
    await t.tool('log_drink', log);
    // A drink logged in the app can keep unrounded numbers.
    t.db
      .prepare(
        'UPDATE drink_entries SET kcal = 121.16, protein_g = 6.524, fat_g = 5.825, carbs_g = 10.951',
      )
      .run();
    await t.tool('log_drink', { key: 'drink-0002', volume: 250 });

    const today = serverToday();
    const day = await t.tool('get_day', { date: today });
    const shown = (name: string) =>
      day.water.drinks.find((d: { name: string }) => d.name === name);
    expect(shown('milk')).toMatchObject({
      ...{ kcal: 121, proteinG: 6.5, fatG: 5.8, carbsG: 11 },
    });
    expect(shown('water')).toMatchObject({
      ...{ kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 },
    });
    // A drink looks the same in the answer of a write.
    const again = await t.tool('log_drink', log);
    expect(again.entry).toMatchObject(shown('milk'));

    const { meals } = await t.tool('list_meals', { from: today, to: today });
    const rows = [...meals[0].dishes, ...day.water.drinks];
    for (const key of ['kcal', 'proteinG', 'fatG', 'carbsG']) {
      const sum = rows.reduce((n, r) => n + r[key], 0);
      // Two drinks, each rounded to 1 kcal or 0.1 g.
      const off = Math.abs(sum - day.eaten[key]);
      expect(off, key).toBeLessThanOrEqual(key === 'kcal' ? 1 : 0.1);
    }
  });

  it('marks only own supplements, once per key', async () => {
    const t = await writer();
    const id = Number(
      t.db
        .prepare(
          `INSERT INTO supplements (user_id, name, dose_amount, dose_unit, times_per_day, position, active_from, rev, created_at, updated_at)
           VALUES (?, 'Iron', 1, 'tablet', 1, 0, '2026-01-01', 1, 0, 0)`,
        )
        .run(t.userId).lastInsertRowid,
    );
    const missing = await t.res('log_supplement', {
      key: 'dose-0001',
      supplementId: id + 1,
    });
    expect(missing.isError).toBe(true);
    expect(missing.content[0].text).toContain('get_supplements');
    const args = { key: 'dose-0001', supplementId: id, time: '00:00' };
    const first = await t.tool('log_supplement', args);
    expect(first).toMatchObject({
      created: true,
      dose: { supplementId: id, name: 'Iron', date: serverToday() },
    });
    expect(await t.tool('log_supplement', args)).toEqual({
      ...first,
      created: false,
    });
    const { supplementDoses } = await t.sync();
    expect(supplementDoses).toHaveLength(1);
    expect(
      (
        await t.call(
          'DELETE',
          `/api/supplement-doses/${supplementDoses[0]!.clientId}`,
        )
      ).status,
    ).toBe(204);
    expect(await t.tool('log_supplement', args)).toEqual({ deleted: true });
    expect(t.count('supplement_doses WHERE deleted = 0')).toBe(0);
  });

  it('keeps one weighing a day: another value only with replace (AC-2.5)', async () => {
    const t = await writer();
    const day = serverToday();
    const profileWeight = () =>
      t.db
        .prepare('SELECT weight_kg FROM profiles WHERE user_id = ?')
        .pluck()
        .get(t.userId);
    expect(
      await t.tool('log_weight', { key: 'weight-01', weight: 70 }),
    ).toEqual({
      created: true,
      weighing: { date: day, weight: 70, bodyFatPct: null },
    });
    expect(profileWeight()).toBe(70);
    expect(
      await t.tool('log_weight', { key: 'weight-02', weight: 71.5 }),
    ).toEqual({ exists: { date: day, weight: 70, bodyFatPct: null } });
    expect(profileWeight()).toBe(70);
    expect(
      await t.tool('log_weight', {
        key: 'weight-03',
        weight: 71.5,
        replace: true,
      }),
    ).toMatchObject({ created: true, weighing: { weight: 71.5 } });
    expect(profileWeight()).toBe(71.5);
    expect((await t.sync()).weighings).toEqual([
      expect.objectContaining({ date: day, weightKg: 71.5 }),
    ]);
    expect(
      await t.tool('log_weight', { key: 'weight-03', weight: 71.5 }),
    ).toEqual({
      created: false,
      weighing: { date: day, weight: 71.5, bodyFatPct: null },
    });
    const low = await t.res('log_weight', { key: 'weight-04', weight: 20 });
    expect(low.content[0].text).toMatch(/30–300 kg[\s\S]*weight/);
    expect((await t.call('DELETE', `/api/weighings/${day}`)).status).toBe(200);
    expect(
      await t.tool('log_weight', { key: 'weight-03', weight: 71.5 }),
    ).toEqual({ deleted: true });
  });

  it('logs body fat % with the weight by the PUT rules (ADR-0065 §2)', async () => {
    const t = await writer();
    const day = serverToday();
    expect(
      await t.tool('log_weight', {
        key: 'fat-0001',
        weight: 70,
        bodyFatPct: 24.5,
      }),
    ).toEqual({
      created: true,
      weighing: { date: day, weight: 70, bodyFatPct: 24.5 },
    });
    // The same weight with another body fat % is a change: only with replace.
    expect(
      await t.tool('log_weight', {
        key: 'fat-0002',
        weight: 70,
        bodyFatPct: 23,
      }),
    ).toEqual({ exists: { date: day, weight: 70, bodyFatPct: 24.5 } });
    // No key keeps the stored one.
    expect(
      await t.tool('log_weight', {
        key: 'fat-0003',
        weight: 69,
        replace: true,
      }),
    ).toMatchObject({ weighing: { weight: 69, bodyFatPct: 24.5 } });
    expect(
      await t.tool('log_weight', {
        key: 'fat-0004',
        weight: 69,
        bodyFatPct: null,
        replace: true,
      }),
    ).toMatchObject({ weighing: { weight: 69, bodyFatPct: null } });
    const bad = await t.res('log_weight', {
      key: 'fat-0005',
      weight: 69,
      bodyFatPct: 61,
    });
    expect(bad.content[0].text).toMatch(/bodyFatPct/);
    // Two decimals are rounded to 0.1, not refused.
    expect(
      await t.tool('log_weight', {
        key: 'fat-0006',
        weight: 69,
        bodyFatPct: 23.46,
        replace: true,
      }),
    ).toMatchObject({ weighing: { weight: 69, bodyFatPct: 23.5 } });
    expect(
      (
        await t.res('log_weight', {
          key: 'fat-0007',
          weight: 69,
          bodyFatPct: 2.9,
        })
      ).content[0].text,
    ).toMatch(/bodyFatPct/);
    await t.tool('log_weight', {
      key: 'fat-0008',
      weight: 69,
      bodyFatPct: null,
      replace: true,
    });
    const read = await t.tool('get_weight', { from: day, to: day });
    expect(read.weighings).toEqual([
      { date: day, weight: 69, bodyFatPct: null },
    ]);
  });

  it('changes the norm, goal and weight as the app does (AC-2.9, E-10)', async () => {
    const t = await writer();
    t.db
      .prepare(
        `INSERT INTO profiles (user_id, sex, birth_date, height_cm, weight_kg, activity, goal, updated_at)
         VALUES (?, 'female', '1990-01-01', 165, 70, 'light', 'maintain', 0)`,
      )
      .run(t.userId);
    const list = (await t.rpc('tools/list')).result.tools;
    expect(
      list.find((x: { name: string }) => x.name === 'set_goal').annotations,
    ).toMatchObject({ readOnlyHint: false, destructiveHint: true });

    // A calculated norm follows the weight.
    const heavier = await t.tool('set_goal', { weight: 80 });
    expect(heavier.before).toMatchObject({
      normSource: 'calculated',
      goal: 'maintain',
      weight: 70,
    });
    expect(heavier.after.weight).toBe(80);
    expect(heavier.after.normKcal).toBeGreaterThan(heavier.before.normKcal);

    // The app's bounds, 800–6000 (E-10): below the sex floor is only a warning there.
    const low = await t.res('set_goal', { normKcal: 700 });
    expect(low.isError).toBe(true);
    expect(low.content[0].text).toMatch(/800[\s\S]*normKcal/);
    expect((await t.tool('set_goal', { goal: 'maintain' })).after).toEqual(
      heavier.after,
    );

    const manual = await t.tool('set_goal', {
      normKcal: 1800,
      goal: 'lose',
      targetWeight: 65,
    });
    expect(manual.after).toEqual({
      normKcal: 1800,
      normSource: 'manual',
      goal: 'lose',
      targetWeight: 65,
      targetFatPct: null,
      weight: 80,
    });
    const { manual: m } = (await (
      await t.call('GET', '/api/profile')
    ).json()) as {
      manual: {
        proteinPct: number;
        fatPct: number;
        carbsPct: number;
        adaptiveAt: null;
      };
    };
    expect(m.proteinPct + m.fatPct + m.carbsPct).toBe(100);
    expect(m.adaptiveAt).toBeNull();
    // A manual norm stays when the weight changes.
    expect((await t.tool('set_goal', { weight: 75 })).after).toMatchObject({
      normKcal: 1800,
      weight: 75,
    });
    expect(
      (await t.tool('set_goal', { goal: 'maintain' })).after,
    ).toMatchObject({ goal: 'maintain', targetWeight: null });
  });

  it('sets, keeps and removes the body fat goal (ADR-0070 §1)', async () => {
    const t = await writer();
    t.db
      .prepare(
        "INSERT INTO profiles (user_id, weight_kg, goal, updated_at) VALUES (?, 80, 'lose', 0)",
      )
      .run(t.userId);
    t.db
      .prepare(
        'INSERT INTO weighings (user_id, date, weight_kg, body_fat_pct, rev, updated_at) VALUES (?, ?, 80, 25, 1, 0)',
      )
      .run(t.userId, new Date().toLocaleDateString('sv'));

    const high = await t.res('set_goal', { targetFatPct: 25 });
    expect(high.isError).toBe(true);
    expect(high.content[0].text).toMatch(
      /targetFatPct.*target_fat_not_below_current/,
    );
    const low = await t.res('set_goal', { targetFatPct: 2 });
    expect(low.content[0].text).toContain('→ at targetFatPct');

    const set = await t.tool('set_goal', { targetFatPct: 15 });
    expect(set.before.targetFatPct).toBeNull();
    expect(set.after.targetFatPct).toBe(15);
    expect((await t.tool('get_profile')).profile.targetFatPct).toBe(15);
    expect(
      (await t.tool('set_goal', { goal: 'maintain' })).after.targetFatPct,
    ).toBe(15);
    // Undo with the `before` value.
    const undo = await t.tool('set_goal', {
      targetFatPct: set.before.targetFatPct,
    });
    expect(undo.after.targetFatPct).toBeNull();
  });

  it('saves a recipe once per key, all ingredients or none (AC-2.7)', async () => {
    const t = await writer();
    const bad = await t.res('save_recipe', {
      key: 'recipe-01',
      name: 'Soup',
      ingredients: [
        { name: 'Water', grams: 500, kcal: 0 },
        { name: 'Beef', grams: 200, kcal: -5 },
      ],
    });
    expect(bad.isError).toBe(true);
    expect(bad.content[0].text).toContain('ingredients[1]');
    const noGrams = await t.res('save_recipe', {
      key: 'recipe-01',
      name: 'Soup',
      ingredients: [{ name: 'Beef', kcal: 300 }],
    });
    expect(noGrams.content[0].text).toContain('ingredients[0].grams');
    expect(t.count('recipes')).toBe(0);
    expect(t.count('mcp_writes')).toBe(0);

    const args = {
      key: 'recipe-01',
      name: 'Soup',
      ingredients: [
        { name: 'Water', grams: 500, kcal: 0 },
        { foodId: 'usda:173944', grams: 100 },
      ],
      steps: ['Boil', 'Serve'],
      servings: 2,
    };
    const first = await t.tool('save_recipe', args);
    expect(first).toMatchObject({ created: true, recipe: { name: 'Soup' } });
    expect(await t.tool('save_recipe', args)).toEqual({
      ...first,
      created: false,
    });
    expect(t.count('recipes')).toBe(1);
    const { recipes } = (await (
      await t.call('GET', '/api/sync?since=0')
    ).json()) as {
      recipes: {
        id: number;
        servings: number;
        steps: unknown[];
        ingredients: { source: string; foodId: string | null }[];
      }[];
    };
    expect(recipes).toHaveLength(1);
    expect(recipes[0]).toMatchObject({ id: first.recipe.id, servings: 2 });
    expect(recipes[0]!.steps).toHaveLength(2);
    expect(recipes[0]!.ingredients[1]).toMatchObject({
      source: 'food',
      foodId: 'usda:173944',
    });
    expect(
      (await t.call('DELETE', `/api/recipes/${first.recipe.id}`)).status,
    ).toBe(204);
    expect(await t.tool('save_recipe', args)).toEqual({ deleted: true });
    expect(t.count('recipes')).toBe(0);
  });

  it('adds and sets fridge items in one go, once per key (AC-2.8)', async () => {
    const t = await writer();
    const added = await t.tool('update_fridge', {
      key: 'fridge-01',
      add: [{ name: 'Milk', qty: 1000, unit: 'ml' }],
    });
    expect(added).toMatchObject({
      created: true,
      items: [{ name: 'Milk', qty: 1000, unit: 'ml' }],
    });
    const milk = added.items[0].id as number;

    const bad = await t.res('update_fridge', {
      key: 'fridge-02',
      add: [{ name: 'Eggs', qty: 10, unit: 'pcs' }],
      set: [
        { id: milk, qty: 0 },
        { id: milk + 100, qty: 1 },
      ],
    });
    expect(bad.isError).toBe(true);
    expect(bad.content[0].text).toContain('get_kitchen');
    const badAdd = await t.res('update_fridge', {
      key: 'fridge-02',
      add: [
        { name: 'Eggs', qty: 10, unit: 'pcs' },
        { name: 'Rice', qty: -1, unit: 'g' },
      ],
    });
    expect(badAdd.content[0].text).toContain('add');
    expect(t.count('fridge_items')).toBe(1);

    const args = {
      key: 'fridge-02',
      add: [{ name: 'Eggs', qty: 10, unit: 'pcs', pieceG: 55 }],
      set: [{ id: milk, qty: 0 }],
    };
    const second = await t.tool('update_fridge', args);
    expect(second.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'Eggs', qty: 10 }),
        expect.objectContaining({ id: milk, qty: 0 }),
      ]),
    );
    expect(
      (
        await t.call('PUT', `/api/fridge/items/${milk}`, {
          name: 'Milk',
          qty: 500,
          unit: 'ml',
          source: 'manual',
        })
      ).status,
    ).toBe(200);
    // A repeat applies nothing again and answers the items as they are now.
    const again = await t.tool('update_fridge', args);
    expect(again.created).toBe(false);
    expect(again.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: milk, qty: 500 })]),
    );
    expect(t.count('fridge_items')).toBe(2);
    const { fridgeItems } = (await (
      await t.call('GET', '/api/sync?since=0')
    ).json()) as { fridgeItems: unknown[] };
    expect(fridgeItems).toHaveLength(2);
  });

  it('hides save_recipe and update_fridge without write access', async () => {
    const t = await writer();
    expect(
      (await t.call('PATCH', '/api/account/settings', { mcpWrite: false }))
        .status,
    ).toBe(200);
    const names = (await t.rpc('tools/list')).result.tools.map(
      (x: { name: string }) => x.name,
    );
    expect(names).not.toContain('save_recipe');
    expect(names).not.toContain('update_fridge');
  });
});

describe('MCP edit and delete (ADR-0062 §4, §6)', () => {
  const editor = async () => {
    const t = await setup({ scope: 'write' });
    expect(
      (
        await t.call('PATCH', '/api/account/settings', {
          mcpWrite: true,
          waterEnabled: true,
          supplementsEnabled: true,
        })
      ).status,
    ).toBe(200);
    const userId = t.db
      .prepare("SELECT id FROM users WHERE email = 'b@example.com'")
      .pluck()
      .get() as number;
    const res = async (name: string, args: unknown) =>
      (await t.rpc('tools/call', { name, arguments: args })).result;
    const tool = async (name: string, args: unknown) => {
      const r = await res(name, args);
      expect(r.isError, r.content[0].text).toBeUndefined();
      return r.structuredContent;
    };
    const notOwn = async (args: unknown) => {
      const r = await res('delete_entry', args);
      expect(r.isError).toBe(true);
      expect(JSON.parse(r.content[0].text)).toMatchObject({
        error: 'not_own_entry',
        details: { hint: 'Delete it in the app' },
      });
    };
    const meal = (clientId: string) =>
      t.db
        .prepare('SELECT id, edit_rev FROM meals WHERE client_id = ?')
        .get(clientId) as { id: number; edit_rev: number } | undefined;
    return { ...t, userId, res, tool, notOwn, meal };
  };
  const dish = { name: 'Porridge', grams: 250, kcal: 300 };

  it("refuses to delete the user's entries and the assistant's ones edited in the app (AC-3.4, 3.5)", async () => {
    const t = await editor();
    await t.log('2026-01-05', 500);
    const users = t.db
      .prepare('SELECT client_id FROM meals')
      .pluck()
      .get() as string;
    await t.notOwn({ kind: 'meal', id: users });

    const { meal } = await t.tool('log_meal', {
      key: 'meal-0001',
      dishes: [dish],
    });
    const id = t.meal(meal.clientId)!.id;
    expect(
      (
        await t.call('PATCH', `/api/meals/${id}`, {
          items: [
            {
              ...dish,
              proteinG: 0,
              fatG: 0,
              carbsG: 0,
              grams: 200,
              source: 'manual',
            },
          ],
        })
      ).status,
    ).toBe(200);
    await t.notOwn({ kind: 'meal', id: meal.clientId });
    expect(t.meal(meal.clientId)).toBeDefined();
    expect(t.meal(users)).toBeDefined();

    const drink = await t.tool('log_drink', { key: 'drink-0001', volume: 250 });
    expect(
      (
        await t.call('PATCH', `/api/drink-entries/${drink.entry.id}`, {
          ml: 300,
        })
      ).status,
    ).toBe(200);
    await t.notOwn({ kind: 'drink', id: drink.entry.id });

    expect(
      (await t.call('PUT', '/api/weighings/2026-01-05', { weightKg: 70 }))
        .status,
    ).toBe(200);
    await t.notOwn({ kind: 'weight', id: '2026-01-05' });

    // Recipes, the fridge, supplements and reports have no kind (AC-3.7).
    for (const kind of ['recipe', 'fridge', 'report'])
      expect((await t.res('delete_entry', { kind, id: '1' })).isError).toBe(
        true,
      );
  });

  it("never makes the user's weighing its own: same weight or replace (OCT-1076)", async () => {
    const t = await editor();
    const day = '2026-01-05';
    const marks = () =>
      t.db
        .prepare(
          "SELECT count(*) FROM mcp_writes WHERE user_id = ? AND kind = 'weight' AND ref = ?",
        )
        .pluck()
        .get(t.userId, day);
    const rev = () =>
      t.db
        .prepare('SELECT rev FROM weighings WHERE user_id = ? AND date = ?')
        .pluck()
        .get(t.userId, day);
    expect(
      (await t.call('PUT', `/api/weighings/${day}`, { weightKg: 80 })).status,
    ).toBe(200);
    const before = rev();
    for (const replace of [false, true])
      expect(
        await t.tool('log_weight', {
          key: `weight-same-${replace}`,
          date: day,
          weight: 80,
          replace,
        }),
      ).toEqual({ exists: { date: day, weight: 80, bodyFatPct: null } });
    expect(rev()).toBe(before);
    expect(marks()).toBe(0);
    await t.notOwn({ kind: 'weight', id: day });

    expect(
      await t.tool('log_weight', {
        key: 'weight-replace',
        date: day,
        weight: 81,
        replace: true,
      }),
    ).toEqual({
      created: true,
      weighing: { date: day, weight: 81, bodyFatPct: null },
    });
    expect(marks()).toBe(0);
    await t.notOwn({ kind: 'weight', id: day });
  });

  it('keeps the photo of a drink on edit and removes its files with the last entry (ADR-0091 §3)', async () => {
    const t = await editor();
    const photoId = 'p'.repeat(22);
    const path = (size: 'full' | 'preview') =>
      photoPath(t.dataDir, t.userId, photoId, size)!;
    await mkdir(dirname(path('full')), { recursive: true });
    await writeFile(path('full'), 'x');
    await writeFile(path('preview'), 'x');
    const ids: string[] = [];
    for (const key of ['drink-0001', 'drink-0002'])
      ids.push((await t.tool('log_drink', { key, volume: 250 })).entry.id);
    // The assistant cannot attach a photo, so the test does.
    t.db
      .prepare('UPDATE drink_entries SET photo_id = ?, photo_full = 1')
      .run(photoId);
    const rev = t.db
      .prepare('SELECT rev FROM drink_entries WHERE client_id = ?')
      .pluck()
      .get(ids[0]);
    const edited = await t.tool('edit_drink', { id: ids[0], rev, volume: 300 });
    expect(JSON.stringify(edited)).not.toContain('photo');
    expect(
      t.db.prepare('SELECT photo_id FROM drink_entries').pluck().all(),
    ).toEqual([photoId, photoId]);
    expect(JSON.stringify(await t.tool('get_day', {}))).not.toContain(photoId);

    await t.tool('delete_entry', { kind: 'drink', id: ids[0] });
    expect([existsSync(path('full')), existsSync(path('preview'))]).toEqual([
      true,
      true,
    ]);
    await t.tool('delete_entry', { kind: 'drink', id: ids[1] });
    expect([existsSync(path('full')), existsSync(path('preview'))]).toEqual([
      false,
      false,
    ]);
  });

  it('deletes its own entries whole; a repeat of the key never brings them back (AC-3.6)', async () => {
    const t = await editor();
    const { meal } = await t.tool('log_meal', {
      key: 'meal-0001',
      dishes: [dish],
    });
    const del = await t.tool('delete_entry', {
      kind: 'meal',
      id: meal.clientId,
    });
    expect(del).toEqual({ deleted: true, entry: meal });
    expect(t.meal(meal.clientId)).toBeUndefined();
    expect(
      await t.tool('log_meal', { key: 'meal-0001', dishes: [dish] }),
    ).toEqual({ deleted: true });

    const drink = await t.tool('log_drink', { key: 'drink-0001', volume: 250 });
    expect(
      await t.tool('delete_entry', { kind: 'drink', id: drink.entry.id }),
    ).toEqual({
      deleted: true,
      entry: drink.entry,
    });
    expect(
      await t.tool('log_drink', { key: 'drink-0001', volume: 250 }),
    ).toEqual({ deleted: true });

    const supplementId = Number(
      t.db
        .prepare(
          `INSERT INTO supplements (user_id, name, dose_amount, dose_unit, times_per_day, position, active_from, rev, created_at, updated_at)
           VALUES (?, 'Iron', 1, 'tablet', 1, 0, '2026-01-01', 1, 0, 0)`,
        )
        .run(t.userId).lastInsertRowid,
    );
    const dose = await t.tool('log_supplement', {
      key: 'dose-0001',
      supplementId,
    });
    expect(
      await t.tool('delete_entry', { kind: 'supplement', id: dose.dose.id }),
    ).toEqual({ deleted: true, entry: dose.dose });
    expect(
      await t.tool('log_supplement', { key: 'dose-0001', supplementId }),
    ).toEqual({
      deleted: true,
    });

    // Two weighings of one day: the newest key decides.
    await t.tool('log_weight', {
      key: 'weight-001',
      date: '2026-01-05',
      weight: 70,
    });
    await t.tool('log_weight', {
      key: 'weight-002',
      date: '2026-01-05',
      weight: 71,
      replace: true,
    });
    expect(
      await t.tool('delete_entry', { kind: 'weight', id: '2026-01-05' }),
    ).toEqual({
      deleted: true,
      entry: { date: '2026-01-05', weight: 71 },
    });
    expect(
      await t.tool('log_weight', {
        key: 'weight-002',
        date: '2026-01-05',
        weight: 71,
      }),
    ).toEqual({
      deleted: true,
    });
  });

  it('puts a deleted ready-dish portion back into the leftovers', async () => {
    const t = await editor();
    const recipe = (await (
      await t.call('POST', '/api/recipes', {
        name: 'Stew',
        cookedG: 1000,
        servings: 4,
        note: '',
        photoId: null,
        ingredients: [
          {
            name: 'Beef',
            grams: 1000,
            kcal: 1500,
            proteinG: 200,
            fatG: 80,
            carbsG: 0,
            source: 'manual',
          },
        ],
        steps: [],
        per100: null,
        servingG: null,
      } satisfies RecipeInput)
    ).json()) as { id: number };
    const ready = (await (
      await t.call('POST', '/api/ready-dishes', {
        recipeId: recipe.id,
        cookedG: 600,
      })
    ).json()) as { id: number };
    const left = async () =>
      (await t.tool('get_kitchen', {})).readyDishes.find(
        (d: { id: number }) => d.id === ready.id,
      ).leftG;
    const { meal } = await t.tool('log_meal', {
      key: 'meal-0001',
      dishes: [{ readyDishId: ready.id, grams: 200 }],
    });
    expect(await left()).toBe(400);
    // 150 g of it given away in a split still came out of the pot; an edit here keeps that.
    t.db.prepare('UPDATE meal_items SET grams = 50, given_g = 150').run();
    expect(await left()).toBe(400);
    const { after } = await t.tool('edit_meal', {
      id: meal.clientId,
      rev: meal.rev,
      dishes: [{ index: 0, grams: 40 }],
    });
    expect(await left()).toBe(410);
    t.db.prepare('UPDATE meal_items SET grams = 200, given_g = NULL').run();
    expect(after.rev).not.toBe(meal.rev);
    await t.tool('delete_entry', { kind: 'meal', id: meal.clientId });
    expect(await left()).toBe(600);
  });

  it('edits by rev: a stale one answers conflict and keeps the app edit (AC-3.2, 3.3)', async () => {
    const t = await editor();
    const { meal } = await t.tool('log_meal', {
      key: 'meal-0001',
      dishes: [dish, { name: 'Tea', kcal: 40 }],
    });
    const edited = await t.tool('edit_meal', {
      id: meal.clientId,
      rev: meal.rev,
      mealType: 'snack',
      dishes: [
        { index: 0, grams: 125 },
        { index: 1, kcal: 60 },
        { name: 'Jam', grams: 20, kcal: 50 },
      ],
    });
    expect(edited.before).toEqual(meal);
    expect(edited.after).toMatchObject({
      mealType: 'snack',
      byAssistant: true,
      dishes: [
        { name: 'Porridge', grams: 125, kcal: 150, source: 'api' },
        { name: 'Tea', kcal: 60, source: 'quick' },
        { name: 'Jam', grams: 20, kcal: 50 },
      ],
    });
    expect(edited.after.rev).toBeGreaterThan(meal.rev);
    // The assistant's own edit keeps the meal its own: removing a dish is still allowed.
    const fewer = await t.tool('edit_meal', {
      id: meal.clientId,
      rev: edited.after.rev,
      dishes: [{ index: 0 }],
    });
    expect(fewer.after.dishes).toHaveLength(1);

    // An edit in the app in between: the stale rev changes nothing.
    const id = t.meal(meal.clientId)!.id;
    await t.call('PATCH', `/api/meals/${id}`, { mealType: 'dinner' });
    const stale = await t.tool('edit_meal', {
      id: meal.clientId,
      rev: fewer.after.rev,
      mealType: 'lunch',
    });
    expect(stale.conflict).toMatchObject({ mealType: 'dinner' });
    expect(t.meal(meal.clientId)!.edit_rev).toBe(stale.conflict.rev);
    // Now the user's: a dish cannot be removed, nor the meal deleted.
    const added = await t.tool('edit_meal', {
      id: meal.clientId,
      rev: stale.conflict.rev,
      dishes: [{ index: 0 }, { name: 'Jam', grams: 20, kcal: 50 }],
    });
    expect(added.after.dishes).toHaveLength(2);
    const removing = await t.res('edit_meal', {
      id: meal.clientId,
      rev: added.after.rev,
      dishes: [{ index: 1 }],
    });
    expect(JSON.parse(removing.content[0].text).error).toBe('not_own_entry');
    await t.notOwn({ kind: 'meal', id: meal.clientId });

    // The user's meal: editable by the assistant, never deletable.
    await t.log('2026-01-05', 500);
    const [users] = (
      await t.tool('list_meals', { from: '2026-01-05', to: '2026-01-05' })
    ).meals;
    const time = await t.tool('edit_meal', {
      id: users.clientId,
      rev: users.rev,
      time: '13:30',
    });
    expect(time.after).toMatchObject({
      localDate: '2026-01-05',
      dishes: users.dishes,
    });
    await t.notOwn({ kind: 'meal', id: users.clientId });
  });

  it('groups, ungroups and renames a dish with its parts (ADR-0084 §10, AC-H.2)', async () => {
    const t = await editor();
    const row = (name: string) => ({ name, grams: 100, kcal: 100 });
    const curry = { id: 'c', name: 'Curry' };
    const parts = (m: { dishes: { partOf: unknown }[] }) =>
      m.dishes.map((d) => d.partOf);
    const { meal } = await t.tool('log_meal', {
      key: 'meal-0001',
      dishes: [
        { ...row('Rice'), partOf: curry },
        { ...row('Sauce'), partOf: curry },
        row('Bread'),
        { name: 'Tea', kcal: 40 },
      ],
    });
    expect(parts(meal)).toEqual([curry, curry, null, null]);
    const [listed] = (
      await t.tool('list_meals', { from: meal.localDate, to: meal.localDate })
    ).meals;
    expect(listed).toEqual(meal);
    t.db.exec(
      "UPDATE meal_items SET part_of_illustration = 'soup' WHERE part_of_id = 'c'",
    );

    let { rev } = meal;
    const edit = async (dishes: unknown[]) => {
      const { after } = await t.tool('edit_meal', {
        id: meal.clientId,
        rev,
        dishes,
      });
      rev = after.rev;
      return after;
    };
    const pictures = () =>
      t.db
        .prepare(
          'SELECT part_of_illustration FROM meal_items WHERE part_of_id IS NOT NULL',
        )
        .pluck()
        .all();
    const keep = [{ index: 0 }, { index: 1 }, { index: 2 }, { index: 3 }];
    const set = (at: number, change: object) =>
      keep.map((d, i) => (i === at ? { ...d, ...change } : d));

    // Not named: nothing changes, the picture picked by hand included.
    const heavier = await edit(set(0, { grams: 200 }));
    expect(heavier.dishes[0]).toMatchObject({ kcal: 200, partOf: curry });
    expect(parts(heavier)).toEqual([curry, curry, null, null]);
    expect(pictures()).toEqual(['soup', 'soup']);
    // A row joins, and a new one with it.
    expect(
      parts(
        await edit([
          ...set(2, { partOf: curry }),
          { ...row('Peas'), partOf: curry },
        ]),
      ),
    ).toEqual([curry, curry, curry, null, curry]);
    expect(pictures()).toEqual(['soup', 'soup', 'soup', 'soup']);
    await edit(keep);
    // The first new name renames the whole dish; the old one is not new.
    const thai = { id: 'c', name: 'Thai curry' };
    expect(
      parts(
        await edit([
          { index: 0, partOf: curry },
          { index: 1, partOf: thai },
          { index: 2, partOf: { id: 'c', name: 'Other' } },
          { index: 3 },
        ]),
      ),
    ).toEqual([thai, thai, thai, null]);
    expect(pictures()).toEqual(['soup', 'soup', 'soup']);
    // One part out, then another: the last one is an ordinary row.
    expect(parts(await edit(set(1, { partOf: null })))).toEqual([
      thai,
      null,
      thai,
      null,
    ]);
    expect(parts(await edit(set(0, { partOf: null })))).toEqual([
      null,
      null,
      null,
      null,
    ]);

    for (const [name, args] of [
      [
        'edit_meal',
        { id: meal.clientId, rev, dishes: set(3, { partOf: curry }) },
      ],
      ['log_meal', { key: 'meal-0002', dishes: [{ kcal: 40, partOf: curry }] }],
    ] as const) {
      const r = await t.res(name, args);
      expect(r.isError).toBe(true);
      expect(r.content[0].text).toContain('.partOf');
    }
    expect(t.meal(meal.clientId)!.edit_rev).toBe(rev);
  });

  it("groups the user's own meal but still removes no dish from it", async () => {
    const t = await editor();
    const row = (name: string) => ({
      name,
      grams: 100,
      kcal: 100,
      proteinG: 1,
      fatG: 1,
      carbsG: 1,
      source: 'manual',
    });
    const res = await t.call('POST', '/api/meals', {
      clientId: randomUUID(),
      eatenAt: '2026-01-05T09:00:00.000Z',
      tzOffsetMin: 0,
      localDate: '2026-01-05',
      mealType: 'lunch',
      items: [row('Rice'), row('Sauce')],
    });
    const { clientId, editRev } = (await res.json()) as {
      clientId: string;
      editRev: number;
    };
    const partOf = { id: 'c', name: 'Curry' };
    const { after } = await t.tool('edit_meal', {
      id: clientId,
      rev: editRev,
      dishes: [
        { index: 0, partOf },
        { index: 1, partOf },
      ],
    });
    expect(after.dishes).toMatchObject([{ partOf }, { partOf }]);
    const removing = await t.res('edit_meal', {
      id: clientId,
      rev: after.rev,
      dishes: [{ index: 0 }],
    });
    expect(JSON.parse(removing.content[0].text).error).toBe('not_own_entry');
    const apart = await t.tool('edit_meal', {
      id: clientId,
      rev: after.rev,
      dishes: [{ index: 0, partOf: null }, { index: 1 }],
    });
    expect(apart.after.dishes).toMatchObject([
      { partOf: null },
      { partOf: null },
    ]);
  });

  it('edits a drink and a recipe by rev', async () => {
    const t = await editor();
    const { entry } = await t.tool('log_drink', {
      key: 'drink-0001',
      drinkKey: 'milk',
      volume: 200,
    });
    const edited = await t.tool('edit_drink', {
      id: entry.id,
      rev: entry.rev,
      volume: 400,
    });
    expect(edited).toMatchObject({
      before: entry,
      after: { id: entry.id, volume: 400 },
    });
    expect(entry.proteinG).toBeGreaterThan(0);
    for (const key of ['proteinG', 'fatG', 'carbsG'])
      expect(edited.after[key]).toBeCloseTo(entry[key] * 2, 0);
    const stale = await t.tool('edit_drink', {
      id: entry.id,
      rev: entry.rev,
      volume: 100,
    });
    expect(stale.conflict).toMatchObject({ volume: 400 });
    // Its own edit keeps it the assistant's.
    expect(
      (await t.tool('delete_entry', { kind: 'drink', id: entry.id })).deleted,
    ).toBe(true);

    const saved = await t.tool('save_recipe', {
      key: 'recipe-001',
      name: 'Salad',
      ingredients: [{ name: 'Tomato', grams: 200, kcal: 40 }],
      steps: ['Cut'],
    });
    const recipe = await t.tool('find_recipes', { id: saved.recipe.id });
    const changed = await t.tool('save_recipe', {
      id: recipe.id,
      rev: recipe.rev,
      name: 'Big salad',
      ingredients: [{ name: 'Tomato', grams: 400, kcal: 80 }],
    });
    expect(changed.before).toEqual(recipe);
    expect(changed.after).toMatchObject({
      name: 'Big salad',
      steps: ['Cut'],
      ingredients: [{ name: 'Tomato', grams: 400, kcal: 80 }],
    });
    const late = await t.tool('save_recipe', {
      id: recipe.id,
      rev: recipe.rev,
      name: 'Old',
      ingredients: [{ name: 'Tomato', grams: 1, kcal: 1 }],
    });
    expect(late.conflict).toMatchObject({ name: 'Big salad' });
    const list = (await t.rpc('tools/list')).result.tools as {
      name: string;
      annotations: { destructiveHint: boolean };
    }[];
    expect(JSON.stringify(list).length).toBeLessThanOrEqual(20_000);
    expect(
      list.find((x) => x.name === 'save_recipe')!.annotations.destructiveHint,
    ).toBe(true);
  });
});
