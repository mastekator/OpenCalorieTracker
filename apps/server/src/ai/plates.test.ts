import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PackageRecognition } from '@oct/shared';
import { aiSetup, mockModel } from '../test/ai.js';
import { recognizeMeal } from './recognize.js';
import { newQuestionStats, type RecipeName } from './questions.js';

const jpeg = new Uint8Array([0xff, 0xd8, 0xff]);
const row = (name: string, plate = 0, over: object = {}) => ({
  name,
  grams: 100,
  kcal: 150,
  proteinG: 5,
  fatG: 5,
  carbsG: 20,
  confidence: 0.8,
  unit: 'g',
  plate,
  ...over,
});
const option = (name: string, over: object = {}) => ({
  label: name,
  name,
  grams: 400,
  kcal: 700,
  proteinG: 30,
  fatG: 20,
  carbsG: 80,
  ...over,
});
const ask = (over: object = {}) => ({
  dish: 0,
  plate: 0,
  text: 'What is it?',
  guess: 0,
  what: true,
  options: [option('Nasi campur'), option('Nasi kuning')],
  ...over,
});
/** A question about a row that always matters. */
const howMuch = (dish: number, kcal = 400) => ({
  dish,
  text: 'How much?',
  guess: 0,
  what: false,
  options: [option('A little', { kcal: 150 }), option('A lot', { kcal })],
});
const campur = { name: 'Nasi campur', confusedWith: 'Nasi kuning' };

