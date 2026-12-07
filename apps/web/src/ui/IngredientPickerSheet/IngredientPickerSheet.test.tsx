import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { FoodHit, FridgeItem, Product } from '@oct/shared';
import type { BarcodeResult } from '../../data/products';
import { FRIDGE } from '../../features/kitchen/fixtures';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { IngredientPickerSheet } from './IngredientPickerSheet';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

const show = async (fridge?: FridgeItem[]) => {
  const onPickFridge = vi.fn<(item: FridgeItem) => void>();
  await renderLoaded(
    <I18nProvider>
      <IngredientPickerSheet
        search={async () => []}
        onPick={vi.fn()}
        onManual={vi.fn()}
        onClose={vi.fn()}
        fridge={fridge}
        onPickFridge={onPickFridge}
      />
    </I18nProvider>,
  );
  await screen.findByRole('searchbox');
  return onPickFridge;
};

describe('IngredientPickerSheet «From the fridge» (OCT-830)', () => {
  it('no group without items, or with only ran-out and deleted ones', async () => {
    await show();
    expect(screen.queryByText('From the fridge')).toBeNull();
    cleanup();
    await show([
      FRIDGE[9]!,
      { ...FRIDGE[0]!, deletedAt: '2026-12-02T08:00:00.000Z' },
    ]);
    expect(screen.queryByText('From the fridge')).toBeNull();
  });

  it('goes first with what is at home, filtered by the query; a tap picks the item', async () => {
    const onPickFridge = await show(FRIDGE);
    expect(screen.getByText('From the fridge')).toBeTruthy();
    expect(screen.getByText('Chicken breast')).toBeTruthy();
    expect(screen.queryByText('Butter')).toBeNull();
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'carr' },
    });
    expect(screen.queryByText('Chicken breast')).toBeNull();
    const row = screen.getByText('Carrots').closest('button')!;
    expect(row.textContent).toContain('400 g at home · 35 kcal/100 g');
    fireEvent.click(row);
    expect(onPickFridge).toHaveBeenCalledWith(FRIDGE[4]);
  });
});

const APPLE: FoodHit = {
  id: 'usda:1',
  name: 'Apple, raw',
  kcal100: 52,
  protein100: 0.3,
  fat100: 0.2,
  carbs100: 14,
  per: 'g',
  portions: [],
  last: null,
};
const BAR: Product = {
  code: '4006381333931',
  name: 'Apple bar',
  brand: 'Acme',
  kcal100: 400,
  protein100: 10,
  fat100: 12,
  carbs100: 60,
  per: 'g',
  servingG: null,
  servingText: null,
};

describe('IngredientPickerSheet «Product database» and «Scan a barcode» (OCT-837)', () => {
  const open = async () => {
    const onFood = vi.fn<(f: FoodHit) => void>();
    const onProduct = vi.fn<(p: Product, scanned: boolean) => void>();
    const lookup = vi.fn<(code: string) => Promise<BarcodeResult>>(
      async () => ({ product: BAR, from: 'off', off: 'found' }),
    );
    await renderLoaded(
      <I18nProvider>
        <IngredientPickerSheet
          search={async () => []}
          onPick={vi.fn()}
          onManual={vi.fn()}
          onClose={vi.fn()}
          foods={async () => ({ foods: [APPLE], more: false })}
          off={async () => ({ products: [BAR], off: 'found' })}
          lookup={lookup}
          onFood={onFood}
          onProduct={onProduct}
        />
      </I18nProvider>,
    );
    return {
      onFood,
      onProduct,
      lookup,
      box: await screen.findByRole('searchbox'),
    };
  };

  it('none without the props: no database rows, no barcode row', async () => {
    await show();
    expect(screen.queryByText('Scan a barcode')).toBeNull();
    expect(document.querySelector('.food-search__note')).toBeNull();
  });

  it('a name finds the database and Open Food Facts; a tap picks', async () => {
    const { onFood, onProduct, box } = await open();
    // No «type a name» note under an empty query.
    expect(document.querySelector('.food-search__note')).toBeNull();
    fireEvent.change(box, { target: { value: 'apple' } });
    fireEvent.click(await screen.findByRole('button', { name: /Apple, raw/ }));
    expect(onFood).toHaveBeenCalledWith(APPLE);
    fireEvent.click(await screen.findByRole('button', { name: /Apple bar/ }));
    expect(onProduct).toHaveBeenCalledWith(BAR, false);
  });

  it('«Scan a barcode» finds a typed code', async () => {
    const { onProduct, lookup } = await open();
    fireEvent.click(screen.getByText('Scan a barcode'));
    const field = await screen.findByRole('textbox');
    fireEvent.change(field, { target: { value: BAR.code } });
    fireEvent.keyDown(field, { key: 'Enter' });
    await waitFor(() => expect(onProduct).toHaveBeenCalledWith(BAR, true));
    expect(lookup).toHaveBeenCalledWith(BAR.code, expect.anything());
  });

  it('digits in the search look the code up at once', async () => {
    const { onProduct, lookup, box } = await open();
    fireEvent.change(box, { target: { value: BAR.code } });
    fireEvent.click(
      await screen.findByRole('button', { name: /Look up barcode/ }),
    );
    await waitFor(() => expect(onProduct).toHaveBeenCalledWith(BAR, true));
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it('«Search by name» leads back to the search with the query, focused', async () => {
    const { box } = await open();
    fireEvent.change(box, { target: { value: 'apple' } });
    fireEvent.click(screen.getByText('Scan a barcode'));
    fireEvent.click(await screen.findByText('Search by name'));
    const back = await screen.findByRole('searchbox');
    expect((back as HTMLInputElement).value).toBe('apple');
    expect(document.activeElement).toBe(back);
  });
});
