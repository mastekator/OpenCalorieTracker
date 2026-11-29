import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { WaterGoalSheet } from './WaterGoalSheet';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

describe('WaterGoalSheet', () => {
  function open(goalMl: number) {
    const onSave = vi.fn(async () => {});
    render(
      <I18nProvider>
        <WaterGoalSheet
          goalMl={goalMl}
          manual
          referenceMl={2000}
          units="us"
          onSave={onSave}
          onClose={() => {}}
        />
      </I18nProvider>,
    );
    return onSave;
  }

  it('saving the shown fl oz unchanged keeps the exact ml (OCT-573)', async () => {
    const onSave = open(2000);
    const field = (await screen.findByRole('textbox', {
      name: 'Daily water',
    })) as HTMLInputElement;
    expect(field.value).toBe('67.6');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith(2000);
  });

  it('a typed fl oz value converts to ml', async () => {
    const onSave = open(2000);
    const field = await screen.findByRole('textbox', { name: 'Daily water' });
    fireEvent.change(field, { target: { value: '68' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).not.toHaveBeenCalledWith(2000);
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});
