import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { ComponentProps } from 'react';
import type { DishItemInput, Meal, MealInput } from '@oct/shared';
import { isDirty } from '../../app/dirty';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { illustrationLabel } from '../../ui/DishIllustration/DishIllustration';
import { ToastProvider } from '../../ui/Toast/Toast';
import { MealEditScreen } from './MealEditScreen';
import { BOWL_MEAL } from './parts.fixtures';
import { PILAF } from '../kitchen/fixtures';

beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init?: RequestInit) => {
      const { dishes = [] } = JSON.parse(String(init?.body ?? '{}')) as {
        dishes?: unknown[];
      };
      return Promise.resolve(Response.json(dishes.map(() => null)));
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Props = ComponentProps<typeof MealEditScreen>;

async function setup(props: Partial<Props> = {}) {
  const onSave = vi.fn(async (input: MealInput) => void input);
  const onPatch = vi.fn<NonNullable<Props['onPatch']>>(async () => {});
  await renderLoaded(
    <I18nProvider>
      <ToastProvider>
        <MealEditScreen
          {...BOWL_MEAL}
          units="metric"
          recognition="ready"
          onSave={onSave}
          onPatch={onPatch}
          onClose={() => {}}
          now={() => new Date(2026, 10, 15, 13, 24)}
          {...props}
        />
      </ToastProvider>
    </I18nProvider>,
  );
  const saved = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    return onSave.mock.calls[0]![0].items as DishItemInput[];
  };
  return { saved, onPatch };
}

const PART_OF = BOWL_MEAL.dishes[0]!.partOf!;
/** The bowl as the server returns it; `grouped: false`: an older server. */
const meal = (grouped = true): Meal => ({
  id: 5,
  clientId: 'm5',
  eatenAt: new Date(2026, 10, 12, 19, 55).toISOString(),
  tzOffsetMin: 0,
  localDate: '2026-11-12',
  mealType: 'dinner',
  photo: null,
  recalcOffer: false,
  items: BOWL_MEAL.dishes.map(
    ({ name, grams, kcal, proteinG, fatG, carbsG }) => ({
      name,
      grams,
      unit: 'g',
      kcal,
      proteinG,
      fatG,
      carbsG,
      source: 'ai',
      aiProvider: null,
      aiModel: null,
      confidence: 0.85,
      recipeId: null,
      barcode: null,
      illustration: 'grains',
      illustrationManual: false,
      ...(grouped && {
        partOf: {
          ...PART_OF,
          illustration: 'poultry' as const,
          illustrationManual: false,
        },
      }),
    }),
  ),
  kcal: 681,
  proteinG: 32,
  fatG: 29,
  carbsG: 73,
});

const toggle = () =>
  screen.getByRole('button', { name: /^Rice with chicken and fried egg/ });
const names = () =>
  [...document.querySelectorAll('.dish-row__name')].map((n) => n.textContent);
const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole('button', { name }));
const plain = (s: string | null) => s!.replaceAll('\u00a0', ' ');

