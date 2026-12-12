import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { BurnedLine } from './BurnedLine';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

const open = async (adaptive?: boolean) => {
  render(
    <I18nProvider>
      <BurnedLine
        kcal={1420}
        updatedAt="2026-12-09T06:20:00.000Z"
        adaptive={adaptive}
      />
    </I18nProvider>,
  );
  fireEvent.click(await screen.findByRole('button', { name: /^Burned/ }));
  return screen.findByRole('dialog', { name: 'Burned today' });
};

describe('BurnedLine', () => {
  it('the sheet says the profile target already counts activity', async () => {
    const sheet = await open();
    expect(sheet.textContent).toContain('1,420');
    expect(sheet.textContent).toContain('activity level from your profile');
  });

  it('with the adaptive target, the second text', async () => {
    const sheet = await open(true);
    expect(sheet.textContent).toContain('comes from your weight trend');
    expect(sheet.textContent).not.toContain('from your profile');
  });
});
