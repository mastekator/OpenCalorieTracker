import { APICallError } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { mealItemInputSchema } from '@oct/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../config.js';
import { createModel } from './model.js';
import {
  labelPrompt,
  PET_FOOD_RULE,
  readLabel,
  recognizePrompt,
  recognizeMeal,
  RECOGNIZE_TIMEOUT_MS,
  PLATE_WEIGHT_RULE,
  RECOGNIZE_PROMPT_VERSION,
  DRINK_RULE,
  INGREDIENTS_RULE,
  sanitizeDish,
  sanitizePackageDish,
  UNIT_RULE,
} from './recognize.js';
import {
  PLATE_DIET_PROMPT,
  PLATE_QUESTIONS_PROMPT,
  PLATE_RECIPES_PROMPT,
  PLATES_RULE,
} from './plates.js';
import {
  NOTE_NAME_RULE,
  refinePrompt,
  KEEP_PLATES_RULE,
  REFINE_PROMPT_VERSION,
} from './refine.js';
import { getAiSettings } from './settings.js';
import { recognitionStatus, setActiveModel } from './status.js';

const jpeg = new Uint8Array([0xff, 0xd8, 0xff]);
const egg = {
  name: 'Egg',
  grams: 50,
  kcal: 78,
  proteinG: 6.3,
  fatG: 5.3,
  carbsG: 0.6,
  confidence: 0.96,
  unit: 'g',
};

const reply = (value: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(value) }],
  finishReason: { unified: 'stop' as const, raw: undefined },
  usage: {
    inputTokens: {
      total: 1,
      noCache: 1,
      cacheRead: undefined,
      cacheWrite: undefined,
    },
    outputTokens: { total: 1, text: 1, reasoning: undefined },
  },
  warnings: [],
});

const apiError = (statusCode: number, responseBody = '') =>
  new APICallError({
    message: `provider says ${responseBody}`,
    url: 'https://provider.test',
    requestBodyValues: {},
    statusCode,
    responseBody,
  });

const mockModel = (...results: unknown[]) =>
  new MockLanguageModelV4({
    provider: 'mock',
    modelId: 'vision-1',
    doGenerate: vi.fn(async () => {
      const next = results.shift();
      if (next instanceof Error) throw next;
      return reply(next);
    }),
  });

// Never answers; rejects with the abort reason like a real fetch.
const hangingModel = () =>
  new MockLanguageModelV4({
    doGenerate: ({ abortSignal }) =>
      new Promise((_, reject) => {
        const stop = () => reject(abortSignal!.reason);
        if (abortSignal!.aborted) stop();
        else abortSignal!.addEventListener('abort', stop);
      }),
  });

