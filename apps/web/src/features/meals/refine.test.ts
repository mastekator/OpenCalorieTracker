import { describe, expect, it } from 'vitest';
import {
  copyItem,
  drinkEntryInputSchema,
  type MealItem,
  type DishItemInput,
  type RecognizedDish,
} from '@oct/shared';
import type { ReadyLeft } from '../../data/DataContext';
import { OTHER_PILAF, PILAF, PILAF_READY } from '../kitchen/fixtures';
import { CHEESECAKE, ICED, MAGIC, QUESTION_CASES } from './questions.fixtures';
import {
  aiPackAmount,
  aiPackProduct,
  answer,
  applyAgain,
  applyRefine,
  dishWeight,
  drinkOf,
  fixedOf,
  itemOf,
  leaveReady,
  nudgePct,
  quickRow,
  relink,
  requestDishes,
  setEdible,
  shownQuestion,
  toRequest,
  toRow,
  toRows,
  unlink,
  weighDish,
  type DishWeight,
  type KnownRecipe,
  type Row,
} from './refine';

const dish = (name: string, grams: number, kcal: number) => ({
  name,
  grams,
  kcal,
  proteinG: 10,
  fatG: 5,
  carbsG: 20,
});
// Every row here is a dish, not a quick one.
const dishOf = (row: Row) => itemOf(row) as DishItemInput;
const ai = (name: string, grams: number, kcal: number, ref?: string | null) =>
  ({ ...dish(name, grams, kcal), confidence: 0.8, ref }) as RecognizedDish;

const porridge = () =>
  toRow({ ...dish('Porridge', 250, 300), confidence: 0.9 });
const bread = () => toRow(dish('Bread', 40, 100), 'manual');
const usual = () => toRow(dish('Soup', 300, 150), 'history');

describe('fixedOf', () => {
  it('a manual and a «last time» dish are fixed whole, an AI one by its edits', () => {
    const edited: Row = { ...porridge(), fixed: ['grams'] };
    expect(fixedOf(bread())).toEqual(['name', 'grams', 'nutrients']);
    expect(fixedOf(usual())).toEqual(['name', 'grams', 'nutrients']);
    expect(fixedOf(porridge())).toEqual([]);
    expect(fixedOf(edited)).toEqual(['grams']);
  });

  it('an edited AI dish loses its confidence', () => {
    expect(dishOf(porridge()).confidence).toBe(0.9);
    expect(
      dishOf({ ...porridge(), fixed: ['name'] }).confidence,
    ).toBeUndefined();
  });
});

it('itemOf passes the barcode of a manual dish (AC-4.5)', () => {
  const row = toRow(
    { ...dish('Yogurt', 140, 92), barcode: '96385074' },
    'manual',
  );
  expect(dishOf(row).barcode).toBe('96385074');
  expect('barcode' in dishOf(bread())).toBe(false);
});

it('itemOf sends foodId only on a food dish (ADR-0042 §5)', () => {
  const row = { ...toRow(dish('Apple', 182, 95), 'food'), foodId: 'usda:1' };
  expect(dishOf(row).foodId).toBe('usda:1');
  expect('foodId' in dishOf({ ...row, source: 'manual' })).toBe(false);
});

it('itemOf sends micros scaled to the shown grams (ADR-0053 §2)', () => {
  const row = toRow(
    { ...dish('Apple', 100, 52), micros: { fiberG: 2 } },
    'food',
  );
  expect(dishOf({ ...row, shown: 150 }).micros).toEqual({ fiberG: 3 });
  expect('micros' in dishOf(bread())).toBe(false);
});

it('toRows keeps the source and code of a glued package, itemOf sends them', () => {
  const [found, ai] = toRows([
    {
      ...dish('Yogurt', 140, 98),
      source: 'barcode',
      barcode: '4607012345678',
    },
    { ...dish('Bread', 50, 130), confidence: 0.8, barcode: null },
  ]).map(itemOf);
  expect(found).toMatchObject({
    source: 'barcode',
    barcode: '4607012345678',
  });
  expect(found).not.toHaveProperty('confidence');
  expect(ai).toMatchObject({ source: 'ai', confidence: 0.8 });
  expect(ai).not.toHaveProperty('barcode');
});

describe('toRequest', () => {
  it('numbers the dishes d1…dN with the shown weight, one decimal', () => {
    const row = {
      ...porridge(),
      grams: 100,
      shown: 100,
      fixed: ['grams' as const],
    };
    expect(toRequest([row, bread()])).toEqual([
      {
        id: 'd1',
        name: 'Porridge',
        grams: 100,
        kcal: 120,
        proteinG: 4,
        fatG: 2,
        carbsG: 8,
        fixed: ['grams'],
      },
      {
        id: 'd2',
        ...dish('Bread', 40, 100),
        fixed: ['name', 'grams', 'nutrients'],
      },
    ]);
  });
});

describe('requestDishes', () => {
  const edited = (): Row => ({ ...porridge(), shown: 100, fixed: ['grams'] });
  const answered = (): Row => ({
    ...toRow(dish('Chicken', 80, 150)),
    fixed: ['name', 'grams', 'nutrients'],
  });

  it('«Recognize again» sends no AI dish, edited or answered; manual and «last time» go whole (OCT-289)', () => {
    const rows = [edited(), bread(), answered(), porridge(), usual()];
    expect(requestDishes('again', rows)).toEqual([
      {
        id: 'd1',
        ...dish('Bread', 40, 100),
        fixed: ['name', 'grams', 'nutrients'],
      },
      {
        id: 'd2',
        ...dish('Soup', 300, 150),
        fixed: ['name', 'grams', 'nutrients'],
      },
    ]);
  });

  it('«Recognize again» with only AI dishes sends an empty list', () => {
    expect(requestDishes('again', [edited(), answered(), porridge()])).toEqual(
      [],
    );
  });

  it('«Refine» sends every dish', () => {
    const rows = [edited(), bread(), porridge()];
    expect(requestDishes('refine', rows)).toEqual(toRequest(rows));
  });
});

describe('applyRefine', () => {
  it('keeps an untouched dish, marks a changed one and a new one, lists the dropped', () => {
    const rows = [porridge(), bread(), usual()];
    const res = applyRefine(rows, [
      ai('Porridge', 250, 300, 'd1'),
      ai('Bread', 60, 150, 'd2'),
      ai('Jam', 20, 50, null),
    ]);
    expect(res.rows[0]).toBe(rows[0]);
    expect(res.marks[rows[0]!.id]).toBeUndefined();
    const [, changed, added] = res.rows;
    expect(changed!.source).toBe('ai');
    // The AI changed the weight and numbers; the name the user typed stays theirs.
    expect(changed!.fixed).toEqual(['name']);
    expect(res.marks[changed!.id]).toEqual({
      kind: 'changed',
      name: 'Bread',
      grams: 40,
      kcal: 100,
    });
    expect(res.marks[added!.id]).toEqual({ kind: 'new' });
    expect(added!.fixed).toEqual([]);
    expect(res.removed).toEqual(['Soup']);
    expect(res.kcalDelta).toBe(150 + 50 - 100 - 150);
  });

  it('an unknown or repeated ref makes a new dish', () => {
    const rows = [porridge()];
    const res = applyRefine(rows, [
      ai('Porridge', 250, 300, 'd1'),
      ai('Porridge', 250, 300, 'd1'),
      ai('Tea', 200, 2, 'd7'),
    ]);
    expect(res.rows[0]).toBe(rows[0]);
    expect(res.rows.slice(1).map((r) => res.marks[r.id])).toEqual([
      { kind: 'new' },
      { kind: 'new' },
    ]);
    expect(res.removed).toEqual([]);
  });
});

describe('aiGrams (ADR-0032 §2)', () => {
  it('keeps the recognized weight through an edit; «Refine» and «Recognize again» bring a new one', () => {
    const [row] = toRows([dish('Rice', 180.04, 230)]);
    const edited: Row = { ...row!, grams: 200, shown: 200, fixed: ['grams'] };
    expect(itemOf(edited)).toMatchObject({ grams: 200, aiGrams: 180 });
    expect(dishOf({ ...edited, source: 'manual' }).aiGrams).toBeUndefined();
    expect(
      toRows([{ ...dish('Yogurt', 125, 80), source: 'barcode' }]).map(
        dishOf,
      )[0]!.aiGrams,
    ).toBeUndefined();
    const refined = applyRefine([edited], [ai('Rice', 150, 190, 'd1')]);
    expect(dishOf(refined.rows[0]!).aiGrams).toBe(150);
    const again = applyAgain([edited], [ai('Rice', 160, 200)]);
    expect(dishOf(again.rows[0]!).aiGrams).toBe(160);
  });
});

describe('mayContain (ADR-0049 §4)', () => {
  const dairy = { items: ['dairy'], allergy: false };
  const gluten = { items: ['gluten'], allergy: true };
  it('travels with an AI dish only; «Refine» and «Recognize again» take it from the new answer', () => {
    const [row] = toRows([{ ...dish('Latte', 250, 120), mayContain: dairy }]);
    expect(dishOf(row!).mayContain).toEqual(dairy);
    expect(dishOf({ ...row!, source: 'manual' }).mayContain).toBeUndefined();
    expect(
      toRows([
        { ...dish('Yogurt', 125, 80), source: 'barcode', mayContain: dairy },
      ])[0]!.original.mayContain,
    ).toBeUndefined();
    // Changed dish: the new mark; unchanged one without a mark in the answer loses it.
    const changed = applyRefine(
      [row!],
      [{ ...ai('Latte', 300, 150, 'd1'), mayContain: gluten }],
    );
    expect(changed.rows[0]!.original.mayContain).toEqual(gluten);
    const same = applyRefine([row!], [ai('Latte', 250, 120, 'd1')]);
    expect(same.rows[0]!.original.mayContain).toBeUndefined();
    expect(dishOf(same.rows[0]!).mayContain).toBeUndefined();
    const again = applyAgain([row!], [ai('Latte', 250, 120)]);
    expect(again.rows[0]!.original.mayContain).toBeUndefined();
    const againMarked = applyAgain(
      [row!],
      [{ ...ai('Latte', 250, 120), mayContain: gluten }],
    );
    expect(dishOf(againMarked.rows[0]!).mayContain).toEqual(gluten);
  });
});

