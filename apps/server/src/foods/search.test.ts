import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { searchKey, type Food } from '@oct/shared';
import {
  indexFoods,
  loadFoods,
  matchFood,
  searchFoods,
  withinOneEdit,
} from './search.js';

const index = loadFoods();
const names = (q: string, locale: 'en' | 'ru' = 'ru') =>
  searchFoods(index, searchKey(q), locale).map((m) => m.name);

describe('foods.json', () => {
  it('passes the schema: unique ids, kcal 0–900, both names, portions > 0', () => {
    expect(index.length).toBeGreaterThanOrEqual(1500);
    expect(index.length).toBeLessThanOrEqual(3000);
  });
});

describe('loadFoods', () => {
  it('stops on a missing or broken file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'foods-'));
    const file = (body: string, name = 'broken') => {
      const f = join(dir, `${name}.json`);
      writeFileSync(f, body);
      return pathToFileURL(f);
    };
    expect(() => loadFoods(pathToFileURL(join(dir, 'none.json')))).toThrow(
      /Cannot read/,
    );
    expect(() => loadFoods(file('{'))).toThrow(/Cannot read/);
    expect(() =>
      loadFoods(
        file(JSON.stringify([{ id: 'usda:1', names: { en: 'x' } }]), 'bad'),
      ),
    ).toThrow(/Invalid food database/);
  });
});

describe('withinOneEdit', () => {
  it('allows one insertion, deletion, substitution or swap', () => {
    expect(withinOneEdit('грчека', 'гречка')).toBe(true);
    expect(withinOneEdit('яблако', 'яблоко')).toBe(true);
    expect(withinOneEdit('banan', 'banana')).toBe(true);
    expect(withinOneEdit('bnana', 'banana')).toBe(true);
    expect(withinOneEdit('abc', 'xyz')).toBe(false);
    expect(withinOneEdit('гчрека', 'гречка')).toBe(false);
  });
});

describe('searchFoods', () => {
  // Examples of AC-4.2 and E-10.10 of the product document, on the full database.
  const top3 = (q: string, locale: 'en' | 'ru' = 'ru') =>
    names(q, locale).slice(0, 3);

  it('forgives one typo in words of 5+ letters', () => {
    expect(top3('грчека')).toContain('Гречка, варёная');
    expect(top3('яблако')[0]).toBe('Яблоко');
    expect(top3('banan', 'en')[0]).toBe('Banana');
  });

  it('finds Russian typed in Latin and English names in a Russian interface', () => {
    expect(top3('tvorog')[0]).toMatch(/^Творог/);
    expect(names('apple')).toContain('Яблоко');
  });

  it('puts the general food above narrower ones', () => {
    const apples = names('Яблоко');
    expect(apples[0]).toBe('Яблоко');
    expect(apples.indexOf('Яблоко, варёное')).toBeGreaterThan(0);
    expect(names('apple', 'en')[0]).toBe('Apple');
  });

  it('ignores case, ё and punctuation', () => {
    expect(top3('ЁЖЕВИКА')[0]).toBe('Ежевика');
    expect(top3('свекла')).toContain('Свёкла, варёная');
    expect(names('ВАРЕНОЕ ЯБЛОКО')).toEqual(['Яблоко, варёное']);
  });

  it('ranks a food without the asked fat % lower instead of hiding it', () => {
    expect(top3('кефир 2,5%')[0]).toBe('Кефир нежирный');
    expect(names('молоко 2%')[0]).toBe('Молоко 2%');
    expect(names('2 5')).toEqual([]);
  });

  it('does not forgive typos in short words', () => {
    expect(names('сыт')).toEqual([]);
    expect(names('сыр').length).toBeGreaterThan(0);
  });

  it('searches 3 000 foods in under 50 ms', () => {
    const base = index.map((f) => f.food);
    const many: Food[] = Array.from({ length: 3000 }, (_, i) => {
      const f = base[i % base.length]!;
      return {
        ...f,
        id: `usda:${i}`,
        names: { en: `${f.names.en} ${i}`, ru: `${f.names.ru} ${i}` },
      };
    });
    const big = indexFoods(many);
    searchFoods(big, 'грчека', 'ru');
    const start = performance.now();
    const found = searchFoods(big, searchKey('яблако вареное'), 'ru');
    expect(performance.now() - start).toBeLessThan(50);
    expect(found.length).toBeGreaterThan(0);
  });
});

