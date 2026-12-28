import { describe, expect, it } from 'vitest';
import { sumDay } from '../diary/summarize.js';
import {
  BUILTIN_DRINKS,
  drinkEntryInputSchema,
  drinkEntryPatchSchema,
  editEntry,
  drinkInputSchema,
  drinkFromRecognized,
  drinkKeySchema,
  drinkRowOrder,
  entryFrom,
  favoriteDrinksSchema,
  looksLikeDrink,
  drinkNameTaken,
  findOwnDrink,
  photoDrinkHint,
  recipeDrinkEntry,
  waterGoalOn,
  waterGoalSchema,
  waterOfDay,
  type DrinkEntry,
  type DrinkEntryLike,
} from './drinks.js';

const builtin = (key: string) => BUILTIN_DRINKS.find((d) => d.key === key)!;

const entry = (
  drinkKey: string,
  over: Partial<DrinkEntryLike> = {},
): DrinkEntryLike => ({
  drinkKey,
  date: '2026-11-26',
  ml: 250,
  countsWater: true,
  kcal: 0,
  proteinG: 0,
  fatG: 0,
  carbsG: 0,
  ...over,
});

describe('BUILTIN_DRINKS', () => {
  it('has the eight drinks of AC-3.1, water first, zero-kcal water, tea and coffee', () => {
    expect(BUILTIN_DRINKS.map((d) => d.key)).toEqual([
      'water',
      'tea',
      'coffee',
      'coffee_milk',
      'juice',
      'milk',
      'soda',
      'kefir',
    ]);
    for (const k of ['water', 'tea', 'coffee'])
      expect(Object.values(builtin(k).per100)).toEqual([0, 0, 0, 0]);
  });
});

describe('entryFrom', () => {
  it('snapshots ml × per 100 ml / 100, rounded to 0.1', () => {
    expect(entryFrom(builtin('milk'), 333)).toEqual({
      illustration: 'dairy',
      ml: 333,
      countsWater: true,
      kcal: 173.2,
      proteinG: 9.3,
      fatG: 8.3,
      carbsG: 15.7,
    });
  });

  it('keeps the name and countsWater of an own drink', () => {
    const own = {
      name: 'Beer',
      illustration: 'drinks-wine' as const,
      per100: { kcal: 43, proteinG: 0.5, fatG: 0, carbsG: 3.6 },
      countsWater: false,
    };
    expect(entryFrom(own, 500)).toMatchObject({
      name: 'Beer',
      countsWater: false,
      kcal: 215,
    });
  });

  it('gives zeros for water', () => {
    expect(entryFrom(builtin('water'), 250)).toMatchObject({
      kcal: 0,
      proteinG: 0,
      fatG: 0,
      carbsG: 0,
    });
  });
});

describe('waterOfDay', () => {
  it('sums live entries that count as water', () => {
    expect(
      waterOfDay([
        entry('water'),
        entry('coffee', { ml: 100 }),
        entry('custom:1', { ml: 500, countsWater: false }),
        entry('water', { ml: 400, deleted: true }),
      ]),
    ).toBe(350);
    expect(waterOfDay([])).toBe(0);
  });
});

describe('waterGoalOn', () => {
  const goals = [
    { fromDate: '2026-11-10', goalMl: 2500 },
    { fromDate: '2026-11-20', goalMl: null },
    { fromDate: '2026-11-25', goalMl: 3000 },
  ];

  it('takes the latest row on or before the day', () => {
    expect(waterGoalOn(goals, '2026-11-10', 'male')).toBe(2500);
    expect(waterGoalOn(goals, '2026-11-15', 'male')).toBe(2500);
    expect(waterGoalOn(goals, '2026-11-26', 'male')).toBe(3000);
  });

  it('falls back to the reference by sex before any row or on a reset', () => {
    expect(waterGoalOn(goals, '2026-11-01', 'female')).toBe(1600);
    expect(waterGoalOn(goals, '2026-11-22', 'female')).toBe(1600);
    expect(waterGoalOn(goals, '2026-11-22', 'male')).toBe(2000);
    expect(waterGoalOn([], '2026-11-22', null)).toBe(2000);
  });
});

