import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { AboutScreen } from './AboutScreen';

afterEach(cleanup);

const link = (name: string) =>
  screen.getByRole('link', { name }) as HTMLAnchorElement;

describe('AboutScreen (OCT-605)', () => {
  it('shows both product data sources with their links, the version and the license', async () => {
    await renderLoaded(
      <I18nProvider>
        <AboutScreen />
      </I18nProvider>,
    );
    await screen.findByText('Product data');
    expect(
      screen.getByText(/USDA FoodData Central \(public domain\)/),
    ).toBeTruthy();
    expect(screen.getByText('Open Food Facts')).toBeTruthy();
    expect(screen.getByText(__APP_VERSION__)).toBeTruthy();

    const tab = ', opens in a new tab';
    expect(link('Source' + tab).href).toBe('https://fdc.nal.usda.gov/');
    // OCT-642: the two «License» links have distinct accessible names.
    expect(link('AGPL v3.0 license' + tab).href).toBe(
      'https://github.com/mastekator/OpenCalorieTracker/blob/main/LICENSE',
    );
    expect(link('ODbL license' + tab).href).toBe(
      'https://opendatacommons.org/licenses/odbl/1-0/',
    );
    expect(link('GitHub' + tab).href).toBe(
      'https://github.com/mastekator/OpenCalorieTracker',
    );
    // OCT-1194: What's new is an in-app row.
    expect(link('What’s new').getAttribute('href')).toBe(
      '/settings/about/whats-new',
    );
    for (const a of screen.getAllByRole('link', {
      name: /new tab/,
    }) as HTMLAnchorElement[]) {
      expect(a.target).toBe('_blank');
      expect(a.rel).toBe('noopener noreferrer');
    }
  });
});
