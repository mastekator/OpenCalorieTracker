import { afterEach, describe, expect, it, vi } from 'vitest';
import { entryDay } from '../dates.js';
import type { Meal, MealItem } from '../meals.js';
import { dayMicros, type Micros } from '../micros/micros.js';
import { copyItem, inputItem, planCopy } from './copy.js';

const dish = (name: string, over: Partial<MealItem> = {}): MealItem => ({
  name,
  grams: 100,
  unit: 'g',
  kcal: 100,
  proteinG: 1,
  fatG: 2,
  carbsG: 3,
  source: 'manual',
  aiProvider: null,
  aiModel: null,
  confidence: null,
  recipeId: null,
  barcode: null,
  illustration: 'soup',
  illustrationManual: false,
  ...over,
});

let n = 0;
const meal = (over: Partial<Meal> = {}): Meal => ({
  id: ++n,
  clientId: `meal-${n}`,
  eatenAt: '2026-11-20T08:30:00.000Z',
  tzOffsetMin: 0,
  localDate: '2026-11-20',
  mealType: 'breakfast',
  photo: { id: 'p', full: true },
  recalcOffer: false,
  items: [dish('Oatmeal')],
  kcal: 100,
  proteinG: 1,
  fatG: 2,
  carbsG: 3,
  ...over,
});

const NOW = Date.parse('2026-11-25T12:00:00.000Z');

describe('inputItem', () => {
  it('keeps the ready dish of a recipe portion', () => {
    expect(
      inputItem(
        dish('Stew', { source: 'recipe', recipeId: 7, readyDishId: 3 }),
      ),
    ).toMatchObject({ source: 'recipe', recipeId: 7, readyDishId: 3 });
  });

  it('keeps what was given away; a copy does not (ADR-0073 §2)', () => {
    const half = dish('Stew', { source: 'recipe', readyDishId: 3, givenG: 50 });
    expect(inputItem(half)).toMatchObject({ readyDishId: 3, givenG: 50 });
    expect(copyItem(half)).not.toHaveProperty('givenG');
    const [copy] = planCopy(
      [meal({ items: [half], split: true })],
      [],
      '2026-11-25',
    );
    expect((copy as { input: object }).input).not.toHaveProperty('split');
  });

  it('sends no ready dish for a dish of another source', () => {
    expect(inputItem(dish('Stew', { readyDishId: 3 }))).not.toHaveProperty(
      'readyDishId',
    );
  });

  it('keeps the "may contain" mark of an AI dish, so an edit does not drop it', () => {
    const mayContain = { items: ['ham'], allergy: false };
    expect(inputItem(dish('Soup', { source: 'ai', mayContain }))).toMatchObject(
      { mayContain },
    );
    expect(inputItem(dish('Soup', { mayContain }))).not.toHaveProperty(
      'mayContain',
    );
  });
});

describe('copyItem', () => {
  it('turns an AI dish into history without AI fields, keeping micros', () => {
    expect(
      copyItem(
        dish('Soup', {
          source: 'ai',
          micros: {
            fiberG: 1.5,
            photo: { items: [{ name: 'Oats', grams: 40, known: true }] },
          },
          confidence: 0.4,
          aiGrams: 120,
          mayContain: { items: ['ham'], allergy: false },
          aiModel: 'm',
          aiProvider: 'p',
        }),
      ),
    ).toEqual({
      name: 'Soup',
      grams: 100,
      unit: 'g',
      kcal: 100,
      proteinG: 1,
      fatG: 2,
      carbsG: 3,
      micros: {
        fiberG: 1.5,
        photo: { items: [{ name: 'Oats', grams: 40, known: true }] },
      },
      source: 'history',
    });
  });

  it.each<[string, MealItem['source'], Micros, boolean]>([
    ['an old AI dish', 'ai', { fiberG: 3 }, true],
    [
      'only its sodium is from the label',
      'ai',
      { fiberG: 3, sodiumMg: 90, label: ['sodiumMg'] },
      true,
    ],
    [
      'its fiber is from the label',
      'ai',
      { fiberG: 3, label: ['fiberG'] },
      false,
    ],
    ['no fiber', 'ai', { ironMg: 1 }, false],
    ['a manual dish', 'manual', { fiberG: 3 }, false],
  ])(
    'OCT-1495: a copy stays the estimate it was: %s',
    (_, source, micros, marked) => {
      const copy = copyItem(dish('Soup', { source, micros })) as MealItem;
      expect(copy.micros).toEqual(marked ? { ...micros, photo: {} } : micros);
      expect(dayMicros([copy]).estimated).toEqual(marked ? ['fiberG'] : []);
    },
  );

  it('keeps a barcode, a recipe and a manual illustration', () => {
    expect(
      copyItem(
        dish('Stew', {
          source: 'recipe',
          recipeId: 7,
          barcode: '4600000000001',
          illustration: 'salad',
          illustrationManual: true,
        }),
      ),
    ).toMatchObject({
      source: 'recipe',
      recipeId: 7,
      barcode: '4600000000001',
      illustration: 'salad',
    });
  });

  it('drops the ready dish: a copy does not take from its leftovers', () => {
    const copy = copyItem(
      dish('Stew', { source: 'recipe', recipeId: 7, readyDishId: 3 }),
    );
    expect(copy).toMatchObject({ source: 'recipe', recipeId: 7 });
    expect(copy).not.toHaveProperty('readyDishId');
  });

  it('copies a quick dish as is', () => {
    const quick = dish('', {
      source: 'quick',
      grams: null,
      unit: null,
      kcal: 300,
      illustration: 'quick',
    });
    expect(copyItem(quick)).toEqual({
      source: 'quick',
      name: '',
      kcal: 300,
      proteinG: 1,
      fatG: 2,
      carbsG: 3,
    });
  });
});

