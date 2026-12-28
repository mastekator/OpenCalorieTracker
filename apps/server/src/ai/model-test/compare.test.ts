import { describe, expect, it } from 'vitest';
import { access, readdir, readFile } from 'node:fs/promises';
import { foodIndex } from '../../foods/search.js';
import {
  baseSummary,
  checkBase,
  checkPhoto,
  compare,
  compareIngredients,
  expectedFileSchema,
  expectedText,
  fiberSummary,
  groupsText,
  quantityOf,
  questionSummary,
  readExpected,
  TEST_PHOTOS_DIR,
  weightCheck,
  type Expected,
} from './compare.js';
import { pendingPhotos } from './runner.js';

const dish = (name: string, kcal: number, confidence = 0.96, grams = 100) => ({
  name,
  grams,
  kcal,
  proteinG: 0,
  fatG: 0,
  carbsG: 0,
  confidence,
});
const got = (...dishes: ReturnType<typeof dish>[]) => ({ dishes });

const eggs: Expected = {
  file: 'eggs.jpg',
  level: 'exact',
  ref: 215,
  dishes: [{ words: ['egg'], count: 3 }],
};
const pilaf: Expected = {
  file: 'pilaf.jpg',
  level: 'notExact',
  ref: 650,
  dishes: [{ words: ['pilaf', 'plov', 'osh'] }],
};
const noodles: Expected = {
  file: 'noodles.jpg',
  level: 'notExact',
  ref: 700,
  dishes: [
    { words: ['noodle', 'mie'] },
    { words: ['sambal', 'chili paste'] },
    { words: ['egg'] },
  ],
};
const sausages: Expected = {
  file: 'sausages.jpg',
  level: 'exact',
  per100: [191, 287],
  dishes: [{ words: ['sausage', 'hot dog'] }],
};
const chair: Expected = { file: 'chair.jpg', empty: true };
const codes = (e: Expected, r: ReturnType<typeof got>) =>
  compare(e, r).map((m) => m.code);

