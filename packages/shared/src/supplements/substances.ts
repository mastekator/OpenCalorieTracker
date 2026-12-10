import { ageYears } from '../dates.js';
import { MICRO_KEYS } from '../micros/micros.js';

/** Catalog order; the unit is in the key, and the first eight are the micronutrients of a day (ADR-0060 §2). */
export const SUBSTANCE_KEYS = [
  ...MICRO_KEYS,
  'vitAMcg',
  'vitEMg',
  'vitKMcg',
  'vitB1Mg',
  'vitB2Mg',
  'vitB3Mg',
  'vitB5Mg',
  'vitB6Mg',
  'vitB7Mcg',
  'folateMcg',
  'vitB12Mcg',
  'zincMg',
  'seleniumMcg',
  'iodineMcg',
  'copperMg',
  'manganeseMg',
  'chromiumMcg',
  'molybdenumMcg',
  'phosphorusMg',
] as const;
export type SubstanceKey = (typeof SUBSTANCE_KEYS)[number];

export interface Substance {
  unit: 'g' | 'mg' | 'mcg';
  /** Catches typos and misread labels; not a medical limit. In `unit`. */
  maxPerServing: number;
  /** Names and synonyms, RU and EN, for the search. */
  synonyms: readonly string[];
  /** EFSA tolerable upper intake level per day, in `unit`; `teen` — ages 15–17. */
  ul?: { adult: number; teen: number | null };
}

