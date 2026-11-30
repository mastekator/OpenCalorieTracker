import { describe, expect, it } from 'vitest';
import { searchKey, translit } from './foods.js';

describe('searchKey', () => {
  it('drops case, ё, diacritics and punctuation', () => {
    expect(searchKey('Кефир 2,5%')).toBe('кефир 2 5');
    expect(searchKey('Яблоко печёное')).toBe('яблоко печеное');
    expect(searchKey('  Crème-brûlée! ')).toBe('creme brulee');
  });
});

describe('translit', () => {
  it('turns Latin into Cyrillic, longer combinations first', () => {
    expect(translit('tvorog')).toBe('творог');
    expect(translit('Shchi')).toBe('щи');
    expect(translit('zhurnal kasha')).toBe('журнал каша');
  });
});