describe('fiber (ADR-0053 §3)', () => {
  it('the AI estimate becomes micros.fiberG and scales with the weight; none: no micros', () => {
    const [row, plain] = toRows([
      { ...dish('Lentil soup', 300, 240), fiberG: 9 },
      { ...dish('Bread', 40, 100), fiberG: null },
    ]);
    expect(dishOf(row!).micros).toEqual({ fiberG: 9, photo: {} });
    expect(dishOf({ ...row!, grams: 150, shown: 150 }).micros).toEqual({
      fiberG: 4.5,
      photo: {},
    });
    expect(dishOf(plain!)).not.toHaveProperty('micros');
    expect(row!.original).not.toHaveProperty('fiberG');
    const refined = applyRefine(
      [plain!],
      [{ ...ai('Rye bread', 40, 90, 'd1'), fiberG: 2.4 }],
    );
    expect(dishOf(refined.rows[0]!).micros).toEqual({ fiberG: 2.4, photo: {} });
  });

  describe('OCT-1225: is not lost on the way', () => {
    const option = (name: string, kcal: number, fiberG?: number) => ({
      label: name,
      ...dish(name, 300, kcal),
      ...(fiberG !== undefined && { fiberG }),
    });
    const asked = (options: ReturnType<typeof option>[]) =>
      toRows(
        [{ ...dish('Lentil soup', 300, 240), fiberG: 9 }],
        [{ dish: 0, text: 'Which?', guess: 0, options }],
      );
    const microsAfter = (rows: Row[], i: number) =>
      dishOf(answer(rows, rows[0]!.id, i).rows[0]!).micros;

    it('an option brings its own fiber, a known 0 too; an older answer without it has none', () => {
      const rows = asked([
        option('Lentil soup', 240, 9),
        option('Broth', 60, 0),
        option('Pea soup', 300),
      ]);
      expect(microsAfter(rows, 0)).toEqual({ fiberG: 9, photo: {} });
      expect(microsAfter(rows, 1)).toEqual({ fiberG: 0, photo: {} });
      expect(microsAfter(rows, 2)).toBeUndefined();
      // A weight set by hand stays and the fiber follows it.
      expect(microsAfter([{ ...rows[0]!, grams: 150, shown: 150 }], 0)).toEqual(
        { fiberG: 4.5, photo: {} },
      );
    });

    it('«How much is edible?» keeps the fiber of the picked share', () => {
      const share = (pct: number, grams: number, fiberG: number) => ({
        ...option('Mango', grams),
        grams,
        fiberG,
        edible: { grossG: 400, pct, source: 'ai' as const, key: 'mango' },
      });
      expect(
        microsAfter(asked([share(75, 300, 6), share(50, 200, 4)]), 1),
      ).toEqual({ fiberG: 4, photo: {} });
    });

    const same = (row: Row, extra: Partial<RecognizedDish>) => {
      const { name, grams, kcal } = dishOf(row);
      const { proteinG, fatG, carbsG } = dishOf(row);
      return applyRefine(
        [row],
        [{ ...ai(name, grams, kcal, 'd1'), proteinG, fatG, carbsG, ...extra }],
      );
    };

    it('«Refine» gives an unchanged AI dish the fiber it lacked, for the shown weight', () => {
      const gluten = {
        gluten: 'yes',
      } as unknown as Row['original']['mayContain'];
      const res = same(porridge(), { fiberG: 5, mayContain: gluten });
      expect(res.marks).toEqual({});
      expect(dishOf(res.rows[0]!).micros).toEqual({ fiberG: 5, photo: {} });
      expect(res.rows[0]!.original.mayContain).toEqual(gluten);

      const halved = { ...porridge(), grams: 125, shown: 125 };
      const [row] = same(halved, { fiberG: 2.5 }).rows;
      expect(dishOf(row!).micros).toEqual({ fiberG: 2.5, photo: {} });
      expect(row!.original.micros).toEqual({ fiberG: 5, photo: {} });
    });

    it('«Refine» leaves known fiber, other micros and dishes of other sources alone', () => {
      const withMicros = (row: Row, micros: Row['original']['micros']) => ({
        ...row,
        original: { ...row.original, micros },
      });
      const fiberAfter = (row: Row) =>
        dishOf(same(row, { fiberG: 5 }).rows[0]!).micros;
      expect(fiberAfter(withMicros(porridge(), { fiberG: 0 }))).toEqual({
        fiberG: 0,
      });
      expect(fiberAfter(withMicros(porridge(), { ironMg: 2 }))).toEqual({
        ironMg: 2,
        fiberG: 5,
        photo: {},
      });
      expect(fiberAfter(bread())).toBeUndefined();
      expect(dishOf(same(porridge(), {}).rows[0]!).micros).toBeUndefined();
    });
  });

  it('OCT-1113: printed micros win over the AI fiber estimate', () => {
    const micros = { vitCMg: 1000, fiberG: 3 };
    const [row] = toRows([
      { ...dish('Juice', 250, 110), source: 'label', micros, fiberG: 9 },
    ]);
    expect(dishOf(row!).micros).toEqual(micros);
  });
});

describe('applyAgain', () => {
  it('replaces every AI dish, edited ones too, and keeps the user’s dishes', () => {
    const edited: Row = {
      ...porridge(),
      grams: 100,
      shown: 100,
      fixed: ['grams'],
    };
    const salad = toRow(dish('Salad', 150, 80));
    const rows = [edited, bread(), salad, usual()];
    const res = applyAgain(rows, [
      ai('porridge ', 250, 300),
      ai('Tea', 200, 2),
    ]);
    expect(res.rows.map((r) => r.original.name)).toEqual([
      'Bread',
      'Soup',
      'porridge ',
      'Tea',
    ]);
    expect(res.rows.slice(0, 2)).toEqual([rows[1], rows[3]]);
    const [, , again, tea] = res.rows;
    expect(again!.fixed).toEqual([]);
    expect(res.marks[again!.id]).toEqual({
      kind: 'changed',
      name: 'Porridge',
      grams: 100,
      kcal: 120,
    });
    expect(res.marks[tea!.id]).toEqual({ kind: 'new' });
    expect(res.removed).toEqual(['Salad']);
    expect(res.kcalDelta).toBe(300 + 2 - 120 - 80);
  });

  it('the same dish with the same numbers has no mark', () => {
    const res = applyAgain([porridge()], [ai('Porridge', 250, 300)]);
    expect(res.marks).toEqual({});
    expect(res.removed).toEqual([]);
  });
});

describe('questions', () => {
  const { k1, k2, k4k5 } = QUESTION_CASES;

  it('go onto their dish by index; a bad index or guess is dropped', () => {
    const rows = toRows(k4k5.dishes, [
      ...k4k5.questions,
      { ...k4k5.questions[0]!, dish: 7 },
    ]);
    expect(rows.map((r) => r.question?.text)).toEqual([
      'How was it cooked?',
      undefined,
      'What’s in the coffee?',
    ]);
    expect(
      toRows(k1.dishes, [{ ...k1.questions[0]!, guess: 9 }])[0]!.question,
    ).toBeUndefined();
  });

  it('an answer takes the option locally: fixed whole, marked, the total shifts', () => {
    const rows = toRows(k1.dishes, k1.questions);
    const res = answer(rows, rows[0]!.id, 1);
    const row = res.rows[0]!;
    expect(row.original.name).toBe('Vegetable salad with yogurt');
    expect(row.question?.chosen).toBe(1);
    expect(res.marks[row.id]).toEqual({
      kind: 'changed',
      name: 'Vegetable salad with mayo',
      grams: 250,
      kcal: 260,
    });
    expect(res.kcalDelta).toBe(110 - 260);
    expect(res.rows[1]).toBe(rows[1]);
    // Saved as an AI dish the user corrected: no confidence (ADR-0020 §3).
    expect(itemOf(row)).toEqual({
      name: 'Vegetable salad with yogurt',
      grams: 250,
      kcal: 110,
      proteinG: 5,
      fatG: 4,
      carbsG: 11,
      source: 'ai',
    });
    expect(fixedOf(row)).toEqual(['name', 'grams', 'nutrients']);
  });

  it('the answer can be switched; a weight after it scales the chosen option (E-10.b)', () => {
    const rows = toRows(k2.dishes, k2.questions);
    const id = rows[0]!.id;
    const pumpkin = answer(rows, id, 1).rows;
    expect(pumpkin[0]!.shown).toBe(220);
    const carrot = answer(pumpkin, id, 2);
    expect(carrot.rows[0]!.original.name).toBe('Baked carrot');
    expect(carrot.kcalDelta).toBe(80 - 57);
    const heavier = { ...carrot.rows[0]!, grams: 400, shown: 400 };
    expect(itemOf(heavier).kcal).toBe(160);
  });

  it('a weight set by hand stays, the option follows it', () => {
    const [row] = toRows(k2.dishes, k2.questions);
    const set: Row = { ...row!, grams: 100, shown: 100, fixed: ['grams'] };
    const pumpkin = answer([set], set.id, 1).rows;
    expect(pumpkin[0]!.shown).toBe(100);
    expect(itemOf(pumpkin[0]!).kcal).toBeCloseTo(57 / 2.2);
    expect(answer(pumpkin, set.id, 2).rows[0]!.shown).toBe(100);
  });

  it("a guess with other grams than the dish's still takes the tapped option's weight", () => {
    const [q] = k2.questions;
    const off = {
      ...q!,
      options: q!.options.map((o, i) => (i ? o : { ...o, grams: 230 })),
    };
    const [row] = toRows(k2.dishes, [off]);
    expect(answer([row!], row!.id, 1).rows[0]!.shown).toBe(220);
  });

  it('another name drops the picture picked for the old one', () => {
    const [row] = toRows(k2.dishes, k2.questions);
    const picked: Row = {
      ...row!,
      original: { ...row!.original, illustration: 'cake' as never },
    };
    expect(
      answer([picked], picked.id, 1).rows[0]!.original.illustration,
    ).toBeUndefined();
  });

  it('a new answer brings its own questions, the old ones go', () => {
    const rows = toRows(k4k5.dishes, k4k5.questions);
    const again = applyAgain(rows, k1.dishes as never, k1.questions);
    expect(again.rows.map((r) => r.question?.text)).toEqual([
      'What’s the salad dressing?',
      undefined,
    ]);
    const kept = applyRefine(
      rows,
      k4k5.dishes.map((dish, i) => ({ ...dish, ref: `d${i + 1}` })),
    );
    expect(kept.rows.every((r) => !r.question)).toBe(true);
  });
});

