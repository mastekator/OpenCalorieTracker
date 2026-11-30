import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { AboutScreen } from './AboutScreen';

afterEach(cleanup);

const link = (name: string, i = 0) =>
  screen.getAllByRole('link', { name })[i] as HTMLAnchorElement;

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

    expect(link('Source').href).toBe('https://fdc.nal.usda.gov/');
    // License links: the app's AGPL first, then the Open Food Facts ODbL.
    expect(link('License', 0).href).toBe(
      'https://github.com/mastekator/OpenCalorieTracker/blob/main/LICENSE',
    );
    expect(link('License', 1).href).toBe(
      'https://opendatacommons.org/licenses/odbl/1-0/',
    );
    expect(link('GitHub').href).toBe(
      'https://github.com/mastekator/OpenCalorieTracker',
    );
    for (const a of screen.getAllByRole('link') as HTMLAnchorElement[]) {
      expect(a.target).toBe('_blank');
      expect(a.rel).toBe('noopener noreferrer');
    }
  });
});
