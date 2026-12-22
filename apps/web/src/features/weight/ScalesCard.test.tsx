import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { addDays, lbToKg, type Profile, type Units } from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ScalesCard } from './ScalesCard';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const TODAY = '2026-11-16';
const PROFILE: Profile = {
  sex: 'male',
  birthDate: '1990-03-10',
  heightCm: 180,
  weightKg: 80,
  activity: 'light',
  goal: null,
  targetWeightKg: null,
  deadline: null,
};

type Options = {
  kg?: number;
  fat?: number | null;
  count?: number;
  /** Days since the last weighing. */
  ago?: number;
  units?: Units;
  profile?: Partial<Profile>;
};

/** Renders the card and returns what a screen reader gets for weight, BMI and body fat. */
async function show({
  kg = 80,
  fat = 15,
  count = 1,
  ago = 0,
  units = 'metric',
  profile,
}: Options = {}) {
  const onProfile = vi.fn();
  const { container } = render(
    <I18nProvider>
      <ScalesCard
        today={TODAY}
        units={units}
        weighings={Array.from({ length: count }, (_, i) => ({
          date: addDays(TODAY, i - count + 1 - ago),
          weightKg: kg,
          bodyFatPct: fat,
        }))}
        profile={{ ...PROFILE, ...profile }}
        onProfile={onProfile}
      />
    </I18nProvider>,
  );
  await screen.findByRole('region', { name: 'Weight, BMI and body fat' });
  const lines = [...container.querySelectorAll('.sr-only')].map((p) =>
    p.textContent!.replaceAll('\u00a0', ' '),
  );
  return { container, lines, onProfile };
}

const marker = (c: HTMLElement, i: number) =>
  parseFloat(
    c.querySelectorAll<HTMLElement>('.body-scale__marker')[i]!.style.left,
  );

describe('ScalesCard', () => {
  it('tells the value, the zone and the range of all three in words', async () => {
    const { lines } = await show();
    expect(lines).toEqual([
      'Weight 80.0 kg, normal. Normal: from 59.9 to 81',
      'BMI 24.7, normal. Normal: from 18.5 to 25',
      'Body fat 15.0%, normal. Normal: from 8% to 20%',
    ]);
  });

  it.each([
    { bound: 'lower', kg: 59.94, fat: 8, zone: 'normal', at: 100 / 3 },
    { bound: 'upper', kg: 81, fat: 20, zone: 'high', at: 200 / 3 },
  ])('$bound bound is $zone on every scale', async ({ kg, fat, zone, at }) => {
    const { lines, container } = await show({ kg, fat });
    for (const [i, line] of lines.entries()) {
      expect(line).toContain(`, ${zone}. `);
      expect(marker(container, i)).toBeCloseTo(at);
    }
  });

  it('is low just under the lower bounds', async () => {
    const { lines } = await show({ kg: 59.7, fat: 7.9 });
    for (const line of lines) expect(line).toContain(', low. ');
  });

  it.each([
    [132.1, 'normal'],
    [132, 'low'],
    [178.6, 'high'],
    [178.5, 'normal'],
  ])('judges %s lb by the bounds in pounds: %s', async (lb, zone) => {
    const { lines } = await show({ kg: lbToKg(lb), units: 'us' });
    expect(lines[0]).toBe(
      `Weight ${lb.toFixed(1)} lb, ${zone}. Normal: from 132.1 to 178.6`,
    );
  });

  it('judges the BMI as shown: 24.96 reads 25.0, high', async () => {
    const { lines, container } = await show({ kg: 24.96 * 1.8 ** 2 });
    expect(lines[1]).toMatch(/^BMI 25\.0, high\./);
    expect(marker(container, 1)).toBeCloseTo(200 / 3);
  });

  it('keeps the marker on the track far outside the ranges', async () => {
    const { container } = await show({ kg: 280, fat: 60 });
    expect(marker(container, 0)).toBe(96);
    expect(marker(container, 2)).toBe(96);
  });

  it('is hidden under 18 and shown from the 18th birthday', async () => {
    const card = (birthDate: string) => (
      <I18nProvider>
        <ScalesCard
          today={TODAY}
          units="metric"
          weighings={[{ date: TODAY, weightKg: 60 }]}
          profile={{ ...PROFILE, birthDate }}
          onProfile={vi.fn()}
        />
      </I18nProvider>
    );
    const { rerender } = render(card('2008-11-16'));
    await screen.findByRole('region');
    rerender(card('2008-11-17'));
    expect(screen.queryByRole('region')).toBeNull();
  });

  it.each([
    {
      name: 'date of birth',
      profile: { birthDate: null },
      lines: ['Weight 80.0 kg', 'BMI 24.7', 'Body fat 15.0%'],
      button: 'Add date of birth',
    },
    {
      name: 'height',
      profile: { heightCm: null },
      lines: [
        'Weight 80.0 kg',
        'BMI no data',
        'Body fat 15.0%, normal. Normal: from 8% to 20%',
      ],
      button: 'Add height',
    },
    {
      name: 'sex',
      profile: { sex: null },
      lines: [
        'Weight 80.0 kg, normal. Normal: from 59.9 to 81',
        'BMI 24.7, normal. Normal: from 18.5 to 25',
        'Body fat 15.0%',
      ],
      button: 'Add sex',
    },
    {
      name: 'several fields',
      profile: { birthDate: null, heightCm: null, sex: null },
      lines: ['Weight 80.0 kg', 'BMI no data', 'Body fat 15.0%'],
      button: 'Fill in profile',
    },
  ])('without $name asks once', async ({ profile, lines, button }) => {
    const r = await show({ profile });
    expect(r.lines).toEqual(lines);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual([button]);
    fireEvent.click(buttons[0]!);
    expect(r.onProfile).toHaveBeenCalledOnce();
    screen.getByText('Where the ranges come from');
  });

  it('without body fat hints how to log it and does not ask for sex', async () => {
    const { lines } = await show({ fat: null, profile: { sex: null } });
    expect(lines[2]).toBe('Body fat no data');
    screen.getByText(/^No readings yet/);
    screen.getByText(/BMI can’t tell fat from muscle\.$/);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('points from BMI to a known body fat, even without its ranges', async () => {
    await show({ profile: { sex: null } });
    screen.getByText(/You track body fat, so go by that instead/);
  });

  it('says when body fat is by trend and when the reading is old', async () => {
    await show({ count: 3 });
    screen.getByText('By trend');
    cleanup();
    await show({ count: 1 });
    expect(screen.queryByText(/By trend|Last reading/)).toBeNull();
    cleanup();
    await show({ ago: 30 });
    expect(screen.queryByText(/Last reading/)).toBeNull();
    cleanup();
    await show({ count: 3, ago: 31 });
    screen.getByText(/^By trend · Last reading: Oct.16$/);
  });

  it('explains both ranges for Asian groups to everyone', async () => {
    await show();
    screen.getByText(/from about 23 instead of 25\./);
    screen.getByText(/For Asian adults the same study gives higher numbers/);
    expect(screen.getAllByRole('link')).toHaveLength(2);
  });
});