describe('a recipe option (ADR-0035 §6)', () => {
  const { k7 } = QUESTION_CASES;
  const rows = () => toRows(k7.dishes, k7.questions);

  it('makes the dish a portion of the recipe at its weight, saved with the link', () => {
    const before = rows();
    const res = answer(before, before[0]!.id, 0, CHEESECAKE);
    const row = res.rows[0]!;
    // 150 g × 160 kcal/100 g, not the option's 400 kcal.
    expect(itemOf(row)).toEqual({
      name: 'My cheesecake',
      grams: 150,
      kcal: 240,
      proteinG: 13.95,
      fatG: 12,
      carbsG: 19.95,
      source: 'recipe',
      recipeId: 10,
    });
    expect(res.kcalDelta).toBe(240 - 480);
    expect(res.marks[row.id]).toMatchObject({
      kind: 'changed',
      name: 'My cheesecake',
      kcal: 480,
    });
    // A weight edit recalculates from the recipe.
    expect(itemOf({ ...row, grams: 300, shown: 300 }).kcal).toBe(480);
  });

  it('a recipe with ingredients: kcal per 100 g of its cooked weight', () => {
    const q = {
      ...k7.questions[0]!,
      options: [
        { ...k7.questions[0]!.options[0]!, recipeId: PILAF.id },
        k7.questions[0]!.options[1]!,
      ],
    };
    const [row] = toRows(k7.dishes, [q]);
    const res = answer([row!], row!.id, 0, PILAF);
    // 3 487 kcal over 2 100 g cooked.
    expect(itemOf(res.rows[0]!).kcal).toBeCloseTo((3487 / 2100) * 150);
    expect(res.rows[0]!.original.name).toBe('Homemade pilaf');
  });

  it('keeps a weight set by hand', () => {
    const [row] = rows();
    const set: Row = { ...row!, grams: 200, shown: 200, fixed: ['grams'] };
    expect(itemOf(answer([set], set.id, 0, CHEESECAKE).rows[0]!).kcal).toBe(
      320,
    );
  });

  it('switching back to the guess gives the AI dish without the link', () => {
    const before = rows();
    const id = before[0]!.id;
    const recipe = answer(before, id, 0, CHEESECAKE).rows;
    const back = answer(recipe, id, 1).rows[0]!;
    expect(back.source).toBe('ai');
    expect(back.recipeId).toBeUndefined();
    expect(itemOf(back)).toMatchObject({
      name: 'Cheesecake',
      grams: 150,
      kcal: 480,
    });
  });

  it('without its recipe the option does nothing', () => {
    const before = rows();
    expect(answer(before, before[0]!.id, 0).rows).toEqual(before);
  });
});

describe('shownQuestion', () => {
  const { k1, k7 } = QUESTION_CASES;
  const [row] = toRows(k7.dishes, k7.questions);

  it('names a recipe option by the local recipe, indices map back', () => {
    const renamed = { ...CHEESECAKE, name: 'Grandma’s cheesecake' };
    expect(shownQuestion(row!, [renamed])).toEqual({
      text: 'Is it your recipe?',
      options: [
        { label: 'Grandma’s cheesecake', recipe: renamed },
        { label: 'Regular cheesecake' },
      ],
      at: [0, 1],
      guess: 1,
      chosen: undefined,
    });
  });

  it('a deleted recipe hides its option, and a question left with one (E-2.b)', () => {
    expect(shownQuestion(row!, [])).toBeNull();
    const three = {
      ...k7.questions[0]!,
      guess: 2,
      options: [...k7.questions[0]!.options, k1.questions[0]!.options[0]!],
    };
    const [r] = toRows(k7.dishes, [three]);
    expect(shownQuestion(r!, [])).toMatchObject({ at: [1, 2], guess: 1 });
  });

  it('drops the recipe «Your recipe» already offers (AC-2.6)', () => {
    expect(
      shownQuestion({ ...row!, recipe: CHEESECAKE }, [CHEESECAKE]),
    ).toBeNull();
  });

  it('keeps the tapped option even after its recipe is gone', () => {
    const answered = answer([row!], row!.id, 0, CHEESECAKE).rows[0]!;
    expect(shownQuestion(answered, [])).toMatchObject({
      options: [{ label: 'My cheesecake' }, { label: 'Regular cheesecake' }],
      chosen: 0,
    });
  });

  it('a plain question is shown as is', () => {
    const [plain] = toRows(k1.dishes, k1.questions);
    expect(shownQuestion(plain!, [])?.at).toEqual([0, 1, 2, 3]);
  });
});

describe('options from other people and from cooked (ADR-0096 §7)', () => {
  const { shared } = QUESTION_CASES;
  const [row] = toRows(shared.dishes, shared.questions);
  const id = row!.id;
  const pot: ReadyLeft = {
    dish: {
      ...PILAF_READY,
      id: 7,
      recipeId: 99,
      per100: { kcal: 200, proteinG: 10, fatG: 10, carbsG: 10 },
    },
    leftG: 900,
  };
  const recipes = [PILAF, OTHER_PILAF];

  it('are looked up in the recipes of both and in cooked; the guess of that name says so', () => {
    const q = shownQuestion(row!, recipes, [pot])!;
    expect(q.at).toEqual([0, 1, 2, 3]);
    expect(q.options.map((o) => [o.recipe?.author, o.pot, o.drink])).toEqual([
      [undefined, undefined, undefined],
      ['Anna', undefined, undefined],
      [undefined, pot, undefined],
      [undefined, undefined, 'photo'],
    ]);
  });

  it('one the user has no access to is hidden, and a question left with one', () => {
    expect(shownQuestion(row!, [PILAF], [])).toMatchObject({
      at: [0, 3],
      guess: 1,
    });
    expect(shownQuestion(row!, [], [{ ...pot, leftG: 0 }])).toBeNull();
    // A tapped one stays, under its whole name.
    const taken = answer([row!], id, 2, undefined, undefined, pot.dish)
      .rows[0]!;
    expect(shownQuestion(taken, [], [])).toMatchObject({
      options: [{ label: 'Homemade pilaf' }, { drink: 'photo' }],
      chosen: 0,
    });
  });

  it('another person’s recipe is a portion without the link', () => {
    const next = answer([row!], id, 1, OTHER_PILAF).rows[0]!;
    const item = itemOf(next);
    expect(item).toMatchObject({ source: 'recipe', grams: 300 });
    expect(item.kcal).toBeCloseTo((3487 / 2100) * 300);
    expect(item).not.toHaveProperty('recipeId');
    expect(item).not.toHaveProperty('readyDishId');
  });

  it('«Refine» after it sends neither its ingredients nor the author', () => {
    const next = answer([row!], id, 1, OTHER_PILAF).rows;
    const [sent] = toRequest(next);
    expect(Object.keys(sent!).sort()).toEqual(
      [
        'carbsG',
        'fatG',
        'fixed',
        'grams',
        'id',
        'kcal',
        'name',
        'proteinG',
      ].sort(),
    );
    expect(JSON.stringify(sent)).not.toContain('Anna');
  });

  it('a dish from cooked has its own numbers; the recipe is linked only when it is the user’s', () => {
    const take = (recipe?: KnownRecipe) =>
      itemOf(answer([row!], id, 2, recipe, undefined, pot.dish).rows[0]!);
    expect(take()).toMatchObject({
      source: 'recipe',
      readyDishId: 7,
      grams: 300,
      kcal: 600,
    });
    expect(take()).not.toHaveProperty('recipeId');
    expect(take(OTHER_PILAF)).not.toHaveProperty('recipeId');
    expect(take(PILAF)).toMatchObject({ readyDishId: 7, recipeId: PILAF.id });
  });

  it('switching options there and back leaves nothing behind', () => {
    const taken = answer([row!], id, 2, undefined, undefined, pot.dish).rows;
    const off = [leaveReady(taken[0]!)];
    expect(itemOf(off[0]!)).toMatchObject({ kcal: 600 });
    expect(off[0]!.readyOff).toBe(7);
    const other = answer(off, id, 1, OTHER_PILAF).rows;
    expect(other[0]!.readyOff).toBeUndefined();
    const back = itemOf(answer(other, id, 3).rows[0]!);
    expect(back).toMatchObject({ source: 'ai', grams: 300, kcal: 390 });
    expect(back).not.toHaveProperty('readyDishId');
  });

  it('a weight from the whole dish stays: the numbers of cooked are not about the weight', () => {
    const q = shared.questions[0]!;
    // Two plain options of one weight, the cooked one of another.
    const [r] = toRows(shared.dishes, [
      {
        ...q,
        guess: 1,
        options: [
          { ...q.options[2]!, grams: 500 },
          q.options[3]!,
          { ...q.options[3]!, label: 'Risotto', name: 'Risotto' },
        ],
      },
    ]);
    const set: Row = { ...r!, grams: 200, shown: 200, byDish: true };
    expect(answer([set], set.id, 2).rows[0]!.shown).toBe(200);
    expect(
      answer([set], set.id, 0, undefined, undefined, pot.dish).rows[0]!.shown,
    ).toBe(200);
  });
});

