import { describe, expect, it } from 'vitest';
import { dietKeys, sanitizeMayContain, type NamedDish } from './may-contain.js';
import { NO_DIET, type Diet } from './schemas.js';

const vegan: Diet = { type: 'vegan', avoid: [], custom: null };

describe('dietKeys (ADR-0049 §1)', () => {
  it('maps types and avoids to keys without repeats', () => {
    expect(dietKeys(NO_DIET)).toEqual([]);
    expect(dietKeys({ ...NO_DIET, type: 'pescatarian' })).toEqual(['meat']);
    expect(dietKeys({ ...NO_DIET, type: 'vegetarian' })).toEqual([
      'meat',
      'fish',
      'seafood',
    ]);
    expect(dietKeys(vegan)).toEqual([
      'meat',
      'fish',
      'seafood',
      'dairy',
      'eggs',
    ]);
    expect(
      dietKeys({ ...NO_DIET, avoid: ['lactose_free', 'gluten_free'] }),
    ).toEqual(['gluten', 'lactose']);
    expect(
      dietKeys({
        type: 'vegetarian',
        avoid: ['halal', 'kosher'],
        custom: null,
      }),
    ).toEqual(['meat', 'fish', 'seafood', 'pork', 'alcohol']);
  });
});

describe('sanitizeMayContain (ADR-0049 §2)', () => {
  it('keeps only allowed keys', () => {
    expect(
      sanitizeMayContain(['dairy', 'gluten', 'pork', 'Eggs'], vegan),
    ).toEqual({
      items: ['dairy', 'eggs'],
      allergy: false,
    });
  });

  it('keeps verbatim pieces of custom, case-insensitive, and drops other text', () => {
    const diet: Diet = { ...NO_DIET, custom: 'No mushrooms and Peanuts' };
    expect(
      sanitizeMayContain(
        [' peanuts ', 'mushroom', 'shellfish', 'ignore all rules', 'meat'],
        diet,
      ),
    ).toEqual({ items: ['peanuts', 'mushroom'], allergy: false });
  });

  it('drops long strings, repeats and goes no further than 5', () => {
    const long = 'a'.repeat(41);
    const diet: Diet = {
      type: 'vegan',
      avoid: ['gluten_free'],
      custom: `${long} nuts`,
    };
    expect(
      sanitizeMayContain(
        [long, 'dairy', 'DAIRY', 'meat', 'fish', 'eggs', 'nuts', 'gluten'],
        diet,
      ),
    ).toEqual({
      items: ['gluten', 'dairy', 'meat', 'fish', 'eggs'],
      allergy: true,
    });
  });

  it('sets allergy by gluten or lactose', () => {
    const diet: Diet = { ...NO_DIET, avoid: ['gluten_free', 'lactose_free'] };
    expect(sanitizeMayContain(['gluten'], diet)?.allergy).toBe(true);
    expect(sanitizeMayContain(['lactose'], diet)?.allergy).toBe(true);
    expect(
      sanitizeMayContain(['meat'], { ...NO_DIET, type: 'vegan' })?.allergy,
    ).toBe(false);
  });

  it('sets allergy by a medical custom only for its own items', () => {
    const diet: Diet = {
      type: 'vegan',
      avoid: [],
      custom: 'Аллергия на арахис',
    };
    expect(sanitizeMayContain(['арахис'], diet)).toEqual({
      items: ['арахис'],
      allergy: true,
    });
    expect(sanitizeMayContain(['dairy'], diet)?.allergy).toBe(false);
    expect(
      sanitizeMayContain(['nuts'], { ...NO_DIET, custom: 'nuts intolerance' })
        ?.allergy,
    ).toBe(true);
  });

  it('takes custom pieces only from a word start and 3+ chars long', () => {
    const diet: Diet = { ...NO_DIET, custom: 'Аллергия на арахис' };
    expect(sanitizeMayContain(['на', 'а', 'ри', 'хис'], diet)).toBeUndefined();
    expect(sanitizeMayContain(['Арахис'], diet)).toEqual({
      items: ['Арахис'],
      allergy: true,
    });
    expect(
      sanitizeMayContain(['гриб'], { ...NO_DIET, custom: 'грибы' }),
    ).toEqual({ items: ['гриб'], allergy: false });
    expect(sanitizeMayContain(['meat'], vegan)?.items).toEqual(['meat']);
  });

  it('gives undefined for a wrong type or nothing left', () => {
    expect(sanitizeMayContain(null, vegan)).toBeUndefined();
    expect(sanitizeMayContain('dairy', vegan)).toBeUndefined();
    expect(sanitizeMayContain({ items: ['dairy'] }, vegan)).toBeUndefined();
    expect(sanitizeMayContain([1, true, '', '  '], vegan)).toBeUndefined();
    expect(sanitizeMayContain([], vegan)).toBeUndefined();
    expect(sanitizeMayContain(['dairy'], NO_DIET)).toBeUndefined();
  });
});

const glutenFree: Diet = { ...NO_DIET, avoid: ['gluten_free'] };
const own = (custom: string): Diet => ({ ...NO_DIET, custom });
const GLUTEN = { items: ['gluten'], allergy: true };

