import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { ENTRIES } from './entries';
import { initWhatsNewSeen, shouldShowWhatsNew } from './seen';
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

  it('tags versions released after the mark as «New» (OCT-1200)', async () => {
    const e = ENTRIES[0]!;
    const entries = ['0.9.0', '0.8.1', '0.8.0'].map((version) => ({
      ...e,
      version,
    }));
    const tags = async (seen: string) => {
      cleanup();
      await renderLoaded(
        <I18nProvider>
          <WhatsNewScreen entries={entries} seen={seen} />
        </I18nProvider>,
      );
      await screen.findByRole('heading', { name: 'Version 0.9.0' });
      return screen
        .queryAllByText('New')
        .map((b) => b.closest('section')!.getAttribute('aria-labelledby'));
    };
    expect(await tags('0.8.0')).toEqual(['v-0-9-0', 'v-0-8-1']);
    expect(await tags('0.9.0')).toEqual([]);
  });

  it('opening the screen marks the update seen, keeping the «New» tags (OCT-1203)', async () => {
    localStorage.setItem('oct.whatsNewSeen', '0'); // updated from before «What's new»
    initWhatsNewSeen();
    expect(shouldShowWhatsNew(__APP_VERSION__, false)).toBe(true);
    await show();
    await screen.findByRole('heading', { name: `Version ${__APP_VERSION__}` });
    expect(shouldShowWhatsNew(__APP_VERSION__, false)).toBe(false);
    expect(
      screen
        .queryAllByText('New')
        .map((b) => b.closest('section')!.getAttribute('aria-labelledby')),
    ).toEqual([`v-${__APP_VERSION__.replace(/\./g, '-')}`]);
    localStorage.clear();
    initWhatsNewSeen(); // back to a fresh install for other files' tests
  });
});
