import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import {
  ingredientsModelSchema,
  interviewTurnSchema,
  labelModelSchema,
  lighterModelSchema,
  mealIdeasModelSchema,
  recipeCheckModelSchema,
  packageModelDietIngredientsSchema,
  packageModelIngredientsSchema,
  packageModelSchema,
  recipeMicrosModelSchema,
  recipeParseModelSchema,
  dayMicrosModelSchema,
  packageModelDietSchema,
  refineModelDietIngredientsSchema,
  refineModelDietSchema,
  refineModelIngredientsSchema,
  refineModelSchema,
} from '@oct/shared';
import { generateText, Output } from 'ai';
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { nullableFields } from './anthropic.js';
import { failureNote, providerText } from './common.js';
import { createModel } from './model.js';
import { labelModelSchema as supplementLabelSchema } from './supplementLabel.js';

/** The `responseJsonSchema` Gemini gets for a schema, and the error our call raises on a 400. */
async function geminiRequest(schema: z.ZodType) {
  let body: { generationConfig: { responseJsonSchema: unknown } } | undefined;
  const model = createGoogleGenerativeAI({
    apiKey: 'AIzaTestKeyTestKeyTestKey',
    fetch: async (_url, init) => {
      body = JSON.parse(String(init?.body));
      return new Response(
        JSON.stringify({
          error: {
            code: 400,
            message: 'schema too complex ?key=AIzaTestKeyTestKeyTestKey',
          },
        }),
        { status: 400, headers: { 'content-type': 'application/json' } },
      );
    },
  })('gemini-test');
  const err = await generateText({
    model,
    prompt: 'x',
    output: Output.object({ schema }),
    maxRetries: 0,
  }).catch((e: unknown) => e);
  return { jsonSchema: body!.generationConfig.responseJsonSchema, err };
}

interface Stats {
  optional: number;
  depth: number;
  bounds: string[];
}

const BOUNDS = ['maxItems', 'minItems', 'maxLength', 'minLength'];

/** Optional object properties, nesting depth and length bounds of a JSON schema. */
function stats(s: unknown, depth = 0): Stats {
  const out: Stats = { optional: 0, depth, bounds: [] };
  if (!s || typeof s !== 'object') return out;
  const node = s as Record<string, unknown>;
  out.bounds.push(...BOUNDS.filter((k) => k in node));
  const props = (node.properties ?? {}) as Record<string, unknown>;
  const required = new Set((node.required ?? []) as string[]);
  out.optional += Object.keys(props).filter((k) => !required.has(k)).length;
  const children = [
    ...Object.values(props),
    node.items,
    ...((node.anyOf ?? []) as unknown[]),
  ];
  for (const c of children) {
    const sub = stats(c, depth + 1);
    out.optional += sub.optional;
    out.bounds.push(...sub.bounds);
    out.depth = Math.max(out.depth, sub.depth);
  }
  return out;
}

// Gemini answers 400 to a response schema with too many optional and nullable fields (OCT-437)
// and to length bounds, which it unrolls into too many states (OCT-525). No live key needed to catch either.
const schemas = {
  recognize: packageModelSchema,
  label: labelModelSchema,
  refine: refineModelSchema,
  'recognize with ingredients': packageModelIngredientsSchema,
  'recognize with diet and ingredients': packageModelDietIngredientsSchema,
  'refine with ingredients': refineModelIngredientsSchema,
  'refine with diet and ingredients': refineModelDietIngredientsSchema,
  parse: recipeParseModelSchema,
  'day micros': dayMicrosModelSchema,
  lighter: lighterModelSchema,
  'recipe check': recipeCheckModelSchema,
  interview: interviewTurnSchema,
  ingredients: ingredientsModelSchema,
};

const claudeSchemas = {
  ...schemas,
  'recognize with diet': packageModelDietSchema,
  'refine with diet': refineModelDietSchema,
  'recipe micros': recipeMicrosModelSchema,
  'meal ideas': mealIdeasModelSchema,
  'supplement label': supplementLabelSchema,
};

/** The request body Claude gets for a schema: through our model, or the bare SDK one. */
async function claudeRequest(modelId: string, schema: z.ZodType, bare = false) {
  let body: Record<string, unknown> = {};
  const fetch: typeof globalThis.fetch = async (_url, init) => {
    body = JSON.parse(String(init?.body));
    return new Response('{}', { status: 400 });
  };
  const apiKey = 'test-key';
  const model = bare
    ? createAnthropic({ apiKey, fetch })(modelId)
    : (await createModel(
        { provider: 'anthropic', model: modelId, apiKey },
        fetch,
      ))!;
  await generateText({
    model,
    prompt: 'x',
    output: Output.object({ schema }),
    maxRetries: 0,
  }).catch(() => {});
  return body as { output_config: { format: { schema: unknown } } };
}

