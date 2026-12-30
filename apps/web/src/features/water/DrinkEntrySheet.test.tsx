import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { DrinkEntry } from '@oct/shared';
import type { DrinkTileInfo } from './WaterCard';
import type { DrinkEditResult } from '../../data/outbox';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { DrinkEntrySheet } from './DrinkEntrySheet';
import { entry } from './fixtures';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

// Device-clock times: the sheet edits hours and minutes on the device clock.
const at = (h: number, m: number) => new Date(2026, 10, 14, h, m).toISOString();
const BEER = entry({
  clientId: 'b1',
  date: '2026-11-14',
  takenAt: at(22, 5),
  drinkKey: null,
  name: 'Beer',
  illustration: 'drinks',
  ml: 500,
  countsWater: false,
  kcal: 215,
  proteinG: 3,
  fatG: 0,
  carbsG: 18,
});

function open(
  over: {
    entry?: DrinkEntry;
    today?: string;
    locked?: boolean;
    result?: DrinkEditResult;
    packMicros?: boolean;
    tiles?: DrinkTileInfo[];
  } = {},
) {
  const onSave = vi.fn(async () => over.result ?? 'done');
  const onClose = vi.fn();
  render(
    <I18nProvider>
      <ToastProvider>
        <DrinkEntrySheet
          entry={over.entry ?? BEER}
          tiles={over.tiles ?? []}
          units="metric"
          today={over.today ?? '2026-11-15'}
          locked={over.locked ?? false}
          onSave={onSave}
          onDelete={() => {}}
          onClose={onClose}
          now={() => new Date(2026, 10, 14, 22, 30)}
          packMicros={over.packMicros ? {} : undefined}
        />
      </ToastProvider>
    </I18nProvider>,
  );
  return { onSave, onClose };
}

const save = () =>
  screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
const amount = () => screen.findByRole('textbox', { name: 'Amount' });

