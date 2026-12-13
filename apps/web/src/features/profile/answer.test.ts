import { describe, expect, it } from 'vitest';
import type { Profile, Units } from '@oct/shared';
import { translate, type Key, type Params } from '../../i18n/translate';
import { en } from '../../i18n/locales/en';
import ru from '../../i18n/locales/ru';
import {
  answerError,
  answerText,
  answerWheel,
  NO_ANSWER,
  type Answer,
} from './answer';

const today = '2026-12-11';
const draft: Profile = {
  sex: 'male',
  birthDate: '1992-05-02',
  heightCm: 182,
  weightKg: 85,
  activity: 'moderate',
  goal: 'lose',
  targetWeightKg: null,
  deadline: null,
};
const ctx = (locale: 'en' | 'ru', units: Units) => ({
  t: (key: Key, params?: Params) =>
    translate(locale, locale === 'en' ? en : ru, key, params),
  locale,
  units,
  today,
  draft,
});
const a = (part: Partial<Answer>): Answer => ({ ...NO_ANSWER, ...part });
// Russian numbers and dates may use no-break spaces.
const plain = (s: string | null) => s && s.replace(/\u00a0/g, ' ');

describe('answerText', () => {
  it.each([
    ['en', 'metric', 'heightCm', a({ num: 180 }), '180 cm'],
    ['ru', 'metric', 'heightCm', a({ num: 180 }), '180 см'],
    ['en', 'us', 'heightCm', a({ ft: 5, in: 11 }), '5′ 11″'],
    ['ru', 'us', 'heightCm', a({ ft: 6 }), '6′ 0″'],
    ['en', 'metric', 'weightKg', a({ num: 85.5 }), '85.5 kg'],
    ['ru', 'metric', 'weightKg', a({ num: 85.5 }), '85,5 кг'],
    ['en', 'us', 'targetWeightKg', a({ num: 187.4 }), '187.4 lb'],
    ['ru', 'us', 'weightKg', a({ num: 150 }), '150 lb'],
    ['en', 'metric', 'birthDate', a({ date: '1990-03-12' }), 'March 12, 1990'],
    ['ru', 'metric', 'birthDate', a({ date: '1990-03-12' }), '12 марта 1990'],
    ['ru', 'us', 'deadline', a({ date: '2027-03-01' }), '1 марта 2027'],
    ['en', 'metric', 'age', a({ num: 34 }), '34 years'],
    ['ru', 'metric', 'age', a({ num: 34 }), '34 года'],
    ['ru', 'metric', 'age', a({ num: 21 }), '21 год'],
  ] as const)('%s %s %s', (locale, units, field, value, text) => {
    expect(plain(answerText(field, value, ctx(locale, units)))).toBe(text);
  });

  it('is null while the field is incomplete', () => {
    expect(answerText('heightCm', a({ in: 5 }), ctx('en', 'us'))).toBeNull();
    expect(answerText('deadline', NO_ANSWER, ctx('en', 'metric'))).toBeNull();
  });
});

describe('answerError', () => {
  const err = (
    field: Parameters<typeof answerError>[0],
    value: Answer,
    units: Units = 'metric',
  ) => plain(answerError(field, value, ctx('en', units)));

  it('checks the same limits as the server', () => {
    expect(err('heightCm', a({ num: 180 }))).toBeNull();
    expect(err('heightCm', a({ num: 90 }))).toBe('Height: 100 to 250 cm');
    expect(err('heightCm', a({ ft: 2, in: 0 }), 'us')).toBe(
      'Height: 3′ 4″ to 8′ 2″',
    );
    expect(err('heightCm', a({ ft: 5, in: 12 }), 'us')).toMatch(/^Height: /);
    expect(err('weightKg', a({ num: 500 }))).toBe('Weight: 30 to 300 kg');
    expect(err('weightKg', a({ num: 500 }), 'us')).toBeNull();
    expect(err('age', a({ num: 0 }))).toBe('Age should be 1 to 100.');
    expect(err('age', a({ num: 17 }))).toBeNull();
  });

  it('wants the target below the weight to lose', () => {
    expect(err('targetWeightKg', a({ num: 80 }))).toBeNull();
    expect(err('targetWeightKg', a({ num: 85 }))).toBeTruthy();
  });

  it('refuses a birth date in the future, over 100 years or under a year ago', () => {
    const bad = 'Check the date of birth: that age doesn’t look right.';
    expect(err('birthDate', a({ date: '1990-03-12' }))).toBeNull();
    expect(err('birthDate', a({ date: '2010-03-12' }))).toBeNull(); // a minor is sent
    expect(err('birthDate', a({ date: '2027-01-01' }))).toBe(bad);
    expect(err('birthDate', a({ date: '1920-01-01' }))).toBe(bad);
    expect(err('birthDate', a({ date: today }))).toBe(bad);
  });

  it('keeps the deadline 2 weeks to 2 years away, without «г..» in Russian', () => {
    expect(err('deadline', a({ date: '2027-03-01' }))).toBeNull();
    expect(err('deadline', a({ date: '2026-12-20' }))).toBe(
      'Pick a date between Dec 25, 2026 and Dec 11, 2028.',
    );
    const ru = plain(
      answerError('deadline', a({ date: '2029-01-01' }), ctx('ru', 'metric')),
    );
    expect(ru).toMatch(/^Выберите дату с 25 дек\. 2026 по 11 дек\. 2028\.$/);
  });
});

