import { Info } from 'lucide-react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  checkWords,
  largerText,
  largestText,
  overlappingTexts,
  pastWindow,
  textRect,
} from '../../../.storybook/largeText';
import { waitFor, expect, fn } from 'storybook/test';
import { useT } from '../../i18n';
import { NavBar } from '../../ui/NavBar/NavBar';
import { awardItems } from './awards';
import {
  ALL_DONE,
  AWARDS_SOME,
  FROZEN,
  FROZEN_DAYS,
  NEWBIE,
  PAST_MONTHS,
  RESTART,
  RUNNING,
  NEWBIE_CHALLENGES,
  SHORT_YEAR,
  TODAY,
  YEAR,
  streaksOf,
} from './fixtures';
import { StreakCard } from './StreakCard';
import { StreaksScreen } from './StreaksScreen';

const meta = {
  title: 'Week/Streaks/StreaksScreen',
  component: StreaksScreen,
  decorators: [
    // The app screen around it: «‹ Week», title, ⓘ while on (as in app/routes.tsx).
    function InScreen(Story, { args }) {
      const { t } = useT();
      return (
        <div className="screen screen--wide">
          <NavBar
            title={t('streaks.title')}
            back={{ href: '#', label: t('nav.week') }}
            action={
              args.streaks?.on === false
                ? undefined
                : { icon: Info, label: t('streaks.rules.title'), href: '#' }
            }
          />
          <main className="screen__body">{Story()}</main>
        </div>
      );
    },
  ],
  parameters: { layout: 'fullscreen' },
  args: {
    streaks: streaksOf(RUNNING, true, { days: YEAR, months: PAST_MONTHS }),
    today: TODAY,
    rulesOpen: false,
    onCloseRules: fn(),
    onEnable: fn(),
    onCloseFreezeNotice: fn(),
    awards: awardItems(streaksOf(RUNNING, true, AWARDS_SOME)),
    onOpenAward: fn(),
    onAllAwards: fn(),
  },
} satisfies Meta<typeof StreaksScreen>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** 2.1 */
// 390 px: the year map scrolls inside its card; the page itself must not overflow.
export const Running: Story = {
  play: async ({ canvas }) => {
    await canvas.findAllByRole('group');
    const root = document.documentElement;
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  },
};
export const RunningDark: Story = { globals: dark };
export const RunningRussian: Story = { globals: { locale: 'ru' } };
/** 2.2 */
export const Rules: Story = { args: { rulesOpen: true } };
export const RulesDark: Story = { ...Rules, globals: dark };
export const RulesRussian: Story = { ...Rules, globals: { locale: 'ru' } };
/** 3.1 */
export const Newbie: Story = {
  args: { streaks: streaksOf(NEWBIE), awards: awardItems(streaksOf(NEWBIE)) },
};
export const NewbieDark: Story = { ...Newbie, globals: dark };
/** 3.2 */
export const NewStreak: Story = { args: { streaks: streaksOf(RESTART) } };
export const NewStreakDark: Story = { ...NewStreak, globals: dark };
/** 3.3: «Week frozen» until × */
export const Frozen: Story = {
  args: { streaks: streaksOf(FROZEN, true, { days: FROZEN_DAYS }) },
};
export const FrozenDark: Story = { ...Frozen, globals: dark };
export const FrozenRussian: Story = { ...Frozen, globals: { locale: 'ru' } };
/** 3.4: offline before the full pull; the OfflineBar comes from AppShell. */
export const Offline: Story = {
  args: {
    streaks: streaksOf(RUNNING, true, {
      days: SHORT_YEAR,
      months: PAST_MONTHS,
      fullSyncAt: null,
      pulledAt: new Date(2026, 10, 12, 18).getTime(),
    }),
  },
};
export const OfflineDark: Story = { ...Offline, globals: dark };
/** Every challenge of the month done. */
export const AllDone: Story = {
  args: { streaks: streaksOf(RUNNING, true, { challenges: ALL_DONE }) },
};
export const AllDoneDark: Story = { ...AllDone, globals: dark };
/** 3.5: skeletons after 300 ms. */
export const Loading: Story = {
  args: { streaks: undefined, awards: undefined },
};
export const LoadingDark: Story = { ...Loading, globals: dark };
/** 3.6 */
export const Off: Story = { args: { streaks: streaksOf(RUNNING, false) } };
export const OffDark: Story = { ...Off, globals: dark };
export const OffRussian: Story = { ...Off, globals: { locale: 'ru' } };
/** D.1: the year map on top, two columns below; past months on the right. */
export const Desktop: Story = { globals: desktop };
export const DesktopDark: Story = { globals: { ...desktop, ...dark } };
export const DesktopRules: Story = { ...Rules, globals: desktop };
export const DesktopOff: Story = { ...Off, globals: desktop };
export const DesktopFrozen: Story = { ...Frozen, globals: desktop };
export const DesktopFrozenDark: Story = {
  ...Frozen,
  globals: { ...desktop, ...dark },
};
export const DesktopOffline: Story = { ...Offline, globals: desktop };
export const DesktopNewbie: Story = { ...Newbie, globals: desktop };
export const DesktopNewbieDark: Story = {
  ...Newbie,
  globals: { ...desktop, ...dark },
};
export const NewbieRussian: Story = { ...Newbie, globals: { locale: 'ru' } };