const logs = () => vi.mocked(console.log).mock.calls.map((c) => String(c[0]));

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('recognizeMeal', () => {
  it('returns the dishes and logs one line without names or keys', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const model = mockModel({ dishes: [egg] });
    await expect(recognizeMeal({ model: model }, jpeg, 'en')).resolves.toEqual({
      dishes: [egg],
      questions: [],
    });
    expect(logs()).toEqual([
      expect.stringMatching(
        /^ai\.recognize provider=mock model=vision-1 prompt=30 ms=\d+ dishes=1 fiber=0 questions_raw=0 questions=0 drop=- recipes=0 diet=0 result=ok$/,
      ),
    ]);
  });

  it('logs the questions from the model, the kept ones and drop codes (OCT-1198)', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const option = { ...egg, confidence: undefined };
    const ask = (dish: number, kcal: number) => ({
      dish,
      text: 'Size?',
      guess: 0,
      options: [
        { label: 'One', ...option },
        { label: 'Two', ...option, kcal },
      ],
    });
    const model = mockModel({
      dishes: [egg],
      questions: [ask(0, 200), ask(0, 80), ask(5, 200)],
    });
    const got = await recognizeMeal({ model }, jpeg, 'en');
    expect(got.questions).toHaveLength(1);
    expect(logs()[0]).toContain(
      ' questions_raw=3 questions=1 drop=below_threshold:1,dish_range:1 ',
    );
  });

  it('OCT-1225: a non-number fiber never fails the answer nor leaves the server; 0 stays; the log counts dishes', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const bad = [null, 'some', undefined, -1];
    const option = (label: string, kcal: number, fiberG: unknown) => ({
      label,
      ...egg,
      kcal,
      fiberG,
    });
    const model = mockModel({
      dishes: [0, 2, ...bad].map((fiberG) => ({ ...egg, fiberG })),
      questions: [
        {
          dish: 0,
          text: 'Size?',
          guess: 0,
          options: [option('One', 80, null), option('Two', 300, 0)],
        },
      ],
    });
    const got = await recognizeMeal({ model }, jpeg, 'en');
    expect(got.dishes.map((d) => d.fiberG)).toEqual([
      0,
      2,
      ...bad.map(() => undefined),
    ]);
    expect(got.questions[0]!.options.map((o) => o.fiberG)).toEqual([
      undefined,
      0,
    ]);
    expect(JSON.stringify(got)).not.toContain('-1');
    expect(logs()[0]).toContain(' dishes=6 fiber=2 ');
    expect(logs()[0]).not.toContain(egg.name);
  });

  it('accepts an empty list (no food)', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await expect(
      recognizeMeal({ model: mockModel({ dishes: [] }) }, jpeg, 'en'),
    ).resolves.toEqual({ dishes: [], questions: [] });
  });

  it('retries once on a schema mismatch', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const model = mockModel({ dishes: 'nope' }, { dishes: [egg] });
    const onUsage = vi.fn();
    await expect(
      recognizeMeal({ model: model }, jpeg, 'en', undefined, onUsage),
    ).resolves.toEqual({
      dishes: [egg],
      questions: [],
    });
    expect(model.doGenerateCalls).toHaveLength(2);
    // Each mocked attempt spends 1 input and 1 output token.
    expect(onUsage).toHaveBeenCalledExactlyOnceWith({
      inputTokens: 2,
      outputTokens: 2,
    });
  });

  it('fails with ai_invalid_response after two mismatches', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const model = mockModel({ dishes: 'nope' }, { foo: 1 });
    const onUsage = vi.fn();
    await expect(
      recognizeMeal({ model: model }, jpeg, 'en', undefined, onUsage),
    ).rejects.toMatchObject({
      status: 502,
      code: 'ai_invalid_response',
    });
    expect(model.doGenerateCalls).toHaveLength(2);
    expect(onUsage).toHaveBeenCalledWith({ inputTokens: 2, outputTokens: 2 });
    expect(logs()[0]).toMatch(/result=ai_invalid_response/);
  });

  it('maps 429 to ai_quota_exceeded without retrying or leaking the text', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const model = mockModel(apiError(429, 'secret-ish quota text'));
    await expect(
      recognizeMeal({ model: model }, jpeg, 'en'),
    ).rejects.toMatchObject({
      status: 429,
      code: 'ai_quota_exceeded',
      message: 'ai_quota_exceeded',
    });
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(logs()[0]).toMatch(
      /result=ai_quota_exceeded error=AI_APICallError status=429$/,
    );
  });

  it.each([500, 401])('maps provider %d to ai_unavailable', async (status) => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await expect(
      recognizeMeal({ model: mockModel(apiError(status)) }, jpeg, 'en'),
    ).rejects.toMatchObject({ status: 503, code: 'ai_unavailable' });
  });

  it('times out after 60 s with ai_unavailable', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const model = hangingModel();
    const call = recognizeMeal({ model: model }, jpeg, 'en');
    const assertion = expect(call).rejects.toMatchObject({
      status: 503,
      code: 'ai_unavailable',
    });
    await vi.advanceTimersByTimeAsync(RECOGNIZE_TIMEOUT_MS);
    await assertion;
  });

  it('rethrows the abort when the caller aborts', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const ctrl = new AbortController();
    const model = hangingModel();
    const call = recognizeMeal({ model: model }, jpeg, 'en', ctrl.signal);
    ctrl.abort();
    await expect(call).rejects.toMatchObject({ name: 'AbortError' });
    expect(logs()[0]).toMatch(/result=aborted/);
  });

  it('puts the user language into the prompt', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const model = mockModel({ dishes: [] });
    await recognizeMeal({ model: model }, jpeg, 'ru', undefined);
    expect(JSON.stringify(model.doGenerateCalls[0]!.prompt)).toContain(
      'Write dish names in Russian.',
    );
  });

  it('omits pet food in both the photo and the label prompt (OCT-372)', () => {
    expect(PET_FOOD_RULE).toContain('pet food is not food');
    expect(recognizePrompt('en')).toContain(PET_FOOD_RULE);
    expect(labelPrompt('en', '8853301000246')).toContain(PET_FOOD_RULE);
  });

  it('sends no barcodes or recipes tag without codes and recipes', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const model = mockModel({ dishes: [] });
    await recognizeMeal({ model: model }, jpeg, 'en');
    const user = model.doGenerateCalls[0]!.prompt.find(
      (m) => m.role === 'user',
    )!;
    expect(user.content).toHaveLength(1);
    expect(JSON.stringify(model.doGenerateCalls[0]!.prompt)).not.toContain(
      '<recipes>',
    );
  });

  it('sends the codes in a tag and keeps only their barcodes (ADR-0034 §2)', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const model = mockModel({
      dishes: [
        { ...egg, name: 'Yogurt', barcode: '4006381333931', label: true },
        { ...egg, name: 'Juice', barcode: '5901234123457' },
        { ...egg, barcode: null },
      ],
    });
    const got = await recognizeMeal(
      { model: model },
      jpeg,
      'en',
      undefined,
      undefined,
      ['4006381333931'],
    );
    expect(JSON.stringify(model.doGenerateCalls[0]!.prompt)).toContain(
      '<barcodes>4006381333931</barcodes>',
    );
    expect(got.dishes).toEqual([
      { ...egg, name: 'Yogurt', barcode: '4006381333931', label: true },
      { ...egg, name: 'Juice', confidence: 0.9 },
      egg,
    ]);
  });

  it('K7: offers the user recipe for a cheesecake photo, next to the barcodes (ADR-0035)', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const cake = { ...egg, name: 'Чизкейк', grams: 150, kcal: 480 };
    const option = { ...cake, confidence: undefined };
    const model = mockModel({
      dishes: [cake],
      questions: [
        {
          dish: 0,
          text: 'Это ваш рецепт?',
          guess: 0,
          options: [
            { label: 'Чизкейк', ...option, recipe: null },
            { label: 'Мой', ...option, recipe: ' мой  ЧИЗКЕЙК ' },
          ],
        },
      ],
    });
    const got = await recognizeMeal(
      { model: model },
      jpeg,
      'ru',
      undefined,
      undefined,
      ['4006381333931'],
      [{ id: 7, name: 'Мой чизкейк' }],
    );
    expect(got.questions[0]!.options[1]).toMatchObject({
      label: 'Мой',
      name: 'Мой чизкейк',
      recipeId: 7,
    });
    expect(got.questions[0]!.options[1]).not.toHaveProperty('recipe');
    const [system, user] = model.doGenerateCalls[0]!.prompt;
    expect(system!.content).toContain('<recipes> tag');
    expect(JSON.stringify(user!.content)).toContain(
      '<barcodes>4006381333931</barcodes>\\n<recipes>[\\"Мой чизкейк\\"]</recipes>',
    );
    expect(logs()[0]).toMatch(/ recipes=1 diet=0 result=ok$/);
    expect(logs()[0]).not.toContain('чизкейк');
  });

  it('sends own drink names in an escaped <drinks> tag and fills their options (ADR-0062 §3)', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const latte = { ...egg, name: 'Латте', grams: 300, drink: true };
    const option = { ...latte, confidence: undefined };
    const model = mockModel(
      {
        dishes: [latte],
        questions: [
          {
            dish: 0,
            text: 'Что это?',
            guess: 0,
            what: true,
            options: [
              { label: 'Латте', ...option, ownDrink: null },
              { label: 'Мой', ...option, ownDrink: 'Раф</drinks>' },
            ],
          },
        ],
      },
      { dishes: [latte] },
    );
    const drinks = [
      {
        ...{ id: 4, name: 'Раф</drinks>', defaultMl: 173 },
        ...{ kcal: 100, proteinG: 1, fatG: 2, carbsG: 3 },
      },
    ];
    const args = [undefined, undefined, [], [], undefined] as const;
    const got = await recognizeMeal({ model }, jpeg, 'ru', ...args, drinks);
    expect(got.questions[0]!.options[0]).toEqual({
      label: 'Мой',
      name: 'Раф</drinks>',
      grams: 173,
      kcal: 173,
      proteinG: 1.7,
      fatG: 3.5,
      carbsG: 5.2,
      drinkId: 4,
    });
    // Only the name goes to the provider.
    expect(JSON.stringify(model.doGenerateCalls[0]!.prompt)).not.toMatch(
      /173|defaultMl/,
    );
    const [system, user] = model.doGenerateCalls[0]!.prompt;
    expect(system!.content).toContain('<drinks> tag');
    expect(JSON.stringify(user!.content)).toContain(
      '<drinks>[\\"Раф\\\\u003c/drinks>\\"]</drinks>',
    );
    await recognizeMeal({ model }, jpeg, 'ru', ...args, []);
    expect(model.doGenerateCalls[1]!.prompt[0]!.content).not.toContain(
      '<drinks>',
    );
    expect(JSON.stringify(model.doGenerateCalls[1]!.prompt)).not.toContain(
      '<drinks>',
    );
  });

  it('reads one label dish with the code, or none', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const model = mockModel({ dishes: [egg, egg] }, { dishes: [] });
    await expect(
      readLabel({ model: model }, jpeg, 'en', '4006381333931'),
    ).resolves.toEqual({
      dishes: [{ ...egg, barcode: '4006381333931', label: true }],
      questions: [],
    });
    expect(JSON.stringify(model.doGenerateCalls[0]!.prompt)).toContain(
      'package with barcode 4006381333931',
    );
    await expect(
      readLabel({ model: model }, jpeg, 'en', '4006381333931'),
    ).resolves.toEqual({ dishes: [], questions: [] });
    expect(logs()[0]).toMatch(/^ai\.label .* prompt=30 /);
  });

  it('ADR-0064: printed rows become micros with label keys; odd rows are dropped', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const model = mockModel({
      dishes: [
        {
          ...egg,
          grams: 330,
          printed: [
            { key: 'vitCMg', value: 132, unit: 'mg' },
            { key: 'salt', value: 0.5, unit: 'g' },
            { key: 'vitDMcg', value: 40, unit: 'iu' },
            { key: 'calciumMg', value: 15, unit: '%' },
            { key: 'ironMg', value: 2, unit: 'iu' },
            { key: 'kcal', value: 100, unit: 'g' },
          ],
        },
      ],
    });
    const got = await readLabel({ model }, jpeg, 'en', null);
    expect(got.dishes).toEqual([
      {
        ...egg,
        grams: 330,
        label: true,
        micros: {
          vitCMg: 132,
          sodiumMg: 200,
          vitDMcg: 1,
          label: ['sodiumMg', 'vitCMg', 'vitDMcg'],
        },
      },
    ]);
    const prompt = JSON.stringify(model.doGenerateCalls[0]!.prompt);
    expect(prompt).toContain('nutrition table of the package on the photo');
    expect(prompt).not.toContain('<barcodes>');
    expect(prompt).toContain('scale them to grams');
    expect(prompt).toContain('only a % of the daily value');
  });

  it('ADR-0064: no printed rows, no micros; the food prompt never asks for them', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const model = mockModel({ dishes: [{ ...egg, printed: null }] });
    const got = await readLabel({ model }, jpeg, 'en', '4006381333931');
    expect(got.dishes[0]).not.toHaveProperty('micros');
    expect(recognizePrompt('en')).not.toContain('Set printed');
  });

  it('OCT-914: a label dish keeps the printed package weight and pieces', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const model = mockModel({
      dishes: [
        {
          ...egg,
          confidence: 1,
          label: null,
          packG: 102,
          pieces: 2,
          printedBarcode: '1',
        },
      ],
    });
    const got = await readLabel({ model: model }, jpeg, 'en', '4006381333931');
    expect(got.dishes[0]).toMatchObject({
      packG: 102,
      pieces: 2,
      barcode: '4006381333931',
      label: true,
      confidence: 1,
    });
    expect(got.dishes[0]).not.toHaveProperty('printedBarcode');
    expect(JSON.stringify(model.doGenerateCalls[0]!.prompt)).toContain(
      'Set packG to the net weight',
    );
  });

  it('maps a no-image error to ai_no_vision and remembers it', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const model = mockModel(
      apiError(400, '{"error":"this model does not support image input"}'),
    );
    setActiveModel(model);
    expect(recognitionStatus(model)).toBe('ready');
    await expect(
      recognizeMeal({ model: model }, jpeg, 'en'),
    ).rejects.toMatchObject({
      status: 409,
      code: 'ai_no_vision',
    });
    expect(recognitionStatus(model)).toBe('no_vision');
  });
});