describe('a dish with parts (OCT-1423)', () => {
  it('is folded at first and names its weight, kcal, parts and questions', async () => {
    await setup();
    expect(names()).toEqual([]);
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(plain(toggle().getAttribute('aria-label'))).toBe(
      'Rice with chicken and fried egg, 400 g, 681 kcal, 6 parts, 2 questions',
    );
    expect(screen.getByLabelText('Confidence: medium')).toBeTruthy();
  });

  it('opens and folds, the focus back on the dish', async () => {
    await setup();
    fireEvent.click(toggle());
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    const list = screen.getByRole('list', { name: '6 parts' });
    expect(
      within(list).getAllByRole('textbox', { name: /^Weight/ }),
    ).toHaveLength(6);
    click('Collapse');
    expect(names()).toEqual([]);
    expect(document.activeElement).toBe(toggle());
  });

  it('«2 questions» opens it at the first one; an answer changes the dish and leaves one', async () => {
    const { saved } = await setup();
    click('Show questions about parts: 2');
    const rice = screen.getByRole('radio', { name: /^Medium/ });
    await waitFor(() => expect(document.activeElement).toBe(rice));
    fireEvent.click(screen.getByRole('radio', { name: /^Large/ }));
    expect(plain(toggle().getAttribute('aria-label'))).toBe(
      'Rice with chicken and fried egg, 470 g, 772 kcal, 6 parts, 1 question',
    );
    click('Show questions about parts: 1');
    await waitFor(() =>
      expect(document.activeElement!.textContent).toBe('Moderately oily'),
    );
    expect((await saved()).map((i) => i.partOf)).toEqual(
      Array(6).fill(PART_OF),
    );
  });

  it('«Undo» of an answer opens the folded dish and returns to the question', async () => {
    await setup();
    click('Show questions about parts: 2');
    fireEvent.click(screen.getByRole('radio', { name: /^Large/ }));
    click('Collapse');
    expect(screen.getByText('changed')).toBeTruthy();
    click('Undo');
    await waitFor(() =>
      expect(document.activeElement!.textContent).toMatch(/^Medium/),
    );
  });

  it('«May contain» of the parts is on the folded dish, each thing once', async () => {
    await setup({
      dishes: BOWL_MEAL.dishes.map((d, i) => ({
        ...d,
        ...(i < 2 && {
          mayContain: {
            items: i ? ['dairy', 'eggs'] : ['dairy'],
            allergy: !!i,
          },
        }),
        ...(i === 3 && { confidence: 0.2 }),
      })),
    });
    expect(screen.getByRole('note').getAttribute('aria-label')).toMatch(
      /^May contain: dairy, eggs, if you’re allergic/,
    );
    // «Check» wins over «approx.».
    expect(screen.getByLabelText('Confidence: low, check it')).toBeTruthy();
  });

  it('a removed part and «Undo»; with one part left it is an ordinary row', async () => {
    const { saved } = await setup({
      dishes: BOWL_MEAL.dishes.slice(0, 2),
      questions: [],
    });
    fireEvent.click(toggle());
    click('Delete Steamed rice');
    expect(document.querySelector('.dish-group')).toBeNull();
    expect(names()).toEqual(['Crispy fried chicken pieces']);
    await waitFor(() =>
      expect(document.activeElement!.className).toContain('dish-row__edit'),
    );
    click('Undo');
    expect(names()).toHaveLength(2);
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    click('Delete Steamed rice');
    expect((await saved()).map((i) => i.partOf)).toEqual([null]);
  });

  it('after the row above is deleted the focus is on the folded dish', async () => {
    await setup({
      dishes: [
        { name: 'Tea', grams: 200, kcal: 2, proteinG: 0, fatG: 0, carbsG: 0 },
        ...BOWL_MEAL.dishes,
      ],
      questions: [],
    });
    click('Delete Tea');
    await waitFor(() => expect(document.activeElement).toBe(toggle()));
    expect(names()).toEqual([]);
  });

  it('a part taken from a recipe stays in the dish, and so does «Undo»', async () => {
    const { saved } = await setup({
      questions: [],
      recipes: [{ ...PILAF, name: 'Steamed rice' }],
    });
    fireEvent.click(toggle());
    click('Use the recipe');
    expect(screen.getByRole('list', { name: '6 parts' })).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect((await saved()).map((i) => i.partOf)).toEqual(
      Array(6).fill(PART_OF),
    );
  });

  it('a part taken «as last time» stays in the dish', async () => {
    vi.mocked(fetch).mockImplementation(async () =>
      Response.json(
        BOWL_MEAL.dishes.map((_, i) =>
          i
            ? null
            : {
                mealId: 1,
                eatenAt: '2026-11-10T12:00:00Z',
                grams: 200,
                kcal: 260,
                proteinG: 5,
                fatG: 1,
                carbsG: 56,
                illustration: 'grains',
              },
        ),
      ),
    );
    const { saved } = await setup({ questions: [] });
    fireEvent.click(toggle());
    fireEvent.click(
      await screen.findByRole('button', { name: 'Same as last time' }),
    );
    const items = await saved();
    expect(items[0]).toMatchObject({ source: 'history', grams: 200 });
    expect(items.map((i) => i.partOf)).toEqual(Array(6).fill(PART_OF));
  });

  it('a part with an invalid weight keeps the dish open', async () => {
    await setup({ questions: [] });
    fireEvent.click(toggle());
    const rice = screen.getAllByRole('textbox', { name: /^Weight/ })[0]!;
    fireEvent.change(rice, { target: { value: '' } });
    click('Collapse');
    await waitFor(() => expect(document.activeElement).toBe(rice));
    expect(names()).toHaveLength(6);
  });

  it('a saved meal: opening is not an edit, an edit of one part keeps the dish', async () => {
    const { onPatch } = await setup({
      meal: meal(),
      dishes: [],
      questions: [],
    });
    fireEvent.click(toggle());
    expect(isDirty()).toBe(false);
    fireEvent.change(screen.getAllByRole('textbox', { name: /^Weight/ })[0]!, {
      target: { value: '90' },
    });
    await act(async () => click('Save'));
    const { items } = onPatch.mock.calls[0]![0]!;
    expect(items!.map((i) => 'partOf' in i && i.partOf)).toEqual(
      Array(6).fill(PART_OF),
    );
  });

  it('an older server has no `partOf`: ordinary rows', async () => {
    await setup({ meal: meal(false), dishes: [], questions: [] });
    expect(names()).toHaveLength(6);
    expect(document.querySelector('.dish-group')).toBeNull();
    expect(isDirty()).toBe(false);
  });
});