describe('compare', () => {
  it('passes three egg entries and one «3 eggs» entry (AC-3)', () => {
    const egg = dish('Boiled egg', 72);
    expect(compare(eggs, got(egg, egg, egg))).toEqual([]);
    expect(compare(eggs, got(dish('3 eggs', 215)))).toEqual([]);
    expect(compare(eggs, got(dish('Eggs ×3', 215)))).toEqual([]);
    expect(compare(eggs, got(dish('Three eggs', 215)))).toEqual([]);
  });

  it('fails «Chicken egg, raw» 215 kcal on three eggs: 1 of 3 (regression, E-4)', () => {
    expect(compare(eggs, got(dish('Chicken egg, raw', 215)))).toEqual([
      { code: 'count', dish: 'egg', expected: 3, got: 1 },
    ]);
    expect(compare(eggs, got(dish('Eggs', 215)))).toEqual([
      { code: 'count', dish: 'egg', expected: 3, got: 1 },
    ]);
  });

  it('matches from the start of a word only: eggplant is no egg (E-2)', () => {
    expect(compare(eggs, got(dish('Grilled eggplant', 215)))).toEqual([
      { code: 'not_recognized', dishes: ['egg'] },
    ]);
    expect(codes(eggs, got(dish('Egg-fried rice ×3', 215)))).toEqual([]);
  });

  it('takes synonyms, multi-word words, case and diacritics', () => {
    expect(codes(pilaf, got(dish('Uzbek PLOV', 600, 0.8)))).toEqual([]);
    expect(codes(pilaf, got(dish('Ōsh with lamb', 600, 0.8)))).toEqual([]);
    const accented: Expected = {
      ...pilaf,
      dishes: [{ words: ['Pilâf'] }],
    };
    expect(codes(accented, got(dish('pilaf', 600, 0.8)))).toEqual([]);
    expect(
      codes(
        noodles,
        got(
          dish('Fried noodles', 400, 0.8),
          dish('Chili paste', 50, 0.8),
          dish('Fried egg', 250, 0.8),
        ),
      ),
    ).toEqual([]);
  });

  it('fails «Mutton Biryani» on pilaf (regression)', () => {
    expect(compare(pilaf, got(dish('Mutton Biryani', 650, 0.8)))).toEqual([
      { code: 'not_recognized', dishes: ['pilaf'] },
    ]);
  });

  it('gives one entry to the first dish it names only (E-5, AC-1)', () => {
    expect(
      compare(noodles, got(dish('Noodles with egg and vegetables', 700, 0.8))),
    ).toEqual([{ code: 'not_recognized', dishes: ['sambal', 'egg'] }]);
  });

  it('lets extra dishes pass (AC-4)', () => {
    expect(
      codes(pilaf, got(dish('Plov', 550, 0.8), dish('Flatbread', 100, 0.8))),
    ).toEqual([]);
  });

  it('checks the kcal range from ref: ±20% exact, ±30% mixed (AC-9a)', () => {
    const egg = (kcal: number) => dish('egg', kcal);
    expect(codes(eggs, got(egg(58), egg(57), egg(57)))).toEqual([]); // 172
    expect(codes(eggs, got(egg(57), egg(57), egg(57)))).toEqual(['kcal']);
    expect(codes(eggs, got(egg(86), egg(86), egg(86)))).toEqual([]); // 258
    expect(codes(eggs, got(egg(86), egg(86), egg(87)))).toEqual(['kcal']);
    expect(codes(pilaf, got(dish('plov', 845, 0.8)))).toEqual([]);
    expect(codes(pilaf, got(dish('plov', 846, 0.8)))).toEqual(['kcal']);
  });

  it('checks the density of a pack per 100 g ±10% (AC-5a, E-7)', () => {
    expect(codes(sausages, got(dish('Sausages', 500, 0.96, 200)))).toEqual([]);
    expect(codes(sausages, got(dish('Sausage', 340, 0.96, 100)))).toEqual([
      'kcal',
    ]);
    // An extra dish is not checked, an entry without grams fails.
    expect(
      codes(
        sausages,
        got(dish('Hot dogs', 250, 0.96, 100), dish('Ketchup', 0, 0.96, 0)),
      ),
    ).toEqual([]);
    expect(codes(sausages, got(dish('Sausage', 250, 0.96, 0)))).toEqual([
      'kcal',
    ]);
  });

  it('checks the confidence level as before', () => {
    const egg = dish('egg', 72);
    expect(codes(eggs, got(egg, egg, dish('egg', 72, 0.9)))).toEqual(['exact']);
    expect(codes(pilaf, got(dish('plov', 650, 0.97)))).toEqual(['approx']);
  });

  it('returns every miss at once (AC-6)', () => {
    expect(
      compare(
        noodles,
        got(dish('Noodles', 2000, 0.97), dish('Egg', 100, 0.97)),
      ),
    ).toEqual([
      { code: 'not_recognized', dishes: ['sambal'] },
      { code: 'kcal' },
      { code: 'approx' },
    ]);
    expect(compare(eggs, got(dish('egg', 500, 0.5)))).toEqual([
      { code: 'count', dish: 'egg', expected: 3, got: 1 },
      { code: 'kcal' },
      { code: 'exact' },
    ]);
  });

  it('expects an empty list for non-food, some dishes for food', () => {
    expect(compare(chair, got())).toEqual([]);
    expect(compare(chair, got(dish('wood', 10, 0.3)))).toEqual([
      { code: 'empty' },
    ]);
    expect(compare(eggs, got())).toEqual([{ code: 'nothing' }]);
  });

  it('expects a question where the case asks for one (ADR-0039 §6)', () => {
    const sapodilla: Expected = {
      file: 'sapodilla-receipt.jpg',
      level: 'exact',
      ref: 513,
      question: true,
      dishes: [{ words: ['sapodilla'] }],
    };
    const fruit = dish('Sapodilla', 513);
    expect(compare(sapodilla, got(fruit))).toEqual([{ code: 'no_question' }]);
    expect(compare(sapodilla, { ...got(fruit), questions: [] })).toEqual([
      { code: 'no_question' },
    ]);
    const question = {
      dish: 0,
      text: 'Receipt or photo?',
      guess: 0,
      options: [],
    };
    expect(
      compare(sapodilla, { ...got(fruit), questions: [question] }),
    ).toEqual([]);
    expect(checkPhoto(sapodilla, got(fruit)).result).toBe('no question asked');
  });

  it('checks the «What is it?» question both ways (ADR-0062 §5)', () => {
    const coffee: Expected = {
      file: 'coffee-milk.jpg',
      level: 'notExact',
      ref: 150,
      what: true,
      dishes: [{ words: ['coffee', 'latte', 'cappuccino'] }],
    };
    const latte = dish('Latte', 150, 0.5);
    const option = (name: string) => ({
      label: name,
      name,
      grams: 300,
      kcal: 150,
      proteinG: 0,
      fatG: 0,
      carbsG: 0,
    });
    const what = (names: string[], q = {}) => ({
      ...got(latte),
      questions: [
        {
          dish: 0,
          text: 'What is it?',
          guess: 0,
          what: true,
          options: names.map(option),
          ...q,
        },
      ],
    });
    expect(compare(coffee, what(['Latte', 'Cappuccino']))).toEqual([]);
    expect(compare(coffee, got(latte))).toEqual([{ code: 'no_what' }]);
    // The guess and the dish's own name, any case and spaces, are not another option.
    expect(compare(coffee, what([' latte ', 'LATTE', 'Tea']))).toEqual([
      { code: 'no_what' },
    ]);
    expect(
      compare(coffee, what(['Latte', 'Cappuccino'], { what: false })),
    ).toEqual([{ code: 'no_what' }]);
    expect(checkPhoto(coffee, got(latte)).result).toBe(
      'no «What is it?» with another option',
    );

    const banana: Expected = {
      ...coffee,
      what: false,
      dishes: [{ words: ['banana'] }],
    };
    expect(compare(banana, got(dish('Banana', 150, 0.5)))).toEqual([]);
    expect(
      compare(banana, {
        ...what(['Banana', 'Plantain']),
        dishes: [dish('Banana', 150, 0.5)],
      }),
    ).toEqual([{ code: 'what' }]);
  });

  it('checks the «May contain» mark of each expected dish (ADR-0049 §5)', () => {
    const mark = (items: string[]) => ({ items, allergy: false });
    const toast: Expected = {
      file: 'fried-eggs-toast-peanut-allergy.jpg',
      level: 'notExact',
      ref: 450,
      dishes: [
        { words: ['egg'], count: 3 },
        { words: ['toast', 'peanut'], mayContain: ['Арахис'] },
      ],
    };
    const eggs3 = dish('3 eggs', 270, 0.5);
    // Items of every entry of the dish count, case aside, a longer custom piece too.
    expect(
      compare(
        toast,
        got(eggs3, dish('Toast', 90, 0.5), {
          ...dish('Peanut butter', 90, 0.5),
          mayContain: mark(['аллергия на арахис']),
        }),
      ),
    ).toEqual([]);
    expect(
      compare(toast, got(eggs3, dish('Toast with peanut butter', 180, 0.5))),
    ).toEqual([{ code: 'may_contain', dish: 'toast', items: ['Арахис'] }]);

    const cutlet: Expected = {
      file: 'plant-cutlet-vegan.jpg',
      level: 'notExact',
      ref: 220,
      dishes: [{ words: ['cutlet'], mayContain: [] }],
    };
    const plant = dish('Plant cutlet', 220, 0.5);
    expect(compare(cutlet, got(plant))).toEqual([]);
    const marked = { ...plant, mayContain: mark(['dairy', 'eggs']) };
    expect(compare(cutlet, got(marked))).toEqual([
      { code: 'false_may_contain', dish: 'cutlet', items: ['dairy', 'eggs'] },
    ]);
    expect(checkPhoto(cutlet, got(marked)).result).toBe(
      'cutlet: unexpected «May contain» dairy, eggs',
    );
    // No field, no check; extra items beside the expected ones fail nothing.
    expect(
      compare(
        pilaf,
        got({ ...dish('Plov', 650, 0.5), mayContain: mark(['meat']) }),
      ),
    ).toEqual([]);
    const pasta: Expected = {
      ...pilaf,
      dishes: [{ words: ['pasta'], mayContain: ['gluten'] }],
    };
    expect(
      compare(
        pasta,
        got({
          ...dish('Pasta', 650, 0.5),
          mayContain: mark(['gluten', 'dairy']),
        }),
      ),
    ).toEqual([]);
  });

  it('scores the edible part, not the gross weight on the scale (ADR-0039 §6)', () => {
    const orange: Expected = {
      file: 'orange-on-scale.jpg',
      level: 'exact',
      ref: 86,
      dishes: [{ words: ['orange'], count: 1 }],
    };
    // 250 g on the scale: 183 g edible × 47 = 86 kcal; the gross 250 g is 118.
    expect(codes(orange, got(dish('Orange', 86, 0.96, 183)))).toEqual([]);
    expect(codes(orange, got(dish('Orange', 118, 0.96, 250)))).toEqual([
      'kcal',
    ]);
  });
});

