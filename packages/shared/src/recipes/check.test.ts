import { describe, expect, it } from 'vitest';
import { NO_DIET, type Diet } from '../norm/schemas.js';
import { checkedNames, recipeCheckItems, recipeCheckState } from './check.js';

const diet = (d: Partial<Diet>): Diet => ({ ...NO_DIET, ...d });
type Row = Parameters<typeof recipeCheckItems>[0][number];
const row = (r: Partial<Row>): Row => ({
  index: 0,
  keys: [],
  custom: [],
  unclear: false,
  ...r,
});
/** What the check says about one ingredient, without its name. */
const one = (r: Partial<Row>, d: Diet) => {
  const { name, ...rest } = recipeCheckItems([row(r)], ['x'], d)![0]!;
  expect(name).toBe('x');
  return rest;
};
const UNCLEAR = { unclear: true };
const custom = (text: string) => diet({ custom: text });

describe('recipeCheckItems (ADR-0078 §4)', () => {
  it('keeps the allowed categories, gluten and lactose as an allergy', () => {
    const d = diet({ type: 'vegan', avoid: ['gluten_free'] });
    expect(one({ keys: ['eggs', ' Gluten '] }, d)).toEqual({
      mark: { items: ['gluten', 'eggs'], allergy: true },
    });
    expect(one({ keys: ['eggs'] }, d)).toEqual({
      mark: { items: ['eggs'], allergy: false },
    });
    expect(one({}, d)).toEqual({});
  });

  it('drops a category the user does not avoid', () => {
    expect(one({ keys: ['pork'] }, diet({ avoid: ['gluten_free'] }))).toEqual(
      {},
    );
  });

  it('is unclear about such a category when the user wrote a text of their own', () => {
    const d = diet({ avoid: ['gluten_free'], custom: 'без рыбы' });
    expect(one({ keys: ['fish'] }, d)).toEqual(UNCLEAR);
    expect(one({ keys: ['fish', 'gluten'] }, d)).toEqual({
      mark: { items: ['gluten'], allergy: true },
    });
  });

  it('reads an unknown key as a word of the own text', () => {
    expect(one({ keys: ['nuts'] }, custom('No nuts'))).toEqual({
      mark: { items: ['nuts'], allergy: false },
    });
    expect(one({ keys: ['nuts'] }, custom('no soy'))).toEqual(UNCLEAR);
  });

  it.each([
    ['орехи', 'без орехов'],
    ['яйцо', 'не ем яйца'],
    ['мёд', 'без меда'],
    ['nut', 'no nuts'],
    ['egg', 'No EGGS'],
    ['лук', 'без лука'],
    // Two letters: only as a whole.
    ['уж', 'без уж'],
  ])('"%s" is a word of "%s"', (word, text) => {
    expect(one({ custom: [word] }, custom(text))).toEqual({
      mark: { items: [word], allergy: false },
    });
  });

  it.each([
    ['яиц', 'без яйца'],
    ['milk', 'no nuts'],
    ['uk', 'no ukrop'],
    // Only negations and prepositions in common.
    ['без', 'без орехов'],
    ['no', 'no nuts'],
    ['with', 'with no nuts'],
    ['аллергия на молоко', 'аллергия на орехи'],
    ['milk', ''],
  ])('"%s" against "%s" is unclear, not "nothing found"', (word, text) => {
    expect(one({ custom: [word] }, custom(text))).toEqual(UNCLEAR);
  });

  it('keeps only the matching words of a phrase (E-4)', () => {
    expect(one({ custom: ['грецкий орех'] }, custom('без орехов'))).toEqual({
      mark: { items: ['орех'], allergy: false },
    });
  });

  it.each([
    ['no gluten', 'gluten'],
    ['без глютена', 'глютен'],
    ['целиакия', 'целиакия'],
  ])('«%s» gives one gluten reason (ADR-0088 §1)', (text, word) => {
    const mark = { items: ['gluten'], allergy: true };
    for (const r of [
      { keys: ['gluten'] },
      { custom: [word] },
      { keys: ['gluten'], custom: [word] },
    ])
      expect(one(r, custom(text))).toEqual({ mark });
  });

  it('ignores blank words and repeats; an allergy in the own text marks it so', () => {
    expect(one({ custom: ['', ' '] }, custom('no nuts'))).toEqual({});
    expect(
      one({ custom: ['nuts', 'Nuts'] }, custom('allergy to nuts')),
    ).toEqual({ mark: { items: ['nuts'], allergy: true } });
  });

  it('a reason wins over unclear; unclear alone stays', () => {
    const d = diet({ avoid: ['gluten_free'] });
    expect(one({ keys: ['gluten'], unclear: true }, d)).toEqual({
      mark: { items: ['gluten'], allergy: true },
    });
    expect(one({ unclear: true }, d)).toEqual(UNCLEAR);
  });

  it('keeps at most 5 reasons: gluten, lactose and the own text first', () => {
    const d = diet({
      type: 'vegan',
      avoid: ['lactose_free', 'gluten_free'],
      custom: 'no nuts',
    });
    const keys = ['meat', 'fish', 'seafood', 'dairy', 'lactose', 'gluten'];
    expect(one({ keys, custom: ['nuts'] }, d)).toEqual({
      mark: {
        items: ['gluten', 'lactose', 'nuts', 'meat', 'fish'],
        allergy: true,
      },
    });
  });

  it('is unclear without a row; drops unknown and repeated indexes (E-6)', () => {
    const d = diet({ avoid: ['gluten_free'] });
    const rows = [
      row({ index: 0 }),
      row({ index: 0, keys: ['gluten'] }),
      row({ index: 7, keys: ['gluten'] }),
      row({ index: -1 }),
      row({ index: 0.5 }),
    ];
    expect(recipeCheckItems(rows, ['Rice', 'Flour'], d)).toEqual([
      { name: 'Rice' },
      { name: 'Flour', unclear: true },
    ]);
    expect(recipeCheckItems(rows.slice(2), ['Rice', 'Flour'], d)).toBeNull();
    expect(recipeCheckItems([], ['Rice'], d)).toBeNull();
  });
});

describe('recipeCheckState', () => {
  const d = diet({ avoid: ['lactose_free', 'gluten_free'], custom: 'no nuts' });
  const names = (...list: string[]) => list.map((name) => ({ name }));
  const check = { items: names('Flour', 'Milk'), diet: d };

  it('stays fresh for another order, case, spaces and repeats', () => {
    expect(
      recipeCheckState(check, names(' milk', 'FLOUR', 'Milk'), {
        ...d,
        avoid: ['gluten_free', 'lactose_free'],
      }),
    ).toBe('fresh');
  });

  it('sees changed names, a changed set and a changed diet', () => {
    for (const list of [
      ['Flour'],
      ['Flour', 'Oat milk'],
      ['Flour', 'Milk', 'Egg'],
    ])
      expect(recipeCheckState(check, names(...list), d)).toBe('recipe_changed');
    for (const change of [
      { type: 'vegan' as const },
      { avoid: ['gluten_free' as const] },
      { custom: null },
    ])
      expect(recipeCheckState(check, check.items, { ...d, ...change })).toBe(
        'diet_changed',
      );
  });

  it('lists names once, in order, as first written', () => {
    expect(checkedNames(names('Milk', 'Egg', 'milk ', 'Salt'))).toEqual([
      'Milk',
      'Egg',
      'Salt',
    ]);
  });
});
