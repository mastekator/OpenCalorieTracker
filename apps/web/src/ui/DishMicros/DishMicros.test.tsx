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

  it('«From the package» only with the entry on, for barcode, label and hand-typed dishes', async () => {
    const m = { fiberG: 1 };
    const { rerender } = render(
      <I18nProvider>
        <DishMicros source="barcode" amount="100 g" micros={m} />
      </I18nProvider>,
    );
    await screen.findByText('Fiber');
    expect(screen.queryByRole('button')).toBeNull();
    for (const source of ['ai', 'food', 'recipe']) {
      rerender(
        <I18nProvider>
          <DishMicros
            source={source}
            amount="100 g"
            micros={m}
            onPack={() => {}}
          />
        </I18nProvider>,
      );
      expect(screen.queryByRole('button')).toBeNull();
    }
    for (const source of ['barcode', 'label', 'manual']) {
      rerender(
        <I18nProvider>
          <DishMicros
            source={source}
            amount="100 g"
            micros={m}
            onPack={() => {}}
          />
        </I18nProvider>,
      );
      screen.getByRole('button', { name: 'Add from the package' });
    }
  });

  it('all eight known: «Edit» with a package value, none when all came from elsewhere', async () => {
    const all = {
      fiberG: 1,
      sodiumMg: 1,
      potassiumMg: 1,
      calciumMg: 1,
      ironMg: 1,
      magnesiumMg: 1,
      vitCMg: 1,
      vitDMcg: 1,
    };
    const { rerender } = render(
      <I18nProvider>
        <DishMicros
          source="barcode"
          amount="100 g"
          micros={all}
          onPack={() => {}}
        />
      </I18nProvider>,
    );
    await screen.findByText('Fiber');
    expect(screen.queryByRole('button')).toBeNull();
    rerender(
      <I18nProvider>
        <DishMicros
          source="barcode"
          amount="100 g"
          micros={{ ...all, label: ['vitCMg'] }}
          onPack={() => {}}
        />
      </I18nProvider>,
    );
    screen.getByRole('button', { name: 'Edit from the package' });
  });
});