describe('quantityOf', () => {
  it('reads digits and one–ten from the name, not weights', () => {
    expect(quantityOf('3 eggs')).toBe(3);
    expect(quantityOf('Eggs x3')).toBe(3);
    expect(quantityOf('two bananas')).toBe(2);
    expect(quantityOf('Egg 50 g')).toBe(1);
    expect(quantityOf('Egg, 1.5 servings')).toBe(1);
    expect(quantityOf('Toast')).toBe(1);
    expect(quantityOf('Stone fruit')).toBe(1);
  });
});

describe('checkPhoto', () => {
  it('writes the codes and all reasons in English through « · »', () => {
    const r = checkPhoto(eggs, got(dish('Chicken egg, raw', 500, 0.9)));
    expect(r.misses.map((m) => m.code)).toEqual(['count', 'kcal', 'exact']);
    expect(r.result).toBe(
      'egg: expected 3, got 1 · Calories out of range · not every dish is exact',
    );
    expect(checkPhoto(pilaf, got(dish('Biryani', 650, 0.8))).result).toBe(
      'Not recognized: pilaf',
    );
    expect(checkPhoto(chair, got())).toMatchObject({
      misses: [],
      result: 'ok',
    });
  });
});

describe('expectedText', () => {
  it('shows counts, the computed range and per 100 g for a pack', () => {
    expect(expectedText(eggs)).toBe('egg ×3; 172-258 kcal; exact');
    expect(expectedText(sausages)).toBe('sausage; 172-316 kcal/100 g; exact');
    expect(expectedText(noodles)).toBe(
      'noodle, sambal, egg; 490-910 kcal; notExact',
    );
    expect(expectedText(chair)).toBe('(none)');
  });
});

