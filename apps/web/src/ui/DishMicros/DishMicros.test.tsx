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
});
