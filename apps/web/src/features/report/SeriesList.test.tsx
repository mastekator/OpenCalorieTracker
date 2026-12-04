import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { OCTOBER } from './fixtures';
import { SeriesList, visibleStreaks } from './SeriesList';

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

describe('visibleStreaks', () => {
  // 2026-11-20 is a Friday, 11-21 Saturday, 11-22 Sunday.
  const weekend = [
    { weekday: 6, state: 'above' as const, k: 5, n: 5 },
    { weekday: 7, state: 'above' as const, k: 3, n: 4 },
  ];
  const run = (state: 'in' | 'above' | 'below', from: string, to: string) => ({
    state,
    from,
    to,
    days: 0,
  });

  it('drops an above run made only of weekdays listed above the norm', () => {
    expect(
      visibleStreaks([run('above', '2026-11-21', '2026-11-22')], weekend),
    ).toEqual([]);
  });

  it('keeps an above run with another day, and below or in runs', () => {
    const kept = [
      run('above', '2026-11-20', '2026-11-22'),
      run('below', '2026-11-28', '2026-11-29'),
      run('in', '2026-12-05', '2026-12-06'),
    ];
    expect(visibleStreaks(kept, weekend)).toEqual(kept);
  });

  it('does not count weekdays listed below the norm as cover', () => {
    const below = weekend.map((w) => ({ ...w, state: 'below' as const }));
    const kept = [run('above', '2026-11-21', '2026-11-22')];
    expect(visibleStreaks(kept, below)).toEqual(kept);
  });
});