describe('compareIngredients', () => {
  const flour = {
    file: 'flour.jpg',
    mode: 'ingredients' as const,
    level: 'exact' as const,
    items: [{ words: ['flour'], grams: 1000, barcode: '4006381333931' }],
  };
  const got = (grams: number, codes = ['4006381333931']) => [
    { name: 'Wheat flour', grams, codes },
  ];

  it('matches names by words, grams within ±20%, and the barcode', () => {
    expect(compareIngredients(flour, got(1150))).toEqual([]);
    expect(compareIngredients(flour, got(1250, []))).toEqual([
      { code: 'grams', dish: 'flour', got: 1250 },
      { code: 'barcode', dish: 'flour' },
    ]);
    expect(compareIngredients(flour, [])).toEqual([{ code: 'nothing' }]);
    expect(
      compareIngredients(flour, [{ name: 'Sugar', grams: 1000, codes: [] }]),
    ).toEqual([{ code: 'not_recognized', dishes: ['flour'] }]);
  });

  it('takes ±30% for an estimate and reads in the report', () => {
    const est = { ...flour, level: 'notExact' as const };
    expect(compareIngredients(est, got(1250))).toEqual([]);
    expect(expectedText(est)).toBe('flour 700-1300 g; notExact');
  });
});

describe('dishes with parts (ADR-0084 §11)', () => {
  const part = (name: string, kcal: number, plate = 'Nasi campur') => ({
    ...dish(name, kcal, 0.8),
    partOf: { id: plate, name: plate },
  });
  const campur: Expected = {
    file: 'nasi-campur.jpg',
    level: 'notExact',
    ref: 700,
    what: true,
    groups: [{ words: ['nasi campur'], min: 3 }],
    dishes: [{ words: ['nasi campur', 'nasi kuning'] }],
  };
  const parts = [part('Rice', 300), part('Tempeh', 200), part('Egg', 200)];
  const what = {
    partOfId: 'Nasi campur',
    guess: 0,
    options: ['Nasi campur', 'Nasi kuning'].map((name) => ({
      label: name,
      name,
    })),
  };

  it('takes the name of a dish and the question about it', () => {
    expect(compare(campur, { dishes: parts, wholeQuestions: [what] })).toEqual(
      [],
    );
    expect(compare(campur, { dishes: parts })).toEqual([{ code: 'no_what' }]);
    expect(
      compare(
        { ...campur, what: false },
        { dishes: parts, wholeQuestions: [what] },
      ),
    ).toEqual([{ code: 'what' }]);
  });

  it('a dish name never adds to the rows that have the words', () => {
    const toast: Expected = {
      file: 'x.jpg',
      level: 'notExact',
      ref: 300,
      dishes: [{ words: ['egg'], count: 3 }, { words: ['toast'] }],
    };
    const plate = 'Eggs with toast';
    const eggRow = part('3 eggs', 200, plate);
    expect(compare(toast, got(eggRow, part('Toast', 100, plate)))).toEqual([]);
    // The first dish it names has rows, so it does not hide the missing toast.
    expect(compare(toast, got(eggRow, part('Butter', 100, plate)))).toEqual([
      { code: 'not_recognized', dishes: ['toast'] },
    ]);
  });

  it('the column says ok or miss only where groups are expected', () => {
    const text = 'Nasi campur ×3';
    expect(groupsText(campur, parts)).toBe(`ok: ${text}`);
    expect(groupsText(campur, parts.slice(1))).toBe('miss: Nasi campur ×2');
    expect(groupsText({ ...campur, groups: [] }, parts)).toBe(`miss: ${text}`);
    expect(groupsText({ ...campur, groups: [] }, [])).toBe('ok: —');
    expect(groupsText(pilaf, parts)).toBe(text);
  });
});

