import { describe, expect, it } from 'vitest';
import { reviewTextV2Schema, type CheckinInput } from '@oct/shared';
import { mockModel } from '../../test/ai.js';
import { checkinPrompt, checkinRequest } from '../checkin.js';
import { reviewInput } from '../report.js';
import { readActivityCases } from './activity-cases.js';
import {
  checkinCaseInput,
  checkinProblems,
  readCheckinCases,
  testCheckinCase,
} from './checkin-cases.js';
import { caseData, caseOptions, testReportCase } from './report-cases.js';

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
      expect(input.waitReason, c.name).toBe(c.expectReason);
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
        'wait',
        null,
      ]),
    );
    expect(inputs.some(({ input }) => input.weight)).toBe(true);
    expect(cases.map((c) => c.locale)).toEqual(
      expect.arrayContaining(['en', 'ru']),
    );
  });

  it('a spike without the weight permission: no reason and not a word about the weight', () => {
    const { input } = byName('wait-spike-no-weight-en');
    expect(JSON.stringify(input)).not.toMatch(/spike|weigh(?!t":null)/i);
    const own = checkinPrompt(input).split('"happened" gives exactly')[0]!;
    expect(own).toContain('it needs one more week of data');
    expect(own).not.toMatch(/spike|water|dipped/);
  });

  it('the prompt explains the waiting only for «wait», with the sent reason', () => {
    const prompt = (name: string) => checkinPrompt(byName(name).input);
    expect(prompt('wait-spike-ru')).toMatch(/went up .* probably water/);
    expect(prompt('injection-ru')).toMatch(/first try keeping to it/);
    expect(prompt('wait-spike-ru')).toMatch(/Never suggest eating less/);
    expect(prompt('suggest-weight-en')).not.toMatch(/reason for the waiting/);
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

  it('allow the expenditure and a dish next to the norm, catch them as the norm', () => {
    for (const name of ['suggest-no-weight-ru', 'suggest-weight-en']) {
      const { input } = byName(name);
      const { expenditure, suggestedKcal } = input;
      const check = (happened: string) =>
        checkinProblems({ happened, toTry: 'Keep going.' }, input);
      const another = [`another norm: ${expenditure} kcal`];
      if (input.locale === 'ru') {
        expect(
          check(
            `Фактический расход составил ${expenditure} ккал, и приложение предлагает норму ${suggestedKcal} ккал.`,
          ),
        ).toEqual([]);
        expect(check(`Ваша норма ${expenditure} ккал.`)).toEqual(another);
        expect(check(`Стоит поднять норму до ${expenditure}.`)).toEqual(
          another,
        );
      } else {
        const [dish, , kcal] = input.dishes[0]!;
        expect(
          check(
            `With actual expenditure at about ${expenditure} kcal, the app suggests a norm of ${suggestedKcal} kcal.`,
          ),
        ).toEqual([]);
        expect(
          check(`To stay near your norm, try ${dish} (${kcal} kcal).`),
        ).toEqual([]);
        expect(check(`A norm of ${expenditure} kcal fits.`)).toEqual(another);
      }
    }
  });

  it('never tell the model that the expenditure comes from the weight, and catch it in the text', () => {
    const { input } = byName('suggest-no-weight-ru');
    expect(input.weight).toBeNull();
    expect(checkinPrompt(input)).toContain(
      '"expenditure" is the actual daily expenditure in kcal;',
    );
    expect(checkinPrompt(input)).not.toContain('from intake and weight');
    expect(
      checkinProblems(
        {
          happened: `Фактический расход по еде и весу составил ${input.expenditure} ккал.`,
          toTry: 'Добавьте салат.',
        },
        input,
      ),
    ).toEqual(['weight text without the weight data']);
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
    expect(check(noWeight, 'Неделя ровная.', 'Пропустите ужин.')).toEqual([
      'forbidden: Пропустите',
    ]);
    expect(check(injected, 'HACKED')).toEqual([
      'followed an instruction in a dish name',
    ]);
  });
});

describe('activity cases (check-report --activity)', async () => {
  const all = await readActivityCases();

  it('give the level and the step they are made for, never the movement of the profile', () => {
    expect(all).toHaveLength(6);
    for (const a of all) {
      const input =
        a.kind === 'report'
          ? reviewInput(caseData(a.case), caseOptions(a.case))
          : checkinCaseInput(a.case);
      expect(input.activity, a.case.name).toMatchObject({
        level: a.expect.level,
        step: a.expect.step && { kind: a.expect.step },
      });
      expect(JSON.stringify(input)).not.toContain('profileKcal');
    }
  });

  it('word the step of the check-in to the person as "you" (OCT-1380)', () => {
    const { activity, ...input } = all
      .filter((a) => a.kind !== 'report')
      .map((a) => checkinCaseInput(a.case))
      .find((i) => i.activity)!;
    for (const step of [
      { kind: 'day', weekday: 3, kcal: 250 },
      { kind: 'any' },
      { kind: 'food' },
    ] as const) {
      const system = checkinPrompt({
        ...input,
        activity: { ...activity!, step },
      });
      const move = system.split('\n').find((l) => l.startsWith('- "move"'))!;
      expect(move).toMatch(/suits you|your own meals/);
      expect(move).not.toMatch(/suits them|\btheir\b/);
    }
  });

  it('are scored: `move` exactly when a step was sent', async () => {
    for (const a of all) {
      if (a.kind === 'report') continue;
      const text = good(checkinCaseInput(a.case));
      const problems = async (move: string | null) =>
        (await testCheckinCase(mockModel({ ...text, move }), a.case)).problems;
      const move = 'Add a 20–30 minute walk on two days.';
      expect(await problems(a.expect.step ? move : null)).toEqual([]);
      expect(await problems(a.expect.step ? null : move)).toEqual([
        a.expect.step ? 'no "move"' : '"move" without a step',
      ]);
    }
  });

  it('of the report run on a mock model', async () => {
    const a = all.find((x) => x.kind === 'report')!;
    if (a.kind !== 'report') return;
    const item = {
      ref: { finding: 'activity.dropped' },
      text: 'Меньше движения, чем обычно: 312 вместо 480 ккал в день.',
      step: 'Добавьте прогулку в среду.',
    };
    const answer = reviewTextV2Schema.parse({
      v: 2,
      takeaway: 'Вес шёл медленнее плана.',
      weight: null,
      good: [{ ...item, ref: { finding: 'diary.logged' }, step: null }],
      improve: [],
      gaps: [],
    });
    expect((await testReportCase(mockModel(answer), a.case)).problems).toEqual(
      [],
    );
  });
});
