import type { AiTestPhoto } from '@oct/shared';

/** The reference set as a finished run returns it; one miss per kind of reason. */
export const TEST_PHOTOS: AiTestPhoto[] = [
  {
    file: 'banana.jpg',
    expected: 'banana; 70-160 kcal; exact',
    got: 'banana',
    kcal: 105,
    levels: 'exact',
    ms: 2800,
    result: 'ok',
  },
  {
    file: 'eggs.jpg',
    expected: 'egg, egg, egg; 150-300 kcal; exact',
    got: 'egg, egg, egg',
    kcal: 234,
    levels: 'exact,exact,exact',
    ms: 3900,
    result: 'ok',
  },
  {
    file: 'bread-slice.jpg',
    expected: 'rye bread slice; 50-180 kcal; exact',
    got: 'rye bread',
    kcal: 95,
    levels: 'high',
    ms: 3400,
    result: 'not every dish is exact',
  },
  {
    file: 'pilaf.jpg',
    expected: 'pilaf; 455-845 kcal; notExact',
    got: 'Pilaf with beef',
    kcal: 720,
    levels: 'medium',
    ms: 4600,
    result: 'ok',
  },
  {
    file: 'salad.jpg',
    expected: 'spinach and tuna salad with dressing; 150-650 kcal; notExact',
    got: 'salad',
    kcal: 900,
    levels: 'medium',
    ms: 4200,
    result: 'kcal 900 not in 150-650',
  },
  {
    file: 'chair.jpg',
    expected: '(none)',
    got: '(none)',
    kcal: 0,
    levels: '',
    ms: 2100,
    result: 'ok',
  },
];

/** Photo 4 of 6 in flight. */
export const RUNNING_PHOTOS: AiTestPhoto[] = TEST_PHOTOS.map((p, i) =>
  i < 3 ? p : { file: p.file, expected: p.expected, result: 'pending' },
);

/** Stopped on the first photo by a bad key. */
export const STOPPED_PHOTOS: AiTestPhoto[] = TEST_PHOTOS.map((p, i) =>
  i === 0
    ? {
        file: p.file,
        expected: p.expected,
        ms: 600,
        result: 'error ai_unavailable',
      }
    : { file: p.file, expected: p.expected, result: 'not_run' },
);

/** Set 2 (ADR-0033): counts, a pack per 100 g, several misses at once, a provider error. */
export const SET2_PHOTOS: AiTestPhoto[] = [
  {
    file: 'eggs.jpg',
    expected: 'egg ×3; 170-260 kcal; exact',
    got: 'Chicken egg, raw',
    kcal: 78,
    levels: 'exact',
    ms: 3900,
    result: 'egg: expected 3, got 1 · Calories out of range',
    misses: [
      { code: 'count', dish: 'egg', expected: 3, got: 1 },
      { code: 'kcal' },
    ],
  },
  // The worst case on a phone: six dishes not recognized and two more reasons.
  {
    file: 'noodles.jpg',
    expected:
      'noodle, krupuk, sambal, acar, egg, vegetable; 600-1120 kcal; notExact',
    got: 'Nasi goreng with chicken',
    kcal: 1340,
    levels: 'exact',
    ms: 5600,
    result:
      'Not recognized: noodle, krupuk, sambal, acar, egg, vegetable · Calories out of range · a mixed dish is exact',
    misses: [
      {
        code: 'not_recognized',
        dishes: ['noodle', 'krupuk', 'sambal', 'acar', 'egg', 'vegetable'],
      },
      { code: 'kcal' },
      { code: 'approx' },
    ],
  },
  {
    file: 'sausages.jpg',
    expected: 'sausage; 172-316 kcal/100 g; exact',
    got: 'Pork sausages',
    kcal: 540,
    levels: 'exact',
    ms: 3400,
    result: 'ok',
    misses: [],
  },
  {
    file: 'sushi.jpg',
    expected: 'salmon, tuna, tamago; 230-350 kcal; exact',
    ms: 30000,
    result: 'error ai_unavailable',
  },
];

/** ADR-0089: a name with a comma, provider failures apart from a bad answer, long names. */
export const ANSWER_PHOTOS: AiTestPhoto[] = [
  {
    file: 'eggs.jpg',
    expected: 'egg ×3; 170-260 kcal; exact',
    got: 'Egg, raw, Egg, raw, Egg, raw',
    gotNames: ['Egg, raw', 'Egg, raw', 'Egg, raw'],
    kcal: 234,
    levels: 'exact,exact,exact',
    ms: 3900,
    result: 'ok',
    misses: [],
  },
  {
    file: 'salad.jpg',
    expected: 'spinach and tuna salad with dressing; 150-650 kcal; notExact',
    ms: 30000,
    result: 'error ai_unavailable',
  },
  {
    file: 'borscht.jpg',
    expected: 'borscht; 150-400 kcal; notExact',
    ms: 2400,
    result: 'error ai_invalid_response',
  },
  {
    file: 'pilaf.jpg',
    expected: 'pilaf; 455-845 kcal; notExact',
    got: 'Pilaf',
    gotNames: [
      'Slow-cooked pilaf with beef, carrots, chickpeas, barberries and a head of garlic',
      'Rindfleischetikettierungsüberwachungsaufgabe',
    ],
    kcal: 720,
    levels: 'medium,medium',
    ms: 4600,
    result: 'ok',
    misses: [],
  },
];
