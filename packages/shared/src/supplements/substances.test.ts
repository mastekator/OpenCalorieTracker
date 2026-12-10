import { describe, expect, it } from 'vitest';
import { MICRO_KEYS } from '../micros/micros.js';
import {
  SUBSTANCES,
  SUBSTANCE_KEYS,
  searchSubstances,
  upperLevel,
  type SubstanceKey,
} from './substances.js';

describe('SUBSTANCES', () => {
  it('has 27 keys with the day micronutrients first', () => {
    expect(new Set(SUBSTANCE_KEYS).size).toBe(27);
    expect(SUBSTANCE_KEYS.slice(0, 8)).toEqual([...MICRO_KEYS]);
  });

  it.each(SUBSTANCE_KEYS)('%s: the unit is the one in the key', (key) => {
    const { unit, maxPerServing, ul } = SUBSTANCES[key];
    expect(key.toLowerCase().endsWith(unit)).toBe(true);
    expect(maxPerServing).toBeGreaterThan(ul?.adult ?? 0);
  });
});

describe('upperLevel', () => {
  // EFSA "Overview on Tolerable Upper Intake Levels", version 11 (2025): [adult, 15–17]
  const EFSA: Partial<Record<SubstanceKey, [number, number | null]>> = {
    vitAMcg: [3000, 2600],
    vitDMcg: [100, 100],
    vitEMg: [300, 260],
    vitB6Mg: [12, 10.7],
    folateMcg: [1000, 800],
    magnesiumMg: [250, 250],
    zincMg: [25, 22],
    seleniumMcg: [255, 230],
    iodineMcg: [600, 500],
    copperMg: [5, 4],
    molybdenumMcg: [600, 500],
    calciumMg: [2500, null],
  };

  it.each(SUBSTANCE_KEYS)('%s', (key) => {
    const [adult, teen] = EFSA[key] ?? [null, null];
    const on = (birth: string | null) => upperLevel(key, birth, '2026-12-10');
    expect(on(null)).toBe(adult);
    expect(on('2008-12-10')).toBe(adult); // 18 today
    expect(on('2008-12-11')).toBe(teen); // 18 tomorrow
    expect(on('2011-12-10')).toBe(teen); // 15 today
    expect(on('2011-12-11')).toBeNull(); // 15 tomorrow
  });
});

describe('searchSubstances', () => {
  it.each<[string, SubstanceKey]>([
    ['D3', 'vitDMcg'],
    ['Vitamin D3', 'vitDMcg'],
    ['витамин Д', 'vitDMcg'],
    ['Витамин Д3', 'vitDMcg'],
    ['витамин К2', 'vitKMcg'], // Cyrillic К
    ['витамин РР', 'vitB3Mg'], // Cyrillic Р
    ['витамин Н', 'vitB7Mcg'], // Cyrillic Н
    ['ХОЛЕКАЛЬЦИФЕРОЛ', 'vitDMcg'],
    ['Cholecalciferol', 'vitDMcg'],
    ['folic ACID', 'folateMcg'],
    ['Фолиевая', 'folateMcg'],
    ['ниацин', 'vitB3Mg'],
    ['Niacinamide', 'vitB3Mg'],
    ['витамин С', 'vitCMg'], // Cyrillic С
    ['витамин C', 'vitCMg'], // Latin C
    ['Витамин В12', 'vitB12Mcg'], // Cyrillic В
    ['vitamin b-6', 'vitB6Mg'],
    [' железо ', 'ironMg'],
    ['бета-каротин', 'vitAMcg'],
  ])('%s → %s', (query, key) => {
    expect(searchSubstances(query)).toEqual([key]);
  });

  it('finds nothing for an unknown name and everything for an empty query', () => {
    expect(searchSubstances('creatine')).toEqual([]);
    expect(searchSubstances(' ')).toEqual([...SUBSTANCE_KEYS]);
  });
});
