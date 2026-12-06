import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import type { FridgeItem } from '@oct/shared';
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