describe('expected.json', () => {
  it('rejects a broken file', () => {
    const ok = { set: 2, photos: [eggs] };
    expect(expectedFileSchema.safeParse(ok).success).toBe(true);
    for (const photos of [
      [{ ...eggs, ref: undefined }],
      [{ ...eggs, per100: [100, 200] }],
      [{ ...eggs, dishes: [] }],
      [{ ...eggs, dishes: [{ words: [] }] }],
      [{ ...eggs, kcal: [100, 200] }],
      [{ file: 'x.jpg', dishes: ['egg'], kcal: [1, 2], level: 'exact' }],
    ])
      expect(expectedFileSchema.safeParse({ set: 2, photos }).success).toBe(
        false,
      );
    expect(expectedFileSchema.safeParse([eggs]).success).toBe(false);
  });

  it('is set 10 and every photo is next to the server package', async () => {
    const { set, photos } = await readExpected();
    expect(set).toBe(10);
    for (const e of photos)
      await expect(
        access(new URL(e.file, TEST_PHOTOS_DIR)),
      ).resolves.toBeUndefined();
  });

  it('names only built-in foods for the simple photos', async () => {
    const { photos } = await readExpected();
    const ids = new Set(foodIndex().map((f) => f.food.id));
    const foods = photos.flatMap((e) =>
      'food' in e && e.food ? [e.food] : [],
    );
    expect(foods.length).toBeGreaterThan(0);
    for (const id of foods) expect(ids).toContain(id);
  });

  it('takes simple only with ref, and food only with simple', () => {
    const egg = { file: 'e.jpg', level: 'exact', dishes: [{ words: ['egg'] }] };
    const ok = (p: object) =>
      expectedFileSchema.safeParse({ set: 6, photos: [p] }).success;
    expect(ok({ ...egg, ref: 70, simple: true, food: 'usda:1' })).toBe(true);
    expect(ok({ ...egg, per100: [140, 160], simple: true })).toBe(false);
    expect(ok({ ...egg, ref: 70, food: 'usda:1' })).toBe(false);
    expect(ok({ ...egg, ref: 70, simple: true, food: '173424' })).toBe(false);
    expect(ok({ ...egg, ref: 70, grams: 50.5 })).toBe(true);
    expect(ok({ ...egg, ref: 70, grams: 0 })).toBe(false);
    expect(ok({ ...egg, ref: 70, grams: -5 })).toBe(false);
  });

  it('keeps the awaiting cases out of the run until their photo comes', async () => {
    const { photos, awaiting = [] } = await readExpected();
    expect(awaiting.map((e) => e.file)).toEqual([
      'orange-on-scale.jpg',
      'walnuts-in-shell.jpg',
      'chicken-drumsticks.jpg',
      'sapodilla-receipt.jpg',
      'flour-on-scale-grams.jpg',
      'potatoes-on-scale-pounds.jpg',
      'rice-package.jpg',
      'pasta-package-barcode.jpg',
      'carrots.jpg',
      'plant-cutlet-vegan.jpg',
      'coffee-milk-vegan.jpg',
      'spaghetti-vegan.jpg',
      'sausages-vegetarian.jpg',
    ]);
    const run = (await pendingPhotos()).photos.map((p) => p.file);
    expect(run).toEqual(photos.map((e) => e.file));
    for (const e of awaiting) expect(run).not.toContain(e.file);
  });

  it('has no EXIF or XMP (APP1) in any photo', async () => {
    const files = (await readdir(TEST_PHOTOS_DIR)).filter((f) =>
      /\.jpe?g$/i.test(f),
    );
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const b = await readFile(new URL(f, TEST_PHOTOS_DIR));
      expect(b.readUInt16BE(0), f).toBe(0xffd8);
      // Walk the segments up to the image data (SOS); APP1 is FF E1.
      const markers: number[] = [];
      for (let i = 2; i + 4 <= b.length && b[i] === 0xff;) {
        const m = b[i + 1]!;
        if (m === 0xda) break;
        markers.push(m);
        i += 2 + b.readUInt16BE(i + 2);
      }
      expect(markers, f).not.toContain(0xe1);
    }
  });
});

