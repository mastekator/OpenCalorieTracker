import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import type { MealInput, RecipeInput } from '@oct/shared';
import { z } from 'zod';
import { readSettings } from '../account/routes.js';
import { aiSetup } from '../test/ai.js';
import { visibleTools, type Tool } from './read.js';
import { MAX_BATCH, MCP_INSTRUCTIONS } from './server.js';

let cleanup: (() => Promise<void>) | undefined;
const setup = async ({ enabled = true } = {}) => {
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
    await call('POST', '/api/tokens', { name: 'MCP', scope: 'read' })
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
         VALUES (?, 'Stew', 120, 8, 6, 9, 300, 900, 1, 1)`,
      )
      .run(userId);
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
      weighings: [{ date: '2026-03-01', weight: 80.3 }],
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

    const none = (await tool(t, 'search_foods', { query: 'zzqxqzz' }))
      .structuredContent;
    expect(none.foods).toEqual([]);
    expect(none.hint).toEqual(expect.any(String));
  });
});