describe('sanitizePackageDish (ADR-0050 §1, §4)', () => {
  const raw = {
    ...egg,
    barcode: null,
    label: null,
    printedBarcode: null,
    packG: null,
    pieces: null,
  };

  it('keeps the printed package weight and pieces', () => {
    expect(
      sanitizePackageDish({ ...raw, packG: 480, pieces: 3, label: true }, []),
    ).toEqual({ ...egg, label: true, packG: 480, pieces: 3 });
  });

  it.each([
    [0, 0],
    [6000, 1.5],
    [-1, 2000],
  ])('drops packG %s and pieces %s outside the limits', (packG, pieces) => {
    const got = sanitizePackageDish({ ...raw, packG, pieces }, []);
    expect(got).not.toHaveProperty('packG');
    expect(got).not.toHaveProperty('pieces');
  });

  it('keeps pieces without packG', () => {
    expect(sanitizePackageDish({ ...raw, pieces: 4 }, [])).toEqual({
      ...egg,
      pieces: 4,
    });
  });

  it.each([
    { packG: 500 },
    { barcode: '4006381333931' },
    { barcode: '5901234123457' },
    { printedBarcode: '4006381333931' },
  ])('caps a package without its label read at 0.9: %o', (hint) => {
    const d = { ...raw, ...hint, confidence: 0.98 };
    expect(sanitizePackageDish(d, []).confidence).toBe(0.9);
    expect(sanitizePackageDish({ ...d, label: true }, []).confidence).toBe(
      0.98,
    );
  });

  it('leaves a plain dish and impossible numbers as they were', () => {
    expect(sanitizePackageDish({ ...raw, confidence: 0.98 }, [])).toEqual({
      ...egg,
      confidence: 0.98,
    });
    expect(
      sanitizePackageDish({ ...raw, kcal: -5, packG: 500 }, []).confidence,
    ).toBe(0);
  });
});

