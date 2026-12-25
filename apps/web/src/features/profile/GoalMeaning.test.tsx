import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import {
  addDays,
  bodyBasis,
  goalCheck,
  weightToKg,
  type Profile,
  type Units,
} from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { GoalCheckCard, GoalMeaning } from './GoalMeaning';

const today = '2026-03-01';
const base: Profile = {
  sex: 'male',
  birthDate: '1990-01-01',
  heightCm: 180,
  weightKg: 82,
  activity: 'moderate',
  goal: 'lose',
  targetWeightKg: 73,
  deadline: null,
  targetFatPct: 15,
};
type Now = { fat?: number | null; count?: number; ago?: number };

/** The block's text and its buttons; `fat` is the current body fat. */
async function show(
  p: Partial<Profile> = {},
  { fat = 21.2, count = 3, ago = 0 }: Now = {},
  units: Units = 'metric',
) {
  const profile = { ...base, ...p };
  const points = Array.from({ length: count }, (_, i) => ({
    date: addDays(today, (i - count + 1) * 7 - ago),
    weightKg: profile.weightKg!,
    bodyFatPct: fat,
  }));
  render(
    <GoalMeaning
      profile={profile}
      basis={bodyBasis(points, today)}
      units={units}
      today={today}
      onUse={vi.fn()}
    />,
    { wrapper: I18nProvider },
  );
  await screen.findByText(/^(Lean mass is|No body fat)/);
  return {
    text: document.body.textContent!.replaceAll('\u00a0', ' '),
    buttons: screen
      .queryAllByRole('button')
      .map((b) => b.textContent!.replaceAll('\u00a0', ' ')),
  };
}

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

describe('GoalMeaning (ADR-0070 §3)', () => {
  it('a consistent goal: the breakdown and no hint', async () => {
    const { text, buttons } = await show({ targetWeightKg: 76 });
    expect(text).toContain('Losing 6 kg');
    expect(text).toContain('Fat−6 kg');
    expect(text).toContain('Lean massno change');
    expect(text).toContain('Based on your trend: 82 kg, body fat 21.2%.');
    expect(text).toContain('Home scales estimate body fat roughly');
    expect(buttons).toEqual([]);
  });

  it('lean mass would go: both ways out', async () => {
    const { text, buttons } = await show();
    expect(text).toContain('Losing 9 kg');
    expect(text).toContain('Lean mass−2.6 kg');
    expect(text).toContain(
      '15% means about 76 kg, and 73 kg means about 11.5%.',
    );
    expect(buttons).toEqual(['Use 76 kg', 'Use 11.5%']);
  });

  it('lean mass would have to grow: its own text, the body fat first', async () => {
    const { text, buttons } = await show({ weightKg: 78 }, { fat: 22.3 });
    expect(text).toContain('Lean mass would have to grow');
    expect(text).toContain('Lean mass+1.4 kg');
    expect(buttons).toEqual(['Use 17%', 'Use 71 kg']);
  });

  it('no body fat button below the safe minimum', async () => {
    const { text, buttons } = await show({ targetWeightKg: 69 });
    expect(buttons).toEqual(['Use 76 kg']);
    expect(text).toContain('change the weight: 15% means about 76 kg.');
  });

  it('no body fat button when it is not below the current one', async () => {
    // The profile is heavier than the last reading's trend.
    const { buttons } = await show({ targetWeightKg: 81.9 }, { fat: 21 });
    expect(buttons).toEqual(['Use 76 kg']);
  });

  it('no weight button when the weight is not below the profile’s', async () => {
    const { text, buttons } = await show({
      targetWeightKg: 60,
      targetFatPct: 21,
    });
    expect(buttons).toEqual([]);
    expect(text).toContain('To keep it, set a higher target weight.');
  });

  it('one goal: the other one is calculated', async () => {
    expect((await show({ targetWeightKg: null })).text).toContain(
      '15% means about 76 kg',
    );
    cleanup();
    const { text } = await show({ targetFatPct: null });
    expect(text).toContain('73 kg means about 11.5% body fat');
    expect(text).not.toContain('Home scales');
  });

  it('one reading is rough, an old one has its date', async () => {
    const one = await show({}, { count: 1 });
    expect(one.text).toContain('Based on one reading (21.2%), so it’s rough');
    expect(one.text).not.toContain('Body fat reading from');
    cleanup();
    expect((await show({}, { ago: 30 })).text).not.toContain(
      'Body fat reading from',
    );
    cleanup();
    expect((await show({}, { ago: 31 })).text).toContain(
      'Body fat reading from Jan 29.',
    );
  });

  it('no readings: where to get them, the minimum still warns', async () => {
    const { text } = await show(
      { sex: 'female', targetFatPct: 15 },
      { fat: null },
    );
    expect(text).toContain('No body fat readings yet');
    expect(text).toContain('For women the lower limit is about 16%');
  });

  it.each([
    ['en', 'Mar\u00a01, 2027'],
    ['ru', '1\u00a0мар. 2027\u00a0г.'],
  ])('the line may break before the year only: %s', async (locale, date) => {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    render(
      <GoalCheckCard
        goal={{ ...base, goal: 'gain', targetWeightKg: 90 }}
        basis={null}
        check={goalCheck({ ...base, goal: 'gain' }, null, null, 'metric')}
        units="metric"
        today={today}
        chat={{ date: '2027-03-01' }}
      />,
      { wrapper: I18nProvider },
    );
    await screen.findByText((_, el) =>
      Boolean(el?.matches('p') && el.textContent!.includes(date)),
    );
  });

  it('pounds', async () => {
    const { text, buttons } = await show(
      {
        weightKg: weightToKg(180, 'us'),
        targetWeightKg: weightToKg(160, 'us'),
      },
      {},
      'us',
    );
    expect(text).toContain('Losing 20 lb');
    expect(buttons).toEqual(['Use 167 lb', 'Use 11.5%']);
  });
});
