import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { en } from '../../i18n/locales/en';
import ru from '../../i18n/locales/ru';
import { translate } from '../../i18n/translate';
import { renderLoaded } from '../../test-utils';
import {
  CHEESECAKE,
  PILAF,
  PILAF_READY,
  SALAD,
} from '../../features/kitchen/fixtures';
import { PortionSheet, stepServings, todayAt } from './PortionSheet';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

const open = (props: Partial<Parameters<typeof PortionSheet>[0]> = {}) => {
  const onAdd = vi.fn();
  const result = renderLoaded(
    <I18nProvider>
      <PortionSheet
        open
        recipe={PILAF}
        onClose={() => {}}
        onAdd={onAdd}
        {...props}
      />
    </I18nProvider>,
  );
  return { onAdd, result };
};
const total = () => document.querySelector('.portion__total p')!.textContent;
const macros = () => document.querySelector('.portion__macros')!.textContent;

describe('portion.count', () => {
  it.each([
    ['en', 1, '1', '1 serving'],
    ['en', 1.5, '1½', '1½ servings'],
    ['en', 2, '2', '2 servings'],
    ['en', 5, '5', '5 servings'],
    ['ru', 1, '1', '1 порция'],
    ['ru', 1.5, '1½', '1½ порции'],
    ['ru', 2, '2', '2 порции'],
    ['ru', 5, '5', '5 порций'],
  ] as const)('%s %d: «%s»', (locale, count, n, label) => {
    const dict = locale === 'en' ? en : ru;
    expect(translate(locale, dict, 'portion.count', { n, count })).toBe(label);
  });

  it('the ½ chip reads as one serving', () => {
    expect(translate('en', en, 'portion.half')).toBe('½ serving');
    expect(translate('ru', ru, 'portion.half')).toBe('½ порции');
  });

  it('no «» quotes anywhere in the English dictionary', () => {
    const strings = (v: unknown): string[] =>
      typeof v === 'string' ? [v] : Object.values(v as object).flatMap(strings);
    expect(strings(en).filter((s) => /[«»]/.test(s))).toEqual([]);
  });
});

describe('stepServings', () => {
  it('steps by half a serving, to the next half from a typed weight', () => {
    expect(stepServings(350, 350, 1)).toBe(525);
    expect(stepServings(350, 350, -1)).toBe(175);
    expect(stepServings(200, 350, 1)).toBe(350);
    expect(stepServings(200, 350, -1)).toBe(175);
    // Rounded grams of an exact half are still that half.
    expect(stepServings(Math.round(1.5 * 333.33), 333.33, 1)).toBe(667);
  });

  it('stays within ½ serving and 5000 g', () => {
    expect(stepServings(175, 350, -1)).toBe(175);
    expect(stepServings(4900, 350, 1)).toBe(4900);
    // A serving over 5000 g: half of it, never 0 g.
    expect(stepServings(6000, 6000, 1)).toBe(3000);
    expect(stepServings(6000, 6000, -1)).toBe(3000);
  });
});

describe('todayAt', () => {
  it('pulls a future time back to now', () => {
    const now = new Date(2026, 10, 19, 19, 40);
    expect(todayAt('12:05', now)).toEqual(new Date(2026, 10, 19, 12, 5));
    expect(todayAt('21:00', now)).toBe(now);
  });
});