/** OCT-562: without awards, past months move up into the second row on desktop. */
export const NoAwards: Story = { args: { awards: undefined } };
export const NoAwardsDark: Story = { ...NoAwards, globals: dark };
export const DesktopNoAwards: Story = { ...NoAwards, globals: desktop };
export const DesktopNoAwardsDark: Story = {
  ...NoAwards,
  globals: { ...desktop, ...dark },
};
export const DesktopLoading: Story = { ...Loading, globals: desktop };
export const DesktopLoadingDark: Story = {
  ...Loading,
  globals: { ...desktop, ...dark },
};
export const DesktopRussian: Story = {
  globals: { ...desktop, locale: 'ru' },
};

/** OCT-562: «Next» with a four-digit target, numbers by locale. */
export const BigNumbers: Story = {
  args: {
    awards: awardItems(streaksOf(RUNNING, true, AWARDS_SOME)).filter(
      (a) => a.got || a.key === 'days_1000',
    ),
  },
};
export const BigNumbersRussian: Story = {
  ...BigNumbers,
  globals: { locale: 'ru' },
};
export const DesktopBigNumbersDark: Story = {
  ...BigNumbers,
  globals: { ...desktop, ...dark },
};

/** The challenge and day counts at 320 px with text at 175 %: it wraps under the title, no overflow (OCT-1181). */
export const Running320LargeText: Story = {
  globals: { viewport: { value: 'phone320' } },
  decorators: [largerText],
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector('.challenges__head')).not.toBeNull(),
    );
    await expect(pastWindow(canvasElement, '.challenges__head *')).toEqual([]);
  },
};
export const Running320LargeTextRussian: Story = {
  ...Running320LargeText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};
/** OCT-1503: the week's days take two rows when seven do not fit in one. */
export const Days320LargeText: Story = {
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: ({ canvasElement }) =>
    checkWords(
      canvasElement,
      '.streak__day span',
      '.streak__day, .streak__days',
      async (size) => {
        const tops = [...canvasElement.querySelectorAll('.streak__day')].map(
          (day) => Math.round(day.getBoundingClientRect().top),
        );
        await expect(new Set(tops).size).toBeLessThanOrEqual(
          size === '100%' ? 1 : 2,
        );
      },
    ),
};
/** OCT-1506: the count goes under the month's name when it does not fit beside. */
export const Months320LargeText: Story = {
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: async ({ canvasElement, canvas, userEvent }) => {
    // All four, the one with nothing done too.
    await userEvent.click(
      await canvas.findByRole('button', { name: /All months|Все месяцы/ }),
    );
    await checkWords(
      canvasElement,
      '.past__name',
      '.past__row',
      async (size) => {
        const rows = [...canvasElement.querySelectorAll('.past__row')];
        await expect(rows).toHaveLength(4);
        await expect(
          overlappingTexts(canvasElement, '.past__row > span'),
        ).toEqual([]);
        // At 320 px «Сентябрь» and the count do not fit in a line even at 100 %.
        if (size === '100%' && innerWidth >= 390)
          for (const row of rows)
            await expect(textRect(row.children[1]!).top).toBeLessThan(
              textRect(row.children[0]!).bottom,
            );
      },
    );
  },
};

/** The trail with its first week on the given day of September. */
const trailFrom = (day: number) => ({
  ...RUNNING,
  trail: RUNNING.trail.map((week, i) => ({
    ...week,
    from: new Date(Date.UTC(2026, 8, day + 7 * i)).toISOString().slice(0, 10),
  })),
});
/** OCT-1506: a label under the weeks goes a line lower when the one before it reaches it:
    as in the design, two months in a row at the start, a month that starts right before this week. */
export const Trail320LargeText: Story = {
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  render: ({ streaks, today }) => (
    <>
      {[14, 28, 7].map((day) => (
        <StreakCard
          key={day}
          streak={trailFrom(day)}
          days={streaks!.days}
          today={today}
        />
      ))}
    </>
  ),
  play: ({ canvasElement }) =>
    checkWords(
      canvasElement,
      '.streak__trail-x span:not(:empty)',
      '.streak',
      async (size) => {
        await expect(
          overlappingTexts(canvasElement, '.streak__trail-x span'),
        ).toEqual([]);
        if (size !== '100%') return;
        const tops = [
          ...canvasElement
            .querySelector('.streak__trail-x')!
            .querySelectorAll('span:not(:empty)'),
        ].map((label) => textRect(label).top);
        await expect(new Set(tops).size).toBe(1);
      },
    ),
};

/** OCT-1506: the count, «Done» and the chevron go under a challenge's name when they do not fit beside. */
export const Challenges320LargeText: Story = {
  args: {
    streaks: streaksOf(RUNNING, true, {
      challenges: [...ALL_DONE, ...NEWBIE_CHALLENGES],
    }),
  },
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: ({ canvasElement }) =>
    checkWords(
      canvasElement,
      '.challenge__name',
      '.challenge',
      async (size) => {
        for (const row of canvasElement.querySelectorAll('.challenge')) {
          const box = (selector: string) =>
            row.querySelector(selector)!.getBoundingClientRect();
          const icon = box('.challenge__icon');
          for (const part of row.querySelector('.challenge__main')!.children)
            await expect(
              part.getBoundingClientRect().left,
            ).toBeGreaterThanOrEqual(icon.right);
          if (size === '100%')
            await expect(box('.challenge__value').top).toBeLessThan(
              box('.challenge__name').bottom,
            );
        }
        await expect(
          overlappingTexts(canvasElement, '.challenge__main > span'),
        ).toEqual([]);
      },
    ),
};
