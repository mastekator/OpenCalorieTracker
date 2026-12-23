import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Micros } from '@oct/shared';
import type { BarcodeResult } from '../../data/products';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { DishSheet } from './DishSheet';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const I = '8997035601383';
const pocari = {
  code: I,
  name: 'Pocari Ion Water 500ml',
  brand: null,
  kcal100: 11,
  protein100: 0,
  fat100: 0,
  carbs100: 2.7,
  per: 'ml',
  servingG: 500,
  servingText: null,
} as const;

const sheet = (
  alt: { code: string; product: typeof pocari | null; from?: 'off' },
  onDone: () => void,
  micros?: Micros,
) =>
  render(
    <I18nProvider>
      <DishSheet
        original={{
          name: 'Iced lemon tea',
          grams: 500,
          kcal: 150,
          proteinG: 0,
          fatG: 0,
          carbsG: 37.5,
          micros,
        }}
        grams={500}
        units="metric"
        source={{ kind: 'barcode', code: '4991433601383' }}
        alt={alt}
        lookup={() =>
          Promise.resolve<BarcodeResult>({
            product: null,
            from: null,
            off: 'missing',
          })
        }
        microsSource="barcode"
        packMicros={{}}
        onDone={onDone}
        onDelete={() => {}}
        onClose={() => {}}
      />
    </I18nProvider>,
  );

describe('DishSheet', () => {
  // OCT-1115: values typed for the old product must not be saved under the new code.
  it.each([
    ['a found product', { code: I, product: pocari, from: 'off' as const }],
    ['only the code', { code: I, product: null }],
  ])('replacing with %s drops the typed package micros', async (_, alt) => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const onDone = vi.fn();
    sheet(alt, onDone);
    fireEvent.click(await screen.findByRole('button', { name: /package/i }));
    fireEvent.change(
      await screen.findByRole('textbox', { name: /^Vitamin C/ }),
      { target: { value: '40' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(
      await screen.findByRole('button', {
        name: new RegExp(`(barcode|with) ${I}`),
      }),
    );
    await screen.findByText(
      alt.product ? /Found in Open Food Facts/ : /No product/,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalledOnce();
    expect(onDone.mock.calls[0]).toHaveLength(6);
  });

  it('OCT-1270: a product by barcode drops the photo’s ingredients', async () => {
    sheet({ code: I, product: pocari, from: 'off' }, () => {}, {
      ironMg: 1,
      photo: { items: [{ name: 'Tea', grams: 500, known: true }] },
    });
    await screen.findByText('Counted from ingredients');
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(`(barcode|with) ${I}`) }),
    );
    await screen.findByText(/Found in Open Food Facts/);
    expect(screen.queryByText('Counted from ingredients')).toBeNull();
  });
});
