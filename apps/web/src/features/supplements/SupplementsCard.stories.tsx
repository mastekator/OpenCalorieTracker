import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, waitFor } from 'storybook/test';
import { useState } from 'react';
import { dayProgress, type Dose, type Supplement } from '@oct/shared';
import {
  brokenWords,
  largestText,
  largeText,
  overlappingTexts,
  pastBox,
  wideTexts,
} from '../../../.storybook/largeText';
import {
  D3,
  dose,
  LONG,
  LONG_WORD,
  MELATONIN,
  MG,
  OMEGA,
  SUPPS,
} from './fixtures';
import { SupplementsCard } from './SupplementsCard';

const DAY = '2026-11-14';
const PARTIAL = [dose(1, D3, DAY, '08:40'), dose(2, OMEGA, DAY, '08:40')];
const ALL = [
  ...PARTIAL,
  dose(3, OMEGA, DAY, '20:30'),
  dose(4, MG, DAY, '22:10'),
  dose(5, MELATONIN, DAY, '23:00'),
];
const OVER = [...ALL, dose(6, OMEGA, DAY, '22:40')];

const args = (doses: Dose[], supplements: Supplement[] = SUPPS) => ({
  supplements,
  doses,
  progress: dayProgress(supplements, doses, DAY),
});

const meta = {
  title: 'Screens/Supplements/SupplementsCard',
  component: SupplementsCard,
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 'var(--content-max-width)' }}>{Story()}</div>
    ),
  ],
  args: {
    ...args(PARTIAL),
    online: true,
    onMark: () => {},
    onOpenDay: () => {},
    onList: () => {},
    onAdd: () => {},
  },
} satisfies Meta<typeof SupplementsCard>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = {
  decorators: [
    (Story: () => React.ReactNode) => (
      <div style={{ maxWidth: 360 }}>{Story()}</div>
    ),
  ],
};

/** 1.1: a usual day — a tap logs a dose (live here), the mark pops. */
export const Partial: Story = {
  render: function Live(a) {
    const [doses, setDoses] = useState(PARTIAL);
    return (
      <SupplementsCard
        {...a}
        {...args(doses)}
        onMark={(s) =>
          setDoses((d) => [...d, dose(d.length + 1, s, DAY, '12:00')])
        }
      />
    );
  },
};
export const PartialDark: Story = { ...Partial, globals: dark };
export const PartialRussian: Story = { ...Partial, globals: { locale: 'ru' } };
/** 1.2: right after a tap on «Magnesium B6». */
export const AfterTap: Story = {
  ...Partial,
  play: async ({ canvas }) => {
    // The row, not its «more» button that shares the name.
    const [row] = await canvas.findAllByRole('button', { name: /^Magn/ });
    fireEvent.click(row!);
  },
};
/** 1.3: all taken, then over the plan — no warnings. */
export const AllTaken: Story = { args: args(ALL) };
export const AllTakenDark: Story = { ...AllTaken, globals: dark };
export const OverPlan: Story = { args: args(OVER) };
export const OverPlanRussian: Story = {
  ...OverPlan,
  globals: { locale: 'ru' },
};
/** Nothing taken yet: empty rings, no reproach. */
export const NoneTaken: Story = { args: args([]) };
/** 1.5: no supplements yet. */
export const Empty: Story = { args: args([], []) };
export const EmptyDark: Story = { ...Empty, globals: dark };
export const EmptyRussian: Story = { ...Empty, globals: { locale: 'ru' } };
/** Until the add flow is wired, the empty card has the text only. */
export const EmptyNoAdd: Story = {
  args: { ...args([], []), onAdd: undefined },
};
/** 1.6: offline — logging works the same, adding is off. */
export const Offline: Story = { args: { online: false } };
export const OfflineEmpty: Story = { args: { ...args([], []), online: false } };
export const OfflineEmptyDark: Story = { ...OfflineEmpty, globals: dark };
/** D.1: the desktop side column. */
export const Desktop: Story = { ...Partial, ...desktop };
export const DesktopDark: Story = { ...Partial, ...desktop, globals: dark };

/** OCT-932: 80-character names end with an ellipsis, the card keeps its width. */
export const LongNames: Story = { args: args(PARTIAL, [...LONG, ...SUPPS]) };
export const LongNamesDark: Story = { ...LongNames, globals: dark };

/** OCT-1082: large text at 320 px, over the plan, long names — the counter never covers the title. */
export const LargeText320: Story = {
  args: args(OVER, [...LONG, ...SUPPS]),
  globals: { viewport: { value: 'phone320' } },
  decorators: [largeText],
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector('.supp-card__title')).toBeTruthy(),
    );
    const title = canvasElement
      .querySelector('.supp-card__title')!
      .getBoundingClientRect();
    for (const el of canvasElement.querySelectorAll(
      '.supp-card__total, .supp-card__list',
    )) {
      const box = el.getBoundingClientRect();
      await expect(
        box.left >= title.right - 0.5 || box.top >= title.bottom - 0.5,
      ).toBe(true);
    }
  },
};
export const LargeText320Dark: Story = {
  ...LargeText320,
  globals: { ...LargeText320.globals, ...dark },
};
export const LargeText320Russian: Story = {
  ...LargeText320,
  globals: { ...LargeText320.globals, locale: 'ru' },
};

const NAMES = [...LONG, { ...LONG[1]!, id: 7, name: LONG_WORD.slice(0, 40) }];
const TAKEN = [...ALL, ...NAMES.map((s, i) => dose(10 + i, s, DAY, '09:15'))];

/** The count is beside the name, or under it with the name whole (OCT-1557). */
const counts =
  (place: 'beside' | 'under'): Story['play'] =>
  async ({ canvasElement }) => {
    const all = (selector: string) =>
      canvasElement.querySelectorAll<HTMLElement>(selector);
    await waitFor(() => expect(all('.supp-card__count').length).toBeTruthy());
    await expect(pastBox(canvasElement, '.supp-card')).toEqual([]);
    for (const count of all('.supp-card__count')) {
      const main = count.previousElementSibling!.getBoundingClientRect();
      const { top, left } = count.getBoundingClientRect();
      if (place === 'under') {
        await expect(top).toBeGreaterThanOrEqual(main.bottom - 0.5);
        await expect(left).toBeCloseTo(main.left, 0);
      } else await expect(left).toBeGreaterThanOrEqual(main.right - 0.5);
    }
    if (place === 'beside') return;
    await expect(
      overlappingTexts(
        canvasElement,
        '.supp-card__name, .supp-card__sub, .supp-card__count',
      ),
    ).toEqual([]);
    await expect(
      wideTexts(canvasElement, '.supp-card__name, .supp-card__sub'),
    ).toEqual([]);
    for (const name of all('.supp-card__name'))
      await expect(brokenWords(name).filter((w) => w.length < 40)).toEqual([]);
  };

/** OCT-1557: 200 % text at 320 px — «Taken», «Taken: 1» go under the names, which are read in full. */
export const LargestText320: Story = {
  args: args(TAKEN, [...SUPPS, ...NAMES]),
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: counts('under'),
};
export const LargestText320Dark: Story = {
  ...LargestText320,
  globals: { ...LargestText320.globals, ...dark },
};
export const LargestText320Russian: Story = {
  ...LargestText320,
  globals: { ...LargestText320.globals, locale: 'ru' },
};
/** The usual text size keeps the count beside the name. */
export const AllTaken320: Story = {
  args: args(TAKEN, [...SUPPS, ...NAMES]),
  globals: { viewport: { value: 'phone320' } },
  play: counts('beside'),
};
