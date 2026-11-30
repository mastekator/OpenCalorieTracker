import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
