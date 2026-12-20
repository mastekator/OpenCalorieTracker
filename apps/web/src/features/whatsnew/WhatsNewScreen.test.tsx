import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { ENTRIES } from './entries';
import { WhatsNewScreen } from './WhatsNewScreen';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const show = () =>
  renderLoaded(
    <I18nProvider>
      <WhatsNewScreen />
    </I18nProvider>,
  );

describe('WhatsNewScreen (OCT-1194)', () => {
  it('loads every version newest first, each under a «Version X» heading', async () => {
    await show();
    await screen.findByRole('heading', { name: 'Version 0.8.1' });
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
    ).toEqual(ENTRIES.map((e) => `Version ${e.version}`));
    expect(screen.getByText('December 18, 2026')).toBeTruthy();
    expect(screen.getByText(ENTRIES[0]!.en.summary)).toBeTruthy();
  });

  it('shows Russian texts in Russian, English where an entry has no Russian', async () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, 'ru');
    const ru = ENTRIES[0]!;
    await renderLoaded(
      <I18nProvider>
        <WhatsNewScreen
          entries={[{ version: '0.9.0', date: '2026-12-30', en: ru.en }, ru]}
        />
      </I18nProvider>,
    );
    await screen.findByRole('heading', { name: 'Версия 0.9.0' });
    expect(screen.getByText(ru.ru!.summary).closest('section')!.lang).toBe(
      'ru',
    );
    expect(screen.getByText(ru.en.summary).closest('section')!.lang).toBe('en');
    expect(screen.getByText('18 декабря 2026 г.')).toBeTruthy();
  });
});
