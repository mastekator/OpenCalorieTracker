import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { addDays, type DayTotals, type Weighing } from '@oct/shared';
import type { ComponentProps } from 'react';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { BurnCard } from './BurnCard';
import { BURN_TODAY, burnDays, burnWeighings } from './burnFixtures';

afterEach(cleanup);

type Props = ComponentProps<typeof BurnCard>;
const props = (over: Partial<Props> = {}): Props => ({
  today: BURN_TODAY,
  days: burnDays(2000),
  weighings: burnWeighings(21),
  normKcal: 1800,
  units: 'metric',
  online: true,
  onSetNorm: vi.fn(),
  ...over,
});
const ui = (p: Props) => (
  <I18nProvider>
    <BurnCard {...p} />
  </I18nProvider>
);
const show = (over: Partial<Props> = {}) => renderLoaded(ui(props(over)));
const text = () => screen.getByRole('region').textContent ?? '';

describe('BurnCard', () => {
  it('ok: the number, the window, bars and the comparison', async () => {
    await show();
    expect(text()).toContain('2,000kcal a day\u00a0· last\u00a021\u00a0days');
    expect(text()).toContain('200 kcal above your target');
    // The bars are aria-hidden; screen readers get both numbers in one line.
    expect(text()).toContain('Burned 2,000 kcal, target 1,800 kcal');
    expect(text()).toMatch(
      /Nov\s1[\s\u2060]*–[\s\u2060]*21\u00a0· Not medical advice/,
    );
    expect(screen.getByRole('button', { name: /How it works/ })).toBeTruthy();
  });

  it('below the norm, and within 50 kcal reads as matching', async () => {
    await show({ normKcal: 2300 });
    expect(text()).toContain('300 kcal below your target');
    cleanup();
    await show({ normKcal: 1960 });
    expect(text()).toContain('Matches your target');
  });

  it('without a norm: no bars, «Set» opens the norm', async () => {
    const onSetNorm = vi.fn();
    await show({ normKcal: null, onSetNorm });
    expect(text()).toContain('Set a target to compare it with');
    expect(text()).not.toContain('above your target');
    fireEvent.click(screen.getByRole('button', { name: 'Set' }));
    expect(onSetNorm).toHaveBeenCalled();
  });

  it('not enough data: what is missing and when it is ready', async () => {
    await show({ days: burnDays(2000, 12), weighings: burnWeighings(9, 0, 4) });
    expect(text()).toContain('Not enough data yet');
    expect(text()).toContain('5 more days with food entries');
    expect(text()).toContain('12 of 17 days logged');
    expect(text()).toContain('Weigh in 1 more time');
    expect(text()).toContain('3 of 4 weigh-ins in 3 weeks');
    expect(text()).toMatch(/Estimate available on/);
    expect(screen.queryByRole('button', { name: /How it works/ })).toBeNull();
    // Weigh-ins, then food days, then the date (OCT-590 mockup).
    const order = ['Weigh in 1 more time', '5 more days', 'Estimate available'];
    const at = order.map((s) => text().indexOf(s));
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it('not enough data: only the weigh-ins are too close', async () => {
    const weighings: Weighing[] = [
      { date: addDays(BURN_TODAY, -30), weightKg: 83 },
      ...burnWeighings(9),
    ];
    await show({ weighings });
    expect(text()).toContain('Food entries — 21 of 21 days');
    expect(text()).toMatch(/Weigh in once more — on Nov\s24 or later/);
  });

  it('implausible: low hints at unlogged food, high at a typo; no number', async () => {
    await show({ days: burnDays(900) });
    expect(text()).toContain('The data looks unusual');
    expect(text()).toContain('under 1,000 kcal');
    expect(text()).not.toContain('900');
    cleanup();
    await show({ days: burnDays(5100) });
    expect(text()).toContain('over 5,000 kcal');
  });

  it('offline: computed locally, says so instead of the window', async () => {
    await show({ online: false });
    expect(text()).toContain('2,000');
    expect(text()).toContain('Offline\u00a0· calculated today');
    expect(text()).not.toMatch(/Nov\s1[\s\u2060]*–[\s\u2060]*21/);
    expect(text()).toContain('Not medical advice');
  });

  it('backdated weigh-ins change the number', async () => {
    const days: DayTotals[] = burnDays(2000);
    const weighings = burnWeighings(30, 0, 3);
    const r = await show({ days, weighings });
    expect(text()).toContain('2,000kcal a day');
    // One stray weigh-in barely moves the pace; a corrected week does.
    const backdated = weighings.map((w, i) =>
      i < 5 ? { ...w, weightKg: 84.5 } : w,
    );
    r.rerender(ui(props({ days, weighings: backdated })));
    expect(text()).not.toContain('2,000kcal a day');
    expect(text()).toMatch(/≈\s[\d,]+kcal a day/);
  });

  it('«How it works»: the formula on the user’s numbers', async () => {
    await show({
      days: burnDays(2000, 42),
      weighings: burnWeighings(120, -0.6 / 21, 1, 85),
    });
    fireEvent.click(screen.getByRole('button', { name: /How it works/ }));
    const sheet = await screen.findByRole('dialog');
    const s = sheet.textContent ?? '';
    expect(s).toContain('You ate on average2,000 kcal');
    expect(s).toContain('42 of 42 days with food entries');
    expect(s).toMatch(
      /Weight pace−0\.2\skg a weekover 42 days, from every weigh-in/,
    );
    expect(s).toContain('≈ daily deficit220 kcal');
    expect(s).toContain('0.2 kg × 7,700 kcal ÷ 7 days');
    expect(s).toContain('2,000 + 220 — what you burn a day');
    expect(s).toContain('if some food wasn’t logged');
  });

  it('«How it works» in pounds', async () => {
    await show({
      units: 'us',
      days: burnDays(2000, 42),
      weighings: burnWeighings(120, -0.6 / 21, 1, 85),
    });
    fireEvent.click(screen.getByRole('button', { name: /How it works/ }));
    const s = (await screen.findByRole('dialog')).textContent ?? '';
    expect(s).toMatch(/Weight pace−0\.44\slb a week/);
    expect(s).toContain('0.44 lb × 3,500 kcal ÷ 7 days');
    expect(s).not.toContain('kg');
  });

  it.each([
    [21, 'за 21 день', '21 из 21 дня', 'за 21 день, по'],
    [23, 'за 23 дня', '23 из 23 дней', 'за 23 дня, по'],
    [25, 'за 25 дней', '25 из 25 дней', 'за 25 дней, по'],
    [42, 'за 42 дня', '42 из 42 дней', 'за 42 дня, по'],
  ])(
    'Russian, %i days: the length of the window',
    async (n, value, ate, pace) => {
      localStorage.setItem(LOCALE_STORAGE_KEY, 'ru');
      try {
        await show({ days: burnDays(2000, n), weighings: burnWeighings(n) });
        const plain = (s: string | null) => s!.replaceAll('\u00a0', ' ');
        await screen.findByRole('region', { name: 'Фактический расход' });
        expect(plain(text())).toContain(`ккал в день · ${value}`);
        fireEvent.click(screen.getByRole('button', { name: /Как считается/ }));
        const s = plain((await screen.findByRole('dialog')).textContent);
        expect(s).toContain(ate);
        expect(s).toContain(pace);
        expect(s).toContain('7 700 ккал ÷ 7 дней');
      } finally {
        localStorage.removeItem(LOCALE_STORAGE_KEY);
      }
    },
  );
});