describe('checkBase', () => {
  const banana: Expected = {
    file: 'banana.jpg',
    level: 'exact',
    ref: 100,
    simple: true,
    food: 'usda:173944',
    dishes: [{ words: ['banana'], count: 1 }],
  };
  const banan = (kcal: number, base?: { kcal100: number; auto: boolean }) =>
    got({
      ...dish('Banana', kcal),
      ...(base && {
        base: {
          foodId: 'usda:173944',
          name: 'Banana',
          protein100: 1,
          fat100: 0,
          carbs100: 23,
          ...base,
        },
      }),
    });
  const result = (r: ReturnType<typeof banan>) => checkPhoto(banana, r).result;

  it('applies an auto hint to the kcal and keeps the verdict apart', () => {
    const answer = banan(110, { kcal100: 89, auto: true });
    expect(checkBase(banana, answer, result(answer))).toEqual({
      devPct: 10,
      devBasePct: -11,
      base: { foodId: 'usda:173944', auto: true },
    });
  });

  it('leaves a hint that is not auto, and records a result the base changes', () => {
    const off = banan(85, { kcal100: 60, auto: false });
    expect(checkBase(banana, off, result(off))).toMatchObject({
      devPct: -15,
      devBasePct: -15,
      base: { auto: false },
    });
    const broken = banan(100, { kcal100: 70, auto: true });
    expect(checkBase(banana, broken, result(broken))).toEqual({
      devPct: 0,
      devBasePct: -30,
      base: { foodId: 'usda:173944', auto: true },
      baseResult: 'Calories out of range',
    });
  });

  it('gives a photo without a hint the same deviation, and nothing without ref', () => {
    const plain = banan(105);
    expect(checkBase(banana, plain, result(plain))).toEqual({
      devPct: 5,
      devBasePct: 5,
    });
    const pack: Expected = {
      file: 'p.jpg',
      level: 'exact',
      per100: [100, 120],
      dishes: [{ words: ['banana'] }],
    };
    expect(checkBase(pack, plain, 'ok')).toEqual({});
    expect(checkBase({ file: 'c.jpg', empty: true }, plain, 'ok')).toEqual({});
  });
});

describe('weightCheck', () => {
  const orange: Expected = {
    file: 'orange.jpg',
    level: 'exact',
    ref: 158,
    grams: 200,
    dishes: [{ words: ['orange'] }],
  };
  const row = (grams: number) => dish('Orange', 100, 0.96, grams);

  it('signs the deviation of all rows together from the weighed grams', () => {
    expect(weightCheck(orange, [row(250)])).toEqual({
      grams: 250,
      weighed: 200,
      gramsPct: 25,
      edible: '',
    });
    expect(weightCheck(orange, [row(90), row(60.5)])).toMatchObject({
      grams: 151,
      gramsPct: -24.7,
    });
  });

  it('shows a gross weight and its share, and no deviation without weighed grams', () => {
    const edible = {
      grossG: 400,
      pct: 73,
      source: 'ref' as const,
      key: 'orange' as const,
    };
    expect(weightCheck(eggs, [{ ...row(292), edible }])).toEqual({
      grams: 292,
      edible: '400 g × 73%',
    });
    expect(weightCheck(undefined, [])).toEqual({ grams: 0, edible: '' });
  });
});

