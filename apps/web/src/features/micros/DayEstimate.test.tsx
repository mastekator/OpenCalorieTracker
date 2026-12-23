import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ClientErrorCode } from '../../api/client';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { DayEstimate } from './DayEstimate';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

it.each<[string, ClientErrorCode, string, string]>([
  [
    'en',
    'too_many_attempts',
    'Already estimating another day. Try again in a few seconds.',
    'Try again',
  ],
  [
    'ru',
    'too_many_attempts',
    'Уже оцениваем другой день. Повторите через несколько секунд.',
    'Повторить',
  ],
  ['en', 'ai_unavailable', 'AI didn’t respond', 'Try again'],
  [
    'en',
    'ai_quota_exceeded',
    'The AI provider’s limit is reached. Try later',
    'Try again',
  ],
  ['en', 'network', 'Can’t reach the server', 'Try again'],
])(
  '%s, %s: says why and can be retried',
  async (locale, error, text, retry) => {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    const onRun = vi.fn();
    render(
      <I18nProvider>
        <DayEstimate error={error} online onRun={onRun} />
      </I18nProvider>,
    );
    expect((await screen.findByRole('alert')).textContent).toContain(text);
    fireEvent.click(screen.getByRole('button', { name: retry }));
    expect(onRun).toHaveBeenCalledOnce();
  },
);
