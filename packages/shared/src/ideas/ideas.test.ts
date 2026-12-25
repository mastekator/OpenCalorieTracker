import { describe, expect, it } from 'vitest';
import type { FridgeItem } from '../fridge/fridge.js';
import {
  ideaTotals,
  mealIdeasRequestSchema,
  rankIdeas,
  rankOwn,
  topProteinOf,
  type MealIdeaModel,
} from './ideas.js';

/** One-ingredient idea: `grams` of a food with `kcal` and `proteinG` per 100 g. */
const idea = (
  name: string,
  grams: number,
  kcal = 100,
  proteinG = 0,
): MealIdeaModel => ({
  name,
  steps: ['Cook'],
  ingredients: [
    {
      name,
      grams,
      per100: { kcal, proteinG, fatG: 0, carbsG: 0 },
      fridge: null,
    },
  ],
  servings: null,
  named: null,
});
const names = (xs: { name: string }[]) => xs.map((x) => x.name);

describe('ideaTotals', () => {
  it('sums grams × per 100 g; 0 g counts as nothing', () => {
    expect(
      ideaTotals({
        ingredients: [
          {
            name: 'a',
            grams: 200,
            per100: { kcal: 100, proteinG: 10, fatG: 5, carbsG: 2 },
          },
          {
            name: 'b',
            grams: 0,
            per100: { kcal: 500, proteinG: 1, fatG: 1, carbsG: 1 },
          },
        ],
      }),
    ).toEqual({ kcal: 200, proteinG: 20, fatG: 10, carbsG: 4 });
  });

  it('is null for no ingredients, a bad per 100 g or bad grams', () => {
    expect(ideaTotals({ ingredients: [] })).toBeNull();
    expect(ideaTotals(idea('x', 100, 1000))).toBeNull();
    expect(ideaTotals(idea('x', -1))).toBeNull();
  });
});

describe('rankIdeas', () => {
  it('keeps an idea at exactly remaining × 1.15 and drops one just over', () => {
    const r = rankIdeas([idea('fits', 460), idea('over', 461)], { kcal: 400 });
    expect(names(r)).toEqual(['fits']);
    expect(r[0]!.left).toEqual({ kcal: -60 });
  });

  it('drops ideas over the 900 kcal cap', () => {
    expect(
      names(rankIdeas([idea('a', 900), idea('b', 950)], { kcal: 1500 })),
    ).toEqual(['a']);
  });

  it('drops an idea with a bad per 100 g', () => {
    expect(
      names(
        rankIdeas([idea('bad', 100, 1000), idea('ok', 300)], { kcal: 500 }),
      ),
    ).toEqual(['ok']);
  });

  it('puts the idea closer to the protein left first and marks the top protein one', () => {
    const r = rankIdeas([idea('low', 500, 100, 2), idea('high', 500, 100, 7)], {
      kcal: 500,
      proteinG: 40,
    });
    expect(names(r)).toEqual(['high', 'low']);
    expect(r.map((x) => x.topProtein)).toEqual([true, false]);
  });

  it('macro excess does not drop an idea', () => {
    expect(
      rankIdeas([idea('a', 400, 100, 20)], { kcal: 500, proteinG: 10 }),
    ).toHaveLength(1);
  });

  it('ranks by kcal only when the norm has no macros (E-3)', () => {
    const r = rankIdeas([idea('far', 200, 100, 20), idea('near', 480)], {
      kcal: 500,
    });
    expect(names(r)).toEqual(['near', 'far']);
    expect(r[0]!.left).toEqual({ kcal: 20 });
    expect(r.map((x) => x.topProtein)).toEqual([false, true]);
  });

  it('treats a negative nutrient left as 0', () => {
    const r = rankIdeas([idea('a', 300, 100, 10)], {
      kcal: 500,
      proteinG: -15,
    });
    expect(r[0]!.left?.proteinG).toBe(-30);
  });

  it('drops everything with kcal when no kcal are left', () => {
    expect(rankIdeas([idea('a', 100)], { kcal: 0 })).toEqual([]);
  });
});

