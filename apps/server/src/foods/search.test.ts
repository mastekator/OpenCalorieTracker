import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { searchKey, type Food } from '@oct/shared';
import { indexFoods, loadFoods, searchFoods, withinOneEdit } from './search.js';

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
