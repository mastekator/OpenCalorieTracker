import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { ReactNode } from 'react';
import type {
  AccountSettings,
  ChallengeMonth,
  MeResponse,
  StreakState,
} from '@oct/shared';
import { StreaksRoute } from '../../app/routes';
import { DataProvider, EMPTY_PROFILE } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { localToday } from '../diary/useToday';
import { periodPath } from '../week/period';
import { WeekScreen } from '../week/WeekScreen';
import { ActivityMap, monthLabelDate } from './ActivityMap';
import { awardItems } from './awards';
import { ChallengeList } from './ChallengeList';
import {
  AWARDS_SOME,
  FROZEN,
  FROZEN_DAYS,
  NEWBIE,
  NEWBIE_CHALLENGES,
  PAST_MONTHS,
  RUNNING,
  streaksOf,
  TODAY,
} from './fixtures';
import { FreezeCard } from './FreezeCard';
import { PastMonths, pastMonths } from './PastMonths';
import { StreakCard } from './StreakCard';
import { StreaksScreen } from './StreaksScreen';

const user: MeResponse = {
  id: 7,
  email: 'kim@example.com',
  name: null,
  role: 'user',
  locale: 'en',
  theme: 'system',
  units: 'metric',
  normDisclaimerHidden: false,
  passwordFromConfig: false,
  methods: ['passkey'],
  enabledMethods: ['passkey'],
};
const settings: AccountSettings = {
  locale: 'en',
  theme: 'system',
  units: 'metric',
  settingsRev: 1,
  photoRetentionDays: 30,
  normDisclaimerHidden: false,
  offEnabled: false,
  offHintAt: null,
};

/** Born on January 1st `age` years ago: exactly that old today. */
const bornAgo = (age: number) =>
  `${Number(localToday().slice(0, 4)) - age}-01-01`;

async function seed(
  streaksEnabled: boolean | null | undefined,
  birthDate: string | null = null,
) {
  const db = await openUserDb(user.id);
  await db.put('kv', { ...settings, streaksEnabled }, 'settings');
  await db.put(
    'kv',
    { ...EMPTY_PROFILE, profile: { ...EMPTY_PROFILE.profile, birthDate } },
    'profile',
  );
  await db.put('kv', 1, 'rev');
  db.close();
}

async function wrap(node: ReactNode) {
  render(
    <I18nProvider>
      <DataProvider user={user}>
        <div data-testid="ready">{node}</div>
      </DataProvider>
    </I18nProvider>,
  );
  await screen.findByTestId('ready');
}

const week = () => (
  <WeekScreen
    mode="week"
    id={periodPath('week', localToday()).split('/')[2]!}
  />
);

beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
});
afterEach(async () => {
  cleanup();
  history.replaceState(null, '', '/');
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await clearLocal(user.id);
});

describe('Streak row on Week (OCT-184 1.1)', () => {
  it('is shown while on and opens the streak screen', async () => {
    await seed(true);
    await wrap(week());
    fireEvent.click(
      await screen.findByRole('button', {
        name: /Your streak starts with the first week that counts/,
      }),
    );
    expect(location.pathname).toBe('/week/streaks');
  });

  it.each([
    ['17 without a choice: off', null, 17, false],
    ['18 without a choice: on', null, 18, true],
    ['17 who turned it on: on', true, 17, true],
    ['an adult who turned it off: off', false, 30, false],
  ])('%s (AC-6.2)', async (_, enabled, age, on) => {
    await seed(enabled, bornAgo(age));
    // The streak screen reads the same value: its state says the read has landed.
    await wrap(
      <>
        {week()}
        <StreaksRoute />
      </>,
    );
    if (on) {
      expect(
        await screen.findByRole('button', {
          name: /first week that counts/,
        }),
      ).toBeTruthy();
    } else {
      expect(
        await screen.findByText('Streaks and awards are off'),
      ).toBeTruthy();
      expect(screen.queryByText(/first week that counts/)).toBe(null);
    }
  });
});