describe('answerWheel (OCT-984)', () => {
  const ends = (w: ReturnType<typeof answerWheel>, key: string) => {
    const o = w.columns.find((c) => c.key === key)!.options;
    return [o[0]!.value, o.at(-1)!.value];
  };

  it('starts where the design says, only as a position', () => {
    const v = (field: Parameters<typeof answerWheel>[0], units: Units) =>
      answerWheel(field, NO_ANSWER, ctx('en', units)).value;
    expect(v('birthDate', 'metric').date).toBe('1990-01-01');
    expect(v('deadline', 'metric').date).toBe('2027-03-11');
    expect(v('age', 'metric').num).toBe(30);
    expect(v('heightCm', 'metric').num).toBe(170);
    expect(v('heightCm', 'us')).toMatchObject({ ft: 5, in: 7 });
    expect(v('weightKg', 'metric').num).toBe(70);
    expect(v('weightKg', 'us').num).toBe(150);
    // One below the current 85 kg.
    expect(v('targetWeightKg', 'metric').num).toBe(84);
  });

  it('a «lose» target stops below the current weight, like targetWeightError', () => {
    const w = answerWheel(
      'targetWeightKg',
      a({ num: 84.9 }),
      ctx('en', 'metric'),
    );
    expect(ends(w, 'whole')).toEqual([30, 84]);
    expect(ends(w, 'tenths')).toEqual([0, 9]);
    // Out of the limits: the wheel stands on the nearest allowed value, no error.
    const over = answerWheel(
      'targetWeightKg',
      a({ num: 90 }),
      ctx('en', 'metric'),
    );
    expect(over.value.num).toBe(84.9);
    expect(
      answerError('targetWeightKg', over.value, ctx('en', 'metric')),
    ).toBeNull();
    const gain = answerWheel('targetWeightKg', NO_ANSWER, {
      ...ctx('en', 'metric'),
      draft: { ...draft, goal: 'gain' },
    });
    expect(gain.value.num).toBe(85.1);
    expect(ends(gain, 'whole')).toEqual([85, 300]);
  });

  it('moves whole and tenths into the answer', () => {
    const w = answerWheel('weightKg', a({ num: 85.5 }), ctx('ru', 'metric'));
    expect(w.pick('whole', 80).num).toBe(80.5);
    expect(w.pick('tenths', 2).num).toBe(85.2);
    expect(w.columns[1]!.options[3]!.text).toBe(',3');
    expect(
      answerText('weightKg', w.pick('tenths', 2), ctx('ru', 'metric')),
    ).toBe('85,2 кг');
  });

  it('keeps dates inside the answerError limits', () => {
    const birth = answerWheel('birthDate', NO_ANSWER, ctx('en', 'metric'));
    expect(ends(birth, 'year')).toEqual([1925, 2025]);
    expect(birth.pick('year', 2025).date).toBe('2025-01-01');
    expect(
      answerError('birthDate', birth.pick('year', 1925), ctx('en', 'metric')),
    ).toBeNull();
    const deadline = answerWheel('deadline', NO_ANSWER, ctx('en', 'metric'));
    expect(deadline.pick('year', 2026).date).toBe('2026-12-25');
  });

  it('US height moves by feet and inches', () => {
    const w = answerWheel('heightCm', NO_ANSWER, ctx('en', 'us'));
    expect(w.pick('ft', 6)).toMatchObject({ ft: 6, in: 7 });
    expect(answerText('heightCm', w.pick('in', 11), ctx('en', 'us'))).toBe(
      '5′ 11″',
    );
  });
});
