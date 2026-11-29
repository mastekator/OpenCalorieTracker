import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../i18n';
import { renderLoaded } from '../test-utils';
import { ErrorBoundary, ScreenBoundary } from './ErrorBoundary';

let broken = true;
function Fragile() {
  if (broken) throw new Error('boom');
  return <p>Screen content</p>;
}

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  broken = true;
  log = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  log.mockRestore();
});

const inRouter = (path = '/settings') => {
  const memory = memoryLocation({ path, record: true });
  const view = (
    <I18nProvider>
      <Router hook={memory.hook}>
        <p>Nav bar</p>
        <ScreenBoundary>
          <Fragile />
        </ScreenBoundary>
      </Router>
    </I18nProvider>
  );
  return { memory, view };
};

it('shows the error screen in place of the crashed content and logs the error', async () => {
  await renderLoaded(inRouter().view);
  expect(screen.getByRole('alert').textContent).toContain(
    'This screen didn’t open',
  );
  // Around the boundary stays as it was.
  expect(screen.getByText('Nav bar')).toBeTruthy();
  expect(log).toHaveBeenCalledWith(
    expect.objectContaining({ message: 'boom' }),
  );
  expect(
    screen.getByText(/Error: boom|boom/, { selector: 'pre' }),
  ).toBeTruthy();
});

it('«Try again» renders the screen again', async () => {
  await renderLoaded(inRouter().view);
  broken = false;
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(screen.getByText('Screen content')).toBeTruthy();
});

it('navigating away, «Go to Today» too, clears the error', async () => {
  const { memory, view } = inRouter();
  await renderLoaded(view);
  broken = false;
  fireEvent.click(screen.getByRole('link', { name: 'Go to Today' }));
  expect(memory.history?.at(-1)).toBe('/');
  expect(screen.getByText('Screen content')).toBeTruthy();
});

it('a query change alone clears the error', async () => {
  const { memory, view } = inRouter('/settings');
  await renderLoaded(view);
  broken = false;
  act(() => memory.navigate('/settings?x=1'));
  expect(screen.getByText('Screen content')).toBeTruthy();
});

it('a stale chunk offers to update the app instead of retrying', async () => {
  const fail = () => {
    throw new TypeError(
      'Failed to fetch dynamically imported module: /assets/x.js',
    );
  };
  function Chunk() {
    return fail();
  }
  await renderLoaded(
    <I18nProvider>
      <ScreenBoundary>
        <Chunk />
      </ScreenBoundary>
    </I18nProvider>,
  );
  expect(screen.getByRole('button', { name: 'Update app' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
});

it('the root fallback brings its own dictionary and a plain link to /', async () => {
  await renderLoaded(
    <ErrorBoundary root>
      <Fragile />
    </ErrorBoundary>,
  );
  const home = screen.getByRole('link', { name: 'Go to Today' });
  expect(home.getAttribute('href')).toBe('/');
  expect(screen.getByRole('main').contains(screen.getByRole('alert'))).toBe(
    true,
  );
});

it('a successful copy is announced in the status region', async () => {
  Object.assign(navigator, {
    clipboard: { writeText: () => Promise.resolve() },
  });
  await renderLoaded(inRouter().view);
  const status = screen.getByRole('status');
  expect(status.textContent).toBe('');
  await act(async () =>
    fireEvent.click(screen.getByRole('button', { name: 'Copy' })),
  );
  expect(screen.getByRole('status')).toBe(status);
  expect(status.textContent).toBe('Copied');
});

it('copy falls back to selecting the text where the clipboard is refused', async () => {
  Object.assign(navigator, {
    clipboard: { writeText: () => Promise.reject(new Error('denied')) },
  });
  await renderLoaded(inRouter().view);
  await act(async () =>
    fireEvent.click(screen.getByRole('button', { name: 'Copy' })),
  );
  expect(screen.getByRole('status').textContent).toContain('Couldn’t copy');
  expect(getSelection()?.toString()).toContain('boom');
});
