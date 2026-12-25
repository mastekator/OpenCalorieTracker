import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { ApiError } from '../../api/client';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { FRIDGE } from './fixtures';
import {
  FridgeItemSheet,
  fromFood,
  fromHistory,
  fromProduct,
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
  const onClose = vi.fn();
  await renderLoaded(
    <I18nProvider>
      <FridgeItemSheet
        online
        {...p}
        onSave={onSave}
        onDelete={onDelete}
        onClose={onClose}
      />
    </I18nProvider>,
  );
  await screen.findByText('How much you have');
  return { onSave, onDelete, onClose };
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

  it('edit: qty is sent only when the amount or unit changed (OCT-885)', async () => {
    const { onSave } = await open({ item: CHICKEN });
    type('Name', 'Chicken thigh');
    save();
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0]![0]).toMatchObject({ name: 'Chicken thigh' });
    expect(onSave.mock.calls[0]![0].qty).toBeUndefined();
    expect(onSave.mock.calls[0]![1]).toBe(CHICKEN);
    cleanup();
    const unit = await open({ item: CHICKEN });
    fireEvent.click(screen.getByRole('radio', { name: 'pcs' }));
    save();
    await vi.waitFor(() => expect(unit.onSave).toHaveBeenCalled());
    expect(unit.onSave.mock.calls[0]![0]).toMatchObject({
      unit: 'pcs',
      qty: CHICKEN.qty,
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

  it('409 limit_reached: says the fridge is full (OCT-889)', async () => {
    const { onSave } = await open({ item: CHICKEN });
    onSave.mockRejectedValueOnce(new ApiError(409, 'limit_reached'));
    save();
    expect(
      await screen.findByText(
        'The fridge already holds 1000 items. Delete the ones you no longer need.',
      ),
    ).toBeTruthy();
  });

  const value = (label: string) =>
    screen.getByLabelText<HTMLInputElement>(label).value;
  const choice = (name: RegExp) => screen.findByRole('radio', { name });
  const refuse = (onSave: Mock, now: object) =>
    onSave.mockRejectedValueOnce(
      new ApiError(409, 'fridge_conflict', { ...CHICKEN, ...now }),
    );

  it('the amount changed meanwhile: the new one is chosen, «Your value» goes from it, the rest is taken over', async () => {
    const { onSave } = await open({ item: CHICKEN });
    refuse(onSave, { name: 'Chicken thigh', qty: 300, fridgeRev: 9 });
    type('How much you have', '450');
    save();
    expect(await screen.findByText('The amount has changed')).toBeTruthy();
    const now = await choice(/^In the fridge now\s300\sg$/);
    expect(now.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(await choice(/^Your value\s450\sg$/));
    // Changed once more: new numbers, the new value is chosen again.
    refuse(onSave, { name: 'Chicken thigh', qty: 200, fridgeRev: 10 });
    save();
    const newer = await choice(/^In the fridge now\s200\sg$/);
    expect(newer.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(await choice(/^Your value\s450\sg$/));
    save();
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(3));
    expect(onSave.mock.calls[2]![0]).toMatchObject({
      name: 'Chicken thigh',
      qty: 450,
    });
    expect(onSave.mock.calls[2]![1]).toMatchObject({ qty: 200, fridgeRev: 10 });
  });

  it('the new value: nothing is sent, unless something else was edited too', async () => {
    const { onSave, onClose } = await open({ item: CHICKEN });
    refuse(onSave, { qty: 300, fridgeRev: 9 });
    type('How much you have', '450');
    save();
    await choice(/^In the fridge now/);
    save();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledTimes(1);
    cleanup();

    const other = await open({ item: CHICKEN });
    refuse(other.onSave, { qty: 300, fridgeRev: 9 });
    type('How much you have', '450');
    type('Name', 'Thigh');
    save();
    await choice(/^In the fridge now/);
    save();
    await vi.waitFor(() => expect(other.onSave).toHaveBeenCalledTimes(2));
    const [sent, from] = other.onSave.mock.calls[1]!;
    expect(sent).toMatchObject({ name: 'Thigh', qty: undefined });
    expect(from).toMatchObject({ qty: 300, fridgeRev: 9 });
    expect(other.onClose).not.toHaveBeenCalled();
  });

  it('«Back to editing» keeps what was typed; a failure keeps the choice open', async () => {
    const { onSave } = await open({ item: CHICKEN });
    refuse(onSave, { qty: 300, fridgeRev: 9 });
    type('How much you have', '450');
    save();
    fireEvent.click(await choice(/^Your value/));
    onSave.mockRejectedValueOnce(new ApiError(0, 'network'));
    save();
    expect(await screen.findByText(/^Couldn’t save the item/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to editing' }));
    expect(value('How much you have')).toBe('450');
    expect(screen.queryByText(/^Couldn’t save the item/)).toBeNull();
    save();
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(3));
    expect(onSave.mock.calls[2]![1]).toMatchObject({ qty: 300 });
  });

  it('not only the amount: «The item has changed» with pairs of values', async () => {
    const { onSave } = await open({ item: CHICKEN });
    const per100 = { kcal: 899, proteinG: 89, fatG: 78, carbsG: 67 };
    refuse(onSave, { name: 'Chicken thigh', per100, fridgeRev: 9 });
    fireEvent.click(screen.getByText('Kcal and macros per 100 g'));
    type('Calories', '120');
    type('Name', 'Hen');
    save();
    expect(await screen.findByText('The item has changed')).toBeTruthy();
    expect(
      await choice(
        /^In the fridge now Chicken thigh\s?per 100\sg\s— 899\skcal\s· P\s89\s· F\s78\s· C\s67$/,
      ),
    ).toBeTruthy();
    expect(
      await choice(/^Your value Hen\s?per 100\sg\s— 120\skcal/),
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

describe('fromFood, fromProduct (OCT-837)', () => {
  it('a database food keeps its id and per 100', () => {
    expect(
      fromFood({
        id: 'usda:1',
        name: 'Milk',
        kcal100: 52.04,
        protein100: 3.2,
        fat100: 2.5,
        carbs100: 4.7,
        per: 'ml',
        portions: [],
        last: null,
      }),
    ).toEqual({
      name: 'Milk',
      source: 'food',
      foodId: 'usda:1',
      unit: 'ml',
      per100: { kcal: 52, proteinG: 3.2, fatG: 2.5, carbsG: 4.7 },
    });
  });
  const bar = {
    code: '4006381333931',
    name: null,
    brand: 'Acme',
    kcal100: 400,
    protein100: null,
    fat100: 12,
    carbs100: 60,
    per: 'g' as const,
    servingG: null,
    servingText: null,
  };
  it('a product keeps its barcode; a missing macro is 0, the brand names it', () => {
    expect(fromProduct(bar, true)).toEqual({
      name: 'Acme',
      source: 'barcode',
      barcode: bar.code,
      unit: 'g',
      per100: { kcal: 400, proteinG: 0, fatG: 12, carbsG: 60 },
    });
  });
  it('no kcal: no per 100', () => {
    expect(fromProduct({ ...bar, kcal100: null }, true).per100).toBeNull();
  });
  it('found by name in Open Food Facts: the database is the source, the barcode stays', () => {
    expect(fromProduct(bar, false)).toMatchObject({
      source: 'food',
      barcode: bar.code,
    });
  });
});
