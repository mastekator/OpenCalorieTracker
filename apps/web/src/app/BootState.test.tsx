import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, screen } from '@testing-library/react';
import { ApiError } from '../api/client';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../i18n';
import { renderLoaded } from '../test-utils';
import { AUTO_RETRY_MS, BootState } from './BootState';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('keeps the main landmark and puts the alert on the message (OCT-170)', async () => {
  await renderLoaded(
    <I18nProvider>
      <BootState
        error={new ApiError(500, 'internal')}
        onRetry={() => {}}
        onAutoRetry={() => {}}
      />
    </I18nProvider>,
  );
  const main = screen.getByRole('main');
  expect(main.getAttribute('role')).toBeNull();
  expect(main.contains(screen.getByRole('alert'))).toBe(true);
});

it.each([
  ['a network error: one retry by timer', 'network', false, 1],
  ['any other error: none', 'internal', false, 0],
  ['closed before the time: none', 'network', true, 0],
] as const)('%s (OCT-1395)', async (_, code, close, calls) => {
  vi.useFakeTimers();
  const onAutoRetry = vi.fn();
  const { unmount } = await renderLoaded(
    <I18nProvider>
      <BootState
        error={new ApiError(0, code)}
        onRetry={() => {}}
        onAutoRetry={onAutoRetry}
      />
    </I18nProvider>,
  );
  if (close) unmount();
  act(() => vi.advanceTimersByTime(AUTO_RETRY_MS * 3));
  expect(onAutoRetry).toHaveBeenCalledTimes(calls);
});