describe('drinkRowOrder', () => {
  const today = '2026-11-26';

  it('puts water first, then by use in the last 30 days, ties in the built-in order', () => {
    expect(
      drinkRowOrder({
        entries: [
          entry('kefir'),
          entry('kefir', { date: '2026-10-28' }), // today-29: counts
          entry('milk'),
          entry('custom:2'),
          entry('custom:2'),
          entry('custom:2', { date: '2026-10-27' }), // today-30: too old
          entry('custom:2', { deleted: true }),
          entry('soda', { date: '2026-11-27' }), // future: not counted
        ],
        customDrinks: [{ id: 2 }, { id: 1 }],
        recipeDrinks: [],
        hidden: [],
        favorites: [],
        today,
      }),
    ).toEqual([
      'water',
      'kefir',
      'custom:2',
      'milk',
      'tea',
      'coffee',
      'coffee_milk',
      'juice',
      'soda',
      'custom:1',
    ]);
  });

  it('leaves out hidden built-ins and deleted own drinks, never water', () => {
    expect(
      drinkRowOrder({
        entries: [entry('tea'), entry('custom:3')],
        customDrinks: [{ id: 3, deleted: true }],
        recipeDrinks: [],
        hidden: ['water', 'tea', 'coffee', 'juice', 'milk', 'soda', 'kefir'],
        favorites: [],
        today,
      }),
    ).toEqual(['water', 'coffee_milk']);
  });
});

describe('sumDay with drinks', () => {
  const meal = { kcal: 500, proteinG: 20, fatG: 10, carbsG: 60 };

  it('adds drink entries to the day; without drinks nothing changes', () => {
    const latte = entryFrom(builtin('coffee_milk'), 250);
    expect(sumDay([meal])).toEqual(meal);
    expect(sumDay([meal, latte, entryFrom(builtin('water'), 500)])).toEqual({
      kcal: 575,
      proteinG: 23.8,
      fatG: 13.3,
      carbsG: 66,
    });
  });
});

