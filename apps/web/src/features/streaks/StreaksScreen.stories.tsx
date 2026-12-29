import { Info } from 'lucide-react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  checkWords,
  largerText,
  largestText,
  pastWindow,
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
  SHORT_YEAR,
  TODAY,
  YEAR,
  streaksOf,
} from './fixtures';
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