describe('Streak screen (OCT-184 §2, §3)', () => {
  it('off: explains, and «Turn on» sends the setting', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ ...settings, streaksEnabled: true })),
    );
    await seed(false);
    await wrap(<StreaksRoute />);
    expect(await screen.findByText('Streaks and awards are off')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'How the streak works' })).toBe(
      null,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));
    await waitFor(() =>
      expect(
        vi
          .mocked(fetch)
          .mock.calls.find(
            ([url, init]) =>
              url === '/api/account/settings' && init?.method === 'PATCH',
          )?.[1]?.body,
      ).toMatch(/"streaksEnabled":true/),
    );
    expect(await screen.findByText(/first week that counts/)).toBeTruthy();
  });

  it('ⓘ opens the rules sheet', async () => {
    await seed(true);
    await wrap(<StreaksRoute />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'How the streak works' }),
    );
    expect(await screen.findByText(/at least 5 of 7 days/)).toBeTruthy();
    expect(location.search).toBe('?rules');
  });
});

describe('StreakCard', () => {
  const streak = (s: Partial<StreakState>): StreakState => ({
    current: 0,
    best: 0,
    freezes: 1,
    weeksToFreeze: 4,
    weeks: [],
    trail: [],
    week: { days: 0, target: 5, counted: false },
    ...s,
  });
  // Thursday, 19 November 2026.
  const today = '2026-11-19';

  it('days of this week: logged, empty, today and ahead', async () => {
    await renderLoaded(
      <I18nProvider>
        <StreakCard
          streak={streak({ week: { days: 2, target: 5, counted: false } })}
          days={[
            { date: '2026-11-16', meals: 2 },
            { date: '2026-11-17', meals: 0 },
            { date: '2026-11-19', meals: 1 },
          ]}
          today={today}
        />
      </I18nProvider>,
    );
    const days = within(await screen.findByRole('list', { name: 'This week' }))
      .getAllByRole('listitem')
      .map((li) => li.getAttribute('aria-label'));
    expect(days).toEqual([
      'Monday: logged',
      'Tuesday: no entries',
      'Wednesday: no entries',
      'Thursday, today: logged',
      'Friday: still ahead',
      'Saturday: still ahead',
      'Sunday: still ahead',
    ]);
    expect(screen.getByText('2 of 5 days this week')).toBeTruthy();
    expect(screen.getByText(/Your streak starts/)).toBeTruthy();
    // No trail before the first counted week (3.1).
    expect(screen.queryByRole('list', { name: 'Last 10 weeks' })).toBe(null);
  });

  it('trail follows the weeks, streak and best', async () => {
    await renderLoaded(
      <I18nProvider>
        <StreakCard
          streak={streak({
            current: 2,
            best: 9,
            trail: [
              { from: '2026-10-26', status: 'counted' },
              { from: '2026-11-02', status: 'short' },
              { from: '2026-11-09', status: 'frozen' },
              { from: '2026-11-16', status: 'current' },
            ],
            week: { days: 3, target: 5, counted: false },
          })}
          days={[]}
          today={today}
        />
      </I18nProvider>,
    );
    expect(await screen.findByText('2 weeks in a row')).toBeTruthy();
    expect(screen.getByText('Best streak: 9 weeks')).toBeTruthy();
    const weeks = within(screen.getByRole('list', { name: 'Last 10 weeks' }))
      .getAllByRole('listitem')
      .map((li) => li.getAttribute('aria-label'));
    expect(weeks).toEqual([
      'Week of October 26: counted',
      'Week of November 2: didn’t add up',
      'Week of November 9: frozen',
      'Week of November 16: in progress, 3 of 5 days',
    ]);
  });

  it('a counted week says so', async () => {
    await renderLoaded(
      <I18nProvider>
        <StreakCard
          streak={streak({
            current: 1,
            best: 1,
            trail: [{ from: '2026-11-16', status: 'counted' }],
            week: { days: 6, target: 5, counted: true },
          })}
          days={[]}
          today={today}
        />
      </I18nProvider>,
    );
    expect(await screen.findByText('Week counted')).toBeTruthy();
    expect(screen.getByText('6 of 7 days')).toBeTruthy();
    expect(screen.getByText('1 week in a row')).toBeTruthy();
  });
});