describe('DrinkEntrySheet', () => {
  it('beer 500 ml at 22:05 → 330 ml: only the amount goes, kcal recalculated', async () => {
    const { onSave, onClose } = open();
    fireEvent.change(await amount(), { target: { value: '330' } });
    expect(screen.getByText('142 kcal')).toBeTruthy();
    fireEvent.click(save());
    expect(onSave).toHaveBeenCalledWith({ ml: 330 });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('Save is off until something changes', async () => {
    open();
    await amount();
    expect(save().disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '330 ml' }));
    expect(save().disabled).toBe(false);
  });

  it('an amount out of range is an error on the field', async () => {
    open();
    const field = await amount();
    for (const value of ['0', '2001', '']) {
      fireEvent.change(field, { target: { value } });
      expect(field.getAttribute('aria-invalid')).toBe('true');
      expect(save().disabled).toBe(true);
    }
  });

  it('a today entry can’t move past now; a past day’s can', async () => {
    open({ today: '2026-11-14' });
    const time = await screen.findByLabelText('Time');
    fireEvent.change(time, { target: { value: '23:00' } });
    expect(time.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText(/^No later than/)).toBeTruthy();
    expect(save().disabled).toBe(true);
    cleanup();
    const { onSave } = open();
    fireEvent.change(await screen.findByLabelText('Time'), {
      target: { value: '23:00' },
    });
    fireEvent.click(save());
    expect(onSave).toHaveBeenCalledWith({ takenAt: at(23, 0) });
  });

  it('a log from Health carries the note until it is edited (W2)', async () => {
    const hk = { ...BEER, clientId: 'hk:w1', healthId: 'hk:w1' };
    open({ entry: hk });
    await amount();
    expect(screen.getByText(/^From Apple Health\. Once you edit/)).toBeTruthy();
    cleanup();
    open({ entry: { ...hk, healthEdited: true } });
    await amount();
    expect(screen.queryByText(/^From Apple Health/)).toBeNull();
  });

  it('a sent entry offline: fields off, the note says why', async () => {
    open({ locked: true });
    // Disabled by the fieldset around it.
    expect((await amount()).matches(':disabled')).toBe(true);
    expect(
      screen.getByText('Sent entries can be edited once you’re back online'),
    ).toBeTruthy();
    expect(save().disabled).toBe(true);
    // Like the row's trash button: a sent entry is deleted once back online.
    expect(
      (
        screen.getByRole('button', {
          name: 'Delete entry',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it('a failed save keeps the sheet with an alert', async () => {
    const { onClose } = open({ result: 'offline' });
    fireEvent.change(await amount(), { target: { value: '330' } });
    fireEvent.click(save());
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Couldn’t save',
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  describe('OCT-1091: micros', () => {
    const JUICE = entry({
      ...BEER,
      name: 'Orange juice',
      countsWater: true,
      barcode: '4006381333931',
      micros: { vitCMg: 100, potassiumMg: 400 },
    });

    it('a new ml scales the shown micros but sends only the ml', async () => {
      const { onSave } = open({ entry: JUICE, packMicros: true });
      await screen.findByText(/100.mg/);
      fireEvent.change(await amount(), { target: { value: '250' } });
      screen.getByText(/50.mg/);
      fireEvent.click(save());
      expect(onSave).toHaveBeenCalledWith({ ml: 250 });
    });

    it('«From the package» merges the typed key over the entry micros at its ml', async () => {
      const { onSave } = open({ entry: JUICE, packMicros: true });
      fireEvent.click(
        await screen.findByRole('button', { name: 'Add from the package' }),
      );
      fireEvent.change(await screen.findByRole('textbox', { name: /^Iron/ }), {
        target: { value: '1' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
      expect(onSave).toHaveBeenCalledWith({
        micros: {
          vitCMg: 100,
          potassiumMg: 400,
          ironMg: 5,
          label: ['ironMg'],
        },
      });
    });

    it('OCT-1270: a photo drink’s ingredients follow the ml, a package value hides them', async () => {
      const { onSave } = open({
        entry: {
          ...BEER,
          micros: {
            calciumMg: 300,
            photo: {
              items: [
                { name: 'Coffee', grams: 100, known: true },
                { name: 'Milk', grams: 400, known: true },
              ],
            },
          },
        },
        packMicros: true,
      });
      const rows = () =>
        screen.queryAllByRole('listitem').map((li) => li.textContent);
      fireEvent.change(await amount(), { target: { value: '' } });
      expect(rows()).toEqual(['Milk400\u00a0g', 'Coffee100\u00a0g']);
      fireEvent.change(await amount(), { target: { value: '250' } });
      expect(rows()).toEqual(['Milk200\u00a0g', 'Coffee50\u00a0g']);
      fireEvent.click(
        screen.getByRole('button', { name: 'Add from the package' }),
      );
      fireEvent.change(await screen.findByRole('textbox', { name: /^Iron/ }), {
        target: { value: '1' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      await amount();
      expect(rows()).toEqual([]);
      expect(onSave).not.toHaveBeenCalled();
    });

    it('no micros block with the module off or for an own drink', async () => {
      open({ entry: JUICE });
      await amount();
      expect(screen.queryByText(/How it was counted/)).toBeNull();
      cleanup();
      open({
        entry: { ...JUICE, barcode: undefined, drinkKey: 'custom:3' },
        packMicros: true,
      });
      await amount();
      expect(screen.queryByText(/How it was counted/)).toBeNull();
    });
  });
});

describe('the photo in «Drink» (OCT-1409)', () => {
  const photo = (full: boolean) => ({ ...BEER, photo: { id: 'p1', full } });
  const opener = () =>
    screen.findByRole('button', { name: 'Open photo full screen: Beer' });

  it('another drink picked: the photo and its name stay; the row shows no shot', async () => {
    const tea: DrinkTileInfo = {
      key: 'tea',
      name: 'Tea',
      illustration: 'drinks',
      countsWater: true,
      per100: { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 },
    };
    const { onSave } = open({ entry: photo(true), tiles: [tea] });
    const button = await opener();
    // The form's own button would save it.
    expect(button.getAttribute('type')).toBe('button');
    expect(document.querySelectorAll('img')).toHaveLength(1);
    fireEvent.click(screen.getByRole('radio', { name: 'Tea' }));
    expect(button.querySelector('img')!.getAttribute('src')).toBe(
      '/api/photos/p1',
    );
    fireEvent.click(button);
    expect(
      screen
        .getByRole('dialog', { name: 'Drink photo: Beer' })
        .querySelector('.viewer__full')!
        .getAttribute('src'),
    ).toBe('/api/photos/p1?size=full');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('locked: it still opens; the period is over: only the preview, with the note', async () => {
    open({ entry: photo(false), locked: true });
    fireEvent.click(await opener());
    expect(screen.getByRole('note').textContent).toContain(
      'The full photo was deleted',
    );
    expect(document.querySelector('.viewer__full')).toBeNull();
  });

  it('the preview did not load: «Photo unavailable», not a button', async () => {
    open({ entry: photo(true) });
    fireEvent.error((await opener()).querySelector('img')!);
    expect(screen.getByRole('img', { name: 'Photo unavailable' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Open photo/ })).toBeNull();
  });
});