describe('schemas', () => {
  const base = {
    clientId: '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e',
    date: '2026-11-26',
    takenAt: '2026-11-26T09:00:00+03:00',
  };

  it('accepts 10–2000 whole ml and a built-in or own key', () => {
    for (const ml of [10, 2000])
      expect(
        drinkEntryInputSchema.safeParse({ ...base, ml, drinkKey: 'tea' })
          .success,
      ).toBe(true);
    expect(
      drinkEntryInputSchema.safeParse({
        ...base,
        ml: 250,
        drinkKey: 'custom:7',
      }).success,
    ).toBe(true);
    for (const ml of [9, 2001, 250.5])
      expect(
        drinkEntryInputSchema.safeParse({ ...base, ml, drinkKey: 'tea' })
          .success,
      ).toBe(false);
    for (const drinkKey of ['wine', 'custom:0', 'custom:x'])
      expect(
        drinkEntryInputSchema.safeParse({ ...base, ml: 250, drinkKey }).success,
      ).toBe(false);
  });

  it('checks micros against the volume (OCT-1114)', () => {
    const entry = (ml: number, vitDMcg: number) =>
      drinkEntryInputSchema.safeParse({
        ...base,
        ml,
        drinkKey: 'juice',
        micros: { vitDMcg },
      });
    expect(entry(50, 12_500).error?.issues[0]?.path).toEqual([
      'micros',
      'vitDMcg',
    ]);
    expect(entry(50, 5).success).toBe(true);
    const patch = (p: object) => drinkEntryPatchSchema.safeParse(p).success;
    expect(patch({ ml: 50, micros: { vitDMcg: 12_500 } })).toBe(false);
    // Without `ml` the route checks against the stored volume.
    expect(patch({ micros: { vitDMcg: 12_500 } })).toBe(true);
  });

  it('takes a photo snapshot instead of a key, never both or neither', () => {
    const photo = {
      name: 'Orange juice',
      illustration: 'drinks',
      kcal: 112,
      proteinG: 1.7,
      fatG: 0.5,
      carbsG: 26,
      countsWater: true,
    };
    expect(
      drinkEntryInputSchema.safeParse({ ...base, ml: 250, photo }).success,
    ).toBe(true);
    expect(
      drinkEntryInputSchema.safeParse({
        ...base,
        ml: 250,
        photo,
        drinkKey: 'juice',
      }).success,
    ).toBe(false);
    expect(drinkEntryInputSchema.safeParse({ ...base, ml: 250 }).success).toBe(
      false,
    );
  });

  it("bounds an own drink's snapshot like a photo one", () => {
    const snapshot = {
      name: 'Shake',
      illustration: 'dairy',
      kcal: 20000,
      proteinG: 2000,
      fatG: 0,
      carbsG: 0,
      countsWater: false,
    };
    const parse = (s: object) =>
      drinkEntryInputSchema.safeParse({
        ...base,
        ml: 250,
        drinkKey: 'custom:1',
        snapshot: s,
      }).success;
    expect(parse(snapshot)).toBe(true);
    expect(parse({ ...snapshot, kcal: 20001 })).toBe(false);
    expect(parse({ ...snapshot, proteinG: -1 })).toBe(false);
  });

  it('checks the own drink and the water goal ranges', () => {
    const drink = {
      name: '  My latte  ',
      illustration: 'coffee',
      kcal: 1000,
      proteinG: 0,
      fatG: 100,
      carbsG: 0,
      countsWater: true,
    };
    expect(drinkInputSchema.parse(drink).name).toBe('My latte');
    expect(drinkInputSchema.safeParse({ ...drink, name: ' ' }).success).toBe(
      false,
    );
    expect(
      drinkInputSchema.safeParse({ ...drink, name: 'x'.repeat(41) }).success,
    ).toBe(false);
    expect(drinkInputSchema.safeParse({ ...drink, kcal: 1001 }).success).toBe(
      false,
    );
    expect(drinkInputSchema.safeParse({ ...drink, fatG: -1 }).success).toBe(
      false,
    );
    for (const v of [500, 6000, null])
      expect(waterGoalSchema.safeParse(v).success).toBe(true);
    for (const v of [499, 6001, 1500.5])
      expect(waterGoalSchema.safeParse(v).success).toBe(false);
  });
});