describe('rankIdeas penalty (ADR-0054 §2a)', () => {
  /** One serving with these totals: 400 g of a food with a quarter of them per 100 g. */
  const dish = (
    name: string,
    kcal: number,
    proteinG: number,
    fatG: number,
    carbsG: number,
  ): MealIdeaModel => ({
    name,
    steps: ['Cook'],
    ingredients: [
      {
        name,
        grams: 400,
        per100: {
          kcal: kcal / 4,
          proteinG: proteinG / 4,
          fatG: fatG / 4,
          carbsG: carbsG / 4,
        },
        fridge: null,
      },
    ],
    servings: null,
    named: null,
  });
  const pudding = dish('pudding', 271, 4, 6, 50);
  const porridge = dish('porridge', 284, 3, 4, 70);
  const chicken = dish('chicken', 400, 30, 15, 30);

  it('protein almost reached: a protein meal beats starch and sweets, no «Most protein» on pudding', () => {
    const r = rankIdeas([pudding, porridge, chicken], {
      kcal: 475,
      proteinG: 5,
      fatG: 18,
      carbsG: 90,
    });
    expect(names(r)).toEqual(['chicken', 'pudding', 'porridge']);
    expect(r.find((x) => x.name === 'pudding')!.topProtein).toBe(false);
    expect(r[0]!.topProtein).toBe(true);
  });

  it('no «Most protein» when no idea has ≥ 20 g and ≥ 25 % kcal of protein', () => {
    const r = rankIdeas(
      [dish('a', 400, 19, 10, 50), dish('b', 600, 30, 30, 50)],
      { kcal: 700, proteinG: 40 },
    );
    expect(r.map((x) => x.topProtein)).toEqual([false, false]);
  });

  it('little protein eaten: more protein ranks higher, protein over the rest costs nothing', () => {
    const r = rankIdeas(
      [dish('lean', 500, 10, 10, 80), dish('rich', 500, 60, 10, 30)],
      { kcal: 600, proteinG: 40, fatG: 30, carbsG: 80 },
    );
    expect(names(r)).toEqual(['rich', 'lean']);
    expect(r[0]!.left?.proteinG).toBe(-20);
  });

  it('fat used up: the fattier idea goes down, the penalty stays finite', () => {
    const r = rankIdeas(
      [dish('fatty', 400, 30, 25, 20), dish('lean', 400, 30, 5, 50)],
      { kcal: 500, proteinG: 30, fatG: 0, carbsG: 60 },
    );
    expect(names(r)).toEqual(['lean', 'fatty']);
  });

  it('carbs and fat below the rest cost nothing: the closer kcal wins a tie', () => {
    const r = rankIdeas(
      [dish('small', 300, 30, 5, 10), dish('big', 450, 30, 5, 10)],
      { kcal: 500, proteinG: 20, fatG: 40, carbsG: 120 },
    );
    expect(names(r)).toEqual(['big', 'small']);
  });

  it('goal gain fills the kcal, maintain does not mind them short', () => {
    const ideas = [
      dish('light', 300, 40, 5, 20),
      dish('full', 650, 40, 25, 60),
    ];
    const rest = { kcal: 700, proteinG: 30, fatG: 30, carbsG: 80 };
    expect(names(rankIdeas(ideas, rest, undefined, 'gain'))).toEqual([
      'full',
      'light',
    ]);
    // Without gain the lighter one is not punished for the kcal it leaves.
    const light = dish('light', 300, 40, 5, 20);
    const sweet = dish('sweet', 650, 10, 25, 60);
    expect(
      names(rankIdeas([sweet, light], rest, undefined, 'maintain')),
    ).toEqual(['light', 'sweet']);
  });

  it('kcal-only norm: the idea closest to the kcal left first', () => {
    const r = rankIdeas(
      [dish('far', 200, 40, 0, 0), dish('near', 480, 0, 0, 100)],
      { kcal: 500 },
    );
    expect(names(r)).toEqual(['near', 'far']);
  });

  it('zero and over-eaten rests give a finite order', () => {
    const r = rankIdeas([dish('a', 100, 10, 5, 5), dish('b', 110, 0, 0, 25)], {
      kcal: 100,
      proteinG: -10,
      fatG: 0,
      carbsG: 0,
    });
    expect(names(r)).toEqual(['a', 'b']);
    expect(r.every((x) => Number.isFinite(x.left!.kcal))).toBe(true);
  });
});