describe('the «Dish» sheet and the weight of the whole (OCT-1424)', () => {
  const dishWeight = () =>
    screen.getByRole('textbox', {
      name: 'Whole dish weight: Rice with chicken and fried egg',
    }) as HTMLInputElement;
  const type = (el: HTMLElement, value: string) =>
    fireEvent.change(el, { target: { value } });
  const sheet = () => within(screen.getByRole('dialog'));
  const openSheet = () => {
    fireEvent.click(toggle());
    click('Edit Rice with chicken and fried egg');
  };
  const undo = async () =>
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  const existing = { meal: meal(), dishes: [], questions: [] };

  it('a weight in the row changes the parts; typed back, nothing is to save', async () => {
    await setup(existing);
    fireEvent.click(toggle());
    type(dishWeight(), '800');
    expect(plain(toggle().getAttribute('aria-label'))).toMatch(
      /800 g, 1,?362 kcal/,
    );
    expect(isDirty()).toBe(true);
    type(dishWeight(), '400');
    expect(isDirty()).toBe(false);
  });

  it('an empty weight blocks «Save» and keeps the dish open, the parts as they were', async () => {
    await setup({ questions: [] });
    fireEvent.click(toggle());
    type(dishWeight(), '');
    expect(
      (screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    click('Collapse');
    await waitFor(() => expect(document.activeElement).toBe(dishWeight()));
    // An edit of a part gives the dish its weight again.
    type(screen.getAllByRole('textbox', { name: /^Weight/ })[0]!, '80');
    expect(dishWeight().value).toBe('300');
  });

  it('the sheet changes the name and the weight, the parts keep their names', async () => {
    const { saved } = await setup();
    openSheet();
    type(sheet().getByRole('textbox', { name: 'Name' }), ' Rice bowl ');
    type(sheet().getByRole('textbox', { name: /^Whole dish/ }), '200');
    sheet().getByText(/^341/);
    fireEvent.click(sheet().getByRole('button', { name: 'Done' }));
    const items = await saved();
    expect(items.map((i) => i.name)).toEqual(
      BOWL_MEAL.dishes.map((d) => d.name),
    );
    expect(items.map((i) => i.grams)).toEqual([90, 50, 15, 27.5, 7.5, 10]);
    expect(items.map((i) => i.partOf)).toEqual(
      Array(6).fill({ ...PART_OF, name: 'Rice bowl' }),
    );
  });

  it('an empty name is asked for; closing drops the draft', async () => {
    await setup(existing);
    openSheet();
    const name = sheet().getByRole('textbox', { name: 'Name' });
    type(name, ' ');
    fireEvent.click(sheet().getByRole('button', { name: 'Done' }));
    sheet().getByText('Enter a name');
    expect(document.activeElement).toBe(name);
    fireEvent.click(sheet().getByRole('button', { name: 'Close' }));
    expect(isDirty()).toBe(false);
  });

  it('the picture is the dish’s own and is remembered for its name', async () => {
    const onChoice = vi.fn();
    const { saved } = await setup({ onChoice });
    fireEvent.click(toggle());
    fireEvent.click(
      document.querySelector('.dish-group .dish-row__illo--button')!,
    );
    fireEvent.click(
      sheet().getByRole('radio', { name: illustrationLabel('soup', 'en') }),
    );
    expect(onChoice).toHaveBeenCalledWith(PART_OF.name, 'soup');
    const items = await saved();
    expect(items.map((i) => i.partOf)).toEqual(
      Array(6).fill({ ...PART_OF, illustration: 'soup' }),
    );
    expect(items.some((i) => i.illustration)).toBe(false);
  });

  it('«Split into separate dishes»; «Undo» groups again and keeps what was edited since', async () => {
    const { saved } = await setup({ questions: [] });
    openSheet();
    click(/^Split into separate dishes/);
    expect(document.querySelector('.dish-group')).toBeNull();
    expect(names()).toHaveLength(6);
    await waitFor(() =>
      expect(document.activeElement!.getAttribute('aria-label')).toBe(
        'Edit Steamed rice',
      ),
    );
    type(screen.getByRole('textbox', { name: /Steamed rice/ }), '90');
    await undo();
    const items = await saved();
    expect(items[0]!.grams).toBe(90);
    expect(items.map((i) => i.partOf)).toEqual(Array(6).fill(PART_OF));
  });

  it('a deleted dish goes with its parts, the row between them stays; «Undo» puts each in place', async () => {
    const [rice, chicken] = BOWL_MEAL.dishes;
    const tea = { ...rice!, name: 'Tea', partOf: undefined };
    const { saved } = await setup({
      dishes: [rice!, tea, chicken!],
      questions: [],
    });
    click(`Delete ${PART_OF.name}`);
    await screen.findByText(`${PART_OF.name} deleted`);
    expect(names()).toEqual(['Tea']);
    await undo();
    expect((await saved()).map((i) => i.name)).toEqual([
      'Steamed rice',
      'Tea',
      'Crispy fried chicken pieces',
    ]);
  });

  it('the sheet of a part says so; the last but one deleted leaves a row, «Undo» the dish', async () => {
    await setup({ dishes: BOWL_MEAL.dishes.slice(0, 2), questions: [] });
    fireEvent.click(toggle());
    click('Edit Steamed rice');
    sheet().getByRole('heading', { name: 'Part of a dish' });
    fireEvent.click(sheet().getByRole('button', { name: 'Delete part' }));
    await screen.findByText('One part left, now it is a separate row');
    click(/^Edit Crispy/);
    sheet().getByRole('heading', { name: 'Dish' });
    fireEvent.click(sheet().getByRole('button', { name: 'Close' }));
    await undo();
    expect(toggle().getAttribute('aria-label')).toMatch(/2 parts/);
  });

  it('a part put back takes the name the dish got meanwhile', async () => {
    const { saved } = await setup({ questions: [] });
    fireEvent.click(toggle());
    click('Delete Steamed rice');
    await screen.findByText('Steamed rice deleted');
    click('Edit Rice with chicken and fried egg');
    type(sheet().getByRole('textbox', { name: 'Name' }), 'Rice bowl');
    fireEvent.click(sheet().getByRole('button', { name: 'Done' }));
    await undo();
    expect((await saved()).map((i) => i.partOf?.name)).toEqual(
      Array(6).fill('Rice bowl'),
    );
  });
});
