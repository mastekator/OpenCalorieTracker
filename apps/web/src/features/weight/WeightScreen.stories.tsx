import type { ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { addDays, daysBetween } from '@oct/shared';
import { EMPTY_PROFILE } from '../../data/DataContext';
import { useT } from '../../i18n';
import { NavBar } from '../../ui/NavBar/NavBar';
import { BURN_TODAY, burnDays, burnWeighings } from './burnFixtures';
import type { CardWeighing } from './WeightCard';
import { WeightView } from './WeightScreen';

const TODAY = '2026-11-16';

/** ~70 % of days over `days` days, drifting from 86 kg down to 80.2 today (as in the prototype). */
function history(days: number, every = 0.7): CardWeighing[] {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out: CardWeighing[] = [];
  for (let i = -days; i < 0; i++) {
    if (rnd() > every) continue;
    const k = (i + days) / days;
    out.push({
      date: addDays(TODAY, i),
      weightKg:
        Math.round(
          (86 - 5.3 * k + 0.5 * Math.sin(k * 7) + (rnd() - 0.5) * 1.1) * 10,
        ) / 10,
      status: 'synced',
    });
  }
  return [...out, { date: TODAY, weightKg: 80.2, status: 'synced' }];
}
const DIARY = history(400);
const TEN_YEARS = history(3650, 1);

const PROFILE = {
  ...EMPTY_PROFILE,
  profile: {
    sex: 'male',
    birthDate: '1990-03-10',
    heightCm: 180,
    weightKg: 80.2,
    activity: 'light',
    goal: 'lose',
    targetWeightKg: 73,
    deadline: null,
  },
  rev: 1,
} satisfies NonNullable<Parameters<typeof WeightView>[0]['profile']>;

function InScreen({ children }: { children: ReactNode }) {
  const { t } = useT();
  return (
    <div className="screen screen--wide">
      <NavBar
        title={t('weight_card.title')}
        back={{ href: '/', label: t('nav.today') }}
      />
      <main className="screen__body">{children}</main>
    </div>
  );
}

const meta = {
  title: 'Screens/Weight/WeightScreen',
  component: WeightView,
  decorators: [(Story) => <InScreen>{Story()}</InScreen>],
  parameters: { layout: 'fullscreen' },
  args: {
    today: TODAY,
    units: 'metric',
    weighings: DIARY,
    profile: PROFILE,
    online: true,
    onAdd: fn(),
    onEdit: fn(),
    onSetGoal: fn(),
    onImport: fn(),
    maintenance: { kcal: 2340, maintain: fn(async () => {}) },
    keptGoal: { keptAtKg: null, keep: fn() },
  },
} satisfies Meta<typeof WeightView>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** 3.1: 3 months, pale dots, the trend, the goal dashed; the list below. */
export const Normal: Story = {};
export const NormalDark: Story = { globals: dark };
export const Russian: Story = { globals: { locale: 'ru' } };
/** OCT-1093 I: offline the import row is greyed out (the file is read on the server). */
export const ImportOffline: Story = { args: { online: false } };
export const ImportOfflineDark: Story = { ...ImportOffline, globals: dark };
/** 3.2: a weighing picked (← from the keyboard; a tap or a drag on a phone): line, ring, tip. */
export const Picked: Story = {
  play: async ({ canvas, userEvent }) => {
    (await canvas.findByRole('img', { name: /Weight chart/ })).focus();
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}{ArrowLeft}');
  },
};
export const PickedDark: Story = { ...Picked, globals: dark };
export const Pounds: Story = { args: { units: 'us' } };
/** 3.7 */
export const OneWeighing: Story = { args: { weighings: DIARY.slice(-1) } };
export const OneWeighingDark: Story = { ...OneWeighing, globals: dark };
/** Four days of history in «3 months»: the axis starts at it, the trend says since when. */
export const ShortHistory: Story = { args: { weighings: DIARY.slice(-4) } };
export const ShortHistoryDark: Story = { ...ShortHistory, globals: dark };
export const ShortHistoryRussian: Story = {
  ...ShortHistory,
  globals: { locale: 'ru' },
};
/** No weigh-ins in the picked period (3 months): a quiet line in the chart's place. */
export const EmptyPeriod: Story = {
  args: { weighings: DIARY.filter((w) => w.date < addDays(TODAY, -100)) },
};
export const EmptyPeriodDark: Story = { ...EmptyPeriod, globals: dark };
export const EmptyPeriodRussian: Story = {
  ...EmptyPeriod,
  globals: { locale: 'ru' },
};
/** 3.6: no chart, an invitation. */
export const Empty: Story = { args: { weighings: [] } };
export const EmptyDark: Story = { ...Empty, globals: dark };
export const EmptyRussian: Story = { ...Empty, globals: { locale: 'ru' } };
/** OCT-1106: offline the import row on the empty screen is greyed out too. */
export const EmptyOffline: Story = { args: { weighings: [], online: false } };
export const EmptyOfflineDark: Story = { ...EmptyOffline, globals: dark };
export const Loading: Story = { args: { weighings: undefined } };
export const LoadingDark: Story = { ...Loading, globals: dark };
/** Offline: unsent weighings wait in the list, they can still be edited and deleted. */
export const Waiting: Story = {
  args: {
    weighings: DIARY.map((w, i) =>
      i >= DIARY.length - 2 ? { ...w, status: 'pending' } : w,
    ),
  },
};
export const WaitingDark: Story = { ...Waiting, globals: dark };
export const NoGoal: Story = {
  args: {
    profile: {
      ...PROFILE,
      profile: { ...PROFILE.profile, goal: 'maintain', targetWeightKg: null },
    },
  },
};
/** AC-9.19: 10 years of daily weighings open and scroll without lag; «All» draws only the trend. */
export const TenYears: Story = { args: { weighings: TEN_YEARS } };
export const TenYearsDark: Story = { ...TenYears, globals: dark };
/** D.1: chart on the left, the list on the right; hover lights up the row and the dot. */
export const Desktop: Story = { globals: desktop };
export const DesktopDark: Story = { globals: { ...desktop, ...dark } };
/** «Actual expenditure» under «Add weigh-in»: on a desktop it keeps its own height. */
export const WithBurn: Story = {
  args: {
    today: BURN_TODAY,
    weighings: burnWeighings(120, -0.6 / 21, 1, 85).map((w) => ({
      ...w,
      status: 'synced' as const,
    })),
    days: burnDays(2000),
    normKcal: 2000,
  },
};
export const WithBurnDark: Story = { ...WithBurn, globals: dark };
export const WithBurnDesktop: Story = { ...WithBurn, globals: desktop };
export const WithBurnDesktopDark: Story = {
  ...WithBurn,
  globals: { ...desktop, ...dark },
};

