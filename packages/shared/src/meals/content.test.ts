import { describe, expect, it } from 'vitest';
import {
  applyMealPatch,
  diffMeals,
  sameMealContent,
  type MealContent,
} from './content.js';

const dish = {
  name: 'Oatmeal',
  grams: 200,
  unit: 'g' as const,
  kcal: 140,
  proteinG: 5,
  fatG: 3,
  carbsG: 24,
};
const meal: MealContent = {
  mealType: 'breakfast',
  eatenAt: '2026-11-20T08:00:00.000Z',
  tzOffsetMin: 180,
  localDate: '2026-11-20',
  photo: null,
  items: [dish],
};
const input = { ...dish, source: 'manual' as const };

describe('applyMealPatch + sameMealContent', () => {
  it('an empty patch or a repeat of the current content changes nothing', () => {
    expect(sameMealContent(applyMealPatch(meal, {}), meal)).toBe(true);
    const repeat = applyMealPatch(meal, {
      eatenAt: '2026-11-20T11:00:00+03:00',
      tzOffsetMin: 180,
      localDate: '2026-11-20',
      mealType: 'breakfast',
      items: [{ ...input, unit: undefined }],
    });
    expect(sameMealContent(repeat, meal)).toBe(true);
  });

  it.each([
    { mealType: 'lunch' as const },
    { items: [{ ...input, grams: 250 }] },
    { items: [input, input] },
    { photoId: 'p1' },
    { split: true },
    { items: [{ ...input, givenG: 50 }] },
    {
      eatenAt: '2026-11-20T09:00:00.000Z',
      tzOffsetMin: 180,
      localDate: '2026-11-20',
    },
  ])('a different edit is not the same: %o', (patch) => {
    expect(sameMealContent(applyMealPatch(meal, patch), meal)).toBe(false);
  });

  it('no split mark and `false` are the same, as no `givenG` and null (ADR-0073 §2)', () => {
    expect(sameMealContent(applyMealPatch(meal, { split: false }), meal)).toBe(
      true,
    );
    expect(
      sameMealContent(meal, { ...meal, items: [{ ...dish, givenG: null }] }),
    ).toBe(true);
  });

  it('compares the dish of a part: no mark and null are the same (ADR-0084 §2)', () => {
    const partOf = { id: 'a', name: 'Bowl' };
    const whole = {
      ...meal,
      items: [dish, dish].map((i) => ({ ...i, partOf })),
    };
    const as = (p?: object | null) =>
      applyMealPatch(whole, {
        items: [input, input].map((i) => ({
          ...i,
          partOf: p as typeof partOf,
        })),
      });
    expect(sameMealContent(as(partOf), whole)).toBe(true);
    expect(sameMealContent(as({ ...partOf, name: 'Soup' }), whole)).toBe(false);
    expect(sameMealContent(as({ ...partOf, id: 'b' }), whole)).toBe(false);
    expect(sameMealContent(as(), whole)).toBe(false);
    expect(sameMealContent(as(), as(null))).toBe(true);
    expect(
      sameMealContent(applyMealPatch(whole, { mealType: 'breakfast' }), whole),
    ).toBe(true);
  });

  it('dishes compare in order', () => {
    const two = { ...meal, items: [dish, { ...dish, name: 'Tea' }] };
    const swapped = { ...meal, items: [{ ...dish, name: 'Tea' }, dish] };
    expect(sameMealContent(two, swapped)).toBe(false);
  });
});

describe('diffMeals', () => {
  const tea = { ...dish, name: 'Tea', kcal: 2 };

  it('the same meal differs in nothing', () => {
    expect(diffMeals(meal, meal)).toEqual({
      fields: [],
      dishes: [{ mine: dish, theirs: dish, changed: false }],
    });
  });

  it('pairs dishes by nameKey whatever the order, and marks added and removed', () => {
    const mine = { ...meal, items: [dish, { ...tea, grams: 300 }] };
    const theirs = {
      ...meal,
      mealType: 'lunch' as const,
      items: [
        { ...tea, name: ' TEA ' },
        { ...dish, name: 'Bread' },
      ],
    };
    const { fields, dishes } = diffMeals(mine, theirs);
    expect(fields).toEqual(['mealType']);
    expect(dishes).toEqual([
      { mine: dish, theirs: null, changed: true },
      { mine: mine.items[1], theirs: theirs.items[0], changed: true },
      { mine: null, theirs: theirs.items[1], changed: true },
    ]);
  });

  it('repeated names pair in order', () => {
    const second = { ...dish, grams: 100 };
    const { dishes } = diffMeals(
      { ...meal, items: [dish, second] },
      { ...meal, items: [dish, { ...second, grams: 120 }] },
    );
    expect(dishes).toMatchObject([
      { theirs: { grams: 200 }, changed: false },
      { theirs: { grams: 120 }, changed: true },
    ]);
  });

  it('time and photo count as fields, the same instant in another offset form does not', () => {
    const { fields } = diffMeals(meal, {
      ...meal,
      eatenAt: '2026-11-20T11:00:00+03:00',
      photo: { id: 'p1' },
    });
    expect(fields).toEqual(['photo']);
  });
});