describe('gross → edible (ADR-0039 §5)', () => {
  // 772 g with skin at 80%: 617.6 g edible, 83 kcal per 100 g.
  const edible = {
    grossG: 772,
    pct: 80,
    source: 'ref' as const,
    key: 'sapodilla',
  };
  const fruit = { ...dish('Sapodilla', 617.6, 512.6), confidence: 0.8 };
  const pctQuestion = {
    dish: 0,
    text: 'About how much is edible?',
    guess: 1,
    options: [90, 75, 50].map((pct) => ({
      label: `${pct}%`,
      ...fruit,
      grams: (772 * pct) / 100,
      kcal: (772 * pct * 0.83) / 100,
      edible: { ...edible, pct, source: 'ai' as const },
    })),
  };
  const row = () => toRows([{ ...fruit, edible }])[0]!;

  it('keeps the share from the recognition, sends no edible unless chosen', () => {
    expect(row().edible).toEqual(edible);
    expect(row().shown).toBe(617.6);
    expect(itemOf(row())).not.toHaveProperty('edible');
  });

  it('a share recalculates grams and kcal and is remembered on save', () => {
    const r = setEdible(row(), { pct: 50 });
    expect(r.shown).toBe(386);
    expect(itemOf(r)).toMatchObject({
      grams: 386,
      kcal: expect.closeTo(320.4, 1),
      edible: { key: 'sapodilla', pct: 50 },
    });
  });

  it('a gross weight edit keeps the share', () => {
    const r = setEdible(setEdible(row(), { pct: 75 }), { grossG: 1000 });
    expect(r.edible).toMatchObject({ grossG: 1000, pct: 75, chosen: true });
    expect(r.shown).toBe(750);
    expect(setEdible(row(), { grossG: 1000 }).edible?.chosen).toBeUndefined();
  });

  it('grams by hand unlink, «Restore» brings the share back', () => {
    const chosen = setEdible(row(), { pct: 75 });
    const manual = { ...unlink(chosen), grams: 500, shown: 500 };
    expect(manual.edible?.unlinked).toBe(true);
    expect(itemOf(manual)).not.toHaveProperty('edible');
    const back = relink(manual);
    expect(back.edible?.unlinked).toBeUndefined();
    expect(back.shown).toBe(579);
    expect(dishOf(back).edible).toEqual({ key: 'sapodilla', pct: 75 });
  });

  it('«Whole» sends 100 % and keeps the share for «Peeled»', () => {
    const whole = {
      ...row(),
      edible: { ...edible, whole: true as const, chosen: true as const },
    };
    const r = relink(unlink(whole));
    expect(r.shown).toBe(772);
    expect(dishOf(r).edible).toEqual({ key: 'sapodilla', pct: 100 });
    // A share picked after «Whole» is «Peeled» again.
    expect(setEdible(r, { pct: 75 }).edible).not.toHaveProperty('whole');
    expect(setEdible(r, { pct: 75 }).shown).toBe(579);
  });

  it('«Change %» steps by 5 within 10–100, an odd share goes to the next 5 first', () => {
    expect(nudgePct(80, 1)).toBe(85);
    expect(nudgePct(80, -1)).toBe(75);
    expect(nudgePct(64, 1)).toBe(65);
    expect(nudgePct(64, -1)).toBe(60);
    expect(nudgePct(100, 1)).toBe(100);
    expect(nudgePct(10, -1)).toBe(10);
    expect(nudgePct(12, -1)).toBe(10);
  });

  it('an option of «How much is edible?» applies its share as the user’s', () => {
    const [r] = toRows([{ ...fruit, edible }], [pctQuestion]);
    const { rows } = answer([r!], r!.id, 2);
    expect(rows[0]!.shown).toBe(386);
    expect(rows[0]!.edible).toMatchObject({ pct: 50, chosen: true });
    expect(itemOf(rows[0]!)).toMatchObject({
      grams: 386,
      kcal: expect.closeTo(320.4, 1),
      edible: { key: 'sapodilla', pct: 50 },
    });
  });

  it('an option for another product drops the gross weight', () => {
    const q = {
      dish: 0,
      text: 'Which one?',
      guess: 0,
      options: [
        { label: 'Sapodilla', ...fruit },
        { label: 'Kiwi', ...dish('Kiwi', 200, 120) },
      ],
    };
    const [r] = toRows([{ ...fruit, edible }], [q]);
    expect(answer([r!], r!.id, 0).rows[0]!.edible).toEqual(edible);
    expect(answer([r!], r!.id, 1).rows[0]!.edible).toBeUndefined();
  });
});

describe('a plain food’s micros from a photo (ADR-0074 §5, AC-E.1)', () => {
  const micros = { fiberG: 3, potassiumMg: 400, sodiumMg: 1, photo: {} };
  const banana = { ...dish('Banana', 120, 107), fiberG: 9, micros };
  const microsOfRow = (row: Row | undefined) => dishOf(row!).micros;
  const half = { fiberG: 1.5, potassiumMg: 200, sodiumMg: 0.5, photo: {} };

  it('reach the dish with the mark, the base fiber first; the model’s only fills in a missing one', () => {
    expect(microsOfRow(toRows([banana])[0])).toEqual(micros);
    const noFiber = { potassiumMg: 400, sodiumMg: 1, photo: {} };
    expect(microsOfRow(toRows([{ ...banana, micros: noFiber }])[0])).toEqual({
      ...micros,
      fiberG: 9,
    });
  });

  it('follow the grams', () => {
    const [row] = toRows([banana]);
    expect(microsOfRow({ ...row!, grams: 60, shown: 60 })).toEqual(half);
  });

  it('«Refine»: a changed and a new dish take the answer’s, an unchanged one keeps its own', () => {
    const items = [{ name: 'Milk', grams: 50, known: true }];
    const [first, second] = toRows([
      banana,
      {
        ...dish('Porridge', 200, 180),
        micros: { ironMg: 2, photo: { items } },
      },
    ]);
    const { rows } = applyRefine(
      [first!, second!],
      [
        { ...ai('Apple', 100, 52, 'd1'), micros: { vitCMg: 5, photo: {} } },
        { ...ai('Porridge', 200, 180, 'd2'), fiberG: 4 },
        { ...ai('Egg', 50, 70), micros: { vitDMcg: 1, photo: {} } },
      ],
    );
    expect(rows.map(microsOfRow)).toEqual([
      { vitCMg: 5, photo: {} },
      // The missing fiber comes in, the ingredients stay.
      { fiberG: 4, ironMg: 2, photo: { items } },
      { vitDMcg: 1, photo: {} },
    ]);
  });

  it('«Recognize again» takes the new answer’s', () => {
    const { rows } = applyAgain(toRows([banana]), [
      { ...ai('Banana', 60, 54), micros: half },
    ]);
    expect(rows.map(microsOfRow)).toEqual([half]);
  });

  it('an answer: another food drops them, another weight scales, the guess brings them back', () => {
    const option = (name: string, grams: number, fiberG?: number) => ({
      label: name,
      ...dish(name, grams, grams),
      ...(fiberG !== undefined && { fiberG }),
    });
    let rows = toRows(
      [banana],
      [
        {
          dish: 0,
          text: 'Which?',
          guess: 0,
          options: [
            option('Banana', 120),
            option('Plantain', 120, 2),
            option('Banana', 60),
          ],
        },
      ],
    );
    const tap = (i: number) => {
      rows = answer(rows, rows[0]!.id, i).rows;
      return microsOfRow(rows[0]);
    };
    expect(tap(1)).toEqual({ fiberG: 2, photo: {} });
    expect(tap(0)).toEqual(micros);
    expect(tap(1)).toEqual({ fiberG: 2, photo: {} });
    expect(tap(2)).toEqual(half);
  });

  it('a label’s and a product’s values come without the estimate (AC-C.1)', () => {
    const label = { vitCMg: 10, label: ['vitCMg' as const] };
    expect(
      microsOfRow(toRows([{ ...banana, source: 'label', micros: label }])[0]),
    ).toEqual(label);
  });
});