describe('rankOwn', () => {
  it('ranks saved totals the same way', () => {
    const own = (name: string, kcal: number) => ({
      name,
      totals: { kcal, proteinG: 0, fatG: 0, carbsG: 0 },
    });
    expect(
      names(
        rankOwn([own('a', 100), own('b', 390), own('c', 700)], { kcal: 400 }),
      ),
    ).toEqual(['b', 'a']);
  });

  it('fills the kcal for goal gain: short counts, a little over is fine', () => {
    const own = (name: string, kcal: number) => ({
      name,
      totals: { kcal, proteinG: 0, fatG: 0, carbsG: 0 },
    });
    const items = [own('over', 520), own('short', 440)];
    expect(names(rankOwn(items, { kcal: 500 }))).toEqual(['short', 'over']);
    expect(names(rankOwn(items, { kcal: 500 }, 'gain'))).toEqual([
      'over',
      'short',
    ]);
  });
});

describe('mealIdeasRequestSchema', () => {
  const base = {
    remaining: { kcal: 500 },
    mealType: 'lunch',
    chips: [],
    history: [],
    exclude: [],
  };

  it('accepts the limits and rejects past them', () => {
    const ok = (body: object) =>
      mealIdeasRequestSchema.safeParse({ ...base, ...body }).success;
    expect(
      ok({ wish: 'x'.repeat(200), history: Array(20).fill('y'.repeat(80)) }),
    ).toBe(true);
    expect(ok({ wish: 'x'.repeat(201) })).toBe(false);
    expect(ok({ history: Array(21).fill('y') })).toBe(false);
    expect(ok({ history: ['y'.repeat(81)] })).toBe(false);
    expect(ok({ exclude: Array(13).fill('z') })).toBe(false);
    expect(ok({ recent: Array(60).fill('r'.repeat(80)) })).toBe(true);
    expect(ok({ recent: Array(61).fill('r') })).toBe(false);
    expect(ok({ recent: ['r'.repeat(81)] })).toBe(false);
    expect(ok({ remaining: { kcal: -1 } })).toBe(false);
    expect(ok({ chips: ['noCook', 'quick'] })).toBe(true);
  });

  it('drops an unknown key, as a server without `recent` does (ADR-0080 §3)', () => {
    expect(
      mealIdeasRequestSchema.parse({ ...base, newer: ['Omelette'] }),
    ).toEqual(base);
  });

  it('needs remaining, fromFridge or both', () => {
    const ok = (body: object) =>
      mealIdeasRequestSchema.safeParse({ ...base, ...body }).success;
    expect(ok({ remaining: undefined })).toBe(false);
    expect(ok({ remaining: undefined, fromFridge: true })).toBe(true);
    expect(ok({ fromFridge: true })).toBe(true);
    expect(ok({ remaining: undefined, fromFridge: false })).toBe(false);
  });
});

