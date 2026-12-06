import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { FRIDGE } from './fixtures';
import {
  FridgeItemSheet,
  fromHistory,
  type FridgeDraft,
} from './FridgeItemSheet';

afterEach(cleanup);

const [CHICKEN, EGGS] = FRIDGE as [(typeof FRIDGE)[0], (typeof FRIDGE)[0]];

const open = async (p: {
  item?: (typeof FRIDGE)[0];
  draft?: FridgeDraft;
  online?: boolean;
}) => {
  const onSave = vi.fn().mockResolvedValue(undefined);
  const onDelete = vi.fn();
  await renderLoaded(
    <I18nProvider>
      <FridgeItemSheet
        online
        {...p}
        onSave={onSave}
        onDelete={onDelete}
        onClose={() => {}}
      />
    </I18nProvider>,
  );
  await screen.findByText('How much you have');
  return { onSave, onDelete };
};
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

describe('FridgeItemSheet (OCT-791 F, F2)', () => {
  it('a new manual item: name and amount, per 100 g left out', async () => {
    const { onSave } = await open({
      draft: { name: 'Kefir', source: 'manual' },
    });
    expect(screen.queryByText('Delete item')).toBeNull();
    type('How much you have', '1,5');
    fireEvent.click(screen.getByRole('radio', { name: 'ml' }));
    save();
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0]![0]).toEqual({
      name: 'Kefir',
      qty: 1.5,
      unit: 'ml',
      pieceG: null,
      per100: null,
      source: 'manual',
      foodId: null,
      barcode: null,
    });
  });

  it('pieces: the weight of one piece is optional and saved', async () => {
    const { onSave } = await open({ item: EGGS });
    type('Weight of one piece, g — optional', '60');
    save();
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0]![0]).toMatchObject({ unit: 'pcs', pieceG: 60 });
  });

  it('edit: set to 0 keeps the item (ran out), per 100 g kept', async () => {
    const { onSave } = await open({ item: CHICKEN });
    expect(screen.getByText('Food database · 113 kcal/100 g')).toBeTruthy();
    type('How much you have', '0');
    save();
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0]![0]).toMatchObject({
      qty: 0,
      per100: CHICKEN.per100,
      source: 'food',
    });
  });

  it('edit: «Delete item»', async () => {
    const { onDelete } = await open({ item: CHICKEN });
    fireEvent.click(screen.getByRole('button', { name: 'Delete item' }));
    expect(onDelete).toHaveBeenCalled();
  });

  it('no amount or kcal over 900: not saved, errors shown, kcal unfolded', async () => {
    const { onSave } = await open({ draft: { name: 'Oil', source: 'manual' } });
    save();
    expect(onSave).not.toHaveBeenCalled();
    type('How much you have', '500');
    fireEvent.click(screen.getByText('Kcal and macros per 100 g'));
    type('Calories', '1000');
    save();
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText('No more than 900')).toBeTruthy();
  });

  it('a failed save keeps the sheet with an error', async () => {
    const { onSave } = await open({ item: CHICKEN });
    onSave.mockRejectedValueOnce(new Error('offline'));
    save();
    expect(
      await screen.findByText('Couldn’t save the item. Try again.'),
    ).toBeTruthy();
  });

  it('offline: Save disabled, the reason shown', async () => {
    await open({ item: CHICKEN, online: false });
    expect(
      (screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      screen.getByText('Offline · editing when you’re back online'),
    ).toBeTruthy();
  });
});

describe('fromHistory', () => {
  const dish = {
    name: 'Rice',
    grams: 200,
    kcal: 260,
    proteinG: 5,
    fatG: 1,
    carbsG: 57,
    eatenAt: '2026-12-01T08:00:00.000Z',
  };
  it('per 100 g from the grams', () => {
    expect(fromHistory(dish)).toEqual({
      name: 'Rice',
      source: 'history',
      unit: 'g',
      per100: { kcal: 130, proteinG: 2.5, fatG: 0.5, carbsG: 28.5 },
    });
  });
  it('0 g: no per 100 g', () => {
    expect(fromHistory({ ...dish, grams: 0 }).per100).toBeNull();
  });
});