describe('drinks from a photo (ADR-0028 §6)', () => {
  const entry = (item: DishItemInput) => ({
    clientId: crypto.randomUUID(),
    date: '2026-11-27',
    takenAt: '2026-11-27T10:00:00.000Z',
    ...drinkOf(item, 'coffee'),
  });
  const latte = {
    name: 'Latte',
    grams: 250,
    kcal: 120,
    proteinG: 6,
    fatG: 5,
    carbsG: 10,
    source: 'ai' as const,
  };

  it('ADR-0051 §6: an alcoholic photo drink is not water, no mark is', () => {
    expect(drinkOf(latte, 'coffee', true).photo.countsWater).toBe(false);
    expect(drinkOf(latte, 'coffee', undefined).photo.countsWater).toBe(true);
    const [beer, juice] = toRows([
      { ...latte, name: 'Beer', drink: true, alcohol: true },
      { ...latte, name: 'Juice', drink: true },
    ] as Parameters<typeof toRows>[0]);
    expect(beer!.alcohol).toBe(true);
    expect(juice).not.toHaveProperty('alcohol');
  });

  it('OCT-1495: a copied old AI dish turned into a drink keeps its fiber estimate', () => {
    const old = { ...latte, unit: 'ml', micros: { fiberG: 2 } } as MealItem;
    expect(drinkOf(copyItem(old) as DishItemInput, 'coffee').micros).toEqual({
      fiberG: 2,
      photo: {},
    });
  });

  it('OCT-1091: a scanned drink brings its micros on the entry ml and its barcode', () => {
    const juice = {
      ...latte,
      name: 'Juice',
      grams: 2500,
      source: 'barcode' as const,
      barcode: '4006381333931',
      micros: { vitCMg: 250, potassiumMg: 5000, label: ['vitCMg' as const] },
    };
    const d = drinkOf(juice, 'drinks');
    expect(d.ml).toBe(2000);
    expect(d.barcode).toBe('4006381333931');
    expect(d.micros).toMatchObject({ vitCMg: 200, potassiumMg: 4000 });
    // ADR-0074 §5: a photo estimate goes too, on the entry's ml.
    const photo = { potassiumMg: 5000, photo: {} };
    expect(
      drinkOf({ ...juice, barcode: undefined, micros: photo }, 'drinks').micros,
    ).toEqual({ potassiumMg: 4000, photo: {} });
    // Without either (own drink, recipe) the entry carries none.
    const ai = drinkOf({ ...juice, barcode: undefined }, 'drinks');
    expect(ai).not.toHaveProperty('micros');
    expect(ai).not.toHaveProperty('barcode');
  });

  it('keeps an ordinary drink as it is, counted in water', () => {
    expect(drinkOf(latte, 'coffee')).toEqual({
      ml: 250,
      photo: {
        name: 'Latte',
        illustration: 'coffee',
        kcal: 120,
        proteinG: 6,
        fatG: 5,
        carbsG: 10,
        countsWater: true,
      },
    });
  });

  it.each([
    // Rounded only: the numbers stay.
    { grams: 250.6, kcal: 120, ml: 251, out: 120 },
    // Cut to the range: the numbers follow the volume, then the schema's caps.
    { grams: 4, kcal: 2, ml: 10, out: 5 },
    { grams: 5000, kcal: 10_000, ml: 2000, out: 4000 },
    { grams: 4, kcal: 10_000, ml: 10, out: 20_000 },
  ])('$grams → $ml ml, $out kcal', ({ grams, kcal, ml, out }) => {
    const e = entry({ ...latte, grams, kcal });
    expect(e.ml).toBe(ml);
    expect(e.photo.kcal).toBe(out);
    expect(drinkEntryInputSchema.safeParse(e).success).toBe(true);
  });

  it('cuts a long name and huge numbers into what the API takes', () => {
    const e = entry({
      ...latte,
      name: ` ${'x'.repeat(100)} `,
      proteinG: 5000,
      fatG: 0.04,
      carbsG: 1000.06,
    });
    expect(e.photo.name).toHaveLength(80);
    expect(e.photo).toMatchObject({ proteinG: 2000, fatG: 0, carbsG: 1000.1 });
    expect(drinkEntryInputSchema.safeParse(e).success).toBe(true);
  });

  it('a recognized drink comes as a drink row; refine keeps the flag, the user switch included', () => {
    const [row] = toRows([
      { ...ai('Latte', 250, 120), unit: 'ml', drink: true },
    ]);
    expect(row!.drink).toBe(true);
    expect(toRows([ai('Soup', 300, 150)])[0]!.drink).toBeUndefined();
    const food = { ...row!, drink: false };
    const res = applyRefine(
      [food],
      [
        ai('Latte', 300, 150, 'd1'),
        { ...ai('Tea', 200, 0, null), drink: true },
      ],
    );
    expect(res.rows.map((r) => r.drink)).toEqual([false, true]);
  });
});