describe('Streak screen: freezes, challenges, offline (OCT-184 3.3, 3.4)', () => {
  const screenOf = (
    streaks: ReturnType<typeof streaksOf>,
    onCloseFreezeNotice = vi.fn(),
  ) => (
    <I18nProvider>
      <StreaksScreen
        streaks={streaks}
        today={TODAY}
        rulesOpen={false}
        onCloseRules={() => {}}
        onEnable={() => {}}
        onCloseFreezeNotice={onCloseFreezeNotice}
        onOpenAward={() => {}}
        onAllAwards={() => {}}
      />
    </I18nProvider>
  );
  const frozen = streaksOf(FROZEN, true, { days: FROZEN_DAYS });

  it('«Week frozen» is shown once: × closes it for that week', async () => {
    const close = vi.fn();
    const { rerender } = await renderLoaded(screenOf(frozen, close));
    expect(
      await screen.findByText('Week frozen — your streak is safe'),
    ).toBeTruthy();
    expect(
      screen.getByText(
        /November 9 – 15: 3 days with entries\. Freezes left: 0 of 2\./,
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(close).toHaveBeenCalledWith('2026-11-09');
    rerender(screenOf({ ...frozen, freezeNoticeSeen: '2026-11-09' }));
    expect(screen.queryByText(/Week frozen/)).toBe(null);
    // A later frozen week shows it again.
    rerender(screenOf({ ...frozen, freezeNoticeSeen: '2026-11-02' }));
    expect(screen.getByText(/Week frozen/)).toBeTruthy();
  });

  it('no notice when the last week counted', async () => {
    await renderLoaded(
      screenOf(streaksOf({ ...RUNNING, weeks: RUNNING.trail }, true)),
    );
    expect(await screen.findByText('Freezes: 1 of 2')).toBeTruthy();
    expect(screen.queryByText(/Week frozen/)).toBe(null);
  });

  it('before the full pull: «Map as of {date}»', async () => {
    const pulledAt = new Date(2026, 10, 12, 18).getTime();
    const { rerender } = await renderLoaded(
      screenOf(streaksOf(RUNNING, true, { fullSyncAt: null, pulledAt })),
    );
    expect(
      await screen.findByText(
        'Map as of November 12. It will update when you’re back online.',
      ),
    ).toBeTruthy();
    rerender(screenOf(streaksOf(RUNNING, true, { pulledAt })));
    expect(screen.queryByText(/Map as of/)).toBe(null);
    // No pull landed yet: nothing to date.
    rerender(
      screenOf(streaksOf(RUNNING, true, { fullSyncAt: null, pulledAt: null })),
    );
    expect(screen.queryByText(/Map as of/)).toBe(null);
  });

  it('challenges from useStreaks: progress, done, and the profile row', async () => {
    await renderLoaded(screenOf(streaksOf(RUNNING)));
    const card = await screen.findByRole('region', {
      name: 'This month’s challenges',
    });
    expect(within(card).getByText('November · 1 of 3')).toBeTruthy();
    expect(
      within(card).getByRole('meter', { name: 'Log 20 days' }).ariaValueText,
    ).toBe('14 of 20');
    expect(within(card).getByText('Done')).toBeTruthy();
    expect(within(card).getByText('Done November 15')).toBeTruthy();
    cleanup();

    await renderLoaded(
      <I18nProvider>
        <ChallengeList
          challenges={NEWBIE_CHALLENGES}
          month="2026-11"
          today={TODAY}
        />
      </I18nProvider>,
    );
    const link = await screen.findByRole('link', {
      name: 'Complete your profile and target: open Profile',
    });
    expect(link.getAttribute('href')).toBe('/profile');
  });

  it('a done profile takes its day from the stored month', async () => {
    await renderLoaded(
      <I18nProvider>
        <ChallengeList
          challenges={[{ ...NEWBIE_CHALLENGES[0]!, value: 1, done: true }]}
          month="2026-11"
          today={TODAY}
          done={{ profile: '2026-11-03' }}
        />
      </I18nProvider>,
    );
    expect(await screen.findByText('Done November 3')).toBeTruthy();
    expect(screen.queryByRole('link')).toBe(null);
  });

  it('freezes card: count and weeks to the next, cap and gift', async () => {
    const { rerender } = await renderLoaded(
      <I18nProvider>
        <FreezeCard streak={RUNNING} />
      </I18nProvider>,
    );
    expect(await screen.findByText('Freezes: 1 of 2')).toBeTruthy();
    expect(screen.getByText('2 more weeks to a new freeze')).toBeTruthy();
    rerender(
      <I18nProvider>
        <FreezeCard streak={{ ...RUNNING, freezes: 2, weeksToFreeze: null }} />
      </I18nProvider>,
    );
    expect(screen.getByText('No more than two are kept')).toBeTruthy();
    rerender(
      <I18nProvider>
        <FreezeCard streak={NEWBIE} />
      </I18nProvider>,
    );
    expect(screen.getByText('The first one is a gift')).toBeTruthy();
  });
});

describe('Past months (OCT-184 2.1)', () => {
  const row = (
    month: string,
    done: string[],
    closed = true,
  ): ChallengeMonth => ({
    month,
    keys: ['days_20', 'full_week', 'photo_20'],
    done: Object.fromEntries(done.map((k) => [k, `${month}-20`])),
    closed,
  });
  const months = [
    row('2026-08', ['profile']),
    row('2026-10', ['days_20', 'photo_20']),
    row('2026-09', ['days_20', 'full_week', 'photo_20']),
    // Open rows are still counting: not shown, even with done challenges.
    row('2026-07', ['days_20'], false),
    row('2026-11', ['days_20'], true),
  ];

  it('reads only closed rows before this month, newest first', () => {
    expect(pastMonths(months, '2026-11').map((m) => m.month)).toEqual([
      '2026-10',
      '2026-09',
      '2026-08',
    ]);
  });

  it('«Done N of 3», the names, «All three» and «All months»', async () => {
    await renderLoaded(
      <I18nProvider>
        <PastMonths
          months={[...months, row('2026-06', ['full_week'])]}
          month="2026-11"
          today={TODAY}
        />
      </I18nProvider>,
    );
    const card = await screen.findByRole('region', { name: 'Past months' });
    const items = within(card).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual([
      'October 2026Done 2 of 3Log 20 days, 20 meals by photo',
      'September 2026Done 3 of 3All three',
      // A key outside the month's three doesn't count.
      'August 2026Done 0 of 3',
    ]);
    expect(within(card).queryByText(/July/)).toBe(null);
    fireEvent.click(within(card).getByRole('button', { name: 'All months' }));
    expect(within(card).getAllByRole('listitem')).toHaveLength(4);
    expect(within(card).queryByRole('button')).toBe(null);
  });

  it('no closed months: no card', async () => {
    await renderLoaded(
      <I18nProvider>
        <div data-testid="box">
          <PastMonths
            months={[row('2026-10', ['days_20'], false)]}
            month="2026-11"
            today={TODAY}
          />
        </div>
      </I18nProvider>,
    );
    expect((await screen.findByTestId('box')).textContent).toBe('');
  });
});

describe('Activity map (OCT-184 2.1, 3.1, D.1)', () => {
  const days = [
    { date: '2026-11-16', meals: 2 },
    { date: '2026-11-17', meals: 5 },
    { date: '2026-11-19', meals: 1 },
  ];
  const map = (d = days) =>
    renderLoaded(
      <I18nProvider>
        <ActivityMap days={d} today={TODAY} />
      </I18nProvider>,
    );

  it('shades by meals, counts days, picks today', async () => {
    const { container } = await map();
    const group = await screen.findByRole('group', {
      name: 'Entries over 12 months: 3 days with entries. Arrow keys pick a day',
    });
    expect(screen.getByText('3 days')).toBeTruthy();
    const level = (date: string) =>
      group.querySelector(`[data-date="${date}"]`)?.getAttribute('data-level');
    expect(level('2026-11-16')).toBe('2');
    expect(level('2026-11-17')).toBe('3');
    expect(level('2026-11-18')).toBe('0');
    // Before the first entry and after today: blank.
    expect(level('2026-11-15')).toBe(undefined);
    expect(level('2026-11-20')).toBe(undefined);
    expect(screen.getByRole('status').textContent).toBe('Thu, Nov 19: 1 meal');
    expect(
      container.querySelector('.amap__cell--sel')?.getAttribute('data-date'),
    ).toBe('2026-11-19');
  });

  it('arrows move by day and week within the map, Enter and tap open the day', async () => {
    await map();
    const group = await screen.findByRole('group');
    const status = screen.getByRole('status');
    fireEvent.keyDown(group, { key: 'ArrowUp' });
    expect(status.textContent).toBe('Wed, Nov 18: 0 meals');
    fireEvent.keyDown(group, { key: 'ArrowUp' });
    expect(status.textContent).toBe('Tue, Nov 17: 5 meals');
    // Past today and before the first entry: stays.
    fireEvent.keyDown(group, { key: 'ArrowRight' });
    fireEvent.keyDown(group, { key: 'ArrowLeft' });
    expect(status.textContent).toBe('Tue, Nov 17: 5 meals');
    expect(
      screen.getByRole('link', { name: 'Open' }).getAttribute('href'),
    ).toBe('/diary/2026-11-17');
    fireEvent.keyDown(group, { key: 'Enter' });
    expect(location.pathname).toBe('/diary/2026-11-17');
    fireEvent.click(group.querySelector('[data-date="2026-11-16"]')!);
    expect(status.textContent).toBe('Mon, Nov 16: 2 meals');
  });

  it('3.1: no entries yet — one line instead of the grid', async () => {
    await map([]);
    expect(
      await screen.findByText(
        'A year of your entries will show up here — one cell a day.',
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('group')).toBe(null);
  });
});

describe('Streak screen: order, award numbers and dates (OCT-562)', () => {
  // Earned ones and «1000 days» (241 of 1000) as the only open award, so it is «Next».
  const awards = awardItems({ ...AWARDS_SOME, photoAi: true }).filter(
    (a) => a.got || a.key === 'days_1000',
  );
  const screenOf = () => (
    <I18nProvider>
      <StreaksScreen
        streaks={streaksOf(RUNNING, true, { months: PAST_MONTHS })}
        today={TODAY}
        rulesOpen={false}
        onCloseRules={() => {}}
        onEnable={() => {}}
        onCloseFreezeNotice={() => {}}
        awards={awards}
        onOpenAward={() => {}}
        onAllAwards={() => {}}
      />
    </I18nProvider>
  );

  it('phone order (2.1): awards before the year map, past months last', async () => {
    await renderLoaded(screenOf());
    const names = (await screen.findAllByRole('region'))
      .map((r) => r.getAttribute('aria-label'))
      .filter((n) =>
        ['Awards', 'Entries this year', 'Past months'].includes(n!),
      );
    expect(names).toEqual(['Awards', 'Entries this year', 'Past months']);
  });

  it('en: progress by locale, short date under the medal', async () => {
    await renderLoaded(screenOf());
    const block = await screen.findByRole('region', { name: 'Awards' });
    expect(within(block).getByText('241 of 1,000')).toBeTruthy();
    expect(within(block).getByText('Got Nov 16')).toBeTruthy();
  });

  it('ru: progress by locale, the date as before', async () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, 'ru');
    await renderLoaded(screenOf());
    const block = await screen.findByRole('region', { name: 'Награды' });
    // Testing Library folds NBSP into a space; check the real separator.
    expect(within(block).getByText(/^241 из 1/).textContent).toBe(
      '241 из 1\u00a0000',
    );
    expect(within(block).getByText('Получена 16 ноября')).toBeTruthy();
  });
});

describe('monthLabelDate', () => {
  const d = (date: string) => ({ date });
  it('no label over an empty first column', () => {
    expect(monthLabelDate([null, null, null], 0)).toBe(null);
  });
  it('the first column takes its first drawn day', () => {
    expect(monthLabelDate([null, d('2026-11-18'), d('2026-11-19')], 0)).toBe(
      '2026-11-18',
    );
  });
  it('a later column only with the 1st of a month', () => {
    expect(monthLabelDate([d('2026-11-30'), d('2026-12-01')], 3)).toBe(
      '2026-12-01',
    );
    expect(monthLabelDate([d('2026-11-23'), d('2026-11-24')], 3)).toBe(null);
  });
});
