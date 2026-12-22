import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { Dose, Meal } from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { microsDay, type MicrosDrink, type MicrosProfile } from './day';
import { PHOTO_DAY, PSYLLIUM } from './fixtures';
import { MicrosLine } from './MicrosLine';
import { MicrosSheet } from './MicrosSheet';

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

  it('«≈» stands before the grams of an estimate, read as «about» (ADR-0074 §6)', async () => {
    render(
      <I18nProvider>
        <MicrosLine
          meals={PHOTO_DAY}
          profile={FEMALE}
          date="2026-12-03"
          onOpen={() => {}}
        />
      </I18nProvider>,
    );
    const { textContent } = await screen.findByRole('button');
    expect(textContent).toContain('Fiber ≈\u00a03.1 of 25');
    expect(textContent).toContain('Fiber about 3.1 of 25');
  });

  const withSheet = (meals: Meal[], doses: Dose[]) =>
    render(
      <I18nProvider>
        <MicrosLine
          meals={meals}
          profile={FEMALE}
          date="2026-12-03"
          doses={doses}
          onOpen={() => {}}
        />
        <MicrosSheet
          open
          onClose={() => {}}
          day={null}
          date="2026-12-03"
          meals={meals}
          profile={FEMALE}
          onProfile={() => {}}
          onMeal={() => {}}
          supplements={{ doses, list: [] }}
          onSupplement={() => {}}
        />
      </I18nProvider>,
    );
  const pct = (text: string | null) => text?.match(/(≥\u00a0)?\d+%/)?.[0];

  it('counts a marked supplement on a day with no meals, as the sheet does (E-6)', async () => {
    withSheet([], PSYLLIUM);
    const sheet = await screen.findByRole('dialog');
    const line = screen.getAllByRole('button', { hidden: true })[0]!;
    expect(line.textContent).not.toContain('Shows up after your first entry');
    expect(line.textContent).toContain('5');
    expect(sheet.textContent).not.toContain('Nothing to count yet');
  });

  it('shows the empty line with no meals and no marks', async () => {
    withSheet([], []);
    const line = (await screen.findAllByRole('button', { hidden: true }))[0]!;
    expect(line.textContent).toContain('Shows up after your first entry');
  });

  it('fiber % with meals and supplements matches the sheet', async () => {
    withSheet(MEALS, PSYLLIUM);
    const sheet = await screen.findByRole('dialog');
    const line = screen.getAllByRole('button', { hidden: true })[0]!;
    const fiberRow = Array.from(sheet.querySelectorAll('button')).find((b) =>
      b.textContent?.startsWith('Fiber'),
    )!;
    // 20 g of food + 5 g of psyllium over the 25 g reference.
    expect(pct(line.textContent)).toBe('100%');
    expect(pct(fiberRow.textContent)).toBe(pct(line.textContent));
  });
});