describe('rankIdeas from the fridge', () => {
  const item = (id: number, name: string): FridgeItem => ({
    id,
    name,
    qty: 500,
    unit: 'g',
    pieceG: null,
    per100: null,
    source: 'manual',
    foodId: null,
    barcode: null,
    createdAt: '2026-12-01T08:00:00.000Z',
    deletedAt: null,
  });
  const fridge = [item(7, 'Rice'), item(9, 'Eggs')];
  const ing = (name: string, grams: number, fridge: number | null) => ({
    name,
    grams,
    per100: { kcal: 100, proteinG: 10, fatG: 0, carbsG: 0 },
    fridge,
  });
  const marks = (i: { ingredients: object[] }) =>
    i.ingredients.map((x) =>
      'fridgeItemId' in x ? x.fridgeItemId : 'missing' in x ? 'missing' : '-',
    );

  it('takes the index in range, else a match by name, else missing; 0 g gets neither', () => {
    const [res] = rankIdeas(
      [
        {
          name: 'Bowl',
          steps: ['Cook'],
          ingredients: [
            ing('Boiled rice', 100, 0),
            ing('eggs', 100, 5),
            ing('Tuna', 100, 1.5),
            ing('Salt', 0, 1),
          ],
          servings: 1,
          named: null,
        },
      ],
      undefined,
      fridge,
    );
    expect(marks(res!)).toEqual([7, 9, 'missing', '-']);
    expect(res!.ingredients.some((i) => 'fridge' in i)).toBe(false);
  });

  it('staples are neither missing nor linked, even with a fridge index (OCT-992)', () => {
    const [res] = rankIdeas(
      [
        {
          name: 'Rice',
          steps: ['Cook'],
          ingredients: [
            ing('Rice', 100, 0),
            ing('Water', 200, null),
            ing('Black pepper', 1, 1),
          ],
          servings: 1,
          named: null,
        },
      ],
      undefined,
      fridge,
    );
    expect(marks(res!)).toEqual([7, '-', '-']);
  });

  it('divides totals by servings, rounded and clamped to 1..6', () => {
    const one = (servings: number | null) =>
      rankIdeas([{ ...idea('a', 600), servings }], undefined, fridge)[0]!;
    expect([one(2).servings, one(2).totals.kcal]).toEqual([2, 300]);
    expect([one(2.6).servings, one(9).servings, one(0).servings]).toEqual([
      3, 6, 1,
    ]);
    expect(one(null).servings).toBe(1);
    // Without the fridge the model's servings are ignored.
    expect(
      rankIdeas([{ ...idea('a', 600), servings: 3 }], { kcal: 900 })[0]!
        .servings,
    ).toBe(1);
  });

  it('without remaining: no cap, no left, fewer missing first', () => {
    // 2000 kcal, nothing missing.
    const big = { ...idea('Rice', 2000), name: 'Big', servings: 1 };
    const res = rankIdeas(
      [
        {
          name: 'Two missing',
          steps: ['Cook'],
          ingredients: [ing('Tuna', 100, null), ing('Corn', 100, null)],
          servings: 1,
          named: null,
        },
        big,
        {
          name: 'One missing',
          steps: ['Cook'],
          ingredients: [ing('Rice', 100, null), ing('Tuna', 100, null)],
          servings: 1,
          named: null,
        },
      ],
      undefined,
      fridge,
    );
    expect(names(res)).toEqual(['Big', 'One missing', 'Two missing']);
    expect(res.every((i) => i.left === undefined)).toBe(true);
  });

  it('with remaining: the cap per serving first, then fewer missing, then distance', () => {
    const res = rankIdeas(
      [
        { ...idea('Close', 400), servings: 1 },
        // 1200 kcal for 3 servings = 400 per serving: kept.
        { ...idea('Shared', 1200), servings: 3 },
        { ...idea('Far', 100), servings: 1 },
        { ...idea('Over', 1200), servings: 1 },
      ],
      { kcal: 400 },
      [item(1, 'Far'), item(2, 'Shared')],
    );
    expect(names(res)).toEqual(['Shared', 'Far', 'Close']);
    expect(res[0]!.left).toEqual({ kcal: 0 });
  });
});

