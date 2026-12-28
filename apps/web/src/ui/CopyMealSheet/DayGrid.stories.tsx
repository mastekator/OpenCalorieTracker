import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import { addDays } from '@oct/shared';
import {
  largestText,
  pastWindow,
  textRect,
} from '../../../.storybook/largeText';
import { DayGrid } from './DayGrid';

const TODAY = '2026-11-29';

function Demo({ today }: { today: string }) {
  const [date, setDate] = useState(today);
  return (
    <DayGrid today={today} date={date} onDate={setDate} labelledBy="days" />
  );
}

const meta = {
  title: 'UI/DayGrid',
  component: Demo,
  args: { today: TODAY },
  decorators: [
    (Story) => (
      <>
        <p id="days">Which day</p>
        <Story />
      </>
    ),
  ],
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

const phone320 = { viewport: { value: 'phone320' } };

export const Default: Story = {};
export const Dark: Story = { globals: { theme: 'dark' } };
/** «воскресенье» and «понедельник» don't fit: «вс», «пн». */
export const Russian320: Story = {
  args: { today: '2026-12-01' },
  globals: { ...phone320, locale: 'ru' },
};
export const Russian320Dark: Story = {
  ...Russian320,
  globals: { ...phone320, locale: 'ru', theme: 'dark' },
};
export const LargeText320: Story = {
  globals: phone320,
  decorators: [largestText],
};
export const LargeText320Dark: Story = {
  ...LargeText320,
  globals: { ...phone320, theme: 'dark' },
};

/** The word a tile shows, whether it is the full one, and whether the full one would fit. */
const shown = (tile: Element) => {
  const line = tile.querySelector('.copy-meal__weekday');
  if (!line) return { el: tile.querySelector('.copy-meal__day-name')! };
  const box = line.getBoundingClientRect();
  const [short, full] = [...line.children] as [Element, Element];
  const text = textRect(full);
  const fullShown = Math.abs(full.getBoundingClientRect().top - box.top) < 1;
  return {
    el: fullShown ? full : short,
    full: fullShown,
    fits: text.right - text.left <= box.width,
    // Next to the full word the short one has no width left to be seen in.
    both: fullShown && short.getBoundingClientRect().width > 0.5,
  };
};

const check = async (root: HTMLElement, at: string) => {
  const problems: string[] = [];
  for (const tile of root.querySelectorAll('.copy-meal__day')) {
    const box = tile.getBoundingClientRect();
    const word = tile.querySelector('.copy-meal__day-name') && shown(tile);
    for (const el of [word?.el, tile.querySelector('small')!]) {
      if (!el) continue;
      const text = textRect(el);
      if (text.left < box.left || text.right > box.right)
        problems.push(`${at}: «${el.textContent}» sticks out`);
    }
    if (word?.both) problems.push(`${at}: two words in ${tile.textContent}`);
    if (word && word.full !== word.fits)
      problems.push(`${at}: ${tile.textContent}, full word fits: ${word.fits}`);
  }
  await expect(problems).toEqual([]);
};

/** OCT-1465: all seven weekdays at every phone width and text size, narrowed and widened back. */
export const Fits: Story = {
  render: () => (
    <div className="fits">
      {/* Three weekdays each, seven in all. */}
      {[0, 3, 6].map((ago) => (
        <Demo key={ago} today={addDays(TODAY, -ago)} />
      ))}
    </div>
  ),
  globals: phone320,
  play: async ({ canvasElement, globals }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('.copy-meal__day')).toHaveLength(
        18,
      ),
    );
    await document.fonts.ready;
    const host = canvasElement.querySelector<HTMLElement>('.fits')!;
    const root = document.documentElement;
    const locale = globals.locale === 'ru' ? 'ru' : 'en';
    const names = [...host.querySelectorAll('.copy-meal__day[aria-label]')].map(
      (tile) => tile.getAttribute('aria-label')!,
    );
    for (let i = 0; i < 7; i++) {
      const day = new Date(`${addDays(TODAY, -i)}T00:00:00Z`);
      const weekday = day.toLocaleDateString(locale, {
        weekday: 'long',
        timeZone: 'UTC',
      });
      await expect(
        names.some((name) => name.endsWith(`${weekday} ${day.getUTCDate()}`)),
      ).toBe(true);
    }
    const fullWords = () =>
      [...host.querySelectorAll('.copy-meal__day')].filter(
        (tile) => tile.querySelector('.copy-meal__weekday') && shown(tile).full,
      ).length;
    try {
      let before = 0;
      for (const size of [100, 125, 150, 200]) {
        root.style.fontSize = `${size}%`;
        // The sheet's gutters are 20 px a side; 390 again after the narrow ones.
        for (const width of [390, 360, 320, 390]) {
          host.style.width = `${width - 40}px`;
          await check(host, `${width}px ${size}%`);
          const columns = getComputedStyle(
            host.querySelector('.copy-meal__days')!,
          ).gridTemplateColumns.split(' ').length;
          if (size === 100) await expect(columns).toBe(3);
          if (size === 100 && width === 390) {
            if (before) await expect(fullWords()).toBe(before);
            before = fullWords();
          }
          if (size === 100 && width === 320)
            await expect(fullWords()).toBeLessThan(before);
        }
      }
    } finally {
      root.style.fontSize = '';
      host.style.width = '';
    }
    await expect(pastWindow(canvasElement, '.copy-meal__day')).toEqual([]);
  },
};
export const FitsRussian: Story = {
  ...Fits,
  globals: { ...phone320, locale: 'ru' },
};