describe('«What is it?» (ADR-0062)', () => {
  const { what } = QUESTION_CASES;

  it('latte 240 ml → magic 150 ml: name, volume, kcal and macros; still a drink in ml', () => {
    const rows = toRows(what.dishes, what.questions);
    const row = answer(rows, rows[0]!.id, 1).rows[0]!;
    expect(row.shown).toBe(150);
    expect(row.drink).toBe(true);
    expect(itemOf(row)).toMatchObject({
      name: 'Magic',
      grams: 150,
      kcal: 110,
      proteinG: 6,
      fatG: 6,
      carbsG: 8,
      unit: 'ml',
    });
  });

  it('a volume set by hand stays', () => {
    const [row] = toRows(what.dishes, what.questions);
    const set: Row = { ...row!, grams: 200, shown: 200, fixed: ['grams'] };
    const magic = answer([set], set.id, 1).rows[0]!;
    expect(magic.shown).toBe(200);
    expect(itemOf(magic)).toMatchObject({ name: 'Magic', unit: 'ml' });
    expect(itemOf(magic).kcal).toBeCloseTo((110 * 200) / 150);
  });

  it('two identical coffees: the answer changes only its own', () => {
    const rows = toRows(what.dishes, what.questions);
    const res = answer(rows, rows[1]!.id, 2).rows;
    expect(res.map((r) => r.original.name)).toEqual(['Latte', 'Cappuccino']);
    expect(res[0]).toBe(rows[0]);
  });

  describe('the link to an own drink (ADR-0062 §3a)', () => {
    const [q] = what.questions;
    const magic = { ...q!.options[1]!, drinkId: 9 };
    const withOwn = {
      ...q!,
      options: q!.options.map((o, i) => (i === 1 ? magic : o)),
    };
    const link = (rows: Row[]) => rows[0]!.drinkId;

    it('comes with its option and goes with any other, the guess and a recipe included', () => {
      const rows = toRows(what.dishes, [withOwn]);
      const id = rows[0]!.id;
      expect(link(rows)).toBeUndefined();
      const own = answer(rows, id, 1).rows;
      expect(link(own)).toBe(9);
      expect(link(answer(own, id, 0).rows)).toBeUndefined();
      expect(link(answer(own, id, 2).rows)).toBeUndefined();

      const recipe = { ...PILAF, id: 5 };
      const cooked = own.map((r, i) =>
        i
          ? r
          : {
              ...r,
              question: {
                ...r.question!,
                options: [{ ...magic, drinkId: undefined, recipeId: 5 }, magic],
              },
            },
      );
      expect(link(answer(cooked, id, 0, recipe).rows)).toBeUndefined();
    });

    it('«from the photo» of the same name as the own drink drops it', () => {
      const same = {
        ...withOwn,
        options: withOwn.options.map((o) => ({ ...o, name: 'Latte' })),
      };
      const rows = toRows(what.dishes, [same]);
      const own = answer(rows, rows[0]!.id, 1).rows;
      expect(link(own)).toBe(9);
      expect(link(answer(own, rows[0]!.id, 0).rows)).toBeUndefined();
    });

    it('saved on this screen: an answer about the volume keeps it, another name drops it', () => {
      const [row] = toRows(what.dishes, [
        {
          ...q!,
          options: [
            q!.options[0]!,
            { ...q!.options[0]!, grams: 300 },
            q!.options[2]!,
          ],
        },
      ]);
      const saved = [{ ...row!, drinkId: 4 }];
      const bigger = answer(saved, row!.id, 1).rows;
      expect(bigger[0]).toMatchObject({ shown: 300, drinkId: 4 });
      expect(link(answer(saved, row!.id, 2).rows)).toBeUndefined();
    });

    it('«Refine» keeps it with the name and drops it with another one', () => {
      const rows = [{ ...toRows(what.dishes)[0]!, drinkId: 9 }];
      const refined = (name: string) =>
        applyRefine(rows, [
          { ...ai(name, 240, 60, 'd1'), unit: 'ml', drink: true },
        ]).rows;
      expect(link(refined('Latte'))).toBe(9);
      expect(link(refined('Mocha'))).toBeUndefined();
    });
  });

  describe('a volume set by hand (ADR-0062 §3a)', () => {
    const { own } = QUESTION_CASES;
    const start = () => toRows(own.dishes, own.questions)[0]!;
    const byHand = (row: Row, ml: number): Row => ({
      ...row,
      grams: ml,
      shown: ml,
      byHand: true,
    });
    const pick = (row: Row, option: number, recipe?: typeof PILAF) =>
      answer([row], row.id, option, recipe).rows[0]!;
    const notes = (row: Row, recipes: (typeof PILAF)[] = []) =>
      shownQuestion(row, recipes)!.options.map((o) => [o.drink, o.ml]);

    it('220 → 160, the own drink of 160 ml, then the guess: 160 stays', () => {
      const set = byHand(start(), 160);
      const mine = pick(set, 0);
      expect(dishOf(mine)).toMatchObject({ grams: 160, kcal: 90 });
      const back = pick(mine, 1);
      expect(back.shown).toBe(160);
      expect(dishOf(back).kcal).toBeCloseTo(80);
      expect(back.byHand).toBe(true);
    });

    it('set after the answer: another option keeps it and recounts', () => {
      const latte = pick(byHand(pick(start(), 0), 200), 2);
      expect(latte.shown).toBe(200);
      expect(dishOf(latte).kcal).toBeCloseTo((130 * 200) / 220);
    });

    it('not set: each option brings its own', () => {
      const mine = pick(start(), 0);
      expect(mine.shown).toBe(160);
      expect(pick(mine, 1).shown).toBe(220);
    });

    it('the note is the volume the option logs', () => {
      const rows = [start(), byHand(start(), 200), pick(start(), 0)];
      for (const row of rows) {
        const [[drink, ml]] = notes(row) as [[string, number]];
        expect(drink).toBe('own');
        expect(pick(row, 0).shown).toBe(ml);
      }
      // The guess is another drink: no note.
      expect(notes(start())).toEqual([
        ['own', 160],
        [undefined, undefined],
        [undefined, undefined],
      ]);
      const { iced } = QUESTION_CASES;
      const row = toRows(iced.dishes, iced.questions)[0]!;
      expect(notes(row)).toEqual([
        ['own', 250],
        ['photo', 300],
      ]);
      expect(notes(byHand(row, 200))).toEqual([
        ['own', 200],
        ['photo', undefined],
      ]);
      expect(shownQuestion(row, [])).toMatchObject({
        app: true,
        options: [{ label: 'Iced Americano' }, { label: 'Iced Americano' }],
      });
    });

    it('a recipe takes the photo’s volume after an own drink, or the user’s own', () => {
      const recipe = { ...PILAF, id: 5 };
      const row = start();
      const q = row.question!;
      row.question = {
        ...q,
        options: [
          ...q.options,
          { ...q.options[2]!, drinkId: undefined, recipeId: 5 },
        ],
      };
      expect(pick(pick(row, 0), 3, recipe)).toMatchObject({
        grams: 220,
        shown: 220,
        source: 'recipe',
      });
      expect(pick(pick(byHand(row, 180), 0), 3, recipe).shown).toBe(180);
      // The weight of the whole dish is the user's too.
      const whole: Row = { ...row, grams: 180, shown: 180, byDish: true };
      expect(pick(whole, 3, recipe).shown).toBe(180);
      // Not the AI's row: no photo volume.
      const manual: Row = { ...row, source: 'manual', grams: 90, shown: 90 };
      expect(pick(manual, 3, recipe).shown).toBe(90);
    });

    it('an edible share answers the weight: the mark goes', () => {
      const row = byHand(start(), 180);
      const share = {
        grossG: 200,
        pct: 50,
        source: 'ai' as const,
        key: 'other' as const,
      };
      row.question = {
        ...row.question!,
        options: [{ ...row.question!.options[1]!, edible: share }],
      } as Row['question'];
      expect(pick(row, 0)).toMatchObject({ shown: 100, byHand: undefined });
    });

    it('the weight of the whole dish replaces it; the old weight brings it back', () => {
      const row = {
        ...byHand(start(), 200),
        partOf: { id: 'p', name: 'Lunch' },
      };
      const same = (a: number, b: number) => a === b;
      const more = weighDish([row], 'p', 300, undefined, same);
      expect(more.rows[0]).toMatchObject({ shown: 300, byHand: undefined });
      const back = weighDish(more.rows, 'p', 200, more.set, same);
      expect(back.rows[0]).toMatchObject({ shown: 200, byHand: true });
    });
  });

  describe('«it’s a magic» in words (ADR-0062 §3a)', () => {
    const { own } = QUESTION_CASES;
    const start = () => toRows(own.dishes, own.questions)[0]!;
    const drink = (name: string, ml: number, ref: string | null = 'd1') => ({
      ...ai(name, ml, 120, ref),
      unit: 'ml',
      drink: true,
      named: true,
    });
    const say = (
      text: string,
      rows: Row[],
      dishes: RecognizedDish[],
      questions?: Parameters<typeof applyRefine>[2],
    ) => applyRefine(rows, dishes, questions, undefined, text, [MAGIC, ICED]);
    const hand = (row: Row, ml: number): Row => ({
      ...row,
      grams: ml,
      shown: ml,
      byHand: true,
    });

    it('160 ml, 90 kcal, the link, no question, «changed»', () => {
      const row = start();
      const res = say(
        'it’s a magic',
        [row],
        [drink('magic coffee', 220)],
        [{ ...own.questions[0]!, what: false }],
      );
      const [next] = res.rows;
      expect(next).toMatchObject({ shown: 160, drinkId: 9 });
      expect(next!.question).toBeUndefined();
      expect(dishOf(next!)).toMatchObject({ name: 'Magic coffee', unit: 'ml' });
      expect(dishOf(next!).kcal).toBeCloseTo(90, 0);
      expect(res.byOwn).toBe(true);
      expect(res.kcalDelta).toBeCloseTo(-20, 0);
      expect(res.marks[next!.id]).toMatchObject({
        name: 'Cappuccino',
        grams: 220,
      });
    });

    it.each([
      ['это меджик, 200 мл', 200, 200],
      ['это меджик, 0,2 л', 200, 200],
      ['a magic, 0.33 l', 330, 330],
      ['a magic, 8 fl oz', 237, 236.6],
      // An ounce taken for 30 ml.
      ['a magic, 8 fl oz', 240, 236.6],
      // The number is the other drink's.
      ['это меджик, а американо 300 мл', 220, 160],
    ])('«%s», the model says %d ml → %d ml', (text, ml, want) => {
      const res = say(text, [start()], [drink('Magic coffee', ml)]);
      expect(res.rows[0]!.shown).toBe(want);
      expect(dishOf(res.rows[0]!).kcal).toBeCloseTo((56.3 * want) / 100);
      expect(!!res.rows[0]!.byHand).toBe(want !== 160);
    });

    it('two own drinks in one note, each with its own volume', () => {
      const res = say(
        'a magic, and the americano is 300 ml',
        [start()],
        [drink('Magic coffee', 220), drink('Iced Americano', 300, null)],
      );
      expect(res.rows.map((r) => [r.drinkId, r.shown])).toEqual([
        [9, 160],
        [12, 300],
      ]);
      expect(res.marks[res.rows[1]!.id]).toEqual({ kind: 'new' });
    });

    it('the hand is before the usual volume, the note is before the hand', () => {
      const row = hand(start(), 200);
      const at = (text: string, ml: number) =>
        say(text, [row], [drink('Magic coffee', ml)]).rows[0]!.shown;
      expect(at('a magic', 200)).toBe(200);
      expect(at('a magic', 160)).toBe(200);
      expect(at('a magic, 250 ml', 250)).toBe(250);
    });

    it('an option tapped before is not a volume by hand', () => {
      const row = start();
      const cappuccino = answer([row], row.id, 2).rows;
      const res = say('a magic', cappuccino, [drink('Magic coffee', 220)]);
      expect(res.rows[0]!.shown).toBe(160);
    });

    it('no usual volume: the one from the answer', () => {
      const res = applyRefine(
        [start()],
        [drink('Magic coffee', 230)],
        undefined,
        undefined,
        'a magic',
        [{ ...MAGIC, defaultMl: null }],
      );
      expect(res.rows[0]!.shown).toBe(230);
      expect(res.rows[0]!.byHand).toBeUndefined();
    });

    it('not about the name, another name, food: the numbers of the model', () => {
      const sugar = { ...drink('Magic coffee', 220), named: false };
      const mocha = drink('Mocha', 220);
      const cake = { ...drink('Magic coffee', 220), drink: false };
      for (const dish of [sugar, mocha]) {
        const res = say('no sugar', [start()], [dish]);
        expect(res.byOwn).toBe(false);
        expect(res.rows[0]!.drinkId).toBeUndefined();
        expect(dishOf(res.rows[0]!)).toMatchObject({ grams: 220, kcal: 120 });
      }
      const food = say('a cake', [{ ...start(), drink: false }], [cake]);
      expect(food.rows[0]!.drinkId).toBeUndefined();
    });

    it('left as it was: a linked row keeps the numbers typed by hand', () => {
      const row = start();
      const linked = answer([row], row.id, 0).rows[0]!;
      const typed: Row = {
        ...linked,
        original: { ...linked.original, kcal: 150 },
      };
      const { name, grams, kcal, proteinG, fatG, carbsG } = dishOf(typed);
      const echo = {
        ...drink(name, grams),
        ...{ kcal, proteinG, fatG, carbsG },
      };
      const res = say('a magic', [typed], [echo]);
      expect(res.rows[0]).toMatchObject({ shown: 160, drinkId: 9 });
      expect(dishOf(res.rows[0]!).kcal).toBe(150);
      expect(res.marks).toEqual({});
      expect(res.byOwn).toBe(false);
      // Not linked yet: it becomes the own drink even when the model changed nothing.
      const free = { ...typed, drinkId: undefined };
      const now = say('a magic', [free], [echo]);
      expect(now.rows[0]!.drinkId).toBe(9);
      expect(now.marks[free.id]).toMatchObject({ kind: 'changed', kcal: 150 });
      expect(now.byOwn).toBe(true);
      // A package has exact numbers.
      const pack: Row = {
        ...free,
        source: 'barcode',
        original: { ...free.original, barcode: '4006381333931' },
      };
      expect(say('a magic', [pack], [echo]).rows[0]!.drinkId).toBeUndefined();
    });

    it('OCT-1461: the own drink again, another volume in the answer: nothing changed, no mark', () => {
      const row = start();
      const linked = answer([row], row.id, 0).rows[0]!;
      const res = say('это меджик', [linked], [drink('Magic coffee', 220)]);
      expect(res.rows[0]).toMatchObject({ shown: 160, drinkId: 9 });
      expect(dishOf(res.rows[0]!).kcal).toBeCloseTo(90, 0);
      expect(res.marks).toEqual({});
      expect(res.byOwn).toBe(false);
      expect(res.kcalDelta).toBeCloseTo(0, 0);
      // Another volume in the note is a change.
      const more = say(
        'a magic, 200 ml',
        [linked],
        [drink('Magic coffee', 200)],
      );
      expect(more.marks[more.rows[0]!.id]).toMatchObject({ grams: 160 });
      expect(more.byOwn).toBe(true);
    });

    it('a volume by hand the answer left alone stays marked, a changed one does not', () => {
      const row = hand(start(), 200);
      const milk = (ml: number) =>
        say('no sugar', [row], [{ ...drink('Cappuccino', ml), named: false }])
          .rows[0]!.byHand;
      expect(milk(200)).toBe(true);
      expect(milk(250)).toBeUndefined();
    });
  });

  it('a dish the note named gets «name» fixed once, and the next request sends it', () => {
    const rows = toRows(what.dishes);
    const named = { ...ai('Magic', 150, 110, 'd1'), named: true };
    const res = applyRefine(rows, [named, ai('Latte', 240, 130, 'd2')]);
    expect(res.rows.map((r) => r.fixed)).toEqual([['name'], []]);
    expect(toRequest(res.rows)[0]!.fixed).toEqual(['name']);
    // Already the user's: not added twice, and an unchanged dish gets it too.
    const again = applyRefine(res.rows, [
      named,
      { ...ai('Latte', 240, 130, 'd2'), named: true },
    ]);
    expect(again.rows.map((r) => r.fixed)).toEqual([['name'], ['name']]);
  });
});

