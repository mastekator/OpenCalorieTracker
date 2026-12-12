import type { AiQuestion, RecognizedDish } from '@oct/shared';
import { describe, expect, it } from 'vitest';
import { QUESTIONS_PROMPT, sanitizeQuestions } from './questions.js';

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

  it('keeps one question per dish: the one with the larger kcal gap', () => {
    const small = question(0, 10, { what: true });
    const big = question(0, 100, { text: 'With syrup?' });
    expect(sanitizeQuestions([small, big], coffees)).toEqual([big]);
  });

  it('of four questions keeps the three with the largest kcal gaps', () => {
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
      [2, 350],
      [3, 240],
      [0, 210],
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
    expect(QUESTIONS_PROMPT).toMatch(/"what" true, even when you are sure/);
    expect(QUESTIONS_PROMPT).toMatch(/dish the user named/);
  });
});