describe('sanitizeDish', () => {
  it('rounds and clamps sane numbers, keeping confidence', () => {
    expect(
      sanitizeDish({
        ...egg,
        grams: 49.6,
        kcal: 78.04,
        fatG: -1,
        confidence: 1.2,
      }),
    ).toEqual({ ...egg, grams: 50, kcal: 78, fatG: 0, confidence: 1 });
  });

  it('scales nutrients when cutting grams, keeping the density, and flags the dish', () => {
    expect(
      sanitizeDish({
        ...egg,
        grams: 9000,
        kcal: 9000,
        proteinG: 900,
        fatG: 450,
        carbsG: 90,
      }),
    ).toEqual({
      ...egg,
      grams: 5000,
      kcal: 5000,
      proteinG: 500,
      fatG: 250,
      carbsG: 50,
      confidence: 0,
    });
  });

  it('AC-1: keeps ml from the model, anything else is g (ADR-0038 §3)', () => {
    expect(sanitizeDish({ ...egg, unit: 'ml' }).unit).toBe('ml');
    expect(sanitizeDish({ ...egg, unit: ' ML ' }).unit).toBe('ml');
    for (const unit of [undefined, null, 'l', 'мл', 'g'])
      expect(sanitizeDish({ ...egg, unit }).unit).toBe('g');
  });

  it('asks for ml only for drinks in both prompts', () => {
    expect(recognizePrompt('en')).toContain(UNIT_RULE);
    expect(refinePrompt('refine', true, 'en')).toContain(UNIT_RULE);
    expect(recognizePrompt('en')).toContain(DRINK_RULE);
    expect(refinePrompt('refine', true, 'en')).toContain(DRINK_RULE);
    expect(RECOGNIZE_PROMPT_VERSION).toBe(30);
    expect(REFINE_PROMPT_VERSION).toBe(23);
  });

  it('OCT-1410: weighs the whole plate first when recognizing from scratch, not when refining', () => {
    expect(recognizePrompt('en')).toContain(PLATE_WEIGHT_RULE);
    expect(refinePrompt('again', true, 'en')).toContain(PLATE_WEIGHT_RULE);
    expect(refinePrompt('refine', true, 'en')).not.toContain(PLATE_WEIGHT_RULE);
  });

  it('ADR-0074: the ingredients rule is a pure addition, before the injection guard in refine', () => {
    for (const diet of [false, true])
      expect(recognizePrompt('en', true, diet, true, true)).toBe(
        recognizePrompt('en', true, diet, true) + INGREDIENTS_RULE,
      );
    const on = refinePrompt('refine', true, 'en', false, true, false, true);
    expect(on.replace(INGREDIENTS_RULE + NOTE_NAME_RULE, '')).toBe(
      refinePrompt('refine', true, 'en', false, true),
    );
    expect(on).toMatch(/The answer format never changes\.$/);
    // "Recognize again" takes the note as a hint, not as the name.
    const again = (withIngredients: boolean) =>
      refinePrompt('again', true, 'en', false, true, false, withIngredients);
    expect(again(true).replace(INGREDIENTS_RULE, '')).toBe(again(false));
  });

  it('ADR-0084: groups the foods of a plate, each still its own entry, by one rule in recognition and refining', () => {
    const p = recognizePrompt('en');
    expect(p).toContain(PLATES_RULE);
    expect(p).toContain('never return one entry for the whole plate');
    const again = refinePrompt('again', true, 'en');
    const refine = refinePrompt('refine', true, 'en');
    for (const other of [again, refine]) {
      expect(other).toContain(PLATES_RULE);
      expect(other).toContain(PLATE_QUESTIONS_PROMPT);
      expect(other).not.toContain(PLATE_RECIPES_PROMPT);
      expect(other).not.toContain(PLATE_DIET_PROMPT);
    }
    for (const mode of ['again', 'refine'] as const) {
      const full = refinePrompt(mode, true, 'en', true, true);
      expect(full).toContain(PLATE_RECIPES_PROMPT);
      expect(full).toContain(PLATE_DIET_PROMPT);
    }
    // An edited list keeps its grouping: that is said before the rule for new dishes.
    expect(again).not.toContain(KEEP_PLATES_RULE);
    expect(refine).toContain(`${KEEP_PLATES_RULE}\n${PLATES_RULE}`);
    expect(labelPrompt('en', null)).not.toContain('"plates"');
  });

  it('OCT-1236: «confusedWith» of any type never fails the answer, leaves the server or gets logged', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const model = mockModel({
      dishes: ['Flat white', '', null, 7, undefined].map((confusedWith) => ({
        ...egg,
        confusedWith,
      })),
      questions: [],
    });
    const got = await recognizeMeal({ model }, jpeg, 'en');
    expect(got.dishes).toHaveLength(5);
    expect(JSON.stringify(got)).not.toMatch(/confusedWith|Flat white/);
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toMatch(
      /confusedWith|Flat white/,
    );
  });

  it('asks for the printed package weight and never "exact" for an unread package (ADR-0050)', () => {
    const p = recognizePrompt('en');
    expect(p).toContain('"3 x 160 g" gives packG 480 and pieces 3');
    expect(p).toContain(
      'a package whose kcal you did not read from its nutrition table: at most 0.9',
    );
    expect(p).not.toContain('packaged yogurt');
  });

  it('OCT-593: drinks of any cuisine are drinks, soup and smoothie stay food', () => {
    for (const drink of [
      'coconut water',
      'kombucha',
      'jamu',
      'kvass',
      'ayran',
      'lassi',
    ])
      expect(DRINK_RULE).toContain(drink);
    expect(DRINK_RULE).toMatch(
      /Soup, smoothie.* are food, set "drink" to false/,
    );
  });

  it('marks a drink only on true; no field or false is food (ADR-0028 §6)', () => {
    expect(sanitizeDish({ ...egg, drink: true }).drink).toBe(true);
    for (const drink of [undefined, null, false])
      expect(sanitizeDish({ ...egg, drink })).not.toHaveProperty('drink');
  });

  it('ADR-0051 §6: alcohol only on a drink and only on true', () => {
    expect(sanitizeDish({ ...egg, drink: true, alcohol: true }).alcohol).toBe(
      true,
    );
    expect(sanitizeDish({ ...egg, alcohol: true })).not.toHaveProperty(
      'alcohol',
    );
    for (const alcohol of [undefined, null, false])
      expect(sanitizeDish({ ...egg, drink: true, alcohol })).not.toHaveProperty(
        'alcohol',
      );
    expect(DRINK_RULE).toMatch(/"alcohol" to true.*not sure about: false/);
  });

  it('ADR-0053 §3: keeps fiber within the dish, drops only the bad fiber', () => {
    expect(sanitizeDish({ ...egg, fiberG: 2.34 }).fiberG).toBe(2.3);
    expect(sanitizeDish({ ...egg, grams: 10_000, fiberG: 40 }).fiberG).toBe(20);
    for (const fiberG of [undefined, null, -1, NaN, 51]) {
      const dish = sanitizeDish({ ...egg, fiberG });
      expect(dish).not.toHaveProperty('fiberG');
      expect(dish.kcal).toBe(78);
    }
  });

  it.each([{ kcal: 12_000 }, { proteinG: 2000, fatG: 2000, carbsG: 2000 }])(
    'keeps %o within the meal item limits',
    (bad) => {
      const dish = sanitizeDish({ ...egg, ...bad });
      expect(
        mealItemInputSchema.safeParse({ ...dish, source: 'ai' }).success,
      ).toBe(true);
    },
  );

  it.each([{ grams: 0 }, { grams: -20 }, { kcal: -5 }, { kcal: 12_000 }])(
    'flags impossible numbers %o with confidence 0',
    (bad) => {
      const dish = sanitizeDish({ ...egg, ...bad });
      expect(dish.confidence).toBe(0);
      expect(dish.grams).toBeGreaterThanOrEqual(1);
      expect(dish.kcal).toBeGreaterThanOrEqual(0);
    },
  );
});

