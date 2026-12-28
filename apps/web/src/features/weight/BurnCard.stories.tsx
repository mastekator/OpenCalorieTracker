import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, within } from 'storybook/test';
import {
  brokenNumbers,
  largestText,
  pastBox,
  pastWindow,
} from '../../../.storybook/largeText';
import { addDays } from '@oct/shared';
import { BurnCard } from './BurnCard';
import { NormWait } from './NormWait';
import { OfferCard } from './OfferCard';
import { BURN_TODAY, burnDays, burnWeighings } from './burnFixtures';

const meta = {
  title: 'Screens/Weight/BurnCard',
  component: BurnCard,
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 'var(--content-max-width)' }}>{Story()}</div>
    ),
  ],
  args: {
    today: BURN_TODAY,
    // 2,000 kcal a day and −0.2 kg a week over 42 days → ≈ 2,220.
    days: burnDays(2000, 42),
    weighings: burnWeighings(120, -0.6 / 21, 1, 85),
    normKcal: 1800,
    units: 'metric',
    online: true,
    onSetNorm: () => {},
  },
} satisfies Meta<typeof BurnCard>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

/** The number, the bars against the norm, the comparison. */
export const Normal: Story = {};
export const NormalDark: Story = { globals: dark };
export const Russian: Story = { globals: { locale: 'ru' } };
/** With the norm offer inside (ADR-0045 §3). */
export const WithOffer: Story = {
  args: {
    offer: (
      <OfferCard
        suggestion={{
          kcal: 2050,
          proteinPct: 24,
          fatPct: 30,
          carbsPct: 46,
          floorHit: false,
          capped: true,
        }}
        currentKcal={1800}
        burnKcal={2220}
        burnDays={42}
        online
        onApply={() => {}}
        onLater={() => {}}
      />
    ),
  },
};
export const WithOfferDark: Story = { ...WithOffer, globals: dark };
export const WithOfferRussian: Story = {
  ...WithOffer,
  globals: { locale: 'ru' },
};
/** The target stays for now (ADR-0087 §4): the reason, no new number, no buttons. */
export const Waiting: Story = {
  args: {
    normKcal: 1850,
    offer: (
      <NormWait
        wait={{ kind: 'wait', reason: 'not_tried', avgKcal: 2000 }}
        currentKcal={1850}
      />
    ),
    checkinHref: '/weight/checkin',
  },
};
export const WaitingDark: Story = { ...Waiting, globals: dark };
export const WaitingRussian: Story = {
  ...Waiting,
  globals: { locale: 'ru' },
};
export const WaitingRussianDark: Story = {
  ...Waiting,
  globals: { ...dark, locale: 'ru' },
};
export const WaitingSpike: Story = {
  args: {
    ...Waiting.args,
    offer: (
      <NormWait
        wait={{ kind: 'wait', reason: 'spike_up', avgKcal: 2000 }}
        currentKcal={1850}
      />
    ),
  },
};
/** The longest reason at 320 px and the largest text: nothing is cut. */
export const Waiting320LargestTextRussian: Story = {
  ...Waiting,
  decorators: [largestText],
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText(/За 3 недели|over 3 weeks/);
    await expect(pastBox(canvasElement, '.offer')).toEqual([]);
    const right = (selector: string) =>
      canvasElement.querySelector(selector)!.getBoundingClientRect().right;
    await expect(right('.offer')).toBeLessThanOrEqual(right('.burn'));
    await expect(right('.burn__v b')).toBeLessThanOrEqual(right('.burn'));
  },
};
export const Matches: Story = { args: { normKcal: 2200 } };
export const MatchesDark: Story = { ...Matches, globals: dark };
/** E-6: no norm yet: «Set a target». */
export const NoNorm: Story = { args: { normKcal: null } };
export const NoNormDark: Story = { ...NoNorm, globals: dark };
/** The card at 320 px and the largest text: nothing past its edge, numbers whole (OCT-1375). */
const fits320: Story = {
  decorators: [largestText],
  globals: { locale: 'en', viewport: { value: 'phone320' } },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('button', {
      name: /How it works|Как считается/,
    });
    await expect(
      // The line for screen readers is clipped to 1 px, its text is not.
      pastBox(canvasElement, '.burn').filter((s) => !s.startsWith('burn__sr')),
    ).toEqual([]);
    await expect(pastWindow(canvasElement, '.burn')).toEqual([]);
    await expect(
      brokenNumbers(canvasElement.querySelector('.burn__v')!),
    ).toEqual([]);
  },
};
export const Normal320LargestText: Story = { ...fits320 };
export const NoNorm320LargestText: Story = { ...NoNorm, ...fits320 };
export const NoNorm320LargestTextRussian: Story = {
  ...NoNorm,
  ...fits320,
  globals: { ...fits320.globals, locale: 'ru' },
};
/** E-8: a newcomer: what is missing and when it is ready. */
export const NotEnough: Story = {
  args: { days: burnDays(2000, 12), weighings: burnWeighings(9, 0, 4) },
};
export const NotEnoughDark: Story = { ...NotEnough, globals: dark };
/** Only the weigh-ins are too close together. */
export const WeighInsTooClose: Story = {
  args: {
    days: burnDays(2000),
    weighings: [
      { date: addDays(BURN_TODAY, -30), weightKg: 83 },
      ...burnWeighings(9),
    ],
  },
};
export const WeighInsTooCloseDark: Story = {
  ...WeighInsTooClose,
  globals: dark,
};
/** E-9: under 1,000 kcal: little logged food while the weight goes up. */
export const UnusualLow: Story = {
  args: {
    days: burnDays(900, 42),
    weighings: burnWeighings(120, 1 / 21, 1, 80),
  },
};
export const UnusualLowDark: Story = { ...UnusualLow, globals: dark };
/** Over 5,000 kcal. */
export const UnusualHigh: Story = { args: { days: burnDays(5100, 42) } };
export const UnusualHighDark: Story = { ...UnusualHigh, globals: dark };
/** E-10: offline, computed from the local copy. */
export const Offline: Story = { args: { online: false } };
export const OfflineDark: Story = { ...Offline, globals: dark };

const openHow = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  fireEvent.click(
    await within(canvasElement).findByRole('button', {
      name: /How it works|Как считается/,
    }),
  );
};
/** «How it works»: the formula on the user’s numbers. */
export const HowItWorks: Story = { play: openHow };
export const HowItWorksDark: Story = { play: openHow, globals: dark };
export const HowItWorksRussian: Story = {
  play: openHow,
  globals: { locale: 'ru' },
};
/** 23 days while the weight goes up: the window is not whole weeks. */
export const HowItWorks23Days: Story = {
  args: {
    days: burnDays(2459, 23),
    weighings: burnWeighings(23, 0.09 / 7, 1, 70),
  },
  play: openHow,
};
export const HowItWorks23DaysRussian: Story = {
  ...HowItWorks23Days,
  globals: { locale: 'ru' },
};
export const HowItWorksPounds: Story = { args: { units: 'us' }, play: openHow };
export const HowItWorksPoundsRussian: Story = {
  args: { units: 'us' },
  play: openHow,
  globals: { locale: 'ru' },
};
/** With the link to the weekly check-in (OCT-895) and «Keep as is» in the offer. */
export const WithCheckinLink: Story = {
  args: { ...WithOffer.args, checkinHref: '/weight/checkin' },
};
export const WithCheckinLinkDark: Story = {
  ...WithCheckinLink,
  globals: dark,
};
export const WithCheckinLinkRussian: Story = {
  ...WithCheckinLink,
  globals: { locale: 'ru' },
};
