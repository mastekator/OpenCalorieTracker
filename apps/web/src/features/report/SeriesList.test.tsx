import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { OCTOBER } from './fixtures';
import { SeriesList } from './SeriesList';

afterEach(cleanup);

describe('SeriesList', () => {
  it('lists runs off the norm, then one longest run in it', async () => {
    await renderLoaded(
      <I18nProvider>
        <SeriesList {...OCTOBER} />
      </I18nProvider>,
    );
    const runs = screen
      .getAllByRole('listitem')
      .map((li) => li.textContent ?? '')
      .filter((t) => /in a row/.test(t));
    expect(runs.filter((t) => /on target/.test(t))).toHaveLength(1);
    expect(runs.at(-1)).toMatch(/on target/);
    expect(runs.some((t) => /below/.test(t))).toBe(true);
  });
});
