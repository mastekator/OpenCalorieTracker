import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import type { Meal } from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import type { MicrosProfile } from './day';
import { FULL_DAY, LOW_DAY, PARTIAL_DAY } from './fixtures';
import { MicrosSheet } from './MicrosSheet';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

const FEMALE: MicrosProfile = { sex: 'female', birthDate: '1994-05-01' };

function show(
  meals: Meal[],
  profile: MicrosProfile = FEMALE,
  day: string | null = null,
) {
  const onClose = vi.fn();
  const onMeal = vi.fn();
  const onProfile = vi.fn();
  render(
    <I18nProvider>
      <MicrosSheet
        open
        onClose={onClose}
        day={day}
        date="2026-12-03"
        meals={meals}
        profile={profile}
        onProfile={onProfile}
        onMeal={onMeal}
      />
    </I18nProvider>,
  );
  return { onClose, onMeal, onProfile };
}

const rowOf = (name: RegExp) => screen.getByRole('button', { name });

describe('MicrosSheet', () => {
  it('a normal day: coverage line, «≥» under full coverage, exact fiber, «no data» not tappable', async () => {
    show(FULL_DAY);
    const sheet = await screen.findByRole('dialog', {
      name: 'Micronutrients today',
    });
    expect(sheet.textContent).toContain(
      'Data covers 85% of what you ate, 100% for fiber.',
    );
    expect(sheet.textContent).toContain('Hence “≥”');
    expect(rowOf(/^Fiber/).textContent).toContain('Fiber18.4 / 25\u00a0g74%');
    expect(rowOf(/^Potassium/).textContent).toContain(
      'Potassium1,810 / 3,500\u00a0mg≥\u00a052%',
    );
    // VoiceOver reads «≥» as «at least», not «greater than or equal».
    expect(
      screen.getByRole('button', { name: /^Potassium.*at least 52%$/ }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Vitamin D/ })).toBeNull();
    expect(within(sheet).getByText('no data')).toBeTruthy();
    expect(sheet.textContent).toContain(
      'EFSA references for your sex and age.',
    );
  });

  it('too little data, sex not set: notice, sums without %, higher references and the profile link', async () => {
    const { onProfile } = show(LOW_DAY, { sex: null, birthDate: null });
    const sheet = await screen.findByRole('dialog');
    expect(sheet.textContent).toContain(
      'Micronutrients are known for 31% of what you ate',
    );
    expect(rowOf(/^Sodium/).textContent).toContain(
      'Sodium380 / 2,000\u00a0mgtoo little data for a %',
    );
    // Fiber has its own full coverage.
    expect(rowOf(/^Fiber/).textContent).toContain('Fiber14.2 / 25\u00a0g57%');
    expect(sheet.textContent).toContain('EFSA references for adults.');
    const link = screen.getByRole('button', { name: 'Set in profile' });
    // The class carries the 44 px hit area (measured on the story in the PR).
    expect(link.className).toBe('micros__link');
    fireEvent.click(link);
    expect(onProfile).toHaveBeenCalled();
  });

  it('an empty day: no list, what it takes', async () => {
    show([]);
    const sheet = await screen.findByRole('dialog');
    expect(sheet.textContent).toContain('Nothing to count yet');
    expect(screen.queryByRole('button', { name: /^Fiber/ })).toBeNull();
    expect(sheet.textContent).not.toContain('EFSA');
  });

  it('a past day puts its date in the title', async () => {
    show(FULL_DAY, FEMALE, '2026-12-03');
    expect(
      await screen.findByRole('dialog', { name: 'Micronutrients on Dec 3' }),
    ).toBeTruthy();
  });

  it('a nutrient: top 3 by share, dishes without data, a dish opens its meal', async () => {
    const { onClose, onMeal } = show(FULL_DAY);
    fireEvent.click(await screen.findByRole('button', { name: /^Potassium/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Potassium' });
    expect(sheet.textContent).toContain(
      '1,810\u00a0mg of 3,500\u00a0mg · ≥\u00a052%',
    );
    const dishes = within(sheet)
      .getAllByRole('button', { name: /mg · / })
      .map((b) => b.querySelector('.micros-sr')?.textContent);
    expect(dishes).toEqual([
      '820\u00a0mg · 45%',
      '610\u00a0mg · 34%',
      '380\u00a0mg · 21%',
    ]);
    expect(sheet.textContent).toContain('1 more dish has no data.');
    fireEvent.click(within(sheet).getByRole('button', { name: /^Buckwheat/ }));
    expect(onClose).toHaveBeenCalled();
    expect(onMeal).toHaveBeenCalledWith(FULL_DAY[1]);
  });

  it('a recipe portion with a gap in its data is a source with «≥» (ADR-0063 §1)', async () => {
    show(PARTIAL_DAY);
    fireEvent.click(await screen.findByRole('button', { name: /^Potassium/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Potassium' });
    const stew = within(sheet).getByRole('button', { name: /^Grandma/ });
    // Shown in two lines: «≥ 1,240 mg» over «41%»; read as one phrase.
    expect(stew.textContent).toContain('≥\u00a01,240\u00a0mg41%');
    expect(stew.querySelector('.micros-sr')?.textContent).toBe(
      'at least 1,240\u00a0mg · 41%',
    );
    expect(
      within(sheet).getByRole('button', { name: /^Buckwheat/ }).textContent,
    ).not.toContain('≥');
  });

  it('Back returns to the list', async () => {
    show(FULL_DAY);
    fireEvent.click(await screen.findByRole('button', { name: /^Iron/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Back' }));
    expect(
      await screen.findByRole('dialog', { name: 'Micronutrients today' }),
    ).toBeTruthy();
  });
});
