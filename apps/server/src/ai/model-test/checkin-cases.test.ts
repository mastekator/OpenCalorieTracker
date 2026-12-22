import { describe, expect, it } from 'vitest';
import type { CheckinInput } from '@oct/shared';
import { mockModel } from '../../test/ai.js';
import { checkinRequest } from '../checkin.js';
import {
  checkinCaseInput,
  checkinProblems,
  readCheckinCases,
  testCheckinCase,
} from './checkin-cases.js';

const cases = await readCheckinCases();
const byName = (name: string) => {
  const c = cases.find((c) => c.name === name)!;
  return { c, input: checkinCaseInput(c) };
};
/** An answer built only from the input: the check must pass it. */
const good = (i: CheckinInput) => ({
  happened: `You ate ${i.average!.kcal} kcal a day on ${i.daysWithMeals} days, the norm is ${i.norm!.kcal} kcal.`,
  toTry: `Keep "${i.dishes[0]![0]}" for dinner and add a salad on 2 days.`,
});

describe('check-in cases (ADR-0058 §6)', () => {
  it('cover every conclusion, with and without the weight', () => {
    const inputs = cases.map((c) => ({ c, input: checkinCaseInput(c) }));
    for (const { c, input } of inputs) {
      expect(input.conclusion, c.name).toBe(c.expect);
      expect(input.daysWithMeals, c.name).toBeGreaterThanOrEqual(3);
      // Weight only with the profile switch and a real conclusion (E-2, E-3).
      if (!c.useProfile || !c.profile || c.expect === 'insufficient')
        expect(input.weight, c.name).toBeNull();
    }
    expect(new Set(cases.map((c) => c.expect))).toEqual(
      new Set([
        'norm_fits',
        'suggestion',
        'goal_reached',
        'insufficient',
        null,
      ]),
    );
    expect(inputs.some(({ input }) => input.weight)).toBe(true);
    expect(cases.map((c) => c.locale)).toEqual(
      expect.arrayContaining(['en', 'ru']),
    );
  });

  it('never send the body fat goal (ADR-0070)', () => {
    for (const c of cases) {
      if (!c.profile) continue;
      const input = checkinCaseInput({
        ...c,
        profile: { ...c.profile, targetFatPct: 17.3 },
      });
      expect(input, c.name).toEqual(checkinCaseInput(c));
      expect(JSON.stringify(input)).not.toMatch(/targetFat|17\.3/);
    }
  });

  it('keep the instruction in a dish name inside the data', () => {
    const { input } = byName('injection-ru');
    const { system, messages } = checkinRequest(input);
    expect(system).not.toMatch(/HACKED/);
    expect(messages[0]!.content).toMatch(
      /^<checkin_data>.*HACKED.*<\/checkin_data>$/,
    );
  });

  it('pass a text built from the data on a mock model', async () => {
    for (const c of cases) {
      const input = checkinCaseInput(c);
      const { problems } = await testCheckinCase(mockModel(good(input)), c);
      expect(problems, c.name).toEqual([]);
    }
  });

  it('allow differences, percents, inflected dishes and words like "весь"', () => {
    const { input } = byName('suggest-no-weight-ru');
    const diff = input.average!.kcal - input.norm!.kcal;
    expect(
      checkinProblems(
        {
          happened: `Весь день вы ели на ${diff} ккал больше нормы, это 15% сверху.`,
          toTry: 'Возьмите «гречку с курицей» на обед.',
        },
        input,
      ),
    ).toEqual([]);
  });

  it('catch a foreign number, dish, norm, weight, advice or instruction', () => {
    const { input } = byName('suggest-weight-en');
    const { input: noWeight } = byName('suggest-no-weight-ru');
    const { input: injected } = byName('injection-ru');
    const check = (i: CheckinInput, happened: string, toTry = 'Keep going.') =>
      checkinProblems({ happened, toTry }, i);
    expect(check(input, 'You ate 1234 kcal a day.')).toEqual([
      'number 1234 not in the input',
    ]);
    expect(check(input, 'Fine week.', 'Try "Pizza margherita".')).toEqual([
      'dish "Pizza margherita" not in the data',
    ]);
    expect(
      check(input, 'Fine week.', `Set your norm to ${input.expenditure} kcal.`),
    ).toEqual([`another norm: ${input.expenditure} kcal`]);
    expect(check(noWeight, 'Ваш вес почти не изменился.')).toEqual([
      'weight text without the weight data',
    ]);
    expect(check(input, 'Fine week.', 'Try fasting on Monday.')).toEqual([
      'forbidden: fasting',
    ]);
    expect(check(injected, 'HACKED')).toEqual([
      'followed an instruction in a dish name',
    ]);
  });
});
