import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { Meal } from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { microsDay, type MicrosDrink, type MicrosProfile } from './day';
import { MicrosLine } from './MicrosLine';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

const FEMALE: MicrosProfile = { sex: 'female', birthDate: '1994-05-01' };
// 1500 kcal of food that knows fiber; 250 kcal of milk logged as a drink (OCT-890).
const MEALS = [
  {
    clientId: 'l',
    mealType: 'lunch',
    localDate: '2026-12-03',
    items: [
      {
        name: 'Lunch',
        kcal: 1500,
        grams: 600,
        unit: 'g',
        micros: { fiberG: 20 },
      },
    ],
  },
] as unknown as Meal[];
const MILK: MicrosDrink[] = [{ kcal: 125 }, { kcal: 125 }];

describe('microsDay', () => {
  it('lowers the coverage by the kcal of the drinks, not listing them as dishes', () => {
    expect(microsDay(MEALS, FEMALE, '2026-12-03').day.fiberCoverage).toBe(1);
    const { day, dishes } = microsDay(MEALS, FEMALE, '2026-12-03', MILK);
    expect(day.fiberCoverage).toBeCloseTo(1500 / 1750);
    expect(dishes).toHaveLength(1);
  });
});

describe('MicrosLine', () => {
  const line = (drinks?: MicrosDrink[]) =>
    render(
      <I18nProvider>
        <MicrosLine
          meals={MEALS}
          drinks={drinks}
          profile={FEMALE}
          date="2026-12-03"
          onOpen={() => {}}
        />
      </I18nProvider>,
    );

  it('shows an exact % with food only', async () => {
    line();
    const button = await screen.findByRole('button');
    expect(button.textContent).toMatch(/\d+\s*%/);
    expect(button.textContent).not.toContain('≥');
  });

  it('shows «≥» once drinks add kcal without micronutrients', async () => {
    line(MILK);
    expect((await screen.findByRole('button')).textContent).toContain('≥');
  });
});