describe('PortionSheet', () => {
  it('starts at one serving and scales kcal with the chips and the stepper', async () => {
    const { onAdd, result } = open();
    await result;
    expect(total()).toMatch(/^581.kcal\u00a0· 350.g$/);
    expect(macros()).toMatch(/^P 18.gF 28.gC 62.g$/);
    expect(
      document.querySelectorAll('.portion__macros .macro__dot'),
    ).toHaveLength(3);
    // The recipe photo in the sheet.
    expect(document.querySelector('.portion__total img')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '1½ servings' }));
    expect(total()).toMatch(/^872.kcal\u00a0· 525.g$/);
    fireEvent.pointerDown(
      screen.getByRole('button', { name: 'Half a serving more' }),
    );
    fireEvent.pointerUp(
      screen.getByRole('button', { name: 'Half a serving more' }),
    );
    expect(screen.getByText('2 servings')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Homemade pilaf',
        grams: 700,
        source: 'recipe',
        recipeId: 1,
      }),
      undefined,
    );
  });

  it('switches servings ↔ grams on the same weight', async () => {
    await open().result;
    fireEvent.click(screen.getByRole('radio', { name: 'Grams' }));
    const input = screen.getByRole('textbox', {
      name: 'Weight of Homemade pilaf',
    }) as HTMLInputElement;
    expect(input.value).toBe('350');
    fireEvent.change(input, { target: { value: '200' } });
    expect(total()).toMatch(/^332.kcal/);
    fireEvent.click(screen.getByRole('radio', { name: 'Servings' }));
    expect(screen.getByText('0.6 servings')).toBeTruthy();
  });

  it('in ounces: shows and takes ounces, adds grams (AC-2.6)', async () => {
    const { onAdd, result } = open({ units: 'us' });
    await result;
    expect(total()).toMatch(/ 12\.3.oz$/);
    fireEvent.click(screen.getByRole('radio', { name: 'Ounces' }));
    const input = screen.getByRole('textbox', {
      name: 'Weight of Homemade pilaf',
    }) as HTMLInputElement;
    expect(input.value).toBe('12.3');
    fireEvent.change(input, { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onAdd.mock.calls[0]![0].grams).toBeCloseTo(283.5, 0);
  });

  it('a recipe without servings: grams only, 100 g', async () => {
    const { onAdd, result } = open({ recipe: SALAD });
    await result;
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.queryByRole('button', { name: '½ serving' })).toBeNull();
    // No photo: the illustration instead.
    expect(document.querySelector('.portion__total img')).toBeNull();
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('100');
    expect(total()).toMatch(/^86.kcal/);
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onAdd.mock.calls[0]![0]).toMatchObject({ grams: 100, recipeId: 2 });
  });

  it('a recipe without ingredients: one serving of its weight, else 100 g (AC-1.4)', async () => {
    const { onAdd, result } = open({ recipe: CHEESECAKE });
    await result;
    expect(total()).toMatch(/^240.kcal\u00a0· 150.g$/);
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onAdd).toHaveBeenCalledWith(
      expect.objectContaining({ grams: 150, kcal: 240, recipeId: 3 }),
      undefined,
    );
    cleanup();
    await open({ recipe: { ...CHEESECAKE, servingG: null } }).result;
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('100');
    expect(total()).toMatch(/^160.kcal/);
  });

  it('cannot add a portion past the meal limits: over 5000 g or 10000 kcal', async () => {
    // 12000 g yield on 2 servings: one serving is 6000 g.
    const { onAdd, result } = open({
      recipe: { ...PILAF, cookedG: 12000, servings: 2 },
    });
    await result;
    const add = screen.getByRole('button', { name: 'Add' });
    expect(add).toHaveProperty('disabled', true);
    fireEvent.click(add);
    expect(onAdd).not.toHaveBeenCalled();
    // The stepper goes down to half a serving, which fits.
    fireEvent.pointerDown(
      screen.getByRole('button', { name: 'Half a serving more' }),
    );
    fireEvent.pointerUp(
      screen.getByRole('button', { name: 'Half a serving more' }),
    );
    expect(total()).toMatch(/· 3,000.g$/);
    expect(add).toHaveProperty('disabled', false);
    cleanup();
    // 400 kcal / 100 g × 3000 g = 12000 kcal.
    await open({
      recipe: {
        ...CHEESECAKE,
        per100: { kcal: 400, proteinG: 9, fatG: 8, carbsG: 13 },
        servingG: 3000,
      },
    }).result;
    expect(screen.getByRole('button', { name: 'Add' })).toHaveProperty(
      'disabled',
      true,
    );
  });

  it('from the card: meal by the hour and time, «Log to dinner»', async () => {
    const now = new Date(2026, 10, 19, 19, 40);
    const { onAdd, result } = open({ log: true, now });
    await result;
    // The tap clamps to the real clock: pin it to the sheet's evening.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 19, 19, 45));
    expect(screen.getByText(/^Today, 7:40.PM$/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Time'), {
      target: { value: '18:15' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Log to dinner' }));
    const when = onAdd.mock.calls[0]![1];
    expect(when.mealType).toBe('dinner');
    expect([when.at.getHours(), when.at.getMinutes()]).toEqual([18, 15]);
  });
});

describe('PortionSheet from cooked leftovers (OCT-629 3)', () => {
  const dish = { ...PILAF_READY, per100: { ...PILAF_READY.per100, kcal: 200 } };
  const left = (text: string) =>
    document.querySelector('.portion__left')?.textContent === text;
  const add = (onAdd: ReturnType<typeof vi.fn>) => {
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    return onAdd.mock.calls[0]![0];
  };

  it('starts at one serving; the snapshot gives kcal, the dish its id', async () => {
    const { onAdd } = open({ ready: { dish, leftG: 2100 } });
    expect(
      (await screen.findByText(/from cooked · /)).textContent,
    ).toBeTruthy();
    expect(
      left(
        'Left ≈ 6 servings\u00a0· 2,100 g → will be ≈ 5 servings\u00a0· 1,750 g',
      ),
    ).toBe(true);
    // No servings/grams switch: the amount is grams.
    expect(screen.queryByRole('radiogroup', { name: 'Amount' })).toBeNull();
    expect(add(onAdd)).toMatchObject({
      name: 'Homemade pilaf',
      grams: 350,
      kcal: 700,
      source: 'recipe',
      recipeId: 1,
      readyDishId: 7,
    });
  });

  it('scales the snapshot micros by grams', async () => {
    const fibrous = {
      ...dish,
      per100: { ...dish.per100, micros: { fiberG: 2 } },
    };
    const { onAdd } = open({ ready: { dish: fibrous, leftG: 2100 } });
    await screen.findByText(/from cooked · /);
    expect(add(onAdd).micros).toEqual({ fiberG: 7 }); // 350 g × 2 / 100
  });

  it('adds no micros from a batch cooked before they were kept', async () => {
    const { onAdd } = open({ ready: { dish, leftG: 2100 } });
    await screen.findByText(/from cooked · /);
    expect(add(onAdd)).not.toHaveProperty('micros');
  });

  it('without servings: the last portion, else 100 g; gram chips', async () => {
    const plain = { ...dish, servingG: null };
    open({ ready: { dish: plain, leftG: 800, lastG: 250 } });
    await screen.findByText(/from cooked · /);
    expect(left('Left 800 g → will be 550 g')).toBe(true);
    expect(
      screen
        .getByRole('button', { name: '300 g' })
        .getAttribute('aria-pressed'),
    ).toBe('false');
    cleanup();
    const { onAdd } = open({ ready: { dish: plain, leftG: 800 } });
    await screen.findByText(/from cooked · /);
    fireEvent.click(screen.getByRole('button', { name: '300 g' }));
    expect(add(onAdd).grams).toBe(300);
  });

  it('chips: ½\u00a0· 1\u00a0· 2 servings and «All», which leaves nothing', async () => {
    const { onAdd } = open({ ready: { dish, leftG: 420 } });
    await screen.findByText(/from cooked · /);
    for (const name of ['½ serving', '1 serving', '2 servings'])
      expect(screen.getByRole('button', { name })).toBeTruthy();
    const all = screen.getByRole('button', { name: 'All\u00a0· 420 g' });
    fireEvent.click(all);
    expect(all.getAttribute('aria-pressed')).toBe('true');
    expect(left('Left ≈ 1 serving\u00a0· 420 g → nothing left')).toBe(true);
    expect(add(onAdd).grams).toBe(420);
  });

  it('a leftover standing past the threshold gets the «check it» note', async () => {
    const now = new Date(2026, 10, 19, 19, 40);
    const at = (d: number) => new Date(2026, 10, d, 12).toISOString();
    open({ now, ready: { dish: { ...dish, cookedAt: at(18) }, leftG: 420 } });
    await screen.findByText(/from cooked · /);
    expect(document.querySelector('.stale-note')).toBeNull();
    cleanup();
    open({ now, ready: { dish: { ...dish, cookedAt: at(14) }, leftG: 420 } });
    expect((await screen.findByText(/^Standing for 5 days/)).className).toBe(
      'stale-note',
    );
  });

  it('more than is left: a warning, and the typed grams are still logged', async () => {
    const { onAdd } = open({ ready: { dish, leftG: 300 } });
    await screen.findByText(/from cooked · /);
    expect(screen.getByRole('status').textContent).toContain(
      'More than is left (≈ 1 serving\u00a0· 300 g). We’ll log 350 g',
    );
    expect(document.querySelector('.portion__left')).toBeNull();
    // the warning lands in the same live region the «left» line used
    expect(
      screen.getByRole('status').parentElement!.getAttribute('aria-live'),
    ).toBe('polite');
    const button = screen.getByRole('button', { name: 'Add' });
    expect(button.hasAttribute('disabled')).toBe(false);
    expect(add(onAdd).grams).toBe(350);
  });
});
