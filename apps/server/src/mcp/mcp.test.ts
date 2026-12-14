import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  dayFacts,
  dayMicros,
  mlToFlOz,
  streakState,
  waterOfDay,
  type MealInput,
  type RecipeInput,
} from '@oct/shared';
import { z } from 'zod';
import { readSettings } from '../account/routes.js';
import { readDrinkEntries } from '../drinks/routes.js';
import { foodIndex } from '../foods/search.js';
import { readMeals } from '../meals/read.js';
import { serverToday } from '../profile/routes.js';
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
          source: 'manual',
          micros: { fiberG: 10.04, calciumMg: 50 },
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
      { id: Number(suppId), name: 'Calcium', taken: 1, timesPerDay: 2 },
    ]);
    expect(on.micros.fiberG).toEqual({ total: 10, reference: 25 });
    // Food plus the supplement mark (ADR-0060).
    expect(on.micros.calciumMg.total).toBe(550);
    expect(on.micros.vitDMcg.total).toBeNull(); // AC-1.3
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
    ).toEqual([{ fiberG: 10, calciumMg: 50 }, null]);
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