// No `ul` on vitB3Mg: it depends on the form (nicotinic acid or nicotinamide), which is not stored.
export const SUBSTANCES: Record<SubstanceKey, Substance> = {
  fiberG: {
    unit: 'g',
    maxPerServing: 50,
    synonyms: [
      'fiber',
      'fibre',
      'psyllium',
      'inulin',
      'клетчатка',
      'пищевые волокна',
      'псиллиум',
      'инулин',
    ],
  },
  sodiumMg: {
    unit: 'mg',
    maxPerServing: 10_000,
    synonyms: ['sodium', 'натрий'],
  },
  potassiumMg: {
    unit: 'mg',
    maxPerServing: 10_000,
    synonyms: ['potassium', 'калий'],
  },
  calciumMg: {
    unit: 'mg',
    maxPerServing: 10_000,
    synonyms: ['calcium', 'кальций'],
    ul: { adult: 2500, teen: null },
  },
  ironMg: {
    unit: 'mg',
    maxPerServing: 500,
    synonyms: ['iron', 'ferrous', 'железо'],
  },
  magnesiumMg: {
    unit: 'mg',
    maxPerServing: 5000,
    synonyms: ['magnesium', 'магний'],
    ul: { adult: 250, teen: 250 },
  },
  vitCMg: {
    unit: 'mg',
    maxPerServing: 10_000,
    synonyms: [
      'vitamin c',
      'ascorbic acid',
      'ascorbate',
      'витамин c',
      'аскорбиновая кислота',
      'аскорбинка',
      'аскорбат',
    ],
  },
  vitDMcg: {
    unit: 'mcg',
    maxPerServing: 2500,
    synonyms: [
      'vitamin d2',
      'vitamin d3',
      'cholecalciferol',
      'ergocalciferol',
      'витамин d2',
      'витамин d3',
      'витамин д2',
      'витамин д3',
      'холекальциферол',
      'эргокальциферол',
    ],
    ul: { adult: 100, teen: 100 },
  },
  vitAMcg: {
    unit: 'mcg',
    maxPerServing: 60_000,
    synonyms: [
      'vitamin a',
      'retinol',
      'retinyl',
      'beta-carotene',
      'витамин a',
      'ретинол',
      'ретинил',
      'бета-каротин',
    ],
    ul: { adult: 3000, teen: 2600 },
  },
  vitEMg: {
    unit: 'mg',
    maxPerServing: 3000,
    synonyms: ['vitamin e', 'tocopherol', 'витамин e', 'токоферол'],
    ul: { adult: 300, teen: 260 },
  },
  vitKMcg: {
    unit: 'mcg',
    maxPerServing: 50_000,
    synonyms: [
      'vitamin k1',
      'vitamin k2',
      'mk-7',
      'phylloquinone',
      'menaquinone',
      'витамин k1',
      'витамин k2',
      'филлохинон',
      'менахинон',
    ],
  },
  vitB1Mg: {
    unit: 'mg',
    maxPerServing: 1000,
    synonyms: [
      'vitamin b1',
      'thiamin',
      'thiamine',
      'benfotiamine',
      'витамин b1',
      'тиамин',
      'бенфотиамин',
    ],
  },
  vitB2Mg: {
    unit: 'mg',
    maxPerServing: 1000,
    synonyms: ['vitamin b2', 'riboflavin', 'витамин b2', 'рибофлавин'],
  },
  vitB3Mg: {
    unit: 'mg',
    maxPerServing: 5000,
    synonyms: [
      'vitamin b3',
      'niacin',
      'niacinamide',
      'nicotinamide',
      'nicotinic acid',
      'витамин b3',
      'витамин pp',
      'ниацин',
      'ниацинамид',
      'никотинамид',
      'никотиновая кислота',
    ],
  },
  vitB5Mg: {
    unit: 'mg',
    maxPerServing: 5000,
    synonyms: [
      'vitamin b5',
      'pantothenic acid',
      'pantothenate',
      'витамин b5',
      'пантотеновая кислота',
      'пантотенат',
    ],
  },
  vitB6Mg: {
    unit: 'mg',
    maxPerServing: 300,
    synonyms: [
      'vitamin b6',
      'pyridoxine',
      'pyridoxal',
      'p-5-p',
      'витамин b6',
      'пиридоксин',
      'пиридоксаль',
    ],
    ul: { adult: 12, teen: 10.7 },
  },
  vitB7Mcg: {
    unit: 'mcg',
    maxPerServing: 100_000,
    synonyms: [
      'vitamin b7',
      'vitamin h',
      'biotin',
      'витамин b7',
      'витамин h',
      'биотин',
    ],
  },
  folateMcg: {
    unit: 'mcg',
    maxPerServing: 15_000,
    synonyms: [
      'folate',
      'folic acid',
      'vitamin b9',
      'methylfolate',
      'фолат',
      'фолиевая кислота',
      'витамин b9',
      'метилфолат',
    ],
    ul: { adult: 1000, teen: 800 },
  },
  vitB12Mcg: {
    unit: 'mcg',
    maxPerServing: 25_000,
    synonyms: [
      'vitamin b12',
      'cobalamin',
      'cyanocobalamin',
      'methylcobalamin',
      'витамин b12',
      'кобаламин',
      'цианокобаламин',
      'метилкобаламин',
    ],
  },
  zincMg: {
    unit: 'mg',
    maxPerServing: 200,
    synonyms: ['zinc', 'цинк'],
    ul: { adult: 25, teen: 22 },
  },
  seleniumMcg: {
    unit: 'mcg',
    maxPerServing: 5000,
    synonyms: ['selenium', 'selenomethionine', 'селен', 'селенометионин'],
    ul: { adult: 255, teen: 230 },
  },
  iodineMcg: {
    unit: 'mcg',
    maxPerServing: 50_000,
    synonyms: ['iodine', 'iodide', 'йод', 'йодид'],
    ul: { adult: 600, teen: 500 },
  },
  copperMg: {
    unit: 'mg',
    maxPerServing: 50,
    synonyms: ['copper', 'медь'],
    ul: { adult: 5, teen: 4 },
  },
  manganeseMg: {
    unit: 'mg',
    maxPerServing: 100,
    synonyms: ['manganese', 'марганец'],
  },
  chromiumMcg: {
    unit: 'mcg',
    maxPerServing: 10_000,
    synonyms: ['chromium', 'хром'],
  },
  molybdenumMcg: {
    unit: 'mcg',
    maxPerServing: 10_000,
    synonyms: ['molybdenum', 'молибден'],
    ul: { adult: 600, teen: 500 },
  },
  phosphorusMg: {
    unit: 'mg',
    maxPerServing: 5000,
    synonyms: ['phosphorus', 'phosphate', 'фосфор', 'фосфат'],
  },
};

/** The EFSA upper level for the age on `date`; no birth date — an adult. Null — none set, or under 15. */
export function upperLevel(
  key: SubstanceKey,
  birthDate: string | null | undefined,
  date: string,
): number | null {
  const { ul } = SUBSTANCES[key];
  const age = birthDate ? ageYears(birthDate, date) : 18;
  if (!ul || age < 15) return null;
  return age < 18 ? ul.teen : ul.adult;
}

// People type a vitamin's letter in either alphabet, and "B-6" or "B 6".
const LOOKALIKES: Record<string, string> = {
  а: 'a',
  в: 'b',
  с: 'c',
  е: 'e',
  ё: 'e',
  к: 'k',
  н: 'h',
  р: 'p',
};
const fold = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\s-]+/g, '')
    .replace(/[авсеёкнр]/g, (c) => LOOKALIKES[c]!);

/** Substances with the query in a name or synonym, in catalog order; an empty query finds all. */
export function searchSubstances(query: string): SubstanceKey[] {
  const q = fold(query);
  return SUBSTANCE_KEYS.filter((k) =>
    SUBSTANCES[k].synonyms.some((s) => fold(s).includes(q)),
  );
}