describe('ADR-0046 helpers', () => {
  const today = '2026-11-26';

  it('accepts recipe keys and checks favourites', () => {
    expect(drinkKeySchema.safeParse('recipe:7').success).toBe(true);
    expect(drinkKeySchema.safeParse('recipe:0').success).toBe(false);
    expect(drinkKeySchema.safeParse('dish:7').success).toBe(false);
    const fav = (v: unknown) => favoriteDrinksSchema.safeParse(v).success;
    expect(fav(['tea', 'custom:1', 'recipe:2'])).toBe(true);
    expect(fav(['water'])).toBe(false);
    expect(fav(['tea', 'tea'])).toBe(false);
    expect(fav(['custom:x'])).toBe(false);
    expect(fav(Array.from({ length: 21 }, (_, i) => `custom:${i + 1}`))).toBe(
      false,
    );
  });

  it('turns a recognised item into per 100 ml, no volume → null (E-2)', () => {
    const item = {
      name: ' Smoothie ',
      kcal: 150,
      proteinG: 3,
      fatG: 1,
      carbsG: 33.3,
    };
    expect(drinkFromRecognized({ ...item, ml: 300 })).toEqual({
      name: 'Smoothie',
      illustration: 'drinks',
      countsWater: true,
      kcal: 50,
      proteinG: 1,
      fatG: 0.3,
      carbsG: 11.1,
      defaultMl: 300,
    });
    expect(drinkFromRecognized({ ...item, ml: 0 })).toBeNull();
    expect(drinkFromRecognized({ ...item, ml: null })).toBeNull();
  });

  it('ADR-0051 §6: an alcoholic drink is not water', () => {
    const beer = {
      name: 'Beer',
      kcal: 215,
      proteinG: 2.5,
      fatG: 0,
      carbsG: 18,
    };
    const d = drinkFromRecognized({ ...beer, ml: 500, countsWater: false });
    expect(d?.countsWater).toBe(false);
  });

  describe('recipeDrinkEntry', () => {
    const ing = (grams: number, kcal: number) => ({
      grams,
      kcal,
      proteinG: 0,
      fatG: 0,
      carbsG: 0,
    });
    const recipe = {
      id: 4,
      name: 'Lemonade',
      cookedG: null,
      servings: 4,
      ingredients: [ing(1000, 400)],
    };

    it('logs one serving in ml with the per 100 g snapshot', () => {
      expect(recipeDrinkEntry(recipe, 300)).toEqual({
        drinkKey: 'recipe:4',
        name: 'Lemonade',
        illustration: 'drinks',
        ml: 250,
        countsWater: true,
        kcal: 100,
        proteinG: 0,
        fatG: 0,
        carbsG: 0,
      });
    });

    it('without servings uses the last ml, else 250', () => {
      const none = { ...recipe, servings: null };
      expect(recipeDrinkEntry(none, 330)?.ml).toBe(330);
      expect(recipeDrinkEntry(none, null)?.ml).toBe(250);
    });

    it('caps at 2000 ml and refuses under 10', () => {
      expect(recipeDrinkEntry({ ...recipe, servings: 1 }, null)).toMatchObject({
        ml: 1000,
      });
      expect(
        recipeDrinkEntry({ ...recipe, cookedG: 5000, servings: 1 }, null)?.ml,
      ).toBe(2000);
      expect(recipeDrinkEntry({ ...recipe, servings: 100 }, null)).toEqual(
        expect.objectContaining({ ml: 10 }),
      );
      expect(
        recipeDrinkEntry({ ...recipe, cookedG: 900, servings: 100 }, null),
      ).toBeNull();
    });
  });

  it('looksLikeDrink: ml make at least half the raw weight', () => {
    expect(
      looksLikeDrink([
        { grams: 500, unit: 'ml' },
        { grams: 500, unit: 'g' },
      ]),
    ).toBe(true);
    expect(looksLikeDrink([{ grams: 400, unit: 'ml' }, { grams: 600 }])).toBe(
      false,
    );
    expect(looksLikeDrink([])).toBe(false);
  });

  it('orders favourites first, then recipes by use, skipping hidden and deleted', () => {
    expect(
      drinkRowOrder({
        entries: [entry('recipe:5'), entry('recipe:5'), entry('custom:1')],
        customDrinks: [{ id: 1 }, { id: 2, deleted: true }],
        recipeDrinks: [{ id: 6 }, { id: 5 }, { id: 9, deleted: true }],
        hidden: ['tea', 'coffee', 'coffee_milk', 'juice', 'milk', 'soda'],
        favorites: [
          'recipe:6',
          'water',
          'custom:2',
          'tea',
          'kefir',
          'recipe:9',
        ],
        today,
      }),
    ).toEqual(['water', 'recipe:6', 'kefir', 'recipe:5', 'custom:1']);
  });

  it('breaks ties: built-ins, own drinks by id, then recipes by id', () => {
    expect(
      drinkRowOrder({
        entries: [],
        customDrinks: [{ id: 3 }],
        recipeDrinks: [{ id: 2 }, { id: 1 }],
        hidden: ['tea', 'coffee', 'coffee_milk', 'juice', 'milk', 'soda'],
        favorites: [],
        today,
      }),
    ).toEqual(['water', 'kefir', 'custom:3', 'recipe:1', 'recipe:2']);
  });

  describe('findOwnDrink', () => {
    it('compares by `nameKey` of the first 40 characters, skips deleted', () => {
      const long = 'x'.repeat(40);
      const drinks = [
        { id: 1, name: 'Magic coffee' },
        { id: 2, name: long },
        { id: 3, name: 'Kvass', deleted: true },
      ];
      expect(findOwnDrink(' MAGIC  coffee ', drinks)?.id).toBe(1);
      expect(findOwnDrink(`${long} with milk`, drinks)?.id).toBe(2);
      expect(findOwnDrink('Kvass', drinks)).toBeUndefined();
      expect(findOwnDrink('Magic', drinks)).toBeUndefined();
    });

    it('takes the last changed of several, then the larger id', () => {
      const name = 'Latte';
      const pick = (...drinks: { id: number; updatedAt?: number }[]) =>
        findOwnDrink(
          name,
          drinks.map((x) => ({ ...x, name })),
        )?.id;
      expect(pick({ id: 1, updatedAt: 5 }, { id: 2, updatedAt: 4 })).toBe(1);
      expect(pick({ id: 1, updatedAt: 5 }, { id: 2 })).toBe(1);
      expect(pick({ id: 1 }, { id: 2 })).toBe(2);
    });
  });

  it('drinkNameTaken: another drink has the name, unless the edited one keeps its own', () => {
    const a = { id: 1, name: 'Latte' };
    const b = { id: 2, name: 'LATTE' };
    const c = { id: 3, name: 'Квас' };
    expect(drinkNameTaken('квас ', [a, c])).toBe(c);
    expect(drinkNameTaken('Mocha', [a, c])).toBeUndefined();
    expect(drinkNameTaken('latte', [a, b], a)).toBeUndefined();
    expect(drinkNameTaken('квас', [a, c], a)).toBe(c);
    expect(drinkNameTaken('квас', [{ ...c, deleted: true }])).toBeUndefined();
  });

  describe('photoDrinkHint', () => {
    const photo = (name: string, over = {}) => ({
      drinkKey: null,
      date: today,
      name,
      ...over,
    });

    it('suggests a photo drink logged 3 times in 30 days, not 2', () => {
      const two = [photo('Matcha latte'), photo(' matcha LATTE ')];
      expect(photoDrinkHint(two, [], today)).toBeNull();
      expect(
        photoDrinkHint(
          [
            ...two,
            photo('Matcha latte', { date: '2026-10-27' }), // too old
            photo('Matcha latte', { deleted: true }),
            { drinkKey: 'tea', date: today, name: 'Matcha latte' },
          ],
          [],
          today,
        ),
      ).toBeNull();
      expect(photoDrinkHint([...two, photo('Matcha latte ')], [], today)).toBe(
        'Matcha latte',
      );
    });

    it('stays quiet once the drink is saved, unless the own one is deleted', () => {
      const three = [photo('Kvass'), photo('Kvass'), photo('kvass')];
      expect(photoDrinkHint(three, [{ name: 'KVASS' }], today)).toBeNull();
      expect(
        photoDrinkHint(three, [{ name: 'Kvass', deleted: true }], today),
      ).toBe('kvass');
    });
  });
});