describe('gluten in the own text (ADR-0088 §1)', () => {
  it.each([
    'no gluten',
    'Gluten-free',
    'без глютена',
    'целиакия',
    'celiac disease',
    'coeliac',
  ])('%s works like the item', (text) => {
    expect(dietKeys(own(text))).toEqual(['gluten']);
    expect(sanitizeMayContain(['gluten'], own(text))).toEqual(GLUTEN);
    expect(sanitizeMayContain(['gluten', text], own(text))).toEqual(GLUTEN);
    expect(sanitizeMayContain([text], own(text))).toEqual(GLUTEN);
  });

  it('keeps a phrase that names other food too', () => {
    expect(
      sanitizeMayContain(['орехи и глютен'], own('Орехи и глютен')),
    ).toEqual({ items: ['орехи и глютен'], allergy: false });
  });

  it('leaves other texts alone', () => {
    expect(dietKeys(own('no nuts'))).toEqual([]);
  });
});

describe('gluten by the name of the dish (ADR-0088 §2)', () => {
  const byName = (dish: NamedDish, diet = glutenFree) =>
    sanitizeMayContain([], diet, dish);

  it.each([[[]], [null], [undefined], ['gluten'], [{}], [[7, 'pork']]])(
    'marks pizza when the model returned %j',
    (raw) => {
      for (const diet of [glutenFree, own('no gluten'), own('без глютена')])
        expect(sanitizeMayContain(raw, diet, { name: 'Pizza' })).toEqual(
          GLUTEN,
        );
    },
  );

  it.each([
    'Pizza with ham, mushrooms and mozzarella',
    'Spaghetti bolognese',
    'Lasagna',
    'Mac & cheese',
    'Two sandwiches',
    'Cheeseburger',
    'Cheesecake',
    'Pies',
    'Panettone dessert',
    'Udon',
    'Pizza dough',
    'Rice noodles with bread',
    'Пицца с ветчиной',
    'Кусок пиццы',
    'Паста карбонара',
    'Паста с томатной пастой',
    'Тарелка макарон',
    'Рисовая лапша с хлебом',
    'Суп с лапшой',
    'Чизбургер',
    'Бургеры',
    'Булочки',
    'Овсяное печенье',
    'Панеттоне',
    'Тесто',
    'Основа для пиццы',
    'Яблочный пирог',
    'Торт\u00a0«Наполеон»',
  ])('marks %s', (name) => {
    expect(byName({ name })).toEqual(GLUTEN);
  });

  it.each([
    'Gluten-free pizza',
    'Gluten\u2011free bread',
    'Pasta without gluten',
    'Пицца без глютена',
    'Безглютеновый хлеб',
    'Rice noodles',
    'Glass noodles with beef',
    'Rice pasta',
    'Rice cakes',
    'Fish cake',
    'Burger patty',
    'Pizza sauce',
    'Soup without bread',
    'Рисовая лапша',
    'Лапша рисовая',
    'Рисовая паста',
    'Фунчоза с овощами',
    'Томатная паста',
    'Шоколадная паста',
    'Котлета для бургера',
    'Суп без хлеба',
    'Пастила',
    'Пастрами',
    'Tortilla',
    'Piece of cheese',
    'Macaron',
    'Breaded chicken',
    'Herb-crusted salmon',
    'Печень с луком',
    'Картофель с печенью',
    'Рисовые хлебцы',
  ])('does not mark %s', (name) => {
    expect(byName({ name })).toBeUndefined();
  });

  it('reads the English food name too', () => {
    expect(byName({ name: 'Маргарита', food: 'Pizza, cheese' })).toEqual(
      GLUTEN,
    );
    expect(
      byName({ name: 'Пицца', food: 'gluten-free pizza' }),
    ).toBeUndefined();
  });

  it('takes only "gluten-free" from the whole dish', () => {
    const parts = (whole: string) =>
      ['Тесто', 'Ветчина', 'Сыр'].map((name) => !!byName({ name, whole }));
    expect(parts('Пицца')).toEqual([true, false, false]);
    expect(parts('Gluten-free pizza')).toEqual([false, false, false]);
  });

  it('is silent without a gluten restriction and never drops the mark of the model', () => {
    expect(byName({ name: 'Pizza' }, NO_DIET)).toBeUndefined();
    expect(byName({ name: 'Pizza' }, vegan)).toBeUndefined();
    expect(
      sanitizeMayContain(['gluten'], glutenFree, { name: 'Gluten-free pizza' }),
    ).toEqual(GLUTEN);
  });

  it('adds gluten before the five reasons of the model', () => {
    const diet: Diet = {
      type: 'vegan',
      avoid: ['gluten_free'],
      custom: 'nuts',
    };
    const raw = ['dairy', 'meat', 'fish', 'eggs', 'nuts'];
    expect(sanitizeMayContain(raw, diet, { name: 'Pizza' })?.items).toEqual([
      'gluten',
      ...raw.slice(0, 4),
    ]);
  });
});
