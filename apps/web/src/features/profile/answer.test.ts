import { describe, expect, it } from 'vitest';
import type { Profile, Units } from '@oct/shared';
import { translate, type Key, type Params } from '../../i18n/translate';
import { en } from '../../i18n/locales/en';
import ru from '../../i18n/locales/ru';
import { answerError, answerText, NO_ANSWER, type Answer } from './answer';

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
