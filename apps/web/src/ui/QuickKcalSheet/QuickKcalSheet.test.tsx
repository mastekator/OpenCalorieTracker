import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { MORE_KEY, QuickKcalSheet } from './QuickKcalSheet';

const NOON = new Date(2026, 10, 14, 12);

async function open(now = NOON) {
  const onSave = vi.fn();
  render(<QuickKcalSheet onSave={onSave} onClose={() => {}} now={now} />, {
    wrapper: I18nProvider,
  });
  const kcal = await screen.findByRole('textbox', { name: 'Kcal' });
  return { onSave, kcal };
}
const save = () =>
  screen.getByRole<HTMLButtonElement>('button', { name: 'Save' });
const type = (el: HTMLElement, value: string) =>
  fireEvent.change(el, { target: { value } });
const macro = (name: string) =>
  screen.getByRole('textbox', { name: new RegExp(`^${name}`) });

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('QuickKcalSheet', () => {
  it('kcal is focused; Save is off while empty or 0, on for a number (AC-2.3)', async () => {
    const { kcal } = await open();
    expect(document.activeElement).toBe(kcal);
    expect(save().disabled).toBe(true);
    type(kcal, '0');
    expect(save().disabled).toBe(true);
    type(kcal, '600');
    expect(save().disabled).toBe(false);
  });

  it('letters can’t be typed; «600,5» rounds on blur and on Enter without a blur', async () => {
    const { kcal, onSave } = await open();
    type(kcal, '6a00,5');
    expect((kcal as HTMLInputElement).value).toBe('600,5');
    fireEvent.submit(kcal.closest('form')!);
    expect(onSave).toHaveBeenCalledWith({
      item: {
        source: 'quick',
        name: '',
        kcal: 601,
        proteinG: 0,
        fatG: 0,
        carbsG: 0,
      },
      mealType: 'lunch',
      day: 'today',
    });
    fireEvent.blur(kcal);
    expect((kcal as HTMLInputElement).value).toBe('601');
  });

  it('over 10,000: an alert tied to the field, Save off (E-6.2)', async () => {
    const { kcal } = await open();
    type(kcal, '10001');
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('At most 10,000 kcal');
    expect(kcal.getAttribute('aria-describedby')).toBe(alert.id);
    expect(save().disabled).toBe(true);
  });

  it('macros without kcal: «Enter kcal», no auto-count (E-6.1)', async () => {
    await open();
    fireEvent.click(
      screen.getByRole('button', { name: /Protein, fat, carbs/ }),
    );
    type(macro('Protein'), '30');
    expect(screen.getByText('Enter kcal')).toBeTruthy();
    expect(save().disabled).toBe(true);
  });

  it('a macro over 1000 g is an error; the label stops at 60 (E-6.3)', async () => {
    const { kcal } = await open();
    type(kcal, '600');
    fireEvent.click(
      screen.getByRole('button', { name: /Protein, fat, carbs/ }),
    );
    type(macro('Fat'), '1001');
    expect(screen.getByText(/0 to 1,000/)).toBeTruthy();
    expect(save().disabled).toBe(true);
    expect(
      screen.getByRole<HTMLInputElement>('textbox', { name: /Label/ })
        .maxLength,
    ).toBe(60);
  });

  it('macros off by more than 20 %: a note, Save stays on, kcal kept; the section stays open next time', async () => {
    const { kcal, onSave } = await open();
    type(kcal, '600');
    fireEvent.click(
      screen.getByRole('button', { name: /Protein, fat, carbs/ }),
    );
    expect(localStorage.getItem(MORE_KEY)).toBe('1');
    type(macro('Protein'), '30');
    type(macro('Fat'), '70');
    type(macro('Carbs'), '60');
    expect(screen.getByText(/Macros add up to ~990/)).toBeTruthy();
    type(screen.getByRole('textbox', { name: /Label/ }), ' Dinner out ');
    fireEvent.click(save());
    expect(onSave.mock.calls[0]![0].item).toEqual({
      source: 'quick',
      name: 'Dinner out',
      kcal: 600,
      proteinG: 30,
      fatG: 70,
      carbsG: 60,
    });
  });

  it('macros close to kcal: no note', async () => {
    const { kcal } = await open();
    type(kcal, '400');
    fireEvent.click(
      screen.getByRole('button', { name: /Protein, fat, carbs/ }),
    );
    type(macro('Protein'), '25');
    type(macro('Carbs'), '75');
    expect(screen.queryByText(/Macros add up/)).toBeNull();
  });

  it('00–04: the day choice shows and defaults to yesterday; meal type from the hour (OCT-4)', async () => {
    const { kcal, onSave } = await open(new Date(2026, 10, 14, 1));
    expect(screen.getByRole('radio', { name: 'Yesterday' })).toBeTruthy();
    type(kcal, '300');
    fireEvent.click(save());
    expect(onSave.mock.calls[0]![0]).toMatchObject({
      day: 'yesterday',
      mealType: 'snack',
    });
  });

  it('daytime: no day choice', async () => {
    await open();
    expect(screen.queryByRole('radio', { name: 'Yesterday' })).toBeNull();
  });

  it('editing a quick dish: its values, the source line, «Delete entry» (OCT-615)', async () => {
    const onAdd = vi.fn();
    const onDelete = vi.fn();
    render(
      <QuickKcalSheet
        initial={{
          source: 'quick',
          name: 'Cafe',
          kcal: 1200,
          proteinG: 12.5,
          fatG: 0,
          carbsG: 0,
        }}
        onAdd={onAdd}
        onDelete={onDelete}
        onClose={() => {}}
      />,
      { wrapper: I18nProvider },
    );
    const kcal = await screen.findByRole('textbox', { name: 'Kcal' });
    expect(screen.getByRole('dialog', { name: 'Quick entry' })).toBeTruthy();
    expect(screen.getByText('Source: quick entry')).toBeTruthy();
    expect((kcal as HTMLInputElement).value).toBe('1200');
    expect((macro('Protein') as HTMLInputElement).value).toBe('12.5');
    fireEvent.submit(kcal.closest('form')!);
    expect(onAdd).toHaveBeenCalledWith({
      source: 'quick',
      name: 'Cafe',
      kcal: 1200,
      proteinG: 12.5,
      fatG: 0,
      carbsG: 0,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Delete entry' }));
    expect(onDelete).toHaveBeenCalled();
  });
});