describe('drinkEntryPatchSchema', () => {
  it('needs at least one edited field', () => {
    expect(drinkEntryPatchSchema.safeParse({}).success).toBe(false);
    expect(drinkEntryPatchSchema.safeParse({ ml: 300 }).success).toBe(true);
    expect(
      drinkEntryPatchSchema.safeParse({ countsWater: false }).success,
    ).toBe(true);
  });

  it('takes a snapshot only with a drink key, and no date', () => {
    const snapshot = {
      name: 'Kvass',
      illustration: 'drinks',
      kcal: 27,
      proteinG: 0.2,
      fatG: 0,
      carbsG: 5.2,
      countsWater: true,
    };
    expect(drinkEntryPatchSchema.safeParse({ snapshot }).success).toBe(false);
    expect(
      drinkEntryPatchSchema.safeParse({ drinkKey: 'custom:3', snapshot })
        .success,
    ).toBe(true);
    expect(
      drinkEntryPatchSchema.safeParse({ ml: 300, date: '2026-12-05' }).success,
    ).toBe(false);
    expect(drinkEntryPatchSchema.safeParse({ ml: 5 }).success).toBe(false);
  });

  it('lets POST override the snapshot flag', () => {
    const r = drinkEntryInputSchema.parse({
      clientId: '7c1f8d8e-2b1a-4c1e-9a55-0f2b4c8e1d01',
      date: '2026-12-05',
      takenAt: '2026-12-05T08:00:00.000Z',
      ml: 250,
      drinkKey: 'juice',
      countsWater: false,
    });
    expect(r.countsWater).toBe(false);
  });
});