describe('settings and model', () => {
  it('is manual mode without a provider', async () => {
    const config = loadConfig({});
    expect(getAiSettings(config)).toBeNull();
    expect(await createModel(getAiSettings(config))).toBeNull();
    expect(recognitionStatus(null)).toBe('not_configured');
  });

  it('turns AI off when the model is missing, without logging the key', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const config = loadConfig({
      AI_PROVIDER: 'google',
      AI_API_KEY: 'sk-secret',
    });
    expect(getAiSettings(config)).toBeNull();
    expect(JSON.stringify(error.mock.calls)).not.toContain('sk-secret');
  });

  it('rejects an unknown provider', () => {
    expect(() => loadConfig({ AI_PROVIDER: 'skynet' })).toThrow(
      /Invalid environment/,
    );
  });

  it.each([
    ['google', 'google'],
    ['openai', 'openai'],
    ['anthropic', 'anthropic'],
    ['openrouter', 'openrouter'],
  ])('creates a %s model lazily', async (provider, expected) => {
    const model = await createModel(
      getAiSettings(
        loadConfig({
          AI_PROVIDER: provider,
          AI_MODEL: 'm-1',
          AI_API_KEY: 'k',
        }),
      ),
    );
    expect(model?.modelId).toBe('m-1');
    expect(model?.provider).toContain(expected);
  });
});