describe('planCopy', () => {
  it('creates a meal on an empty day at the same local time, without the photo', () => {
    const src = meal();
    const plan = planCopy([src], [], '2026-11-22', undefined, NOW);
    expect(plan).toHaveLength(1);
    const a = plan[0]!;
    if (a.kind !== 'create') throw new Error(a.kind);
    expect(a.input).toEqual({
      clientId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      eatenAt: '2026-11-22T08:30:00.000Z',
      tzOffsetMin: 0,
      localDate: '2026-11-22',
      mealType: 'breakfast',
      loggedAt: '2026-11-25T12:00:00.000Z',
      items: [copyItem(src.items[0]!)],
    });
    expect(a.input.clientId).not.toBe(src.clientId);
  });

  it('appends to the latest meal of the same type, mealType overriding', () => {
    const early = meal({ mealType: 'lunch', eatenAt: '2026-11-22T11:00:00Z' });
    const late = meal({ mealType: 'lunch', eatenAt: '2026-11-22T14:00:00Z' });
    const other = meal({ mealType: 'breakfast' });
    const plan = planCopy(
      [meal({ items: [dish('A'), dish('B')] })],
      [late, other, early],
      '2026-11-22',
      'lunch',
      NOW,
    );
    expect(plan).toEqual([
      {
        kind: 'append',
        clientId: late.clientId,
        items: [copyItem(dish('A')), copyItem(dish('B'))],
      },
    ]);
  });

  it('puts two sources of one type into one append', () => {
    const target = meal();
    const plan = planCopy(
      [meal({ items: [dish('A')] }), meal({ items: [dish('B')] })],
      [target],
      '2026-11-22',
      undefined,
      NOW,
    );
    expect(plan).toEqual([
      {
        kind: 'append',
        clientId: target.clientId,
        items: [copyItem(dish('A')), copyItem(dish('B'))],
      },
    ]);
  });

  it('sends what does not fit in 50 dishes to new meals of 50 at most', () => {
    const target = meal({ items: Array.from({ length: 45 }, () => dish('X')) });
    const many = Array.from({ length: 60 }, (_, i) => dish(`D${i}`));
    const plan = planCopy(
      [meal({ items: many })],
      [target],
      '2026-11-22',
      undefined,
      NOW,
    );
    expect(
      plan.map((a) => [
        a.kind,
        (a.kind === 'create' ? a.input : a).items.length,
      ]),
    ).toEqual([
      ['append', 5],
      ['create', 50],
      ['create', 5],
    ]);
  });

  describe('dishes with parts (ADR-0084 §2)', () => {
    const part = (name: string, id: string) =>
      dish(name, {
        partOf: {
          id,
          name: 'Siomay',
          illustration: 'soup',
          illustrationManual: false,
        },
      });
    const rows = (n: number) =>
      Array.from({ length: n }, (_, i) => dish(`R${i}`));
    const plan = (sources: Meal[], targets: Meal[] = []) =>
      planCopy(sources, targets, '2026-11-22', undefined, NOW).map((a) =>
        (a.kind === 'create' ? a.input : a).items.map((i) => ({
          name: i.name,
          dish: i.source === 'quick' ? undefined : i.partOf?.id,
        })),
      );
    const ids = (items: { dish?: string }[]) => [
      ...new Set(items.flatMap((i) => i.dish ?? [])),
    ];

    it('gives every copied dish an id of its own', () => {
      const source = meal({
        items: [
          part('A', 'x'),
          dish('Tea'),
          part('B', 'x'),
          part('C', 'y'),
          part('D', 'y'),
        ],
      });
      // The same day copied twice into one meal.
      const [items] = plan([source, source], [meal()]);
      expect(items!.map((i) => i.name).join('')).toBe('ABTeaCDABTeaCD');
      const found = ids(items!);
      expect(found).toHaveLength(4);
      expect(found).not.toContain('x');
      expect(found).not.toContain('y');
      expect(items![0]!.dish).toBe(items![1]!.dish);
      expect(items![2]!.dish).toBeUndefined();
    });

    it('moves a dish that does not fit in the target whole, with what follows', () => {
      const source = meal({
        items: [dish('A'), part('B', 'x'), part('C', 'x'), dish('D')],
      });
      expect(
        plan([source, meal()], [meal({ items: rows(48) })]).map((items) =>
          items.map((i) => i.name),
        ),
      ).toEqual([['A'], ['B', 'C', 'D'], ['Oatmeal']]);
    });

    it('does not cut a dish between new meals', () => {
      const source = meal({
        items: [...rows(49), part('B', 'x'), part('C', 'x')],
      });
      const [first, second] = plan([source]);
      expect(first).toHaveLength(49);
      expect(second!.map((i) => i.name)).toEqual(['B', 'C']);
      expect(ids(second!)).toHaveLength(1);
    });

    it('still copies a dish of more parts than a meal holds', () => {
      const source = meal({
        items: Array.from({ length: 55 }, (_, i) => part(`P${i}`, 'x')),
      });
      expect(plan([source]).map((i) => i.length)).toEqual([50, 5]);
    });
  });

  it('skips a full target', () => {
    const target = meal({ items: Array.from({ length: 50 }, () => dish('X')) });
    const plan = planCopy([meal()], [target], '2026-11-22', undefined, NOW);
    expect(plan.map((a) => a.kind)).toEqual(['create']);
  });

  it('keeps the source zone: the local time moves, not the instant', () => {
    // 23:30 local in UTC+3 on 2026-11-19 is 20:30Z.
    const src = meal({
      eatenAt: '2026-11-19T20:30:00.000Z',
      tzOffsetMin: 180,
      localDate: '2026-11-19',
    });
    const [a] = planCopy([src], [], '2026-11-01', undefined, NOW);
    expect(a).toMatchObject({
      kind: 'create',
      input: {
        eatenAt: '2026-11-01T20:30:00.000Z',
        tzOffsetMin: 180,
        localDate: '2026-11-01',
      },
    });
    // Late evening west of UTC: the instant falls on the next UTC day.
    const west = meal({
      eatenAt: '2026-11-20T03:00:00.000Z',
      tzOffsetMin: -300,
      localDate: '2026-11-19',
    });
    const [b] = planCopy([west], [], '2026-11-10', undefined, NOW);
    expect(b).toMatchObject({
      input: { eatenAt: '2026-11-11T03:00:00.000Z', localDate: '2026-11-10' },
    });
  });

  it('never plans a time later than now on today', () => {
    const src = meal({ eatenAt: '2026-11-20T19:00:00.000Z' });
    const [a] = planCopy([src], [], '2026-11-25', undefined, NOW);
    expect(a).toMatchObject({
      input: { eatenAt: '2026-11-25T12:00:00.000Z', localDate: '2026-11-25' },
    });
    const [b] = planCopy([meal()], [], '2026-11-25', undefined, NOW);
    expect(b).toMatchObject({ input: { eatenAt: '2026-11-25T08:30:00.000Z' } });
  });

  describe('clamped to now in another zone', () => {
    afterEach(() => vi.restoreAllMocks());

    it("takes the device's zone, so the server sees today", () => {
      vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-180);
      // 08:00 in New York; copied from Moscow at 01:00 on Dec 1.
      const src = meal({
        eatenAt: '2026-11-20T13:00:00.000Z',
        tzOffsetMin: -300,
      });
      const now = Date.parse('2026-11-30T22:00:00.000Z');
      const [a] = planCopy([src], [], '2026-12-01', undefined, now);
      expect(a).toMatchObject({
        input: {
          eatenAt: '2026-11-30T22:00:00.000Z',
          tzOffsetMin: 180,
          localDate: '2026-12-01',
        },
      });
      const { input } = a as {
        input: { eatenAt: string; tzOffsetMin: number; localDate: string };
      };
      expect(
        entryDay(Date.parse(input.eatenAt), input.tzOffsetMin, 'today'),
      ).toBe(input.localDate);
    });

    it('keeps the source zone when the time is not clamped', () => {
      vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-180);
      const src = meal({
        eatenAt: '2026-11-20T13:00:00.000Z',
        tzOffsetMin: -300,
      });
      const [a] = planCopy([src], [], '2026-11-24', undefined, NOW);
      expect(a).toMatchObject({
        input: { eatenAt: '2026-11-24T13:00:00.000Z', tzOffsetMin: -300 },
      });
    });
  });
});
