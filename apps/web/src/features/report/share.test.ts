import { describe, expect, it } from 'vitest';
import { translate, type Key, type Params } from '../../i18n/translate';
import { en } from '../../i18n/locales/en';
import ru from '../../i18n/locales/ru';
import { draftOf, lose, NORM, weightMonth } from './fixtures';
import { reportText, shareView } from './share';

const TEXT = {
  happened: ['One', 'Two', 'Three', 'Four'],
  weight: 'Down 0.8 kg by trend',
  toTry: ['Plan Saturdays', 'More vegetables', 'Less pasta', 'Walk'],
};
const fmt = {
  t: (key: Key, params?: Params) => translate('ru', ru, key, params),
  num: (n: number) => String(Math.round(n)),
};

describe('shareView (ADR-0030 §6)', () => {
  it('leaves out the weight, its text and the profile (AC-4.6)', () => {
    const { data } = weightMonth(-0.4, lose(0.4));
    expect(data.weight).not.toBeNull();
    const view = shareView(data, TEXT);
    const json = JSON.stringify(view);
    expect(view).not.toHaveProperty('weight');
    expect(json).not.toContain(TEXT.weight);
    expect(json).not.toMatch(/weigh|kgPerWeek|targetKg|profile/i);
    expect(reportText(view, 'Октябрь 2026', 'month', fmt)).not.toContain(
      TEXT.weight,
    );
  });

  it('keeps up to 3 points of each list', () => {
    const view = shareView(weightMonth(0, null).data, TEXT);
    expect(view.happened).toEqual(['One', 'Two', 'Three']);
    expect(view.toTry).toHaveLength(3);
    expect(view.dishes.length).toBeLessThanOrEqual(3);
  });
});

describe('reportText (OCT-153 4.3)', () => {
  const week = draftOf('2026-11-02', [
    2000,
    2500,
    null,
    1500,
    2100,
    2100,
    2100,
  ]);

  it('the numbers, the AI blocks and the frequent dishes', () => {
    const text = reportText(shareView(week, TEXT), '2–8 нояб.', 'week', fmt);
    expect(text).toContain('Отчёт за период: 2–8 нояб.');
    expect(text).toContain(`норма ${NORM.kcal}\u00a0ккал`);
    expect(text).toContain('за неделю');
    expect(text).toContain('Что было\n• One\n• Two\n• Three');
    expect(text).toContain('Что попробовать\n1. Plan Saturdays');
    expect(text).toMatch(/Частые блюда\n• Oatmeal\u00a0— \d+ раз/);
    expect(text).toMatch(/нет данных 1/);
    expect(text.endsWith('— OpenCalorieTracker')).toBe(true);
  });

  it('without AI: no «What happened» and «What to try» (1.6)', () => {
    const text = reportText(shareView(week, null), '2–8 нояб.', 'week', fmt);
    expect(text).not.toContain('Что было');
    expect(text).not.toContain('Что попробовать');
    expect(text).toContain('Частые блюда');
  });

  it('the kcal unit follows the total, RU and EN (OCT-767)', () => {
    const plain = draftOf('2026-11-02', [2000, 2500, 1800], { norm: null });
    const enFmt = {
      ...fmt,
      t: (key: Key, params?: Params) => translate('en', en, key, params),
    };
    const ruOf = reportText(shareView(week, null), 'w', 'week', fmt);
    const enOf = reportText(shareView(week, null), 'w', 'week', enFmt);
    expect(ruOf).toMatch(/за неделю \d+ из \d+\u00a0ккал/);
    expect(enOf).toMatch(/this week \d+ of \d+\u00a0kcal/);
    const ruPlain = reportText(shareView(plain, null), 'm', 'month', fmt);
    const enPlain = reportText(shareView(plain, null), 'm', 'month', enFmt);
    expect(ruPlain).toMatch(/за месяц \d+\u00a0ккал/);
    expect(enPlain).toMatch(/this month \d+\u00a0kcal/);
  });

  it('without a norm: no target and no day states', () => {
    const plain = draftOf('2026-11-02', [2000, 2500, 1800], { norm: null });
    const text = reportText(shareView(plain, null), 'x', 'custom', fmt);
    expect(text).not.toContain('норма');
    expect(text).not.toContain('В норме');
  });
});