describe('editEntry', () => {
  const juice: DrinkEntry = {
    clientId: '7c1f8d8e-2b1a-4c1e-9a55-0f2b4c8e1d01',
    date: '2026-12-05',
    takenAt: '2026-12-05T08:00:00.000Z',
    drinkKey: 'juice',
    deleted: false,
    ...entryFrom(BUILTIN_DRINKS[4], 250),
  };

  it('scales kcal and macros from the entry snapshot, to 0.1', () => {
    const e = editEntry(juice, { ml: 333 });
    expect(e).toMatchObject({
      ml: 333,
      kcal: 149.9, // 112.5 × 333 / 250 = 149.85
      proteinG: 1.7,
      fatG: 0.4,
      carbsG: 34.6,
      drinkKey: 'juice',
      illustration: 'drinks',
      date: juice.date,
    });
  });

  it('scales micros with ml; a new drink drops micros and barcode; the patch wins', () => {
    const scanned = {
      ...juice,
      micros: {
        vitCMg: 50,
        known: { vitCMg: 0.5 },
        label: ['vitCMg' as const],
      },
      barcode: '4006381333931',
    };
    expect(editEntry(scanned, { ml: 500 })).toMatchObject({
      micros: { vitCMg: 100, known: { vitCMg: 0.5 }, label: ['vitCMg'] },
      barcode: '4006381333931',
    });
    const milk = editEntry(
      scanned,
      { drinkKey: 'milk' },
      entryFrom(BUILTIN_DRINKS[5], 250),
    );
    expect(milk).not.toHaveProperty('micros');
    expect(milk).not.toHaveProperty('barcode');
    const reset = editEntry(scanned, { micros: null, barcode: null });
    expect(reset).not.toHaveProperty('micros');
    expect(reset).not.toHaveProperty('barcode');
    expect(
      editEntry(scanned, { ml: 500, micros: { calciumMg: 10 } }).micros,
    ).toEqual({ calciumMg: 10 });
    expect(editEntry(juice, { ml: 500 })).not.toHaveProperty('micros');
  });

  it('changes the drink keeping ml and takenAt', () => {
    const e = editEntry(
      juice,
      { drinkKey: 'milk' },
      entryFrom(BUILTIN_DRINKS[5], 250),
    );
    expect(e).toMatchObject({
      drinkKey: 'milk',
      ml: 250,
      takenAt: juice.takenAt,
      illustration: 'dairy',
      kcal: 130,
    });
  });

  it('drops the old name when the new drink is built-in', () => {
    const own = { ...juice, drinkKey: 'custom:3', name: 'Kvass' };
    const e = editEntry(
      own,
      { drinkKey: 'water' },
      entryFrom(BUILTIN_DRINKS[0], 250),
    );
    expect('name' in e).toBe(false);
  });

  it('takes the flag from the patch over the drink', () => {
    const e = editEntry(
      juice,
      { drinkKey: 'milk', countsWater: false },
      entryFrom(BUILTIN_DRINKS[5], 250),
    );
    expect(e.countsWater).toBe(false);
    expect(editEntry(juice, { takenAt: '2026-12-05T09:30:00.000Z' })).toEqual({
      ...juice,
      takenAt: '2026-12-05T09:30:00.000Z',
    });
  });

  it('edits a photo entry by its own snapshot', () => {
    const beer: DrinkEntry = {
      ...juice,
      drinkKey: null,
      name: 'Beer',
      kcal: 215,
      proteinG: 2.5,
      fatG: 0,
      carbsG: 18,
      ml: 500,
    };
    expect(editEntry(beer, { ml: 330, countsWater: false })).toEqual({
      ...beer,
      ml: 330,
      kcal: 141.9,
      proteinG: 1.7,
      fatG: 0,
      carbsG: 11.9,
      countsWater: false,
    });
  });

  it('keeps the snapshot when the same drink key comes back', () => {
    const e = editEntry(juice, { drinkKey: 'juice', ml: 500 });
    expect(e.kcal).toBe(225);
  });
});
