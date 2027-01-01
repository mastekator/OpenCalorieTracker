import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import type { Dose, DrinkEntry, Meal, Supplement } from '@oct/shared';
import { entry } from '../water/fixtures';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import type { MicrosProfile } from './day';
import {
  FULL_DAY,
  LOW_DAY,
  PARTIAL_DAY,
  PHOTO_DAY,
  SUPPS_DAY,
} from './fixtures';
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
    expect(sheet.textContent).toContain(
      'fiber. “≥” means the real value may be higher.',
    );
    expect(rowOf(/^Fiber/).textContent).toContain(
      'Fiber18.4\u00a0/ 25\u00a0g74%',
    );
    expect(rowOf(/^Potassium/).textContent).toContain(
      'Potassium≥\u00a01,810at least 1,810\u00a0/ 3,500\u00a0mg52%',
    );
    // VoiceOver reads «≥» as «at least», not «greater than or equal»; the sign is at the sum, not the %.
    expect(
      screen.getByRole('button', { name: /^Potassium.*at least 1,810.*52%$/ }),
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
      'Sodium≥\u00a0380at least 380\u00a0/ 2,000\u00a0mgtoo little data for a %',
    );
    // Fiber has its own full coverage.
    expect(rowOf(/^Fiber/).textContent).toContain(
      'Fiber14.2\u00a0/ 25\u00a0g57%',
    );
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
      '≥\u00a01,810\u00a0mgat least 1,810\u00a0mg of 3,500\u00a0mg\u00a0· 52%',
    );
    const dishes = within(sheet)
      .getAllByRole('button', { name: /mg\u00a0· / })
      .map((b) => b.querySelector('.micros-sr')?.textContent);
    expect(dishes).toEqual([
      '820\u00a0mg\u00a0· 45%',
      '610\u00a0mg\u00a0· 34%',
      '380\u00a0mg\u00a0· 21%',
    ]);
    expect(sheet.textContent).toContain('1 more dish has no data.');
    fireEvent.click(within(sheet).getByRole('button', { name: /^Buckwheat/ }));
    expect(onClose).toHaveBeenCalled();
    expect(onMeal).toHaveBeenCalledWith(
      FULL_DAY[1],
      'l:0:Buckwheat with chicken',
      'potassiumMg',
    );
  });

  it('a recipe portion with a gap in its data is a source with «≥» (ADR-0063 §1)', async () => {
    show(PARTIAL_DAY);
    fireEvent.click(await screen.findByRole('button', { name: /^Potassium/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Potassium' });
    const stew = within(sheet).getByRole('button', { name: /^Grandma/ });
    // Shown in two lines: «≥ 1,240 mg» over «41%»; read as one phrase.
    expect(stew.textContent).toContain('≥\u00a01,240\u00a0mg41%');
    expect(stew.querySelector('.micros-sr')?.textContent).toBe(
      'at least 1,240\u00a0mg\u00a0· 41%',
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

describe('MicrosSheet with photo estimates (ADR-0074 §6)', () => {
  const sheetOf = async (meals: Meal[]) => {
    show(meals);
    return screen.findByRole('dialog');
  };

  it('«≈» at the sum, «≥» and the salt note for sodium, whole numbers from 10', async () => {
    const sheet = await sheetOf(PHOTO_DAY);
    const potassium = rowOf(/^Potassium/).textContent;
    expect(potassium).toContain('≈\u00a0777about 777\u00a0/ 3,500\u00a0mg22%');
    expect(rowOf(/^Sodium/).textContent).toContain(
      '≥\u00a0144at least 144\u00a0/ 2,000\u00a0mgsalt added to photo dishes not included',
    );
    expect(sheet.textContent).toContain(
      '“≈” includes photo estimates; “≥” means the real value may be higher.',
    );
    fireEvent.click(rowOf(/^Sodium/));
    expect((await screen.findByRole('dialog')).textContent).toContain(
      'For photo dishes, added salt isn’t included',
    );
  });

  it('top sources: a sign on the estimated dish, none on the scanned one', async () => {
    await sheetOf(PHOTO_DAY);
    fireEvent.click(rowOf(/^Calcium/));
    const spoken = async (name: RegExp) =>
      (await screen.findByRole('button', { name })).querySelector('.micros-sr')
        ?.textContent;
    expect(await spoken(/^Banana/)).toMatch(/^about 6\u00a0mg/);
    expect(await spoken(/^Yogurt/)).toMatch(/^180\u00a0mg/);
  });

  it('only the signs on the screen are explained', async () => {
    const [m] = PHOTO_DAY;
    const sheet = await sheetOf([
      { ...m!, items: [{ ...m!.items[1]!, micros: { calciumMg: 1 } }] },
    ]);
    expect(sheet.textContent).not.toMatch(/“[≈≥]”/);
  });

  it('a 0 with less than half of the day known is «no data»', async () => {
    const [m] = LOW_DAY;
    await sheetOf([
      {
        ...m!,
        items: [
          { ...m!.items[0]!, micros: { vitCMg: 0, ironMg: 2 } },
          m!.items[1]!,
        ],
      },
    ]);
    expect(rowOf(/^Iron/).textContent).toContain('≥\u00a02');
    expect(screen.queryByRole('button', { name: /^Vitamin C/ })).toBeNull();
  });

  it('food plus supplements: the sum has the estimate’s sign, the supplement none', async () => {
    render(
      <I18nProvider>
        <MicrosSheet
          open
          onClose={vi.fn()}
          day={null}
          date="2026-12-03"
          meals={PHOTO_DAY}
          profile={FEMALE}
          onProfile={vi.fn()}
          onMeal={vi.fn()}
          supplements={SUPPS_DAY}
        />
      </I18nProvider>,
    );
    await screen.findByRole('dialog');
    fireEvent.click(rowOf(/^Magnesium/));
    const sheet = await screen.findByRole('dialog', { name: 'Magnesium' });
    expect(sheet.textContent).toMatch(/≈\u00a0\d+\u00a0mgabout/);
    expect(
      screen
        .getByRole('button', { name: /^Multivitamin/ })
        .querySelector('.micros-sr')?.textContent,
    ).toMatch(/^100\u00a0mg/);
  });
});

describe('MicrosSheet with supplements (OCT-969)', () => {
  const supp = (id: number, name: string): Supplement => ({
    id,
    name,
    doseAmount: 1,
    doseUnit: 'capsule',
    timesPerDay: 1,
    note: null,
    barcode: null,
    position: id,
    activeFrom: '2026-11-01',
    stoppedOn: null,
    rev: 1,
  });
  const dose = (
    supplementId: number,
    composition: Dose['composition'],
    deleted = false,
  ): Dose => ({
    clientId: `00000000-0000-4000-8000-00000000000${supplementId}`,
    supplementId,
    date: '2026-12-03',
    takenAt: '2026-12-03T08:10:00.000Z',
    doseAmount: 1,
    doseUnit: 'capsule',
    composition,
    deleted,
  });
  const LIST = [supp(1, 'Vitamin D3'), supp(2, 'Multivitamin Daily')];
  const DOSES = [
    dose(1, [{ key: 'vitDMcg', amount: 125, unit: 'mcg' }]),
    dose(2, [
      { key: 'vitCMg', amount: 500, unit: 'mg' },
      { key: 'zincMg', amount: 15, unit: 'mg' },
      { key: 'vitEMg', amount: 30, unit: 'iu' },
      { name: 'Lutein', amount: 10, unit: 'mg' },
    ]),
  ];

  function showWith(meals: Meal[], doses: Dose[], drinks?: DrinkEntry[]) {
    const onSupplement = vi.fn();
    const onDrink = vi.fn();
    render(
      <I18nProvider>
        <MicrosSheet
          open
          onClose={vi.fn()}
          day={null}
          date="2026-12-03"
          meals={meals}
          profile={FEMALE}
          onProfile={vi.fn()}
          onMeal={vi.fn()}
          supplements={{ doses, list: LIST }}
          onSupplement={onSupplement}
          drinks={drinks}
          onDrink={onDrink}
        />
      </I18nProvider>,
    );
    return { onSupplement, onDrink };
  }

  it('total is food plus supplements with the split, the UL note, «More from supplements» and the footer', async () => {
    showWith(FULL_DAY, DOSES);
    const sheet = await screen.findByRole('dialog');
    const d = rowOf(/^Vitamin D/);
    expect(d.textContent).toContain('125\u00a0/ 15\u00a0µg');
    expect(d.textContent).toContain(
      'from food —\u00a0· from supplements 125\u00a0µg',
    );
    expect(d.textContent).toContain('Above the EFSA upper level (100\u00a0µg)');
    expect(rowOf(/^Vitamin C/).textContent).toContain('from supplements 500');
    // Fiber has nothing from supplements: no split, no note.
    expect(rowOf(/^Fiber/).textContent).not.toContain('from food');
    const more = within(sheet)
      .getByText('More from supplements')
      .closest('section')!;
    expect(more.textContent).toContain('Zinc');
    expect(more.textContent).toContain('15\u00a0mg');
    expect(more.textContent).toContain('Vitamin E');
    expect(more.textContent).toContain('in IU, not added up');
    expect(more.textContent).toContain('Lutein');
    expect(more.textContent).toContain('custom ingredient');
    expect(more.textContent).toContain('Supplements only: no data from food.');
    expect(more.textContent).not.toMatch(/%|from food [—\d]/);
    expect(sheet.textContent).not.toContain(
      'Vitamins and supplements not included.',
    );
    expect(sheet.textContent).toContain(
      'The upper level is an EFSA reference for adults, not medical advice.',
    );
  });

  it('a supplement is a top source and opens the supplement; the detail repeats the split', async () => {
    const { onSupplement } = showWith(FULL_DAY, DOSES);
    await screen.findByRole('dialog');
    fireEvent.click(rowOf(/^Vitamin C/));
    const row = await screen.findByRole('button', {
      name: /^Multivitamin Daily/,
    });
    expect(row.textContent).toMatch(/Supplement\u00a0· 1\scapsule, /);
    expect(screen.getByRole('dialog').textContent).toContain(
      'from supplements 500\u00a0mg',
    );
    fireEvent.click(row);
    expect(onSupplement).toHaveBeenCalledWith(
      2,
      'supplement:2',
      expect.any(String),
    );
  });

  it('OCT-1091: a drink entry counts once with a supplement, a row of its own that opens the drink', async () => {
    const juice = entry({
      clientId: 'j1',
      date: '2026-12-03',
      drinkKey: null,
      name: 'Orange juice',
      ml: 250,
      kcal: 110,
      barcode: '4006381333931',
      micros: { vitCMg: 80 },
    });
    const gone = { ...juice, clientId: 'j2', deleted: true };
    const { onDrink } = showWith([], DOSES, [juice, gone]);
    await screen.findByRole('dialog');
    // 500 from the supplement plus 80 from the juice; the deleted entry adds nothing.
    expect(rowOf(/^Vitamin C/).textContent).toContain('580\u00a0/ 95\u00a0mg');
    fireEvent.click(rowOf(/^Vitamin C/));
    const row = await screen.findByRole('button', { name: /^Orange juice/ });
    expect(row.textContent).toMatch(/Drinks\u00a0· 250\smL/i);
    screen.getByRole('button', { name: /^Multivitamin Daily/ });
    expect(
      screen.getAllByRole('button', { name: /^Orange juice/ }),
    ).toHaveLength(1);
    fireEvent.click(row);
    expect(onDrink).toHaveBeenCalledWith(juice);
  });

  it('a deleted mark adds nothing: the screen is as without supplements', async () => {
    showWith(
      FULL_DAY,
      DOSES.map((d) => ({ ...d, deleted: true })),
    );
    const sheet = await screen.findByRole('dialog');
    expect(screen.queryByRole('button', { name: /^Vitamin D/ })).toBeNull();
    expect(sheet.textContent).not.toContain('More from supplements');
    expect(sheet.textContent).toContain(
      'Vitamins and supplements not included.',
    );
  });

  it('no meals, supplements only: the list instead of the empty state', async () => {
    showWith([], DOSES);
    const sheet = await screen.findByRole('dialog');
    expect(sheet.textContent).not.toContain('Nothing to count yet');
    expect(rowOf(/^Vitamin D/).textContent).toContain('from food —');
  });

  it('an 80-char name and a 40-char word show in full (width: EdgeSupplements story at 320 px)', async () => {
    const long =
      'Vitamin complex with an extra long name for testing a very narrow screen width';
    const word = 'Superlongingredientnamewithoutanyspaces1';
    const { container } = render(
      <div>
        <I18nProvider>
          <MicrosSheet
            open
            onClose={vi.fn()}
            day={null}
            date="2026-12-03"
            meals={FULL_DAY}
            profile={FEMALE}
            onProfile={vi.fn()}
            onMeal={vi.fn()}
            supplements={{
              doses: [
                dose(1, [
                  { name: long, amount: 120, unit: 'mg' },
                  { name: word, amount: 12500, unit: 'mg' },
                ]),
              ],
              list: LIST,
            }}
          />
        </I18nProvider>
      </div>,
    );
    await screen.findByRole('dialog');
    expect(container.ownerDocument.body.textContent).toContain(long);
    expect(screen.getByText(word)).toBeTruthy();
    expect(screen.getByRole('dialog').textContent).toContain('12,500\u00a0mg');
  });
});
