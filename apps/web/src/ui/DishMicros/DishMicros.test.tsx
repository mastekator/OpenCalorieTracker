import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { DishMicros } from './DishMicros';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

describe('DishMicros', () => {
  it('a partly known recipe value shows «≥», read as «at least» (ADR-0063 §1)', async () => {
    render(
      <I18nProvider>
        <DishMicros
          source="recipe"
          amount="350 g"
          micros={{ fiberG: 5.2, ironMg: 4, known: { fiberG: 0.8 } }}
        />
      </I18nProvider>,
    );
    const fiber = (await screen.findByText('Fiber')).nextElementSibling!;
    expect(fiber.textContent).toBe('≥ 5.2 gat least 5.2 g');
    expect(screen.getByText('Iron').nextElementSibling!.textContent).toBe(
      '4 mg',
    );
  });

  it('every known key from the package: one line, no tags (ADR-0064 §2)', async () => {
    render(
      <I18nProvider>
        <DishMicros
          source="barcode"
          amount="500 ml"
          micros={{ vitCMg: 100, sodiumMg: 20, label: ['vitCMg', 'sodiumMg'] }}
        />
      </I18nProvider>,
    );
    expect(
      await screen.findByText('Vitamins and minerals: from the label'),
    ).toBeTruthy();
    expect(screen.queryByText('from the label')).toBeNull();
  });

  it('some keys from the package: a tag on each of them only', async () => {
    render(
      <I18nProvider>
        <DishMicros
          source="barcode"
          amount="500 ml"
          micros={{ vitCMg: 100, sodiumMg: 20, label: ['vitCMg'] }}
        />
      </I18nProvider>,
    );
    const vitC = (await screen.findByText('Vitamin C')).nextElementSibling!;
    expect(vitC.textContent).toBe('100\u00a0mg from the label');
    expect(screen.getByText('Sodium').nextElementSibling!.textContent).toBe(
      '20\u00a0mg',
    );
    expect(
      screen.queryByText('Vitamins and minerals: from the label'),
    ).toBeNull();
    expect(
      screen.getByText('How it was counted: Open Food Facts'),
    ).toBeTruthy();
  });
});