describe('a quick dish (ADR-0044 §1)', () => {
  const quick = () =>
    quickRow({ name: 'Cafe', kcal: 600, proteinG: 20, fatG: 30, carbsG: 50 });

  it('goes as typed: no grams, no scaling', () => {
    expect(itemOf(quick())).toEqual({
      source: 'quick',
      name: 'Cafe',
      kcal: 600,
      proteinG: 20,
      fatG: 30,
      carbsG: 50,
    });
  });

  it('is not sent to the AI and survives «Refine» and «Recognize again»', () => {
    const rice = toRows([dish('Rice', 180, 230)])[0]!;
    const q = quick();
    expect(toRequest([q, rice]).map((d) => d.name)).toEqual(['Rice']);
    expect(requestDishes('again', [q, rice])).toEqual([]);
    const refined = applyRefine([q, rice], [ai('Rice', 150, 190, 'd1')]);
    expect(refined.rows.map((r) => r.original.name)).toEqual(['Rice', 'Cafe']);
    expect(refined.removed).toEqual([]);
    expect(applyAgain([q, rice], []).rows).toEqual([q]);
  });
});

describe('aiPackProduct (ADR-0050 §2–§3)', () => {
  const cutlets = {
    name: 'Cutlets',
    grams: 480,
    kcal: 960,
    proteinG: 72,
    fatG: 48,
    carbsG: 24,
    packG: 480,
    pieces: 3,
  };

  it('an AI dish with a package weight becomes a product without a code, per 100 from the dish', () => {
    const p = aiPackProduct(toRow(cutlets))!;
    expect(p).toMatchObject({
      code: '',
      name: 'Cutlets',
      kcal100: 200,
      protein100: 15,
      fat100: 10,
      carbs100: 5,
      per: 'g',
      servingG: null,
      packG: 480,
      pieces: 3,
    });
    expect(p.last).toBeUndefined();
    expect(aiPackProduct(toRow({ ...cutlets, unit: 'ml' }))!.per).toBe('ml');
  });

  it('none for a plain dish without a package weight or for another source', () => {
    expect(
      aiPackProduct(toRow({ ...cutlets, packG: undefined })),
    ).toBeUndefined();
    expect(aiPackProduct(toRow(cutlets, 'manual'))).toBeUndefined();
    expect(aiPackProduct(toRow(cutlets, 'barcode'))).toBeUndefined();
  });

  it('OCT-914: a label dish or one with a code is a package, its weight typed in when not read', () => {
    expect(aiPackProduct(toRow(cutlets, 'label'))).toMatchObject({
      code: '',
      packG: 480,
      pieces: 3,
    });
    expect(
      aiPackProduct(toRow({ ...cutlets, packG: undefined }, 'label')),
    ).toMatchObject({ packG: null });
    expect(
      aiPackProduct(toRow({ ...cutlets, packG: undefined, barcode: '1' })),
    ).toMatchObject({ code: '1', packG: null });
    const typed = toRow({ ...cutlets, packG: undefined }, 'label');
    expect(aiPackProduct({ ...typed, pack: { packG: 960 } })!.packG).toBe(960);
  });

  it('the default is «1 package» or «1 piece» when its grams are the AI ones, else the weight', () => {
    const p = aiPackProduct(toRow(cutlets))!;
    expect(aiPackAmount(p, 480)).toEqual({ mode: 'pack', value: 1 });
    expect(aiPackAmount(p, 160)).toEqual({ mode: 'piece', value: 1 });
    expect(aiPackAmount(p, 320)).toEqual({ mode: 'weight', value: 320 });
    expect(aiPackAmount({ ...p, pieces: null }, 160)).toEqual({
      mode: 'weight',
      value: 160,
    });
  });

  it('a recognized dish keeps the package numbers, the meal item sends no `pack`', () => {
    const [row] = toRows([{ ...cutlets, confidence: 0.8 }]);
    expect(row!.original).toMatchObject({ packG: 480, pieces: 3 });
    expect(
      itemOf({ ...row!, amount: { mode: 'piece', value: 1 }, shown: 160 }),
    ).not.toHaveProperty('pack');
  });
});

describe('a part of a dish (ADR-0084)', () => {
  const partOf = { id: 'a', name: 'Bowl' };

  it('goes from the answer to the row and back, not onto the dish itself', () => {
    const [row] = toRows([{ ...dish('Rice', 180, 234), partOf }]);
    expect(row!.partOf).toEqual(partOf);
    expect(row!.original).not.toHaveProperty('partOf');
    expect(dishOf(row!).partOf).toEqual(partOf);
    expect(itemOf(toRow(dish('Rice', 180, 234)))).not.toHaveProperty('partOf');
  });

  it('stays in the dish after an answer, a recipe one too', () => {
    const { dishes, questions } = QUESTION_CASES.k1;
    const rows = toRows(
      dishes.map((d) => ({ ...d, partOf })),
      questions,
    );
    expect(answer(rows, rows[0]!.id, 1).rows[0]!.partOf).toEqual(partOf);
    const { k7 } = QUESTION_CASES;
    const [cake] = toRows(
      k7.dishes.map((d) => ({ ...d, partOf })),
      k7.questions,
    );
    const [done] = answer([cake!], cake!.id, 0, CHEESECAKE).rows;
    expect(done).toMatchObject({ source: 'recipe', partOf });
  });

  it('«Refine» of an older server, without `partOf`, keeps a changed part in its dish', () => {
    const rows = toRows([
      { ...dish('Rice', 180, 234), partOf },
      { ...dish('Egg', 55, 115), partOf },
    ]);
    const next = applyRefine(rows, [
      ai('Rice', 250, 325, 'd1'),
      ai('Egg', 55, 115, 'd2'),
      ai('Tea', 200, 2),
    ]).rows;
    expect(next.map((r) => r.partOf)).toEqual([partOf, partOf, undefined]);
  });

  describe('«Refine» and «Recognize again» with `partOf` in the answer (ADR-0084 §6)', () => {
    const illustration = 'soup' as const;
    const picked = { ...partOf, illustration };
    const bowl = () => [
      ...toRows([
        { ...dish('Rice', 180, 234), partOf: picked },
        { ...dish('Egg', 55, 115), partOf: picked },
        { ...dish('Greens', 30, 10), partOf: picked },
      ]),
      bread(),
    ];
    const same = [
      ai('Rice', 180, 234, 'd1'),
      ai('Egg', 55, 115, 'd2'),
      ai('Greens', 30, 10, 'd3'),
      ai('Bread', 40, 100, 'd4'),
    ];
    const grouped = (of: RecognizedDish['partOf'][]) =>
      same.map((d, i) => ({ ...d, partOf: of[i] }));

    it('sends the dish of each part and that the user named it; one part alone is a row', () => {
      const rows = bowl();
      expect(toRequest(rows).map((d) => d.partOf)).toEqual([
        partOf,
        partOf,
        partOf,
        undefined,
      ]);
      const [rice, ...rest] = rows;
      const named = [{ ...rice!, dishNamed: true as const }, ...rest];
      expect(toRequest(named)[1]!.partOf).toEqual({ ...partOf, fixed: true });
      expect(toRequest([rows[0]!, rows[3]!])[0]).not.toHaveProperty('partOf');
    });

    it('null takes a part out, the rows themselves stay; only that part is marked', () => {
      const rows = bowl();
      const next = applyRefine(rows, grouped([partOf, null, partOf, null]));
      expect(next.rows.map((r) => r.partOf)).toEqual([
        picked,
        undefined,
        picked,
        undefined,
      ]);
      expect(next.rows.map((r) => r.id)).toEqual(rows.map((r) => r.id));
      expect(next.marks).toEqual({
        [rows[1]!.id]: {
          kind: 'changed',
          name: 'Egg',
          grams: 55,
          kcal: 115,
          from: 'Bowl',
        },
      });
      expect(next.dishMarks).toEqual({});
    });

    describe('what changed about the dish (OCT-1461)', () => {
      const of = (id: string, name = 'Bowl') => ({ id, name });
      const run = (
        parts: RecognizedDish['partOf'][],
        rows = bowl(),
        dishes = same,
      ) => {
        const { marks, dishMarks } = applyRefine(
          rows,
          dishes.map((d, i) => ({ ...d, partOf: parts[i] })),
        );
        return { marks: Object.values(marks), dishMarks };
      };
      const none = { marks: [], dishMarks: {} };

      it('the same dish, under a new id too: no marks', () => {
        const a = of('a');
        const b = of('b');
        expect(run([a, a, a, null])).toEqual(none);
        expect(run([b, b, b, null])).toEqual(none);
      });

      it.each(['name', 'grams', 'kcal', 'proteinG', 'fatG', 'carbsG'] as const)(
        'another %s of a part marks the part, not the dish',
        (field) => {
          const a = of('a');
          const [rice, ...rest] = same;
          const other =
            field === 'name'
              ? { ...rice!, name: 'Noodles' }
              : { ...rice!, [field]: rice![field] + 1 };
          const res = run([a, a, a, null], bowl(), [other, ...rest]);
          expect(res.marks).toEqual([
            { kind: 'changed', name: 'Rice', grams: 180, kcal: 234 },
          ]);
          expect(res.dishMarks).toEqual({});
        },
      );

      it('a new name marks the dish once, with the old one', () => {
        const a = of('a', 'Bibimbap');
        expect(run([a, a, a, null])).toEqual({
          marks: [],
          dishMarks: { a: { was: 'Bowl' } },
        });
      });

      it('a row that joins a dish, or rows put together, mark the dish', () => {
        const a = of('a');
        expect(run([a, a, a, a])).toEqual({ marks: [], dishMarks: { a: {} } });
        const loose = bowl().map((r) => ({ ...r, partOf: undefined }));
        expect(run([a, a, null, null], loose)).toEqual({
          marks: [],
          dishMarks: { a: {} },
        });
      });

      it('one of two parts taken out: the dish is gone, both say where they were', () => {
        const rows = bowl().slice(0, 2);
        const res = run([of('a'), null], rows, same.slice(0, 2));
        expect(res.marks).toMatchObject([{ from: 'Bowl' }, { from: 'Bowl' }]);
        expect(res.dishMarks).toEqual({});
      });

      it('split in two, the old id at the other half: the name finds the dish', () => {
        const [a, b] = [of('a', 'Sides'), of('b')];
        expect(run([b, b, a, a])).toEqual({ marks: [], dishMarks: { a: {} } });
      });

      it('two dishes of one name keep their own ids; one old dish is one new', () => {
        const [a, b] = [of('a'), of('b')];
        const rows = bowl().map((r, i) => ({ ...r, partOf: i < 2 ? a : b }));
        expect(run([a, a, b, b], rows)).toEqual(none);
        // Answered in the other order.
        const back = [rows[2]!, rows[3]!, rows[0]!, rows[1]!];
        const dishes = [same[2]!, same[3]!, same[0]!, same[1]!].map((d, i) => ({
          ...d,
          ref: `d${i + 1}`,
        }));
        expect(run([b, b, a, a], back, dishes)).toEqual(none);
        // One dish split under its own name: only the second half is another dish.
        expect(run([a, a, b, b], bowl())).toEqual({
          marks: [],
          dishMarks: { b: {} },
        });
      });

      it('a dish of new rows only is not «changed»; with one row from before it is', () => {
        const c = of('c', 'Soup');
        const fresh = [ai('Broth', 200, 40), ai('Leek', 20, 6)];
        const a = of('a');
        const all = [a, a, a, null, c, c];
        const res = run(all, bowl(), [...same, ...fresh]);
        expect(res.marks).toEqual([{ kind: 'new' }, { kind: 'new' }]);
        expect(res.dishMarks).toEqual({});
        all[3] = c;
        expect(run(all, bowl(), [...same, ...fresh]).dishMarks).toEqual({
          c: {},
        });
      });
    });

    it('a manual row joins a dish and leaves it', () => {
      const joined = applyRefine(
        bowl(),
        grouped([partOf, partOf, partOf, partOf]),
      ).rows;
      expect(joined[3]).toMatchObject({ source: 'manual', partOf: picked });
      const left = applyRefine(
        joined,
        grouped([partOf, partOf, partOf, null]),
      ).rows;
      expect(left[3]).toMatchObject({ source: 'manual', partOf: undefined });
    });

    it('a renamed dish loses its picture, the name set by the user stays marked', () => {
      const rows = bowl().map((r) =>
        r.partOf ? { ...r, dishNamed: true as const } : r,
      );
      const other = { id: 'a', name: 'Bibimbap' };
      const next = applyRefine(rows, grouped([other, other, other, null])).rows;
      expect(next[0]).toMatchObject({ partOf: other, dishNamed: true });
      expect(next[0]!.partOf).not.toHaveProperty('illustration');
      expect(next[3]!.dishNamed).toBeUndefined();
    });

    it('questions about the dish are the new answer’s', () => {
      const q = {
        partOfId: 'a',
        guess: 0,
        options: ['Bowl', 'Poke'].map((name) => ({ label: name, name })),
      };
      const rows = applyRefine(
        bowl(),
        grouped([partOf, partOf, partOf, null]),
        [],
        [q],
      ).rows;
      expect(rows.map((r) => !!r.whole)).toEqual([true, true, true, false]);
      const next = applyRefine(rows, grouped([partOf, partOf, partOf, null]));
      expect(next.rows.some((r) => r.whole)).toBe(false);
    });

    it('«Recognize again» takes the dishes of the answer, a kept row stays in its own', () => {
      const rows = [
        ...bowl().slice(0, 2),
        { ...bread(), partOf },
        { ...usual(), partOf },
      ];
      const fresh = { id: 'b', name: 'Bowl' };
      const next = applyAgain(rows, [
        { ...ai('Rice', 200, 260), partOf: fresh },
        { ...ai('Egg', 55, 115), partOf: fresh },
        { ...ai('Tea', 200, 2), partOf: null },
      ]).rows;
      expect(next.map((r) => r.partOf)).toEqual([
        partOf,
        partOf,
        fresh,
        fresh,
        undefined,
      ]);
    });
  });
});

