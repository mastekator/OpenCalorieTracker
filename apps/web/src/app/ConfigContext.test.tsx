import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { API_VERSION } from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../i18n';
import { SLOW_TIMEOUT_MS } from '../api/client';
import { AUTO_RETRY_MS } from './BootState';
import { ConfigProvider, useConfig } from './ConfigContext';

const config = {
  version: '1.0.0',
  apiVersion: API_VERSION,
  minClientVersion: '0.8.0',
  publicUrl: null,
  authMethods: ['password'],
  registration: 'invite',
  setupError: null,
  setupRequired: false,
};

function Child() {
  return <p>version {useConfig().version}</p>;
}

function renderProvider() {
  render(
    <I18nProvider>
      <ConfigProvider>
        <Child />
      </ConfigProvider>
    </I18nProvider>,
  );
}

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('ConfigProvider', () => {
  it('offline shows 3.4 with a retry that loads the config again', async () => {
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValue(Response.json(config));
    vi.stubGlobal('fetch', fetch);
    renderProvider();

    expect(
      await screen.findByText('First sign-in needs a connection'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('version 1.0.0')).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('hangs twice, then answers: loads by itself, the screen stays (OCT-1395)', async () => {
    vi.useFakeTimers();
    const hang = (_: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) =>
        init!.signal!.addEventListener('abort', () =>
          reject(init!.signal!.reason),
        ),
      );
    const fetch = vi
      .fn()
      .mockImplementationOnce(hang)
      .mockImplementationOnce(hang)
      .mockResolvedValue(Response.json(config));
    vi.stubGlobal('fetch', fetch);
    renderProvider();
    await act(() => vi.dynamicImportSettled()); // the dictionary chunk
    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

    await wait(SLOW_TIMEOUT_MS);
    const heading = screen.getByText('First sign-in needs a connection');
    await wait(AUTO_RETRY_MS);
    await wait(SLOW_TIMEOUT_MS);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(screen.getByText('First sign-in needs a connection')).toBe(heading);
    await wait(AUTO_RETRY_MS);
    expect(screen.getByText('version 1.0.0')).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('shows nothing for the first 300 ms of loading, then a skeleton', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    );
    renderProvider();
    await act(() => vi.dynamicImportSettled()); // the dictionary chunk

    expect(screen.getByRole('main')).toBeTruthy();
    act(() => vi.advanceTimersByTime(299));
    expect(document.querySelector('.skeleton')).toBeNull();
    expect(screen.getByRole('main').textContent).toBe('');
    act(() => vi.advanceTimersByTime(1));
    expect(document.querySelector('.skeleton')).not.toBeNull();
  });
});