describe('diffMeals: a dish with parts (ADR-0084 §2)', () => {
  type Item = Omit<typeof dish, 'name'> & {
    name: string;
    partOf?: { id: string; name: string };
  };
  const rice: Item = { ...dish, name: 'Rice' };
  const egg: Item = { ...dish, name: 'Egg' };
  const as = (items: Item[]) => ({ ...meal, items });
  const inDish = (items: Item[], id = 'a', name = 'Bowl') =>
    items.map((i) => ({ ...i, partOf: { id, name } }));
  const more = (i: Item) => ({ ...i, grams: 300 });
  /** `[dish or row in mine, in theirs, changed, its changed parts]` */
  const show = (mine: Item[], theirs: Item[]) =>
    diffMeals(as(mine), as(theirs)).dishes.map((d) => {
      if (!('parts' in d))
        return [d.mine?.name ?? null, d.theirs?.name ?? null, d.changed];
      return [
        d.mine?.partOf?.name ?? null,
        d.theirs?.partOf?.name ?? null,
        d.changed,
        d.parts
          .filter((p) => p.changed)
          .map((p) => [p.mine?.grams ?? null, p.theirs?.grams ?? null]),
      ];
    });

  it('a changed part is found within its dish, though another has the same one', () => {
    const second = inDish([rice, egg], 'b', 'Plate');
    expect(
      show(
        [...inDish([rice, egg]), ...second],
        [...second, ...inDish([more(rice), egg])],
      ),
    ).toEqual([
      ['Bowl', 'Bowl', true, [[200, 300]]],
      ['Plate', 'Plate', false, []],
    ]);
  });

  it('renamed: one dish, no part changed; another `id` pairs by the name', () => {
    expect(
      show(inDish([rice, egg]), inDish([rice, egg], 'a', 'Bibimbap')),
    ).toEqual([['Bowl', 'Bibimbap', true, []]]);
    expect(
      show(inDish([rice, egg]), inDish([rice, egg], 'z', 'bowl ')),
    ).toEqual([['Bowl', 'bowl ', true, []]]);
    expect(show(inDish([rice, egg]), inDish([rice, egg], 'z'))).toEqual([
      ['Bowl', 'Bowl', false, []],
    ]);
  });

  it('taken apart in either version: its rows are not added or removed ones', () => {
    // An ordinary row of the same name is matched by its numbers first.
    const small = { ...rice, grams: 50 };
    expect(
      show([...inDish([rice, egg]), small], [small, rice, more(egg)]),
    ).toEqual([
      ['Bowl', null, true, [[200, 300]]],
      ['Rice', 'Rice', false],
    ]);
    expect(show([rice, egg], inDish([rice, egg]))).toEqual([
      [null, 'Bowl', true, []],
    ]);
  });

  it('a part taken out of the dish is the same food beside it', () => {
    const { dishes } = diffMeals(
      as(inDish([rice, egg, { ...dish, name: 'Kimchi' }])),
      as([...inDish([rice, egg]), { ...dish, name: 'Kimchi' }]),
    );
    expect(dishes).toHaveLength(1);
    expect(dishes[0]).toMatchObject({
      changed: true,
      parts: [
        { changed: false },
        { changed: false },
        {
          mine: { name: 'Kimchi', partOf: { id: 'a' } },
          theirs: { name: 'Kimchi' },
          changed: true,
        },
      ],
    });
  });

  it('a dish only one version has', () => {
    expect(show([rice], [rice, ...inDish([more(egg), egg])])).toEqual([
      ['Rice', 'Rice', false],
      [
        null,
        'Bowl',
        true,
        [
          [null, 300],
          [null, 200],
        ],
      ],
    ]);
  });
});
