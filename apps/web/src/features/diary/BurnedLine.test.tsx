import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { BurnedLine, StepsLine } from './BurnedLine';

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

  it('steps: one button, the sheet has a Steps row and the note', async () => {
    render(
      <I18nProvider>
        <BurnedLine
          kcal={420}
          updatedAt="2026-12-09T06:20:00.000Z"
          steps={8420}
        />
      </I18nProvider>,
    );
    const button = await screen.findByRole('button', {
      name: /^Burned 420 kcal, steps 8,420, from Health/,
    });
    expect(button.textContent).toContain('8,420 steps');
    fireEvent.click(button);
    const sheet = await screen.findByRole('dialog', { name: 'Burned today' });
    expect(sheet.textContent).toContain('Steps8,420');
    expect(sheet.textContent).toContain('on this phone only');
  });

  it('steps alone: a plain line, nothing to open', async () => {
    render(
      <I18nProvider>
        <StepsLine steps={1} />
      </I18nProvider>,
    );
    const line = await screen.findByRole('group', {
      name: 'Steps 1, from Health',
    });
    expect(line.textContent).toContain('1 step');
    expect(screen.queryByRole('button')).toBeNull();
  });
});
