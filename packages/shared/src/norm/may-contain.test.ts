import { describe, expect, it } from 'vitest';
import { dietKeys, sanitizeMayContain } from './may-contain.js';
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
      items: ['dairy', 'meat', 'fish', 'eggs', 'nuts'],
      allergy: false,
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