describe('rankIdeas: the named dish (ADR-0069 §2)', () => {
  const named = (name: string, grams: number, kcal = 100, proteinG = 0) => ({
    ...idea(name, grams, kcal, proteinG),
    named: true,
  });

  it('fits in remaining × 1.15: as is; over that but ≥ half: scaled to the rest', () => {
    const [fits] = rankIdeas([named('Mie', 440)], { kcal: 383 });
    expect(fits!.named).toEqual({
      usualKcal: 440,
      scaled: false,
      overKcal: null,
    });
    const [dish] = rankIdeas([named('Mie', 550)], { kcal: 383 });
    expect(dish!.named).toEqual({
      usualKcal: 550,
      scaled: true,
      overKcal: null,
    });
    expect(dish!.ingredients[0]!.grams).toBe(383);
    expect(Math.abs(dish!.totals.kcal - 383)).toBeLessThanOrEqual(2);
    expect(dish!.left).toEqual({ kcal: 0 });
  });

  it('scales every serving the same, keeps 0 g, non-zero at least 1 g', () => {
    const [dish] = rankIdeas(
      [
        {
          ...named('Stew', 1000),
          ingredients: [
            { ...idea('a', 1000).ingredients[0]!, fridge: null },
            { ...idea('salt', 0).ingredients[0]!, fridge: null },
            { ...idea('pepper', 1, 1).ingredients[0]!, fridge: null },
          ],
          servings: 2,
        },
      ],
      { kcal: 300 },
      [],
    );
    expect(dish!.servings).toBe(2);
    expect(dish!.named?.scaled).toBe(true);
    expect(dish!.ingredients.map((x) => x.grams)).toEqual([600, 0, 1]);
    expect(Math.round(dish!.totals.kcal)).toBe(300);
  });

  it('under half fits: the full portion and how much it goes over', () => {
    const [dish] = rankIdeas([named('Mie', 550)], { kcal: 200 });
    expect(dish!.named).toEqual({
      usualKcal: 550,
      scaled: false,
      overKcal: 350,
    });
    expect(dish!.left).toEqual({ kcal: -350 });
  });

  it('nothing left: the full portion over by all of it', () => {
    const [dish] = rankIdeas([named('Mie', 550)], { kcal: 0 });
    expect(dish!.named?.overKcal).toBe(550);
    expect(dish!.ingredients[0]!.grams).toBe(550);
  });

  it('no 900 cap and no drop for the named dish', () => {
    const r = rankIdeas([named('Big', 950), idea('b', 950)], { kcal: 1200 });
    expect(names(r)).toEqual(['Big']);
    expect(r[0]!.named).toEqual({
      usualKcal: 950,
      scaled: false,
      overKcal: null,
    });
  });

  it('without remaining: the full portion, no left', () => {
    const [dish] = rankIdeas([named('Mie', 550)], undefined, []);
    expect(dish!.named).toEqual({
      usualKcal: 550,
      scaled: false,
      overKcal: null,
    });
    expect(dish!.left).toBeUndefined();
  });

  it('goes first with the most missing and no «Most protein»; others keep their order', () => {
    const r = rankIdeas(
      [
        idea('low', 300, 100, 2),
        {
          ...named('Mie', 300, 100, 30),
          ingredients: [
            { ...idea('Noodles', 300, 100, 30).ingredients[0]!, fridge: null },
          ],
        },
        idea('high', 300, 100, 30),
      ],
      { kcal: 500, proteinG: 40 },
      [],
    );
    expect(names(r)).toEqual(['Mie', 'high', 'low']);
    expect(r[0]!.ingredients[0]!.missing).toBe(true);
    expect(r[0]!.topProtein).toBe(false);
    expect(r[1]!.topProtein).toBe(true);
    expect('named' in r[1]!).toBe(false);
  });

  it('only the first named counts; a named dish in exclude is an ordinary idea', () => {
    const r = rankIdeas([named('A', 300), named('B', 2000)], { kcal: 400 });
    expect(names(r)).toEqual(['A']);
    expect(
      rankIdeas(
        [named('Mie', 550), idea('b', 300)],
        { kcal: 400 },
        undefined,
        null,
        ['  mie '],
      ).map((x) => [x.name, x.named]),
    ).toEqual([['b', undefined]]);
  });

  it('dropped without totals: the list as for a general wish', () => {
    expect(
      names(
        rankIdeas([named('Bad', 100, 1000), idea('ok', 300)], { kcal: 500 }),
      ),
    ).toEqual(['ok']);
  });
});

describe('topProteinOf (ADR-0054 §2a)', () => {
  const idea = (kcal: number, proteinG: number, named?: object) => ({
    totals: { kcal, proteinG, fatG: 0, carbsG: 0 },
    named,
  });
  it('one idea of the whole list; the dish of the wish and ideas under the floor never', () => {
    const [soup, first, better, small] = [
      idea(400, 60, {}),
      idea(400, 30),
      idea(400, 40),
      idea(60, 15),
    ];
    expect(topProteinOf([soup, first])).toBe(first);
    expect(topProteinOf([soup, first, better, small])).toBe(better);
    expect(topProteinOf([soup, small])).toBeUndefined();
  });
});