// Sonnet 5.6 rejects a forced tool call, a temperature and turned-off thinking (OCT-1411).
describe.each(['claude-sonnet-5-6', 'claude-haiku-5-5'])(
  'requests to %s',
  (modelId) => {
    it.each(Object.entries(claudeSchemas))(
      '%s: native structured output, default sampling',
      async (_, schema) => {
        const body = await claudeRequest(modelId, schema);
        expect(body).toMatchObject({
          model: modelId,
          max_tokens: 128_000,
          output_config: { format: { type: 'json_schema' } },
        });
        for (const key of ['tools', 'tool_choice', 'temperature', 'thinking'])
          expect(body).not.toHaveProperty(key);
      },
    );
  },
);

// Haiku 5.5 answers 400 to more than 16 nullable fields (OCT-1411).
describe('nullable fields in requests to Claude', () => {
  const OVER = ['ingredients', 'label', 'recognize with diet and ingredients'];

  it.each(Object.entries(claudeSchemas))(
    '%s: at most 16, and only printedBarcode may become optional',
    async (name, schema) => {
      const [sent, bare] = await Promise.all(
        [false, true].map((b) => claudeRequest('claude-haiku-5-5', schema, b)),
      );
      const sentSchema = sent!.output_config.format.schema;
      const bareSchema = bare!.output_config.format.schema;
      expect(nullableFields(sentSchema)).toBeLessThanOrEqual(16);
      if (!OVER.includes(name)) {
        expect(sent).toEqual(bare);
        return;
      }
      expect(nullableFields(bareSchema)).toBe(17);
      type Row = {
        properties: Record<string, unknown>;
        required: string[];
      };
      const expected = structuredClone(bareSchema) as {
        properties: Record<string, { items?: Row }>;
      };
      const row = Object.values(expected.properties).find(
        (p) => p.items?.properties?.printedBarcode,
      )!.items!;
      row.properties.printedBarcode = { type: 'string' };
      row.required = row.required.filter((k) => k !== 'printedBarcode');
      expect(sentSchema).toEqual(expected);
    },
  );

  it('reads a left-out printedBarcode as null', () => {
    const dish = {
      name: 'Tea',
      grams: 200,
      kcal: 2,
      proteinG: 0,
      fatG: 0,
      carbsG: 0,
      confidence: 1,
    };
    for (const schema of [labelModelSchema, packageModelDietIngredientsSchema])
      expect(
        schema.parse({ dishes: [dish] }).dishes[0]!.printedBarcode,
      ).toBeNull();
    expect(
      ingredientsModelSchema.parse({ items: [{ name: 'Rice' }] }).items[0]!
        .printedBarcode,
    ).toBeNull();
  });

  it('the wrapped model keeps its provider and model id', async () => {
    const model = await createModel({
      provider: 'anthropic',
      model: 'claude-haiku-5-5',
      apiKey: 'k',
    });
    expect([model!.provider, model!.modelId]).toEqual([
      'anthropic.messages',
      'claude-haiku-5-5',
    ]);
  });
});