describe('the weight of a dish with parts (ADR-0084 §5)', () => {
  const partOf = { id: 'bowl', name: 'Bowl' };
  const question = (second: number) => ({
    dish: 0,
    text: 'How much rice?',
    guess: 0,
    options: [
      { label: 'Some', ...dish('Rice', 180, 234) },
      { label: 'Other', ...dish('Brown rice', second, 260) },
    ],
  });
  const bowl = (second = 250) =>
    toRows(
      [
        { ...dish('Rice', 180, 234), confidence: 0.6, partOf },
        { ...dish('Tea', 200, 2) },
        {
          ...dish('Chicken', 32.4, 90),
          micros: { fiberG: 3, photo: {} },
          confidence: 0.9,
          partOf,
        },
      ],
      [question(second)],
    );
  const same = (a: number, b: number) => Math.round(a) === Math.round(b);
  const weigh = (rows: Row[], grams: number | null, set?: DishWeight) =>
    weighDish(rows, 'bowl', grams, set, same);
  const grams = (rows: Row[]) => rows.map((r) => r.grams);

  it('is shared by the parts with their numbers and micros; other rows stay', () => {
    const rows = bowl();
    const { rows: next } = weigh(rows, 424.8);
    expect(grams(next)).toEqual([360, 200, 64.8]);
    expect(next[1]).toBe(rows[1]);
    expect(dishOf(next[0]!).kcal).toBeCloseTo(468);
    expect(dishOf(next[2]!).micros!.fiberG).toBeCloseTo(6);
    expect(dishOf(next[0]!).confidence).toBeUndefined();
  });

  it('typed back, by way of others, brings the very same rows', () => {
    const rows = bowl();
    let step = weigh(rows, 2);
    for (const g of [21, 7, 999, null, 212])
      step = weigh(step.rows, g, step.set);
    expect(step.set.grams).toBe(212);
    expect(step.rows.map(itemOf)).toEqual(rows.map(itemOf));
  });

  it('back at the old weight a new name, picture and drink mark stay', () => {
    const step = weigh(bowl(), 400);
    const edited = step.rows.map((r, i) =>
      i
        ? r
        : {
            ...r,
            drink: true,
            original: {
              ...r.original,
              name: 'Wild rice',
              illustration: 'soup' as const,
            },
          },
    );
    const back = weigh(edited, 212, step.set).rows[0]!;
    expect(back).toMatchObject({ grams: 180, fixed: [], drink: true });
    expect(back.original).toMatchObject({
      name: 'Wild rice',
      illustration: 'soup',
    });
  });

  it('takes a product out of packages and a share off its gross weight; both return', () => {
    const rows = bowl().map((r, i): Row => {
      if (i === 0) return { ...r, amount: { mode: 'pack', value: 1 } };
      if (i === 1) return r;
      return {
        ...r,
        edible: { grossG: 54, pct: 60, source: 'ref', key: 'chicken' },
      };
    });
    const step = weigh(rows, 424.8);
    expect(step.rows[0]!.amount).toEqual({ mode: 'weight', value: 360 });
    expect(step.rows[2]!.edible!.unlinked).toBe(true);
    const back = weigh(step.rows, 212, step.set).rows;
    expect(back[0]!.amount).toEqual({ mode: 'pack', value: 1 });
    expect(back[2]!.edible!.unlinked).toBeUndefined();
    expect(grams(back)).toEqual(grams(rows));
  });

  it('an edited part starts anew: the next weight is shared from it', () => {
    const step = weigh(bowl(), 400);
    const edited = step.rows.map((r, i) =>
      i ? r : { ...r, grams: 61, shown: 61, byDish: undefined },
    );
    const chicken = edited[2]!.shown;
    const next = weigh(edited, 2 * (61 + chicken), step.set).rows;
    expect(next[0]!.shown).toBeCloseTo(122);
    expect(next[2]!.shown).toBeCloseTo(2 * chicken);
  });

  it('an empty part weighs its last valid weight and is valid again', () => {
    const rows = bowl().map((r, i) => (i ? r : { ...r, grams: null }));
    expect(grams(weigh(rows, 212).rows)).toEqual([180, 200, 32.4]);
  });

  it('a weight the parts cannot have leaves them as they are', () => {
    const rows = bowl();
    const { limits } = dishWeight([rows[0]!, rows[2]!]);
    expect(limits).toEqual({ min: 1, max: 5900 });
    expect(weigh(rows, 5900).set.grams).toBe(5900);
    const over = weigh(rows, 5901);
    expect(over.set.grams).toBeNull();
    expect(over.rows).toEqual(rows);
  });

  it('an answer about the weight replaces the one from the dish, in that part only (E-5)', () => {
    const { rows } = weigh(bowl(), 424.8);
    const next = answer(rows, rows[0]!.id, 1).rows;
    expect(grams(next)).toEqual([250, 200, 64.8]);
    // Weighed again, then answered again.
    const again = weigh(next, 100).rows;
    expect(answer(again, again[0]!.id, 0).rows[0]!.shown).toBe(180);
  });

  it('an answer not about the weight keeps it, and so does a weight typed in the part', () => {
    const { rows } = weigh(bowl(180), 424.8);
    const other = answer(rows, rows[0]!.id, 1).rows[0]!;
    expect(other.shown).toBe(360);
    expect(itemOf(other).kcal).toBe(520);
    const typed = weigh(bowl(), 424.8).rows.map((r, i) =>
      i ? r : { ...r, grams: 90, shown: 90, byDish: undefined },
    );
    expect(answer(typed, typed[0]!.id, 1).rows[0]!.shown).toBe(90);
  });
});
