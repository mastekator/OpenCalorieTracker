import type { AiQuestion, RecognizedDish } from '@oct/shared';
import { describe, expect, it } from 'vitest';
import {
  newQuestionStats,
  QUESTIONS_PROMPT,
  questionsLog,
  sanitizeQuestions,
} from './questions.js';

const values = (name: string, grams: number, kcal: number) => ({
  name,
  grams,
  kcal,
  proteinG: 5,
  fatG: 5,
  carbsG: 20,
});
const dish = (name: string, kcal: number, over = {}): RecognizedDish => ({
  ...values(name, 240, kcal),
  confidence: 0.9,
  ...over,
});
/** A question on `dish` whose second option is `delta` kcal above the guess. */
const question = (
  at: number,
  delta: number,
  over: Partial<AiQuestion> = {},
): AiQuestion => ({
  dish: at,
  text: 'What is it?',
  guess: 0,
  options: [
    { label: 'Latte', ...values('Latte', 240, 150) },
    { label: 'Magic', ...values('Magic', 150, 150 + delta) },
  ],
  ...over,
});
const coffees = [dish('Latte', 150), dish('Latte', 150), dish('Latte', 150)];

describe('sanitizeQuestions: «What is it?» (ADR-0062 §2)', () => {
  it('keeps «what» with close kcal; drops an ordinary question with the same options', () => {
    const what = question(0, 10, { what: true });
    expect(sanitizeQuestions([what], coffees)).toEqual([what]);
    expect(sanitizeQuestions([question(0, 10)], coffees)).toEqual([]);
  });

  it('drops «what» whose options have the same name', () => {
    const q = question(0, 10, { what: true });
    q.options[1]!.name = ' latte ';
    expect(sanitizeQuestions([q], coffees)).toEqual([]);
  });

  it('sends «what» only as true', () => {
    const [q] = sanitizeQuestions([question(0, 100, { what: false })], coffees);
    expect(q).not.toHaveProperty('what');
  });

  it('keeps one question per dish: «what» even with the smaller kcal gap', () => {
    const small = question(0, 10, { what: true });
    const big = question(0, 100, { text: 'With syrup?' });
    expect(sanitizeQuestions([big, small], coffees)).toEqual([small]);
  });

  it('of four questions keeps «what», then the two largest kcal gaps', () => {
    const dishes = [...coffees, dish('Latte', 150)];
    const qs = [
      question(0, 60),
      question(1, 20, { what: true }),
      question(2, 200),
      question(3, 90),
    ];
    expect(
      sanitizeQuestions(qs, dishes).map((q) => [q.dish, q.options[1]!.kcal]),
    ).toEqual([
      [1, 170],
      [2, 350],
      [3, 240],
    ]);
  });

  it('«what» on a mixed plate does not push out questions about other dishes', () => {
    const plate = [dish('Chicken with rice', 600), ...coffees.slice(1)];
    const what = question(0, 30, { what: true });
    const qs = [question(0, 300), what, question(1, 100), question(2, 80)];
    expect(sanitizeQuestions(qs, plate).map((q) => q.dish)).toEqual([0, 1, 2]);
    expect(sanitizeQuestions(qs, plate)[0]).toEqual(what);
  });

  it('with more than three «what» keeps the first three of them', () => {
    const dishes = [...coffees, dish('Latte', 150)];
    const qs = [
      question(0, 300),
      ...[1, 2, 3].map((at) => question(at, 10 * at, { what: true })),
    ];
    const out = sanitizeQuestions(
      [question(0, 5, { what: true }), ...qs],
      dishes,
    );
    expect(out.map((q) => [q.dish, !!q.what])).toEqual([
      [3, true],
      [2, true],
      [1, true],
    ]);
  });

  it('drops «what» about a dish the user named, keeps its ordinary question (ADR-0062 §4)', () => {
    const named = [dish('Magic', 110, { named: true })];
    const ordinary = question(0, 100);
    expect(
      sanitizeQuestions([question(0, 10, { what: true }), ordinary], named),
    ).toEqual([ordinary]);
  });

  it('the prompt asks «what» even when sure, but not about a named dish', () => {
    expect(QUESTIONS_PROMPT).toMatch(
      /required for every dish with a non-empty "confusedWith", even when you are sure/,
    );
    // An allowed empty list let the model skip every question (OCT-1236).
    expect(QUESTIONS_PROMPT).not.toMatch(/empty list/);
    expect(QUESTIONS_PROMPT).toMatch(/never offer the name of the whole plate/);
    expect(QUESTIONS_PROMPT).toMatch(/dish the user named/);
  });

  it('the prompt asks «what» about mixed plates and national dishes, not eggs or bananas', () => {
    expect(QUESTIONS_PROMPT).toMatch(/a mixed plate \(rice with several sides/);
    expect(QUESTIONS_PROMPT).toMatch(
      /nasi campur, chicken with rice, nasi goreng/,
    );
    expect(QUESTIONS_PROMPT).toMatch(
      /an empty string for an unambiguous item \(an egg, a banana\)/,
    );
  });
});

describe('sanitizeQuestions: own drinks (ADR-0062 §3)', () => {
  const drinks = [
    { name: 'Magic', kcal: 60, proteinG: 3, fatG: 3.2, carbsG: 4.8 },
    { name: 'Raf', kcal: 120, proteinG: 2, fatG: 8, carbsG: 10 },
    { name: 'magic ', kcal: 1, proteinG: 0, fatG: 0, carbsG: 0 },
  ];
  const latte = dish('Latte', 150, { drink: true });
  const option = (label: string, ownDrink: string | null = null) => ({
    label,
    ...values(label, 240, 150),
    ownDrink,
  });
  const what = (options: AiQuestion['options'], guess = 0): AiQuestion => ({
    dish: 0,
    text: 'What is it?',
    guess,
    what: true,
    options,
  });
  const run = (q: AiQuestion, d = latte, locale = 'en') =>
    sanitizeQuestions([q], [d], undefined, [], drinks, locale);

  it('puts own drinks first with the saved numbers × the volume, the guess index follows', () => {
    const [q] = run(
      what([option('Latte'), option('Flat white'), option('Mine', ' MAGIC ')]),
    );
    expect(q!.guess).toBe(1);
    // The freshest drink wins a duplicate name; the model's numbers are unused.
    expect(q!.options[0]).toEqual({
      label: 'Mine',
      name: 'Magic',
      grams: 240,
      kcal: 144,
      proteinG: 7.2,
      fatG: 7.7,
      carbsG: 11.5,
    });
    expect(q!.options[0]).not.toHaveProperty('ownDrink');
    expect(q!.options.map((o) => o.name)).toEqual([
      'Magic',
      'Latte',
      'Flat white',
    ]);
  });

  it('keeps the guess when own drinks push it past four options', () => {
    const [q] = run(
      what(
        [
          option('A'),
          option('B'),
          option('C'),
          option('Guess'),
          option('M', 'Magic'),
          option('R', 'Raf'),
        ],
        3,
      ),
    );
    expect(q!.options.map((o) => o.label)).toEqual(['M', 'R', 'A', 'Guess']);
    expect(q!.guess).toBe(3);
  });

  it('drops an unknown drink, a repeated one and one for food; drops the question if it is the guess', () => {
    const [q] = run(
      what([
        option('Latte'),
        option('X', 'Unknown'),
        option('M', 'Magic'),
        option('M2', 'magic'),
        option('Cappuccino'),
      ]),
    );
    expect(q!.options.map((o) => o.label)).toEqual([
      'M',
      'Latte',
      'Cappuccino',
    ]);
    // Food: the own option goes, one option is left.
    expect(
      run(what([option('Latte'), option('M', 'Magic')]), dish('Latte', 150)),
    ).toEqual([]);
    expect(run(what([option('M', 'Magic'), option('Latte')]))).toEqual([]);
  });

  it('an own drink always matters in an ordinary question', () => {
    const [q] = run({
      ...what([option('Latte'), option('R', 'Raf')]),
      what: null,
    });
    expect(q!.options[0]!.name).toBe('Raf');
  });

  it('marks an own drink named like the guess: «(mine)» / «(мой)»', () => {
    const q = what([option('Magic'), option('Magic', 'Magic')]);
    expect(run(q)[0]!.options.map((o) => o.label)).toEqual([
      'Magic (mine)',
      'Magic',
    ]);
    expect(run(q, latte, 'ru')[0]!.options[0]!.label).toBe('Magic (мой)');
    const long = what([
      option('Magic'),
      { ...option('Magic', 'Magic'), label: 'M'.repeat(30) },
    ]);
    expect(run(long)[0]!.options[0]!.label).toBe('M'.repeat(18) + ' (mine)');
  });
});

it('OCT-1225: an option keeps its fiber within its weight; an own drink and a recipe have none', () => {
  const option = (label: string, fiberG: number, extra = {}) => ({
    label,
    ...values(label, 240, 150),
    fiberG,
    ...extra,
  });
  const [q] = sanitizeQuestions(
    [
      {
        dish: 0,
        text: 'What is it?',
        guess: 0,
        what: true,
        options: [
          option('Smoothie', 3),
          option('Shake', 900),
          option('Mine', 3, { ownDrink: 'Magic' }),
          option('Recipe', 3, { recipe: 'Green smoothie' }),
        ],
      },
    ],
    [dish('Smoothie', 150, { drink: true })],
    undefined,
    [{ id: 7, name: 'Green smoothie' }],
    [{ name: 'Magic', kcal: 60, proteinG: 3, fatG: 3, carbsG: 5 }],
  );
  expect(q!.options.map((o) => [o.name, o.fiberG])).toEqual([
    ['Magic', undefined],
    ['Smoothie', 3],
    ['Shake', undefined],
    ['Green smoothie', undefined],
  ]);
});

describe('sanitizeQuestions: drop codes (OCT-1198)', () => {
  const dropOf = (
    qs: AiQuestion[],
    dishes = coffees,
    isFixed?: (d: RecognizedDish) => boolean,
  ) => {
    const stats = newQuestionStats();
    sanitizeQuestions(qs, dishes, isFixed, [], [], 'en', stats);
    return stats;
  };
  const one = (q: AiQuestion, dishes?: RecognizedDish[]) =>
    Object.keys(dropOf([q], dishes).drop);

  it('names each reason', () => {
    const big = question(0, 100);
    expect(one(question(9, 100))).toEqual(['dish_range']);
    expect(Object.keys(dropOf([big], coffees, () => true).drop)).toEqual([
      'dish_fixed',
    ]);
    expect(
      one(question(0, 100, { what: true }), [
        dish('Latte', 150, { named: true }),
      ]),
    ).toEqual(['what_named']);
    expect(one({ ...big, text: '  ' })).toEqual(['empty_text']);
    expect(one({ ...big, options: big.options.slice(0, 1) })).toEqual([
      'options_lt2',
    ]);
    expect(
      one({
        ...big,
        options: [{ ...big.options[0]!, label: ' ' }, big.options[1]!],
      }),
    ).toEqual(['empty_option']);
    expect(one({ ...big, guess: 5 })).toEqual(['no_guess']);
    expect(
      one({
        ...big,
        what: true,
        options: [big.options[0]!, { ...big.options[1]!, name: 'latte' }],
      }),
    ).toEqual(['what_same_names']);
    expect(one(question(0, 10))).toEqual(['below_threshold']);
  });

  it('counts repeats on a dish and the cut over 3, and logs before/after', () => {
    const qs = [0, 0, 1, 2].map((at) => question(at, 100));
    const dishes = [...coffees, dish('Latte', 150)];
    const stats = dropOf([...qs, question(3, 100)], dishes);
    expect(stats).toEqual({ raw: 5, drop: { dup_dish: 1, over_max: 1 } });
    expect(questionsLog(stats, 3)).toBe(
      'questions_raw=5 questions=3 drop=dup_dish:1,over_max:1',
    );
    expect(questionsLog(newQuestionStats(), 0)).toBe(
      'questions_raw=0 questions=0 drop=-',
    );
  });
});