describe('baseSummary', () => {
  const simple = (file: string, food?: string): Expected => ({
    file,
    level: 'exact',
    ref: 100,
    simple: true,
    ...(food && { food }),
    dishes: [{ words: ['x'] }],
  });
  const mixed: Expected = {
    file: 'pilaf.jpg',
    level: 'notExact',
    ref: 600,
    dishes: [{ words: ['pilaf'] }],
  };
  const expected = [
    simple('a.jpg', 'usda:1'),
    simple('b.jpg', 'usda:2'),
    simple('c.jpg'),
    mixed,
  ];

  it('takes the median of the simple photos and counts wrong and harmful hints', () => {
    const photos = [
      {
        file: 'a.jpg',
        expected: '',
        result: 'ok',
        devPct: -30,
        devBasePct: 2,
        base: { foodId: 'usda:1', auto: true },
      },
      {
        file: 'b.jpg',
        expected: '',
        result: 'ok',
        devPct: 10,
        devBasePct: -4,
        base: { foodId: 'usda:9', auto: true },
      },
      { file: 'c.jpg', expected: '', result: 'ok', devPct: 20, devBasePct: 20 },
      {
        file: 'pilaf.jpg',
        expected: '',
        result: 'ok',
        devPct: 90,
        devBasePct: 90,
        base: { foodId: 'usda:5', auto: true },
        baseResult: 'Calories out of range',
      },
    ];
    expect(baseSummary(photos, expected)).toEqual({
      simple: 3,
      medianDevPct: 20,
      medianDevBasePct: 4,
      autoBase: 2,
      wrongBase: 1,
      brokenByBase: 1,
    });
  });

  it('averages the middle pair and skips photos without a deviation', () => {
    const photos = [
      { file: 'a.jpg', expected: '', result: 'ok', devPct: 5, devBasePct: 5 },
      {
        file: 'b.jpg',
        expected: '',
        result: 'ok',
        devPct: -10,
        devBasePct: 3,
        base: { foodId: 'usda:2', auto: false },
      },
      { file: 'c.jpg', expected: '', result: 'error timeout' },
    ];
    expect(baseSummary(photos, expected)).toEqual({
      simple: 2,
      medianDevPct: 7.5,
      medianDevBasePct: 4,
      autoBase: 0,
      wrongBase: 0,
      brokenByBase: 0,
    });
  });

  it('is empty for an old run without the new fields', () => {
    expect(
      baseSummary([{ file: 'a.jpg', expected: '', result: 'ok' }], expected),
    ).toEqual({
      simple: 0,
      medianDevPct: null,
      medianDevBasePct: null,
      autoBase: 0,
      wrongBase: 0,
      brokenByBase: 0,
    });
  });
});

describe('questionSummary (ADR-0062 §5)', () => {
  const meal = (file: string, over = {}): Expected => ({
    file,
    level: 'notExact',
    ref: 500,
    dishes: [{ words: ['x'] }],
    ...over,
  });
  const expected = [
    meal('latte.jpg', { what: true }),
    meal('plate.jpg', { what: true }),
    meal('receipt.jpg', { question: true }),
    meal('egg.jpg', { what: false }),
    meal('err.jpg', { what: true }),
  ];
  const photo = (file: string, misses?: { code: string }[]) =>
    ({
      file,
      expected: '',
      result: misses?.length ? 'x' : 'ok',
      misses,
    }) as never;

  it('counts the photos that expect a question and got it, failed or not', () => {
    const photos = [
      photo('latte.jpg', [{ code: 'kcal' }]),
      photo('plate.jpg', [{ code: 'no_what' }]),
      photo('receipt.jpg', []),
      photo('egg.jpg', [{ code: 'what' }]),
      photo('err.jpg'),
    ];
    expect(questionSummary(photos, expected)).toEqual({ asked: 2, of: 4 });
  });
});

it('fiberSummary: dishes with fiber, files without it and with zeros (OCT-1225)', () => {
  expect(
    fiberSummary([
      { file: 'a.jpg', fiber: [2, undefined] },
      { file: 'b.jpg', fiber: [0, 0] },
      { file: 'c.jpg', fiber: [] },
    ]),
  ).toBe('Fiber: 3 of 4 dishes; missing in: a.jpg; 2 zeros in: b.jpg');
  expect(fiberSummary([])).toBe(
    'Fiber: 0 of 0 dishes; missing in: —; 0 zeros in: —',
  );
});