async function recognize(answer: object, recipes: RecipeName[] = []) {
  const model = mockModel(answer);
  const stats = newQuestionStats();
  const got = await recognizeMeal(
    { model },
    jpeg,
    'en',
    undefined,
    undefined,
    [],
    recipes,
    undefined,
    [],
    stats,
  );
  // Bad grouping is never a reason for a second call (AC-I.5).
  expect(model.doGenerateCalls).toHaveLength(1);
  return { ...got, stats };
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('dishes with parts in recognition (ADR-0084 §3)', () => {
  it('puts the rows of a plate into a dish, two equal plates into two', async () => {
    const { dishes } = await recognize({
      plates: [campur, campur],
      dishes: [
        row('Rice'),
        row('Rice', 1),
        row('Egg'),
        row('Egg', 1),
        row('Apple', -1),
      ],
    });
    const of = dishes.map((d) => d.partOf);
    expect(of[0]).toEqual({ id: expect.any(String), name: 'Nasi campur' });
    expect(of[2]).toEqual(of[0]);
    expect(of[3]).toEqual(of[1]);
    expect(of[1]!.id).not.toBe(of[0]!.id);
    expect(of[4]).toBeUndefined();
    expect(JSON.stringify(dishes)).not.toMatch(/"plate"|confusedWith/);
  });

  it.each([
    ['an index out of the list', [campur], { plate: 5 }],
    ['a negative index', [campur], { plate: -3 }],
    ['a drink', [campur], { drink: true, unit: 'ml' }],
    ['a barcode', [campur], { barcode: '4006381333931' }],
    ['a printed code', [campur], { printedBarcode: '4006381333931' }],
    ['a label', [campur], { label: true }],
    ['a package weight', [campur], { packG: 100 }],
  ])('%s leaves the row on its own', async (_, plates, over) => {
    const { dishes } = await recognize({
      plates,
      dishes: [row('Rice'), row('Egg'), row('Odd', 0, over)],
    });
    expect(dishes.map((d) => !!d.partOf)).toEqual([true, true, false]);
  });

  it.each([
    ['no plates', undefined],
    ['garbage', 'plate'],
    ['a blank name', [{ name: '  ', confusedWith: '' }]],
  ])('%s: every row on its own', async (_, plates) => {
    const { dishes, wholeQuestions } = await recognize({
      plates,
      dishes: [row('Rice'), row('Egg')],
      questions: [ask()],
    });
    expect(dishes.map((d) => d.partOf ?? null)).toEqual([null, null]);
    expect(wholeQuestions).toBeUndefined();
  });

  it('cuts a long name, so the meal can be saved', async () => {
    const { dishes } = await recognize({
      plates: [{ name: 'a'.repeat(200), confusedWith: '' }],
      dishes: [row('Rice'), row('Egg')],
    });
    expect(dishes[0]!.partOf!.name).toBe('a'.repeat(80));
  });
});

describe('«What is it?» about a dish with parts (ADR-0084 §4)', () => {
  const dishes = [row('Rice'), row('Chicken'), row('Egg'), row('Tea', -1)];

  it('goes apart from the row questions, without numbers, first within the limit of 3', async () => {
    const got = await recognize({
      plates: [campur],
      dishes,
      questions: [howMuch(0), howMuch(1, 500), howMuch(2, 600), ask()],
    });
    expect(got.wholeQuestions).toEqual([
      {
        partOfId: got.dishes[0]!.partOf!.id,
        guess: 0,
        options: [
          { label: 'Nasi campur', name: 'Nasi campur' },
          { label: 'Nasi kuning', name: 'Nasi kuning' },
        ],
      },
    ]);
    expect(got.questions.map((q) => q.dish)).toEqual([2, 1]);
    expect(got.stats).toEqual({ raw: 4, drop: { over_max: 1 } });
  });

  it('a recipe option gets its id, an unknown one goes', async () => {
    const options = [
      option('Nasi campur'),
      option('x', { recipe: 'my campur' }),
      option('y', { recipe: 'Invented' }),
    ];
    const got = await recognize(
      { plates: [campur], dishes, questions: [ask({ options })] },
      [{ id: 7, name: 'My campur' }],
    );
    expect(got.wholeQuestions![0]!.options).toEqual([
      { label: 'Nasi campur', name: 'Nasi campur' },
      { label: 'x', name: 'My campur', recipeId: 7 },
    ]);
  });

  it('a cooked dish is chosen by the weight of the whole plate (ADR-0096 §6)', async () => {
    const pot = (id: number, leftG: number, hoursAgo: number) => ({
      leftG,
      dish: {
        ...{ id, recipeId: null, name: 'Campur', servingG: null },
        ...{ poolG: leftG, discardedAt: null },
        per100: { kcal: 100, proteinG: 5, fatG: 5, carbsG: 5 },
        cookedAt: new Date(Date.now() - hoursAgo * 3_600_000).toISOString(),
      },
    });
    const options = [option('Campur'), option('x', { recipe: 'campur' })];
    const got = await recognize(
      { plates: [campur], dishes, questions: [ask({ options })] },
      // The parts weigh 300 g: the older one has enough for a part only.
      [{ name: 'Campur', pots: [pot(1, 250, 2), pot(2, 300, 1)] }],
    );
    expect(got.wholeQuestions![0]!.options).toEqual([
      { label: 'Campur', name: 'Campur' },
      { label: 'x', name: 'Campur', readyDishId: 2 },
    ]);
  });

  it.each([
    ['plate_range', ask({ plate: 4 }), dishes],
    ['plate_not_what', ask({ what: false }), dishes],
    [
      'what_same_names',
      ask({ options: [option('Nasi campur'), option('nasi campur')] }),
      dishes,
    ],
    // The numbers of the whole plate must not reach the row that is left.
    [
      'plate_split',
      ask(),
      [row('Rice'), row('Tea', 0, { drink: true, unit: 'ml' })],
    ],
  ])('drops it as %s, never as a row question', async (code, q, rows) => {
    const got = await recognize({
      plates: [campur],
      dishes: rows,
      questions: [q],
    });
    expect(got.wholeQuestions).toBeUndefined();
    expect(got.questions).toEqual([]);
    expect(got.stats).toEqual({ raw: 1, drop: { [code]: 1 } });
  });

  const latte = row('Latte', 0, { drink: true, unit: 'ml' });
  const aboutLatte = (name: string) =>
    ask({ options: [option(name), option('Flat white', { kcal: 90 })] });

  it.each([
    ['on one plate', [latte, row('Sugar cubes')]],
    ['with only the sugar on it', [{ ...latte, plate: -1 }, row('Sugar')]],
  ])('a drink with sugar keeps its question: %s', async (_, rows) => {
    const got = await recognize({
      plates: [{ name: 'Latte', confusedWith: 'Flat white' }],
      dishes: rows,
      questions: [aboutLatte('latte')],
    });
    expect(got.wholeQuestions).toBeUndefined();
    expect(got.questions).toMatchObject([
      { dish: 0, what: true, options: [{ name: 'latte' }, {}] },
    ]);
    expect(got.stats).toEqual({ raw: 1, drop: {} });
  });

  it('a guess naming the drink with its food is dropped', async () => {
    const got = await recognize({
      plates: [{ name: 'Latte with a croissant', confusedWith: '' }],
      dishes: [latte, row('Croissant')],
      questions: [aboutLatte('Latte with a croissant')],
    });
    expect(got.questions).toEqual([]);
    expect(got.wholeQuestions).toBeUndefined();
    expect(got.stats).toEqual({ raw: 1, drop: { plate_split: 1 } });
  });

  it('a plate with a single row is that row: its question stays an ordinary one', async () => {
    const got = await recognize({
      plates: [campur],
      dishes: [row('Tea', -1), row('Nasi campur', 0)],
      questions: [ask({ dish: 0 })],
    });
    expect(got.dishes[1]!.partOf ?? null).toBeNull();
    expect(got.wholeQuestions).toBeUndefined();
    expect(got.questions).toMatchObject([
      { dish: 1, what: true, options: [{ kcal: 700 }, { kcal: 700 }] },
    ]);
  });
});

describe('POST /api/photos/:id/recognize with a plate', () => {
  it('keeps the dish and its question through the edible share and vitamins; a repeat has the same ids', async () => {
    const model = mockModel({
      plates: [campur],
      dishes: [
        row('Rice', 0, { food: 'white rice, boiled' }),
        // No known share: the server asks how much is edible.
        row('Fish', 0, { grossG: 200 }),
        row('Egg', 0),
      ],
      questions: [howMuch(0), howMuch(2), ask()],
    });
    const t = await aiSetup(model);
    try {
      t.db.prepare('UPDATE users SET micros_enabled = 1').run();
      const id = await t.upload();
      const read = async () => {
        const res = await t.recognize(id);
        expect(res.status).toBe(200);
        return (await res.json()) as PackageRecognition;
      };
      const got = await read();
      const partOf = { id: expect.any(String), name: 'Nasi campur' };
      expect(got.dishes.map((d) => d.partOf)).toEqual([partOf, partOf, partOf]);
      expect(got.dishes[1]!.edible).toBeDefined();
      expect(got.wholeQuestions).toHaveLength(1);
      expect(got.wholeQuestions![0]!.partOfId).toBe(got.dishes[0]!.partOf!.id);
      expect(got.questions).toHaveLength(2);
      expect(got.questions![0]!.dish).toBe(1);
      expect(await read()).toEqual(got);
      expect(model.doGenerateCalls).toHaveLength(1);
    } finally {
      await t.cleanup();
    }
  });
});
