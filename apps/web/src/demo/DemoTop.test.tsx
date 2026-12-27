import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../i18n';
import { ToastProvider } from '../ui/Toast/Toast';
import { renderLoaded } from '../test-utils';
import { demoAction, DemoTop } from './DemoTop';
import { UNAVAILABLE_EVENT } from './server';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

const tried = (path: string) =>
  act(() => {
    window.dispatchEvent(new CustomEvent(UNAVAILABLE_EVENT, { detail: path }));
  });

describe('the demo unavailable sheet (OCT-608)', () => {
  it('picks the first line by the action', () => {
    expect(demoAction('/api/norm-agent/messages')).toBe('agent');
    expect(demoAction('/api/ai/refine')).toBe('refine');
    expect(demoAction('/api/barcodes/4600000000000')).toBe('barcode');
    expect(demoAction('/api/photos/x/recognize?mode=label&barcode=1')).toBe(
      'barcode',
    );
    expect(demoAction('/api/ai/recipes/parse')).toBe('recipe');
    expect(demoAction('/api/ai/recipes/7/lighter')).toBe('recipe');
    expect(demoAction('/api/ai/recipes/7/micros')).toBe('recipe');
    expect(demoAction('/api/ai/recipes/7/check')).toBe('check');
    expect(demoAction('/api/photos/x/recognize?mode=ingredients')).toBe(
      'ingredients',
    );
    expect(demoAction('/api/recipes')).toBe('server');
  });

  it('opens when the user tries an action the demo has not, «Use the form» closes it', async () => {
    await renderLoaded(
      <I18nProvider>
        <ToastProvider>
          <DemoTop />
        </ToastProvider>
      </I18nProvider>,
    );
    await tried('/api/norm-agent');
    expect(
      await screen.findByRole('heading', {
        name: 'The chat needs an AI provider',
      }),
    ).toBeTruthy();
    // The bar's and the sheet's: the same way to the site's install section.
    for (const link of screen.getAllByRole('link', { name: 'Get your own' }))
      expect(link.getAttribute('href')).toBe('/../#install');
    fireEvent.click(screen.getByRole('button', { name: 'Use the form' }));
    expect(
      screen.queryByRole('heading', { name: 'The chat needs an AI provider' }),
    ).toBeNull();
  });
});

it('sets the bar height for the award toast and drops it on unmount', async () => {
  let notify = () => {};
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        notify = cb;
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(52);
  const { unmount } = await renderLoaded(
    <I18nProvider>
      <ToastProvider>
        <DemoTop />
      </ToastProvider>
    </I18nProvider>,
  );
  act(() => notify());
  const root = document.documentElement.style;
  expect(root.getPropertyValue('--demo-bar-offset')).toBe('52px');
  unmount();
  expect(root.getPropertyValue('--demo-bar-offset')).toBe('');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('marks the page as the demo, framed only inside the site frame, and unmarks it on unmount (OCT-673)', async () => {
  const tree = (
    <I18nProvider>
      <ToastProvider>
        <DemoTop />
      </ToastProvider>
    </I18nProvider>
  );
  const html = document.documentElement.classList;
  const alone = await renderLoaded(tree);
  expect(html.contains('demo')).toBe(true);
  expect(html.contains('demo-framed')).toBe(false);
  alone.unmount();
  expect(html.contains('demo')).toBe(false);
  vi.spyOn(window, 'parent', 'get').mockReturnValue({} as Window);
  const framed = await renderLoaded(tree);
  expect(html.contains('demo-framed')).toBe(true);
  framed.unmount();
  expect(html.contains('demo-framed')).toBe(false);
  vi.restoreAllMocks();
});