/** Body fat on the last `days` days of DIARY, `every`-th weighing, drifting from 26.8% to 25.4%. */
function withFat(days: number, every = 1, drop = 1.4): CardWeighing[] {
  const from = addDays(TODAY, -days);
  let n = 0;
  return DIARY.map((w) => {
    if (w.date < from || n++ % every) return w;
    const k = 1 - daysBetween(w.date, TODAY) / days;
    return {
      ...w,
      bodyFatPct:
        Math.round((25.4 + drop * (1 - k) + Math.sin(n) * 0.3) * 10) / 10,
    };
  });
}
const FAT = withFat(80);
/** Opens the «Body fat» tab. */
const fatTab: Story['play'] = async ({ canvas, userEvent }) => {
  await userEvent.click(
    await canvas.findByRole('radio', { name: /^(Body fat|Жир)$/ }),
  );
};

/** F: body fat in the diary: the «Weight | Body fat» switch over the number, weight tab. */
export const FatWeightTab: Story = { args: { weighings: FAT } };
export const FatWeightTabDark: Story = { ...FatWeightTab, globals: dark };
/** G: the body fat tab: chart with hollow dots, change by trend, the scale note. */
export const Fat: Story = { args: { weighings: FAT }, play: fatTab };
export const FatDark: Story = { ...Fat, globals: dark };
export const FatRussian: Story = { ...Fat, globals: { locale: 'ru' } };
export const FatRussianDark: Story = {
  ...Fat,
  globals: { locale: 'ru', ...dark },
};
export const FatDesktop: Story = { ...Fat, globals: desktop };
export const FatDesktopDark: Story = {
  ...Fat,
  globals: { ...desktop, ...dark },
};
/** H: two values with body fat: points only, no change rows. */
export const FatFew: Story = {
  args: { weighings: withFat(6, 3) },
  play: fatTab,
};
export const FatFewDark: Story = { ...FatFew, globals: dark };
export const FatFewRussian: Story = { ...FatFew, globals: { locale: 'ru' } };
/** Body fat once a week: the trend holds between the fat weighings. */
export const FatWeekly: Story = {
  args: { weighings: withFat(80, 7) },
  play: fatTab,
};
export const FatWeeklyDark: Story = { ...FatWeekly, globals: dark };
/** Y2: 320 px, pounds, big changes: values never wrap, a mass name may take a second line. */
export const FatNarrowPounds: Story = {
  args: { weighings: withFat(80, 1, 4.8), units: 'us' },
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
  play: fatTab,
};
export const FatNarrowPoundsEnglish: Story = {
  ...FatNarrowPounds,
  globals: { viewport: { value: 'phone320' } },
};

/** OCT-1141: the last weighings from Health, one edited (no mark), one entered by hand. */
const HEALTH: CardWeighing[] = DIARY.map((w, i, all) => {
  const back = all.length - 1 - i;
  if (back > 6 || back === 2) return w;
  if (back === 4) return { ...w, healthId: 'hk:edited', healthEdited: true };
  return {
    ...w,
    bodyFatPct: 25.4 + back / 10,
    healthId: back === 5 ? `hc:${w.date}` : `hk:${w.date}`,
  };
});
/** The page fits the window, no sideways scroll (320 px, OCT-1141 AC-2). */
const noSideScroll: Story['play'] = async ({ canvas }) => {
  await canvas.findAllByText(/^(Apple Health|Здоровье)$/);
  const page = document.documentElement;
  if (page.scrollWidth > page.clientWidth)
    throw new Error(`scrolls sideways: ${page.scrollWidth}px`);
};
export const FromHealth: Story = { args: { weighings: HEALTH } };
export const FromHealthDark: Story = { ...FromHealth, globals: dark };
export const FromHealth320: Story = {
  ...FromHealth,
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
  play: noSideScroll,
};
export const FromHealth320Dark: Story = {
  ...FromHealth320,
  globals: { ...FromHealth320.globals, ...dark },
};
export const FromHealthDesktop: Story = { ...FromHealth, globals: desktop };
export const FromHealthDesktopDark: Story = {
  ...FromHealth,
  globals: { ...desktop, ...dark },
};
export const FromHealthDesktopRussian: Story = {
  ...FromHealth,
  globals: { ...desktop, locale: 'ru' },
};
/** OCT-1173: at 1024 px a row of last year and the Source column stay inside the card (e2e/stories.spec.ts). */
const desktop1024 = { viewport: { value: 'desktop1024' } };
export const FromHealthDesktop1024: Story = {
  ...FromHealth,
  globals: desktop1024,
};
export const FromHealthDesktop1024Russian: Story = {
  ...FromHealth,
  globals: { ...desktop1024, locale: 'ru' },
};