describe('model response schemas (OCT-437)', () => {
  it.each(Object.entries(schemas))(
    '%s: no optional fields or length bounds, shallow and small',
    async (name, schema) => {
      const { jsonSchema } = await geminiRequest(schema);
      const { optional, depth, bounds } = stats(jsonSchema);
      expect(optional).toBe(0);
      expect(bounds).toEqual([]);
      expect(depth).toBeLessThanOrEqual(8);
      expect(JSON.stringify(jsonSchema).length).toBeLessThan(4000);
      // Any change to what the model is asked for shows up in the PR.
      expect(jsonSchema).toMatchSnapshot(name);
    },
  );

  it('parses a left-out field as null and an odd unit as null', () => {
    const dish = {
      name: 'Tea',
      grams: 200,
      kcal: 2,
      proteinG: 0,
      fatG: 0,
      carbsG: 0,
      confidence: 1,
    };
    const parsed = packageModelSchema.parse({
      dishes: [
        { ...dish, unit: ' ML ' },
        { ...dish, unit: 'cup' },
      ],
    });
    expect(parsed.questions).toEqual([]);
    expect(parsed.dishes.map((d) => [d.unit, d.barcode, d.label])).toEqual([
      ['ml', null, null],
      [null, null, null],
    ]);
  });

  it('OCT-1225: fiber is a plain number everywhere but on a label dish', async () => {
    type Node = { properties: Record<string, Node>; items: Node };
    const fiber = async (schema: z.ZodType) => {
      const { dishes, questions } = (
        (await geminiRequest(schema)).jsonSchema as Node
      ).properties;
      return [
        dishes!.items.properties.fiberG,
        questions!.items.properties.options!.items.properties.fiberG,
      ];
    };
    const number = { type: 'number' };
    for (const schema of [
      packageModelSchema,
      packageModelDietSchema,
      refineModelSchema,
      refineModelDietSchema,
    ])
      expect(await fiber(schema)).toEqual([number, number]);
    const [label] = await fiber(labelModelSchema);
    expect(JSON.stringify(label)).toContain('null');
  });

  it('OCT-1236: «confusedWith» is a required string in recognize and refine, absent on a label', async () => {
    type Node = {
      properties: Record<string, Node>;
      items: Node;
      required: string[];
    };
    const dish = async (schema: z.ZodType) =>
      ((await geminiRequest(schema)).jsonSchema as Node).properties.dishes!
        .items;
    for (const schema of [
      packageModelSchema,
      packageModelDietSchema,
      refineModelSchema,
      refineModelDietSchema,
    ]) {
      const { properties, required } = await dish(schema);
      expect(properties.confusedWith).toEqual({ type: 'string' });
      expect(required).toContain('confusedWith');
    }
    expect((await dish(labelModelSchema)).properties).not.toHaveProperty(
      'confusedWith',
    );
  });

  it('ADR-0084: plates come before the dishes, in recognition and refining, and garbage never fails the answer', () => {
    for (const schema of [
      packageModelSchema,
      packageModelDietSchema,
      packageModelIngredientsSchema,
      packageModelDietIngredientsSchema,
      refineModelSchema,
      refineModelDietSchema,
      refineModelIngredientsSchema,
      refineModelDietIngredientsSchema,
    ])
      expect(Object.keys(schema.shape)).toEqual([
        'plates',
        'dishes',
        'questions',
      ]);
    expect(Object.keys(labelModelSchema.shape)).toEqual([
      'dishes',
      'questions',
    ]);

    const dish = {
      name: 'Tea',
      grams: 200,
      kcal: 2,
      proteinG: 0,
      fatG: 0,
      carbsG: 0,
      confidence: 1,
    };
    const got = packageModelSchema.parse({
      plates: [null, 'x', { name: 7 }, { name: 'Set' }],
      dishes: [dish, { ...dish, plate: '1' }, { ...dish, plate: 0.5 }],
      questions: [{ dish: 0, text: 'x', guess: 0, options: [], plate: null }],
    });
    expect(got.plates.map((p) => p.name)).toEqual(['', '', '', 'Set']);
    expect(got.dishes.map((d) => d.plate)).toEqual([-1, -1, -1]);
    expect(got.questions[0]!.plate).toBe(-1);
    for (const plates of [undefined, null, 'none', {}])
      expect(packageModelSchema.parse({ plates, dishes: [] }).plates).toEqual(
        [],
      );
  });

  it('ADR-0084 §6: a weight of the whole dish only in refining, no number reads as 0', () => {
    const plates = [{ name: 'Set', grams: '470' }, { grams: 470 }, {}];
    expect(
      refineModelSchema
        .parse({ plates, dishes: [] })
        .plates.map((p) => p.grams),
    ).toEqual([0, 470, 0]);
    expect(
      packageModelSchema.parse({ plates, dishes: [] }).plates[1],
    ).not.toHaveProperty('grams');
  });

  it('ADR-0074: bad ingredient rows are dropped and never fail the answer', () => {
    const dish = {
      name: 'Pilaf',
      grams: 200,
      kcal: 300,
      proteinG: 0,
      fatG: 0,
      carbsG: 0,
      confidence: 1,
    };
    const row = { name: 'Rice', food: 'rice, boiled', grams: 100, kcal: 130 };
    const water = { name: 'Water', food: 'water, raw', grams: 50, kcal: 0 };
    const read = (ingredients: unknown) =>
      packageModelIngredientsSchema.parse({
        dishes: [{ ...dish, ingredients }],
      }).dishes[0]!.ingredients;
    expect(
      read([
        row,
        water,
        { ...row, food: 7 },
        { ...row, grams: 0 },
        { ...row, grams: -1 },
        { ...row, grams: '100' },
        { ...row, kcal: -1 },
        { ...row, kcal: null },
        { ...row, name: ' ' },
        'rice',
        null,
      ]),
    ).toEqual([row, water, { ...row, food: null }]);
    expect(read(Array(12).fill(row))).toHaveLength(10);
    for (const v of [undefined, null, 'rice', {}]) expect(read(v)).toEqual([]);
  });

  it('still checks the bounds after parsing', () => {
    const dish = {
      name: 'Tea',
      grams: 200,
      kcal: 2,
      proteinG: 0,
      fatG: 0,
      carbsG: 0,
      confidence: 1,
    };
    const ok = (v: unknown) => packageModelSchema.safeParse(v).success;
    expect(ok({ dishes: Array(20).fill(dish) })).toBe(true);
    expect(ok({ dishes: Array(21).fill(dish) })).toBe(false);
    expect(ok({ dishes: [{ ...dish, name: '' }] })).toBe(false);
    expect(ok({ dishes: [{ ...dish, name: 'x'.repeat(81) }] })).toBe(false);
  });

  it('logs the provider text of a 400 without the key', async () => {
    const { err } = await geminiRequest(refineModelSchema);
    const note = failureNote(err);
    expect(note).toContain('status=400');
    expect(note).toContain('schema too complex');
    expect(note).not.toContain('AIza');
  });

  it('cuts the provider text to one short line', () => {
    expect(providerText(`a\n\n${'b'.repeat(400)}`)).toHaveLength(300);
    expect(providerText('Bearer abc.def x')).toBe('*** x');
  });
});