describe('matchFood (ADR-0056 §2)', () => {
  let n = 0;
  const food = (en: string, kcal = 100, per: 'g' | 'ml' = 'g'): Food => ({
    id: `usda:${++n}`,
    names: { en, ru: en },
    kcal,
    protein: 1,
    fat: 1,
    carbs: 1,
    per,
    portions: [],
  });
  const match = (names: (string | Food)[], q: string, unit: 'g' | 'ml' = 'g') =>
    matchFood(
      indexFoods(names.map((x) => (typeof x === 'string' ? food(x) : x))),
      q,
      unit,
    )?.names.en ?? null;

  it('matches whole words only: no prefixes, typos or transliteration', () => {
    const db = ['Buckwheat groats, cooked', 'Rice, white, cooked'];
    expect(match(db, 'buckwheat, boiled')).toBe('Buckwheat groats, cooked');
    expect(match(db, 'Buckwheat Groats, Boiled')).toBe(
      'Buckwheat groats, cooked',
    );
    expect(match(db, 'buck, boiled')).toBeNull();
    expect(match(db, 'buckweat, boiled')).toBeNull();
    expect(match(db, 'grechka, boiled')).toBeNull();
    expect(match(db, 'гречка, boiled')).toBeNull();
    expect(match(db, 'buckwheat porridge, boiled')).toBeNull();
  });

  it('ignores the English plural on both sides', () => {
    expect(match(['Potatoes, raw'], 'potato, raw')).toBe('Potatoes, raw');
    expect(match(['Potato, raw'], 'potatoes, raw')).toBe('Potato, raw');
    expect(match(['Blueberries, raw'], 'blueberry, raw')).toBe(
      'Blueberries, raw',
    );
    expect(match(['Peaches, raw'], 'peach, raw')).toBe('Peaches, raw');
    expect(match(['Asparagus, raw'], 'asparagus, raw')).toBe('Asparagus, raw');
  });

  it.each([
    ['boiled', 'Rice, cooked'],
    ['boiled', 'Rice, boiled'],
    ['boiled', 'Egg, hard-boiled'],
    ['fried', 'Egg, fried'],
    ['fried', 'Pork, pan-fried'],
    ['fried', 'Pork, pan-broiled'],
    ['grilled', 'Pork, grilled'],
    ['grilled', 'Pork, broiled'],
    ['baked', 'Potatoes, baked'],
    ['baked', 'Chicken, roasted'],
    ['baked', 'Chicken, cooked, roasted'],
    ['dried', 'Apples, dried'],
    ['dry', 'Rice, dry'],
    ['raw', 'Rice, raw'],
  ])('state %s matches "%s" and no other state does', (state, name) => {
    const word = name.split(',')[0]!;
    for (const s of [
      'raw',
      'boiled',
      'fried',
      'grilled',
      'baked',
      'dried',
      'dry',
    ])
      expect(match([name], `${word}, ${s}`)).toBe(s === state ? name : null);
  });

  it('takes a name without a state word as raw', () => {
    expect(match(['Banana'], 'banana, raw')).toBe('Banana');
    expect(match(['Banana'], 'banana, boiled')).toBeNull();
  });

  it('is no match without a state or with one outside the list (E-8.2)', () => {
    expect(match(['Banana'], 'banana')).toBeNull();
    expect(match(['Banana'], 'banana, fresh')).toBeNull();
    expect(match(['Banana'], 'banana, ')).toBeNull();
    expect(match(['Banana'], ', raw')).toBeNull();
    expect(match(['Rice, cooked'], 'rice, cooked')).toBeNull();
  });

  it('never matches a food processed in a way outside the table', () => {
    expect(match(['Tuna, canned in water'], 'tuna, raw')).toBeNull();
    expect(match(['Salmon, smoked'], 'salmon, raw')).toBeNull();
    expect(match(['Beef, stewed'], 'beef, boiled')).toBeNull();
    expect(match(['Peas, frozen'], 'pea, raw')).toBe('Peas, frozen');
    expect(match(['Beans, dried, cooked'], 'bean, dried')).toBeNull();
  });

  it('takes the food with the fewest other words (E-8.3)', () => {
    const db = ['Apple pie', 'Apple', 'Apple juice'];
    expect(match(db, 'apple, raw')).toBe('Apple');
    expect(
      match(
        ['Potatoes, boiled in skin', 'Potatoes, boiled, peeled'],
        'potato, boiled',
      ),
    ).toBe('Potatoes, boiled, peeled');
  });

  it('is no match for equal candidates with different kcal, the first for the same kcal (AC-3.2)', () => {
    expect(
      match(
        [food('Rice, white, cooked', 130), food('Rice, brown, cooked', 112)],
        'rice, boiled',
      ),
    ).toBeNull();
    expect(
      match(
        [
          food('Rice, white, cooked', 130),
          food('Rice, parboiled, cooked', 130),
        ],
        'rice, boiled',
      ),
    ).toBe('Rice, white, cooked');
  });

  it('keeps millilitres and grams apart (E-8.4)', () => {
    const db = [food('Milk, whole', 63, 'ml'), food('Milk, whole, dry', 496)];
    expect(match(db, 'whole milk, raw', 'ml')).toBe('Milk, whole');
    expect(match(db, 'whole milk, raw', 'g')).toBeNull();
    expect(match(db, 'whole milk, dry', 'ml')).toBeNull();
  });

  it('finds plain foods in the real database', () => {
    const real = (q: string) => matchFood(index, q, 'g')?.names.en ?? null;
    expect(real('banana, raw')).toBe('Banana');
    expect(real('buckwheat, boiled')).toBe('Buckwheat groats, cooked');
    expect(real('tuna, raw') ?? '').not.toMatch(/canned/i);
  });
});
